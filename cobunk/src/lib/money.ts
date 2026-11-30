// Money: rent schedules, what's paid and late, bills, profit by house, deposits and loans.
// Read-only helpers. Changes live in ops-run.ts.

import type { AppState, Bill, House, Loan, Payment, PayMethod, Person, RentAccount, RentCharge } from "./types";
import { addDays, dayString } from "./ops";
import { addMonths, day, daysBetween, dueDates, liveCharges, monthEnd, monthOf, statusFor, type RentStatus } from "../../functions/src/rent";

// Rent schedule math lives in functions/src/rent.ts, shared with the payRent function.
export { addMonths, day, daysBetween, dueDates, monthEnd, monthOf, statusFor, type RentStatus };
import { monthlyPayment } from "./deal-math";

export const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function monthStart(ym: string) {
  return `${ym}-01`;
}
export function monthLabel(ym: string, long = true) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1, 12).toLocaleDateString("en-US", { month: long ? "long" : "short", year: "numeric" });
}
/** The same day of the month, `n` months later; clamped to the month's last day. */
export function addMonthsToDay(iso: string, n: number) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const last = new Date(y, m - 1 + n + 1, 0, 12).getDate();
  return dayString(new Date(y, m - 1 + n, Math.min(d, last), 12));
}

// ---------- rent schedules ----------


export function nextDue(a: RentAccount, today: string, count = 1): string[] {
  return dueDates(a, today, addDays(today, 70)).slice(0, count);
}

export type RentRow = {
  key: string;
  account?: RentAccount;
  person?: Person;
  house: House;
  bed: string;
  due: string;
  amount: number;
  paid: number;
  payments: Payment[];
  status: RentStatus;
  daysLate: number;
  label?: string;
  /** A late fee or one-time fee on the account, not a rent payment. */
  charge?: RentCharge;
};

export function bedLabel(h: House, bedId?: string) {
  if (!bedId) return "Whole house";
  for (const r of h.rooms) for (const b of r.beds) if (b.id === bedId) return b.label;
  return "";
}


/** One row per due date between two dates, plus payments that weren't for a scheduled due. */
export function rentRows(s: AppState, from: string, to: string, today: string): RentRow[] {
  const grace = s.settings.money.graceDays;
  const rows: RentRow[] = [];
  const used = new Set<string>();
  for (const a of s.accounts) {
    const house = s.houses.find((h) => h.id === a.houseId);
    if (!house) continue;
    const person = s.people.find((p) => p.id === a.personId);
    const dues: { due: string; amount: number; label?: string }[] = dueDates(a, from, to).map((due) => ({ due, amount: a.amount }));
    if (a.first && a.first.due >= from && a.first.due <= to) dues.unshift({ due: a.first.due, amount: a.first.amount, label: "First payment, pro-rated" });
    for (const { due, amount, label } of dues) {
      const payments = s.payments.filter((p) => p.accountId === a.id && p.forDue === due && !p.charge);
      payments.forEach((p) => used.add(p.id));
      const paid = payments.reduce((x, p) => x + p.amount, 0);
      rows.push({ key: `${a.id}|${due}`, account: a, person, house, bed: bedLabel(house, a.bedId), due, amount, paid, payments, label, ...statusFor(amount, paid, due, today, grace) });
    }
    for (const c of liveCharges(a)) {
      if (c.due < from || c.due > to) continue;
      const payments = s.payments.filter((p) => p.accountId === a.id && p.charge === c.id);
      payments.forEach((p) => used.add(p.id));
      const paid = payments.reduce((x, p) => x + p.amount, 0);
      rows.push({ key: `${a.id}|${c.id}`, account: a, person, house, bed: bedLabel(house, a.bedId), due: c.due, amount: c.amount, paid, payments, label: chargeLabel(c), charge: c, ...statusFor(c.amount, paid, c.due, today, grace) });
    }
  }
  for (const p of s.payments) {
    if (used.has(p.id) || p.forDue < from || p.forDue > to) continue;
    const house = s.houses.find((h) => h.id === p.houseId);
    if (!house) continue;
    const a = s.accounts.find((x) => x.id === p.accountId);
    rows.push({ key: p.id, account: a, person: s.people.find((x) => x.id === p.personId), house, bed: bedLabel(house, a?.bedId), due: p.forDue, amount: p.amount, paid: p.amount, payments: [p], status: "paid", daysLate: 0, label: p.label });
  }
  const order: Record<RentStatus, number> = { late: 0, due: 1, part: 2, upcoming: 3, paid: 4 };
  return rows.sort((a, b) => order[a.status] - order[b.status] || b.daysLate - a.daysLate || a.due.localeCompare(b.due) || (a.person?.name ?? "").localeCompare(b.person?.name ?? ""));
}

