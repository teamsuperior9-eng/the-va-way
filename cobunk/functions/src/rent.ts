// Rent schedules: due dates, what's paid and owed, and what a member pays when they pay online.
// Pure functions with tests, shared by the app (Money, the member app) and the payRent function,
// so the server charges exactly what the app shows.

export type RentPlanKind = "weekly" | "biweekly" | "monthly";
export type RentStatus = "paid" | "part" | "late" | "due" | "upcoming";

/**
 * A one-time charge on a rent account: a late fee, or a fee like an admin, move-in or returned
 * payment fee. It's owed on `due` like a rent payment. A late fee says which rent it's for
 * (`forDue`). `waived`: when the team let it go; it stays on the account so it isn't added again.
 */
export type Charge = { id: string; kind: "late" | "fee"; label: string; amount: number; due: string; forDue?: string; waived?: string; addedAt: string };

/** What a rent account says about its schedule (a RentAccount has all of these). */
export type Schedule = {
  id: string;
  plan: RentPlanKind;
  amount: number;
  dueDay: number;
  startOn: string;
  first?: { due: string; amount: number };
  endOn?: string;
  charges?: Charge[];
};
/** What rent math needs from a payment. `charge`: the charge it pays, not the rent due that day. */
export type PaidToward = { amount: number; forDue: string; charge?: string };
/** What one online payment covers on one due date (or one charge, named by `label` on the checkout page). */
export type Part = { due: string; amount: number; charge?: string; label?: string };

/** yyyy-mm-dd in the local time zone, so "today" matches the calendar. */
export function dayString(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function addDays(iso: string, days: number) {
  // A bare date (yyyy-mm-dd) is read as local noon so adding days never slips across midnight.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + "T12:00:00") : new Date(iso);
  d.setDate(d.getDate() + days);
  return dayString(d);
}
/** yyyy-mm-dd read as local noon, so date math never slips a day. */
export function day(iso: string) {
  return new Date(iso.slice(0, 10) + "T12:00:00");
}
export function monthOf(iso: string) {
  return iso.slice(0, 7);
}
export function daysBetween(a: string, b: string) {
  return Math.round((day(b).getTime() - day(a).getTime()) / 86400000);
}
export function monthEnd(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return dayString(new Date(y, m, 0, 12));
}
export function addMonths(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number);
  return dayString(new Date(y, m - 1 + n, 1, 12)).slice(0, 7);
}

/** Every due date for an account between two dates (both included). */
export function dueDates(a: Schedule, from: string, to: string): string[] {
  const start = a.startOn > from ? a.startOn : from;
  const end = a.endOn && a.endOn < to ? a.endOn : to;
  if (start > end) return [];
  const out: string[] = [];
  if (a.plan === "monthly") {
    let ym = monthOf(start);
    while (ym <= monthOf(end)) {
      const last = Number(monthEnd(ym).slice(8));
      const d = `${ym}-${String(Math.min(a.dueDay, last)).padStart(2, "0")}`;
      if (d >= start && d <= end) out.push(d);
      ym = addMonths(ym, 1);
    }
    return out;
  }
  // Weekly plans fall on a weekday; every-two-weeks plans count from the first one after startOn.
  const first = day(a.startOn);
  first.setDate(first.getDate() + ((a.dueDay - first.getDay() + 7) % 7));
  const step = a.plan === "weekly" ? 7 : 14;
  const anchor = dayString(first);
  let k = Math.max(0, Math.ceil(daysBetween(anchor, start) / step));
  for (;;) {
    const d = addDays(anchor, k * step);
    if (d > end) break;
    if (d >= start) out.push(d);
    k += 1;
  }
  return out;
}

export function statusFor(amount: number, paid: number, due: string, today: string, grace: number): { status: RentStatus; daysLate: number } {
  if (paid >= amount) return { status: "paid", daysLate: 0 };
  const late = daysBetween(due, today);
  if (late > grace) return { status: "late", daysLate: late };
  if (late >= 0) return { status: "due", daysLate: 0 };
  return { status: paid > 0 ? "part" : "upcoming", daysLate: 0 };
}

/** The rent account someone pays on now: the newest one, preferring one they haven't moved out of. */
export function currentAccount<T extends { personId?: string; startOn: string; endOn?: string }>(accounts: T[], personId: string): T | undefined {
  const mine = accounts.filter((a) => a.personId === personId).sort((a, b) => b.startOn.localeCompare(a.startOn));
  return mine.find((a) => !a.endOn) ?? mine[0];
}

export type DueRow = { due: string; amount: number; paid: number; status: RentStatus; daysLate: number; label?: string; charge?: string };

/** The charges still owed or paid: not waived. */
export const liveCharges = (a: Pick<Schedule, "charges">) => (a.charges ?? []).filter((c) => !c.waived && c.amount > 0);

