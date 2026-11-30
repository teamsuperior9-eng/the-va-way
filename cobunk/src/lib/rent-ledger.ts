// Money › Import rent ledger: a Rent Ledger workbook (a Dashboard tab plus one tab per tenant)
// into CoBunk. Each tenant tab becomes a member, a monthly rent plan, the payments it logged,
// the security deposit and the one-time admin fee. Pure functions with tests.

import type { AppState, House, Payment, PayMethod, Person, RentCharge } from "./types";
import { activity, dayString, uid, updateHouse } from "./ops";
import { addAccount, holdDeposit, syncLate } from "./ops-run";
import { dueDates } from "./money";
import { matchHouse, parseAmount, parseDate } from "./padsplit";
import { cellRef, serialDate, type Cell, type Sheet } from "./xlsx";

export type LedgerPayment = { on: string; amount: number; note?: string };
/** One tenant tab, as the ledger says it. */
export type LedgerTenant = {
  sheet: string;
  name: string;
  address: string;
  rent: number;
  start?: string;
  deposit: number;
  fee?: { label: string; amount: number };
  payments: LedgerPayment[];
};

const clean = (v: Cell | undefined) => (v === undefined ? "" : String(v).replace(/\s+/g, " ").trim());
const label = (v: Cell | undefined) => clean(v).toLowerCase().replace(/[:*]+$/, "").trim();

const LABELS = {
  name: /^(tenant|member|resident|veteran)? ?name$/,
  address: /^(property|unit|house)? ?address$/,
  rent: /^(monthly )?(rent|dues|membership dues)( amount)?$/,
  start: /^((lease|membership|move-?in) )?start( date)?$|^move-?in( date)?$/,
  deposit: /^(security )?deposit$/,
  fee: /^(non-?refundable )?(admin|adm|administrative|move-?in|application)\.? fee$/,
};

function asDate(v: Cell | undefined): string | null {
  if (typeof v === "number") return serialDate(v);
  return v ? parseDate(String(v)) : null;
}
function asAmount(v: Cell | undefined): number {
  if (typeof v === "number") return v;
  const n = v ? parseAmount(String(v)) : NaN;
  return Number.isFinite(n) ? n : 0;
}
const feeName = (l: string) => (/move/.test(l) ? "Move-in fee" : /application/.test(l) ? "Application fee" : "Admin fee");

/**
 * The tenants in a workbook: every tab with a "Tenant Name" filled in. The instructions and
 * dashboard tabs are skipped. Payments are the rows under the "Payment Date" heading.
 */
export function readLedger(sheets: Sheet[]): LedgerTenant[] {
  const out: LedgerTenant[] = [];
  for (const sh of sheets) {
    if (/instruction|dashboard|summary/i.test(sh.name)) continue;
    const grid = new Map<number, Map<number, Cell>>();
    for (const [ref, v] of Object.entries(sh.cells)) {
      const { col, row } = cellRef(ref);
      if (!grid.has(row)) grid.set(row, new Map());
      grid.get(row)!.set(col, v);
    }
    /** The value right of the first label that matches. */
    const find = (re: RegExp): { value?: Cell; label: string } => {
      for (const row of [...grid.keys()].sort((a, b) => a - b)) {
        const cols = grid.get(row)!;
        for (const [col, v] of cols) if (typeof v === "string" && re.test(label(v))) return { value: cols.get(col + 1), label: label(v) };
      }
      return { label: "" };
    };
    const name = clean(find(LABELS.name).value);
    if (!name || typeof find(LABELS.name).value === "number") continue;
    const fee = find(LABELS.fee);
    const t: LedgerTenant = {
      sheet: sh.name,
      name,
      address: clean(find(LABELS.address).value),
      rent: asAmount(find(LABELS.rent).value),
      start: asDate(find(LABELS.start).value) ?? undefined,
      deposit: asAmount(find(LABELS.deposit).value),
      fee: asAmount(fee.value) > 0 ? { label: feeName(fee.label), amount: asAmount(fee.value) } : undefined,
      payments: [],
    };
    // The payment log: the row headed "Payment Date", then every row under it with a date and an amount.
    for (const head of [...grid.keys()].sort((a, b) => a - b)) {
      const cols = grid.get(head)!;
      const dateCol = [...cols].find(([, v]) => typeof v === "string" && /^(payment )?date( paid| received)?$/.test(label(v)))?.[0];
      if (dateCol === undefined) continue;
      const amountCol = [...cols].find(([, v]) => typeof v === "string" && /amount/.test(label(v)))?.[0] ?? dateCol + 1;
      const noteCol = [...cols].find(([, v]) => typeof v === "string" && /^notes?$|memo/.test(label(v)))?.[0];
      for (const row of [...grid.keys()].filter((r) => r > head).sort((a, b) => a - b)) {
        const r = grid.get(row)!;
        const on = asDate(r.get(dateCol));
        const amount = asAmount(r.get(amountCol));
        if (!on || !(amount > 0)) continue;
        const note = noteCol !== undefined ? clean(r.get(noteCol)) : "";
        t.payments.push({ on, amount: Math.round(amount * 100) / 100, ...(note ? { note: note.slice(0, 80) } : {}) });
      }
      break;
    }
    out.push(t);
  }
  return out;
}