/** How a charge reads in a list: "Late fee for Dec 1 rent", "Admin fee". */
export function chargeLabel(c: Pick<RentCharge, "kind" | "label" | "forDue">) {
  if (c.kind === "late" && c.forDue) return `${c.label} for ${day(c.forDue).toLocaleDateString("en-US", { month: "short", day: "numeric" })} rent`;
  return c.label;
}

/** Everything unpaid past its grace period in the last 90 days. */
export function lateRows(s: AppState, today: string) {
  return rentRows(s, addDays(today, -90), today, today).filter((r) => r.status === "late");
}

export function isLate(s: AppState, accountId: string, today: string) {
  return lateRows(s, today).some((r) => r.account?.id === accountId);
}

// ---------- bills ----------

export type BillRow = { bill: Bill; due: string; paidOn?: string; house?: House };

export function billsFor(s: AppState, ym: string): BillRow[] {
  const last = Number(monthEnd(ym).slice(8));
  return s.bills
    .filter((b) => (b.repeat === "monthly" ? !b.from || b.from <= ym : b.month === ym))
    .map((b) => ({ bill: b, due: `${ym}-${String(Math.min(b.dueDay, last)).padStart(2, "0")}`, paidOn: b.paid[ym], house: s.houses.find((h) => h.id === b.houseId) }))
    .sort((a, b) => a.due.localeCompare(b.due) || a.bill.payee.localeCompare(b.bill.payee));
}

export const BILL_KIND: Record<Bill["kind"], string> = {
  rent: "Rent to landlord",
  mortgage: "Loan payment",
  utilities: "Utilities",
  internet: "Internet",
  insurance: "Insurance",
  taxes: "Taxes",
  repairs: "Repairs",
  supplies: "Supplies",
  other: "Other",
};

// ---------- month summary and profit ----------

export function monthSummary(s: AppState, ym: string, today: string) {
  const rows = rentRows(s, monthStart(ym), monthEnd(ym), today);
  const expected = rows.reduce((a, r) => a + r.amount, 0);
  const collected = rows.reduce((a, r) => a + r.paid, 0);
  const late = rows.filter((r) => r.status === "late");
  const lateAmount = late.reduce((a, r) => a + (r.amount - r.paid), 0);
  const latePeople = new Set(late.map((r) => r.person?.id ?? r.house.id)).size;
  const bills = billsFor(s, ym);
  const billTotal = bills.reduce((a, b) => a + b.bill.amount, 0);
  const deposits = s.deposits.filter((d) => d.status === "held").reduce((a, d) => a + d.amount, 0);
  return { rows, expected, collected, lateAmount, lateCount: late.length, latePeople, bills, billTotal, profit: expected - billTotal, deposits };
}

export type HouseProfit = { house?: House; income: number; collected: number; rent: number; other: number; profit: number };

