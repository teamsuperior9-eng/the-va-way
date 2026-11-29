// Cleaning for each running house (Chapter 6.3, "Keep it clean without cleaning it yourself"):
// a chore chart with rotating weekly tasks, the monthly cleaning supply fee, one house lead who
// keeps an eye on the shared spaces, and the whole house stripped once a month.
//
// Everything is saved on the house (house.cleaning). Pure functions with tests (cleaning.test.ts).
// The reminder messages are templates in the message library (starter-library.ts: chores-week,
// monthly-clean...), sent by the Weekly chores and Monthly cleaning automations or by hand.
//
// The cleaning fee is its own monthly charge, tracked here, not part of the rent plans: rent plans
// are weekly, every two weeks or monthly and the online rent payment reads them on the server, so a
// monthly fee folded into them would make a weekly plan's amount wrong and the online amount disagree.
//
// Only relative imports: the automations function on the server runs this too.

import type { AppState, House, ID, ISO, Person } from "./types";
import { addDays, dayString, daysBetween, monthEnd } from "../../functions/src/rent";
import { LP_FILES } from "./launch-pack-data";

export type Chore = { id: ID; t: string };
export type CleaningItem = { id: ID; t: string };
/** One month of the monthly cleaning list: what's ticked, when and by whom. */
export type CleaningMonth = { done: Record<ID, { at: ISO; by: string }> };

export type HouseCleaning = {
  /** The chore chart's tasks. Each week every task moves to the next member. */
  chores: Chore[];
  /** The Monday the rotation counts from (yyyy-mm-dd). */
  since: string;
  /** Chores checked off, by week (its Monday): chore id → when. */
  weeks?: Record<string, Record<ID, ISO>>;
  /** The house lead: one member who makes sure the shared spaces stay in order. */
  leadId?: ID;
  /** The house lead's small discount, dollars a month. */
  leadDiscount?: number;
  /** The monthly cleaning supply fee per member, in dollars. Unset or 0: no fee. */
  fee?: number;
  /** Fees paid, by month (yyyy-mm): member id → the day it was paid. */
  feePaid?: Record<string, Record<ID, string>>;
  /** The monthly cleaning list. */
  monthly: CleaningItem[];
  /** The day of the month the monthly list is due by (1-28). Unset: the last day of the month. */
  monthlyBy?: number;
  /** Each month's monthly list, by yyyy-mm. */
  months?: Record<string, CleaningMonth>;
};

// ---------- the starting lists ----------

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * The chore chart starts with the rotating weekly tasks from the Launch Pack's "2 Ways to Never
 * Have to Clean the Co-living" (file 25), word for word. The company edits them to fit the house.
 */
export const STARTER_CHORES: string[] = (() => {
  const text = LP_FILES.find((f) => f.id === "25")?.text ?? "";
  const m = /Assign rotating weekly tasks \(([^)]+)\)/.exec(text);
  return m ? m[1].split(",").map((x) => cap(x.trim())).filter(Boolean) : [];
})();

/** The weekly self-checklist's example from the same file, posted in the common area. */
export const SELF_CHECKLIST: string = (() => {
  const text = LP_FILES.find((f) => f.id === "25")?.text ?? "";
  const m = /\(e\.g\., “([^”]+)”\)/.exec(text);
  return m ? m[1] : "";
})();

/** The monthly strip, word for word from Chapter 6.3, "Strip the whole house once a month". */
export const STARTER_MONTHLY: string[] = [
  "Strip every bed. Wash all the white twin sheets and the white towels with a little OxiClean.",
  "Throw the fabric shower curtain in the washer.",
  "Change the clear shower liner when it gets dirty. It costs $3, so you replace it and keep the fabric curtain.",
];

/** The supply fee and the house lead, from Chapter 6.3's numbers. */
export const FEE_RANGE = "$10-$15 per member per month";

// ---------- weeks and the rotation ----------

/** The Monday of the week a day falls in (yyyy-mm-dd). */
export function weekOf(d: string): string {
  const wd = new Date(`${d.slice(0, 10)}T12:00:00`).getDay(); // Sunday = 0
  return addDays(d.slice(0, 10), -((wd + 6) % 7));
}