/** How a payment came in, from its note: "Ck short" was a check. */
export function methodFrom(note = ""): PayMethod {
  const n = note.toLowerCase();
  if (/\bck\b|check|cheque/.test(n)) return "check";
  if (/cash ?app/.test(n)) return "cashapp";
  if (/zelle/.test(n)) return "zelle";
  if (/venmo/.test(n)) return "venmo";
  if (/paypal/.test(n)) return "paypal";
  if (/money ?order/.test(n)) return "money_order";
  if (/square/.test(n)) return "square";
  if (/cash/.test(n)) return "cash";
  if (/card|visa|mastercard|amex/.test(n)) return "card";
  return "other";
}

// ---------- the plan: what importing would do ----------

export type LedgerChoice = { houseId?: string; bedId?: string; skip?: boolean };
export type LedgerRow = {
  tenant: LedgerTenant;
  personId?: string;
  houseId?: string;
  bedId?: string;
  startOn?: string;
  dueDay?: number;
  payments: LedgerPayment[];
  /** Why it won't be imported, if it won't. */
  skip?: string;
  /** Things to know that don't stop it. */
  notes: string[];
};

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");

export function planLedger(s: AppState, tenants: LedgerTenant[], choices: Record<string, LedgerChoice>, today: string): LedgerRow[] {
  const houses = s.houses.filter((h) => h.status !== "lead");
  return tenants.map((t) => {
    const c = choices[t.sheet] ?? {};
    const notes: string[] = [];
    const person = s.people.find((p) => norm(p.name) === norm(t.name));
    const later = t.payments.filter((p) => p.on > today);
    if (later.length) notes.push(`${later.length} payment${later.length === 1 ? " is" : "s are"} dated after today, so ${later.length === 1 ? "it's" : "they're"} left out. Fix the date in the ledger to bring ${later.length === 1 ? "it" : "them"} in.`);
    const payments = t.payments.filter((p) => p.on <= today).sort((a, b) => a.on.localeCompare(b.on));
    const startOn = t.start ?? payments[0]?.on;
    if (!t.start && startOn) notes.push(`No start date, so rent starts with the first payment, ${new Date(`${startOn}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.`);
    const houseId = c.houseId ?? matchHouse(houses, t.address)?.id;
    const house = houses.find((h) => h.id === houseId);
    const bedId = c.bedId ?? house?.rooms.flatMap((r) => r.beds).find((b) => person && b.memberId === person.id)?.id;
    const row: LedgerRow = { tenant: t, personId: person?.id, houseId, bedId, startOn, dueDay: startOn ? Math.min(28, Number(startOn.slice(8))) : undefined, payments, notes };
    if (c.skip) row.skip = "You chose to leave this one out.";
    else if (!(t.rent > 0)) row.skip = "No monthly rent on this tab.";
    else if (!startOn) row.skip = "No start date and no payments, so CoBunk can't tell when rent began.";
    else if (person && s.accounts.some((a) => a.personId === person.id)) row.skip = `${person.name} already has rent set up in CoBunk.`;
    else if (!house) row.skip = t.address ? `No house in CoBunk matches "${t.address}". Pick one.` : "Pick the house.";
    return row;
  });
}

/**
 * Splits payments over what was owed: each payment pays its own month's rent first, and anything
 * over that pays the oldest amount still owed (an earlier short month, the admin fee), then the
 * next rent. So a short month stays short, and a catch-up payment fills it.
 */
export function allocate(owed: { due: string; amount: number; charge?: string }[], payments: LedgerPayment[]): { payment: number; due: string; amount: number; charge?: string }[] {
  const left = owed.map((o) => o.amount);
  const out: { payment: number; due: string; amount: number; charge?: string }[] = [];
  const take = (i: number, n: number, k: number) => {
    const x = Math.round(Math.min(left[i], n) * 100) / 100;
    if (x <= 0) return 0;
    left[i] = Math.round((left[i] - x) * 100) / 100;
    out.push({ payment: k, due: owed[i].due, amount: x, ...(owed[i].charge ? { charge: owed[i].charge } : {}) });
    return x;
  };
  payments.forEach((p, k) => {
    let rest = p.amount;
    // Its own month: the last rent due on or before the day it came in.
    const own = owed.map((o, i) => ({ o, i })).filter(({ o }) => !o.charge && o.due <= p.on).at(-1);
    if (own) rest -= take(own.i, rest, k);
    for (let i = 0; i < owed.length && rest > 0.004; i++) rest -= take(i, rest, k);
    if (rest > 0.004) out.push({ payment: k, due: owed.filter((o) => !o.charge).at(-1)?.due ?? p.on, amount: Math.round(rest * 100) / 100 });
  });
  return out;
}

/** Saves the rows that aren't skipped. Returns how many members and payments came in. */
export function importLedger(s: AppState, rows: LedgerRow[], now: string): { state: AppState; members: number; payments: number } {
  let state = s;
  let members = 0;
  let count = 0;
  const today = dayString(new Date(now));
  for (const r of rows) {
    if (r.skip || !r.houseId || !r.startOn || !r.dueDay) continue;
    const t = r.tenant;
    let personId = r.personId;
    if (!personId) {
      const p: Person = { id: uid("p"), orgId: state.org.id, name: t.name.slice(0, 80), textOk: false, roles: ["member"], createdAt: now };
      state = { ...state, people: [...state.people, p] };
      personId = p.id;
    } else {
      state = { ...state, people: state.people.map((p) => (p.id === personId && !p.roles.includes("member") ? { ...p, roles: [...p.roles, "member"] } : p)) };
    }
    const charges: RentCharge[] = t.fee ? [{ id: "movein-1", kind: "fee", label: t.fee.label, amount: t.fee.amount, due: r.startOn, addedAt: now }] : [];
    const res = addAccount(state, { personId, houseId: r.houseId, ...(r.bedId ? { bedId: r.bedId } : {}), plan: "monthly", amount: t.rent, dueDay: r.dueDay, startOn: r.startOn, payer: "member", autopay: false, ...(charges.length ? { charges } : {}) }, now);
    state = res.state;
    const acct = state.accounts.find((a) => a.id === res.accountId)!;
    // What was owed: every rent due from the start through today (and a year on, for payments made early), and the fee.
    const until = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
    const owed: { due: string; amount: number; charge?: string }[] = [
      ...dueDates(acct, r.startOn, until).map((due) => ({ due, amount: t.rent })),
      ...charges.map((c) => ({ due: c.due, amount: c.amount, charge: c.id })),
    ];
    owed.sort((a, b) => a.due.localeCompare(b.due) || Number(!!a.charge) - Number(!!b.charge));
    const parts = allocate(owed, r.payments);
    const added: Payment[] = parts.map((x, i) => {
      const p = r.payments[x.payment];
      return { id: `pay-ledger-${res.accountId}-${i}`, orgId: state.org.id, accountId: res.accountId, personId, houseId: r.houseId!, amount: x.amount, on: p.on, forDue: x.due, ...(x.charge ? { charge: x.charge } : {}), method: methodFrom(p.note), label: p.note ? `From the rent ledger: ${p.note}` : "From the rent ledger", createdAt: now };
    });
    state = { ...state, payments: [...state.payments, ...added] };
    count += r.payments.length;
    if (t.deposit > 0 && !state.deposits.some((d) => d.personId === personId && d.status === "held")) {
      state = holdDeposit(state, { personId, houseId: r.houseId, amount: t.deposit, heldOn: r.startOn }, now);
    }
    // The bed they're in, if it's free.
    const house: House | undefined = state.houses.find((h) => h.id === r.houseId);
    const bed = house?.rooms.flatMap((x) => x.beds).find((b) => b.id === r.bedId);
    if (house && bed && (!bed.memberId || bed.memberId === personId)) {
      state = updateHouse(state, house.id, { rooms: house.rooms.map((room) => ({ ...room, beds: room.beds.map((b) => (b.id === bed.id ? { ...b, memberId: personId, status: "filled" as const } : b)) })) });
    }
    state = syncLate(state, res.accountId, now);
    members += 1;
  }
  if (members) state = activity(state, { at: now, kind: "note", text: `Imported ${members} ${members === 1 ? "member" : "members"} and ${count} ${count === 1 ? "payment" : "payments"} from the rent ledger.` });
  return { state, members, payments: count };
}