export function profitByHouse(s: AppState, ym: string, today: string): HouseProfit[] {
  const { rows, bills } = monthSummary(s, ym, today);
  const ids = new Set<string>([...rows.map((r) => r.house.id), ...bills.filter((b) => b.bill.houseId).map((b) => b.bill.houseId!)]);
  const out: HouseProfit[] = [];
  for (const id of ids) {
    const house = s.houses.find((h) => h.id === id);
    const hr = rows.filter((r) => r.house.id === id);
    const hb = bills.filter((b) => b.bill.houseId === id);
    const income = hr.reduce((a, r) => a + r.amount, 0);
    const collected = hr.reduce((a, r) => a + r.paid, 0);
    const rent = hb.filter((b) => b.bill.kind === "rent" || b.bill.kind === "mortgage").reduce((a, b) => a + b.bill.amount, 0);
    const other = hb.reduce((a, b) => a + b.bill.amount, 0) - rent;
    out.push({ house, income, collected, rent, other, profit: income - rent - other });
  }
  const shared = bills.filter((b) => !b.bill.houseId).reduce((a, b) => a + b.bill.amount, 0);
  if (shared) out.push({ income: 0, collected: 0, rent: 0, other: shared, profit: -shared });
  return out.sort((a, b) => (a.house ? 0 : 1) - (b.house ? 0 : 1) || b.profit - a.profit);
}

// ---------- loans ----------

/** The regular payment: principal and interest for a seller note, the usual payment otherwise. */
export function loanPayment(l: Loan) {
  if (l.kind !== "seller_note") return l.monthly ?? 0;
  if (l.interestOnly) return (l.principal * l.ratePct) / 1200;
  return monthlyPayment(l.principal, l.ratePct, l.years);
}

export type AmortRow = { n: number; due: string; interest: number; principal: number; balance: number };

/** Payment-by-payment schedule for a seller note, from payment `from` to `to` (1-based). */
export function schedule(l: Loan, from = 1, to = 12): AmortRow[] {
  if (l.kind !== "seller_note" || !l.firstDue) return [];
  const pmt = loanPayment(l);
  const r = l.ratePct / 1200;
  const total = l.interestOnly ? Infinity : Math.round(l.years * 12);
  let bal = l.principal;
  const out: AmortRow[] = [];
  for (let n = 1; n <= Math.min(to, total); n += 1) {
    const interest = bal * r;
    const principal = l.interestOnly ? 0 : Math.min(bal, pmt - interest);
    bal = Math.max(0, bal - principal);
    if (n >= from) out.push({ n, due: addMonthsToDay(l.firstDue, n - 1), interest, principal, balance: bal });
  }
  return out;
}

/** What's owed today. */
export function loanBalance(l: Loan) {
  if (l.kind !== "seller_note") return l.balance ?? 0;
  if (!l.paidCount) return l.principal;
  return schedule(l, l.paidCount, l.paidCount)[0]?.balance ?? l.principal;
}

/** How many payments fall before the balloon date. */
export function paymentsBeforeBalloon(l: Loan) {
  if (!l.firstDue || !l.balloonOn) return 0;
  let n = 0;
  while (addMonthsToDay(l.firstDue, n) < l.balloonOn) n += 1;
  return n;
}

/** The balloon payment: the balance left on the balloon date. */
export function balloonAmount(l: Loan) {
  const n = paymentsBeforeBalloon(l);
  if (!n) return 0;
  return schedule(l, n, n)[0]?.balance ?? 0;
}

export function nextLoanDue(l: Loan) {
  if (l.kind === "seller_note" && l.firstDue) return addMonthsToDay(l.firstDue, l.paidCount);
  return l.dueOn;
}

/** Total paid each month (payment + escrow) for houses with a seller note. */
export function loanMonthly(l: Loan) {
  return loanPayment(l) + (l.escrowMonthly ?? 0);
}

// ---------- income summary (for credit applications) ----------

/** Rent actually collected each month: never projected income. */
export function incomeSummary(s: AppState, endYm: string, months = 12) {
  const out: { ym: string; collected: number }[] = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const ym = addMonths(endYm, -i);
    out.push({ ym, collected: s.payments.filter((p) => monthOf(p.on) === ym).reduce((a, p) => a + p.amount, 0) });
  }
  return out;
}

// ---------- CSV ----------

export function toCsv(rows: (string | number | undefined)[][]) {
  return rows
    .map((r) =>
      r
        .map((v) => {
          const t = v === undefined ? "" : String(v);
          return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
        })
        .join(","),
    )
    .join("\r\n");
}