/** Everyone living in the house now, room by room, bed by bed. */
export function membersOf(s: AppState, h: House): Person[] {
  const ids = [...new Set(h.rooms.flatMap((r) => r.beds.map((b) => b.memberId)).filter((x): x is string => !!x))];
  return ids.map((id) => s.people.find((p) => p.id === id)).filter((p): p is Person => !!p);
}

export type ChoreRow = { chore: Chore; person?: Person; done?: ISO };

/**
 * The chore chart for the week a day falls in. Chore i goes to member (i + week) mod members, so
 * each week every task moves one member along. With more members than tasks, some have none that week.
 */
export function choreChart(s: AppState, h: House, d: string): { week: string; n: number; rows: ChoreRow[] } {
  const c = h.cleaning;
  const week = weekOf(d);
  if (!c?.chores.length) return { week, n: 0, rows: [] };
  const members = membersOf(s, h);
  const n = Math.floor(daysBetween(weekOf(c.since), week) / 7);
  const done = c.weeks?.[week] ?? {};
  const m = members.length;
  return {
    week,
    n,
    rows: c.chores.map((chore, i) => ({ chore, person: m ? members[(((i + n) % m) + m) % m] : undefined, done: done[chore.id] })),
  };
}

/** One member's chores in the week a day falls in. */
export function choresFor(s: AppState, h: House, personId: string, d: string): Chore[] {
  return choreChart(s, h, d).rows.filter((r) => r.person?.id === personId).map((r) => r.chore);
}

/** "Wipe counters, Take out trash", for a message. */
export function choreList(chores: Chore[]): string {
  return chores.map((c) => c.t).join(", ");
}

/** What {chores} says to a member with nothing on the chart this week. */
export const NO_CHORE = "a week off";

/** The house a member lives in now. */
export function houseOfMember(s: AppState, personId: string): House | undefined {
  return s.houses.find((h) => h.rooms.some((r) => r.beds.some((b) => b.memberId === personId)));
}

/** The house lead, while they still live in the house. */
export function houseLead(s: AppState, h: House): Person | undefined {
  const id = h.cleaning?.leadId;
  if (!id || !h.rooms.some((r) => r.beds.some((b) => b.memberId === id))) return undefined;
  return s.people.find((p) => p.id === id);
}

// ---------- the monthly list ----------

const pad = (n: number) => String(n).padStart(2, "0");

/** The day the monthly list is due by in a month. */
export function monthlyDue(h: House, ym: string): string {
  const by = h.cleaning?.monthlyBy;
  return by && by >= 1 && by <= 28 ? `${ym}-${pad(by)}` : monthEnd(ym);
}

/** Days ahead of the due date that it shows on Today and the reminder goes to members. */
export const MONTHLY_AHEAD = 3;

export type MonthlyState = "done" | "overdue" | "due" | "open";

export function monthlyState(h: House, ym: string, today: string): MonthlyState {
  const c = h.cleaning;
  if (!c?.monthly.length) return "open";
  const m = c.months?.[ym]?.done ?? {};
  if (c.monthly.every((x) => m[x.id])) return "done";
  const due = monthlyDue(h, ym);
  if (due < today) return "overdue";
  return addDays(due, -MONTHLY_AHEAD) <= today ? "due" : "open";
}

/** Past months, newest first: how much of the list was done, and when it was finished. */
export function monthlyHistory(h: House, today: string, count = 6): { ym: string; done: number; total: number; finished?: ISO }[] {
  const c = h.cleaning;
  if (!c?.monthly.length) return [];
  const start = c.since.slice(0, 7);
  const out: { ym: string; done: number; total: number; finished?: ISO }[] = [];
  let ym = today.slice(0, 7);
  for (let i = 0; i < count; i += 1) {
    const [y, m] = ym.split("-").map(Number);
    ym = `${m === 1 ? y - 1 : y}-${pad(m === 1 ? 12 : m - 1)}`;
    const saved = c.months?.[ym]?.done ?? {};
    if (ym < start && !Object.keys(saved).length) break;
    const ticks = c.monthly.map((x) => saved[x.id]?.at).filter((x): x is string => !!x);
    out.push({ ym, done: ticks.length, total: c.monthly.length, finished: ticks.length === c.monthly.length ? ticks.sort().pop() : undefined });
  }
  return out;
}