/** What was paid toward a rent due date (payments for a charge don't count) or toward one charge. */
export function paidToward(payments: PaidToward[], due: string, charge?: string) {
  return payments.filter((x) => (charge ? x.charge === charge : x.forDue === due && !x.charge)).reduce((n, x) => n + x.amount, 0);
}

/** Each due date from 90 days back to 60 days ahead, with what was paid toward it. */
export function dueRows(a: Schedule, payments: PaidToward[], today: string, grace: number): DueRow[] {
  const from = addDays(today, -90);
  const to = addDays(today, 60);
  const dues: { due: string; amount: number; label?: string }[] = dueDates(a, from, to).map((due) => ({ due, amount: a.amount }));
  if (a.first && a.first.due >= from && a.first.due <= to) {
    const i = dues.findIndex((d) => d.due === a.first!.due);
    const first = { due: a.first.due, amount: a.first.amount, label: "First payment, pro-rated" };
    if (i >= 0) dues[i] = first;
    else dues.unshift(first);
  }
  const rows: DueRow[] = dues.map((d) => {
    const paid = paidToward(payments, d.due);
    return { ...d, paid, ...statusFor(d.amount, paid, d.due, today, grace) };
  });
  for (const c of liveCharges(a)) {
    const paid = paidToward(payments, c.due, c.id);
    // An old charge stays while it's owed; a paid one shows in the same window as rent.
    if (c.due > to || (c.due < from && paid >= c.amount)) continue;
    rows.push({ due: c.due, amount: c.amount, label: c.label, charge: c.id, paid, ...statusFor(c.amount, paid, c.due, today, grace) });
  }
  return rows.sort((x, y) => x.due.localeCompare(y.due) || Number(!!x.charge) - Number(!!y.charge));
}

/** The most rent payments one online payment covers. */
export const MAX_DUES = 6;

/**
 * What paying online covers: everything owed now (oldest first), or else the next payment, paid
 * early. Each part is what's left on that due date. Empty when nothing is owed or coming up.
 */
export function toPay(rows: DueRow[], today: string): Part[] {
  const left = (r: DueRow) => Math.round((r.amount - r.paid) * 100) / 100;
  const owed = rows.filter((r) => r.due <= today && left(r) > 0);
  const pick = owed.length ? owed.slice(0, MAX_DUES) : rows.filter((r) => r.due > today && left(r) > 0).slice(0, 1);
  return pick.map((r) => ({ due: r.due, amount: left(r), ...(r.charge ? { charge: r.charge, label: r.label ?? "Fee" } : {}) }));
}

export const total = (parts: { amount: number }[]) => Math.round(parts.reduce((n, p) => n + p.amount, 0) * 100) / 100;

// ---------- online payments ----------

export type OnlineMethod = "card" | "bank";

/** A payment that came in online (Stripe), as saved in orgs/{orgId}/payments. */
export type OnlinePayment = {
  id: string;
  orgId: string;
  accountId: string;
  personId?: string;
  houseId: string;
  amount: number;
  on: string;
  forDue: string;
  charge?: string;
  method: OnlineMethod;
  label: string;
  createdAt: string;
  online: { session: string; test?: true };
};

/** One payment record per due date an online payment covered. The ids repeat for the same session, so saving twice changes nothing. */
export function onlinePayments(input: {
  orgId: string; account: { id: string; personId?: string; houseId: string }; parts: Part[];
  session: string; method: OnlineMethod; now: string; test?: boolean;
}): OnlinePayment[] {
  const on = dayString(new Date(input.now));
  const label = input.test ? "Paid online (test: no money moved)" : input.method === "bank" ? "Paid online, bank" : "Paid online";
  return input.parts.map((p, i) => ({
    id: `pay-online-${input.session.replace(/[^A-Za-z0-9_-]/g, "").slice(-40)}-${i}`,
    orgId: input.orgId,
    accountId: input.account.id,
    ...(input.account.personId ? { personId: input.account.personId } : {}),
    houseId: input.account.houseId,
    amount: p.amount,
    on,
    forDue: p.due,
    ...(p.charge ? { charge: p.charge } : {}),
    method: input.method,
    label,
    createdAt: input.now,
    online: input.test ? { session: input.session, test: true } : { session: input.session },
  }));
}

/** The due dates and amounts a checkout covers, written into its metadata ("2026-12-01:900,2026-12-04:25:late-2026-12-01,..."). */
export function partsText(parts: Part[]) {
  return parts.map((p) => `${p.due}:${p.amount}${p.charge ? `:${p.charge}` : ""}`).join(",");
}
export function readParts(text: unknown): Part[] {
  if (typeof text !== "string" || !text) return [];
  const out: Part[] = [];
  for (const bit of text.split(",").slice(0, MAX_DUES)) {
    const [due, amt, charge] = bit.split(":");
    const amount = Number(amt);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || !Number.isFinite(amount) || !(amount > 0)) continue;
    if (charge !== undefined && !/^[A-Za-z0-9_-]{1,60}$/.test(charge)) continue;
    out.push(charge ? { due, amount, charge } : { due, amount });
  }
  return out;
}