/** Payments and bills for a month, in columns QuickBooks can import. */
export function monthCsv(s: AppState, ym: string) {
  const rows: (string | number | undefined)[][] = [["Date", "Type", "Name", "House", "Category", "Amount", "Method", "Memo"]];
  for (const p of s.payments.filter((x) => monthOf(x.on) === ym).sort((a, b) => a.on.localeCompare(b.on))) {
    const h = s.houses.find((x) => x.id === p.houseId);
    const who = s.people.find((x) => x.id === p.personId)?.name ?? (h?.channel === "padsplit" ? "PadSplit" : "");
    rows.push([p.on, "Deposit", who, h?.address, "Rent income", p.amount.toFixed(2), p.method, p.label ?? `Rent due ${p.forDue}`]);
  }
  for (const b of billsFor(s, ym).filter((x) => x.paidOn)) {
    rows.push([b.paidOn, "Expense", b.bill.payee, b.house?.address ?? "All houses", BILL_KIND[b.bill.kind], (-b.bill.amount).toFixed(2), "", b.bill.estimated ? "Estimated amount" : ""]);
  }
  return toCsv(rows);
}

export function incomeCsv(s: AppState, endYm: string) {
  const rows: (string | number)[][] = [["Month", "Rent collected"]];
  const sum = incomeSummary(s, endYm);
  for (const m of sum) rows.push([monthLabel(m.ym), m.collected.toFixed(2)]);
  rows.push(["Total", sum.reduce((a, m) => a + m.collected, 0).toFixed(2)]);
  return toCsv(rows);
}

// ---------- reminders ----------

export function rentReminder(s: AppState, r: RentRow) {
  const first = r.person?.name.split(" ")[0] ?? "there";
  const owed = r.amount - r.paid;
  const fee = s.settings.money.lateFee;
  const when = day(r.due).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (r.charge) return `Hi ${first}, this is ${s.org.name}. Your ${chargeLabel(r.charge).replace(/^./, (x) => x.toLowerCase())} of $${owed.toLocaleString()} for ${r.house.address} was due ${when}. You can pay ${r.account?.payBy ? `by ${METHOD_LABEL[r.account.payBy]}` : "the usual way"}, or reply if you have questions. Thank you!`;
  const added = r.account?.charges?.some((c) => c.kind === "late" && c.forDue === r.due && !c.waived);
  return `Hi ${first}, this is ${s.org.name}. Your rent of $${owed.toLocaleString()} for ${r.house.address} was due ${when}. ${r.status === "late" && fee && !added ? `A $${fee} late fee applies under your agreement. ` : ""}You can pay ${r.account?.payBy ? `by ${METHOD_LABEL[r.account.payBy]}` : "the usual way"}, or reply if you need to set up a payment plan. Thank you!`;
}

export function todayString() {
  return dayString(new Date());
}

export const METHOD_LABEL: Record<PayMethod, string> = { card: "Card", bank: "Bank transfer", autopay: "Autopay", cash: "Cash", square: "Square (card reader)", cashapp: "Cash App", venmo: "Venmo", zelle: "Zelle", paypal: "PayPal", money_order: "Money order", check: "Check", agency: "Agency", padsplit: "PadSplit payout", other: "Other" };

/** Ways a member can choose to pay you (the rest are how a payment happened to arrive). */
export const MEMBER_METHODS: PayMethod[] = ["cash", "cashapp", "venmo", "zelle", "paypal", "square", "card", "bank", "check", "money_order"];

/** Days before the due date that the rent reminder goes out. */
export const remindDays = (s: { settings: { money: { remindDays?: number } } }) => Math.max(1, Math.min(14, Math.round(s.settings.money.remindDays ?? 5)));
/** How many days before your rent to a landlord is due the Landlord rent reminder comes (5 when unset). */
export const landlordDays = (s: { settings: { money: { landlordDays?: number } } }) => Math.max(1, Math.min(14, Math.round(s.settings.money.landlordDays ?? 5)));

/** Saves a text file (CSV) the browser made, on this computer. */
export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