/** Running houses whose monthly list is due in the next few days or overdue (for Today). */
export function cleaningDue(s: AppState, today: string): { h: House; state: "due" | "overdue"; due: string }[] {
  const ym = today.slice(0, 7);
  const out: { h: House; state: "due" | "overdue"; due: string }[] = [];
  for (const h of s.houses) {
    if ((h.status !== "open" && h.status !== "full") || !h.cleaning?.monthly.length) continue;
    const st = monthlyState(h, ym, today);
    if (st === "due" || st === "overdue") out.push({ h, state: st, due: monthlyDue(h, ym) });
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

// ---------- the cleaning fee ----------

export type FeeRow = { house: House; fee: number; members: { p: Person; paidOn?: string; lead: boolean }[]; expected: number; collected: number; supplies: number };

/** Each house's cleaning supply fee for a month: who owes it, who paid, and what supplies cost. */
export function feeRows(s: AppState, ym: string): FeeRow[] {
  const out: FeeRow[] = [];
  for (const h of s.houses) {
    const fee = h.cleaning?.fee ?? 0;
    if (fee <= 0) continue;
    const paid = h.cleaning?.feePaid?.[ym] ?? {};
    const lead = houseLead(s, h)?.id;
    const members = membersOf(s, h).map((p) => ({ p, paidOn: paid[p.id], lead: p.id === lead }));
    const supplies = s.bills
      .filter((b) => b.houseId === h.id && b.kind === "supplies" && (b.repeat === "monthly" ? !b.from || b.from <= ym : b.month === ym))
      .reduce((a, b) => a + b.amount, 0);
    out.push({ house: h, fee, members, expected: fee * members.length, collected: fee * members.filter((m) => m.paidOn).length, supplies });
  }
  return out;
}

// ---------- changes ----------

const withCleaning = (s: AppState, houseId: string, f: (c: HouseCleaning, h: House) => HouseCleaning | undefined): AppState => ({
  ...s,
  houses: s.houses.map((h) => (h.id === houseId && h.cleaning ? { ...h, cleaning: f(h.cleaning, h) } : h)),
});

let n = 0;
const cid = (p: string) => `${p}-${Date.now().toString(36)}${(n += 1)}`;

/** Sets up cleaning for a house with the starting chore chart and monthly list. */
export function startCleaning(s: AppState, houseId: string, now: string): AppState {
  const today = dayString(new Date(now));
  const cleaning: HouseCleaning = {
    chores: STARTER_CHORES.map((t, i) => ({ id: `ch${i + 1}`, t })),
    since: weekOf(today),
    monthly: STARTER_MONTHLY.map((t, i) => ({ id: `mo${i + 1}`, t })),
  };
  return { ...s, houses: s.houses.map((h) => (h.id === houseId && !h.cleaning ? { ...h, cleaning } : h)) };
}

export function updateCleaning(s: AppState, houseId: string, patch: Partial<HouseCleaning>): AppState {
  return withCleaning(s, houseId, (c) => ({ ...c, ...patch }));
}

export function addChore(s: AppState, houseId: string, t: string): AppState {
  if (!t.trim()) return s;
  return withCleaning(s, houseId, (c) => ({ ...c, chores: [...c.chores, { id: cid("ch"), t: t.trim() }] }));
}
export function renameChore(s: AppState, houseId: string, id: string, t: string): AppState {
  return withCleaning(s, houseId, (c) => ({ ...c, chores: c.chores.map((x) => (x.id === id ? { ...x, t } : x)) }));
}
export function removeChore(s: AppState, houseId: string, id: string): AppState {
  return withCleaning(s, houseId, (c) => ({ ...c, chores: c.chores.filter((x) => x.id !== id) }));
}

export function addMonthlyItem(s: AppState, houseId: string, t: string): AppState {
  if (!t.trim()) return s;
  return withCleaning(s, houseId, (c) => ({ ...c, monthly: [...c.monthly, { id: cid("mo"), t: t.trim() }] }));
}
export function renameMonthlyItem(s: AppState, houseId: string, id: string, t: string): AppState {
  return withCleaning(s, houseId, (c) => ({ ...c, monthly: c.monthly.map((x) => (x.id === id ? { ...x, t } : x)) }));
}
export function removeMonthlyItem(s: AppState, houseId: string, id: string): AppState {
  return withCleaning(s, houseId, (c) => ({ ...c, monthly: c.monthly.filter((x) => x.id !== id) }));
}

/** Checks a chore off (or back on) for a week. */
export function tickChore(s: AppState, houseId: string, week: string, choreId: string, now: string): AppState {
  return withCleaning(s, houseId, (c) => {
    const w = { ...(c.weeks?.[week] ?? {}) };
    if (w[choreId]) delete w[choreId];
    else w[choreId] = now;
    return { ...c, weeks: { ...c.weeks, [week]: w } };
  });
}

/**
 * Ticks an item on a month's list (or unticks it). `by` is who did it: the house lead or the house
 * manager. Once every item is ticked, the month's "Whole house stripped" in the house's monthly
 * rhythm (book-checks.ts) is done too.
 */
export function tickMonthly(s: AppState, houseId: string, ym: string, itemId: string, by: string, now: string): AppState {
  const out = withCleaning(s, houseId, (c) => {
    const done = { ...(c.months?.[ym]?.done ?? {}) };
    if (done[itemId]) delete done[itemId];
    else done[itemId] = { at: now, by };
    return { ...c, months: { ...c.months, [ym]: { done } } };
  });
  return {
    ...out,
    houses: out.houses.map((h) => {
      if (h.id !== houseId || !h.cleaning) return h;
      const all = h.cleaning.monthly.length > 0 && h.cleaning.monthly.every((x) => h.cleaning!.months?.[ym]?.done[x.id]);
      const r = h.rhythm?.[ym] ?? {};
      const has = !!r.done?.strip;
      if (all === has) return h;
      const done = { ...(r.done ?? {}) };
      if (all) done.strip = now;
      else delete done.strip;
      return { ...h, rhythm: { ...h.rhythm, [ym]: { ...r, done } } };
    }),
  };
}

/** Records a member's cleaning fee as paid for a month, or clears it (day undefined). */
export function markFeePaid(s: AppState, houseId: string, ym: string, personId: string, d: string | undefined): AppState {
  return withCleaning(s, houseId, (c) => {
    const m = { ...(c.feePaid?.[ym] ?? {}) };
    if (d) m[personId] = d;
    else delete m[personId];
    return { ...c, feePaid: { ...c.feePaid, [ym]: m } };
  });
}

// ---------- automations ----------

const morning = (d: string) => new Date(`${d}T09:00:00`).toISOString();

type Ev = { key: string; at: string; subject: { personId: ID; houseId: ID }; label: string };

/** Weekly chores: each member with a chore this week, on the week's Monday morning. */
export function choreWeekEvents(s: AppState, today: string): Ev[] {
  const out: Ev[] = [];
  for (const h of s.houses) {
    if ((h.status !== "open" && h.status !== "full") || !h.cleaning?.chores.length) continue;
    const chart = choreChart(s, h, today);
    const people = new Map<string, Person>();
    for (const r of chart.rows) if (r.person) people.set(r.person.id, r.person);
    for (const p of people.values()) out.push({ key: `chores:${h.id}:${p.id}:${chart.week}`, at: morning(chart.week), subject: { personId: p.id, houseId: h.id }, label: `${p.name} · ${h.address}` });
  }
  return out;
}

/** Monthly cleaning: every member, a few days before this month's list is due, until it's done. */
export function monthlyCleanEvents(s: AppState, today: string): Ev[] {
  const out: Ev[] = [];
  const ym = today.slice(0, 7);
  for (const h of s.houses) {
    if ((h.status !== "open" && h.status !== "full") || !h.cleaning?.monthly.length || monthlyState(h, ym, today) === "done") continue;
    const due = monthlyDue(h, ym);
    if (due < today) continue;
    for (const p of membersOf(s, h)) out.push({ key: `monthlyclean:${h.id}:${p.id}:${ym}`, at: morning(addDays(due, -MONTHLY_AHEAD)), subject: { personId: p.id, houseId: h.id }, label: `${p.name} · ${h.address}` });
  }
  return out;
}

const longDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

/** Merge fields for the cleaning messages: {chores}, {house_lead}, {house_lead_phone}, {clean_day}, {cleaning_fee}. */
export function cleaningFields(s: AppState, sub: { personId?: ID; houseId?: ID }, now: string): Record<string, string> {
  const h = s.houses.find((x) => x.id === sub.houseId) ?? (sub.personId ? houseOfMember(s, sub.personId) : undefined);
  if (!h?.cleaning) return {};
  const today = dayString(new Date(now));
  const out: Record<string, string> = {};
  if (sub.personId && h.cleaning.chores.length) {
    const mine = choresFor(s, h, sub.personId, today);
    out.chores = mine.length ? choreList(mine) : NO_CHORE;
  }
  const lead = houseLead(s, h);
  if (lead) {
    out.house_lead = lead.name;
    if (lead.phone) out.house_lead_phone = lead.phone;
  }
  if (h.cleaning.monthly.length) out.clean_day = longDay(monthlyDue(h, today.slice(0, 7)));
  if (h.cleaning.fee) out.cleaning_fee = `$${h.cleaning.fee.toLocaleString("en-US")}`;
  return out;
}

// ---------- sample company ----------

/** 305 Elm St in the sample company: a chore chart since October, a $15 fee and Calvin as house lead. */
export function sampleCleaning(): HouseCleaning {
  const elm = ["p-elm-1a", "p-elm-1b", "p-elm-2a", "p-elm-2b", "p-elm-3a", "p-elm-4a"];
  const iso = (d: string) => new Date(`${d}T18:00:00`).toISOString();
  const monthly = STARTER_MONTHLY.map((t, i) => ({ id: `mo${i + 1}`, t }));
  return {
    chores: STARTER_CHORES.map((t, i) => ({ id: `ch${i + 1}`, t })),
    since: "2026-10-05",
    weeks: { "2026-11-16": { ch1: iso("2026-11-21"), ch2: iso("2026-11-21"), ch3: iso("2026-11-22") }, "2026-11-23": { ch1: iso("2026-11-25") } },
    leadId: "p-elm-2a",
    leadDiscount: 25,
    fee: 15,
    feePaid: {
      "2026-10": Object.fromEntries(elm.map((id) => [id, "2026-10-01"])),
      "2026-11": Object.fromEntries(elm.filter((id) => id !== "p-elm-1b" && id !== "p-elm-4a").map((id) => [id, "2026-11-02"])),
    },
    monthly,
    months: { "2026-10": { done: Object.fromEntries(monthly.map((x) => [x.id, { at: iso("2026-10-30"), by: "House lead" }])) } },
  };
}

// ---------- what members see (the member app) ----------

export type PortalCleaning = {
  week: string;
  /** This week's chart, first names only. */
  chart: { t: string; who?: string; mine: boolean; done: boolean }[];
  mine: string[];
  selfChecklist?: string;
  lead?: { name: string; phone?: string; you: boolean };
  fee?: number;
  monthly?: { due: string; items: { t: string; done: boolean }[] };
};

/** The cleaning part of a member's portal. Undefined if their house hasn't set up cleaning. */
export function portalCleaning(s: AppState, personId: string, today: string): PortalCleaning | undefined {
  const h = houseOfMember(s, personId);
  if (!h?.cleaning) return undefined;
  const chart = choreChart(s, h, today);
  const lead = houseLead(s, h);
  const ym = today.slice(0, 7);
  const done = h.cleaning.months?.[ym]?.done ?? {};
  const first = (p?: Person) => p?.name.replace(/^(Ms\.|Mr\.)\s*/, "").split(" ")[0];
  return {
    week: chart.week,
    chart: chart.rows.map((r) => ({ t: r.chore.t, who: first(r.person), mine: r.person?.id === personId, done: !!r.done })),
    mine: chart.rows.filter((r) => r.person?.id === personId).map((r) => r.chore.t),
    ...(SELF_CHECKLIST ? { selfChecklist: SELF_CHECKLIST } : {}),
    ...(lead ? { lead: { name: lead.name, ...(lead.phone ? { phone: lead.phone } : {}), you: lead.id === personId } } : {}),
    ...(h.cleaning.fee ? { fee: h.cleaning.fee } : {}),
    ...(h.cleaning.monthly.length ? { monthly: { due: monthlyDue(h, ym), items: h.cleaning.monthly.map((x) => ({ t: x.t, done: !!done[x.id] })) } } : {}),
  };
}
