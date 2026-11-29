// Opening timeline: one house from lease signing to its first full month (Chapter 5.1, the
// "15th-to-20th" plan). Pure functions with tests (opening-timeline.test.ts).
//
//   Before the lease starts   tell the caseworkers the house is almost ready
//   Lease start (the 15th)    you get the house, every member's deposit is due, the landlord is paid
//   Five days later (the 20th) members move in and start paying
//   Grand opening             the launch's open date: the caseworker open house
//   The 1st after that        everyone pays a full month
//
// Every date comes from a record that already has it (the lease, the launch, each placement). The
// dates you plan here are saved on the launch (fields depositsDue and arriveOn), so nothing is entered
// twice. Each milestone is on the calendar (calendar.ts).

import type { AppState, House, Launch, Placement } from "./types";
import { addDays } from "./ops";

/** Members arrive this many days after the lease starts, in the book's plan. */
export const ARRIVE_AFTER = 5;

export type MilestoneKey = "told" | "lease_start" | "deposits" | "landlord" | "arrive" | "grand_opening" | "full_month";
/** Launch fields a milestone's date is saved in, when you change it from the book's plan. */
export type PlannedField = "depositsDue" | "arriveOn" | "openDate";
/** Launch checks you tick by hand on the timeline. */
export const TIMELINE_CHECK: Partial<Record<MilestoneKey, string>> = { told: "tl_told", landlord: "bk_landlordPaid", grand_opening: "bk_grandOpening" };

export type Milestone = {
  key: MilestoneKey;
  label: string;
  /** yyyy-mm-dd. Missing when the record it comes from has no date yet. */
  date?: string;
  /** "by" for things to do before the date. */
  by?: boolean;
  done: boolean;
  /** What's behind it: "2 of 3 deposits paid", who moves in when. */
  detail?: string;
  /** The launch field you can change it in. */
  field?: PlannedField;
  /** Tick it on the timeline (a launch check). */
  check?: string;
  href?: string;
  ch: string;
};

export type OpeningTimeline = { house: House; launch?: Launch; start?: string; items: Milestone[] };

const isDay = (d?: string): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
const firstOfNextMonth = (d: string) => {
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7));
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
};
const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** The day the company lease (or purchase) starts: the house's lease, else the deal's. */
export function leaseStartOf(s: AppState, h: House): string | undefined {
  if (isDay(h.lease?.start)) return h.lease.start;
  const d = s.deals.find((x) => x.id === h.dealId) ?? s.deals.find((x) => x.houseId === h.id && x.status !== "lost");
  const day = d ? (d.mode === "buy" ? d.fields.closingDate : d.fields.leaseStart) || d.offer.startDate : undefined;
  return isDay(day) ? day : undefined;
}

/** Applicants going into this house: approved and not moved in yet, or moved in. */
export function incoming(s: AppState, houseId: string): Placement[] {
  return s.placements.filter((p) => p.houseId === houseId && ((p.status === "active" && p.decision === "approved") || p.status === "moved_in"));
}

/** A house's opening timeline, or null when it has no lease start and no launch yet. */
export function openingTimeline(s: AppState, h: House, today: string): OpeningTimeline | null {
  const launch = s.launches.find((l) => l.id === h.launchId) ?? s.launches.find((l) => l.houseId === h.id);
  const start = leaseStartOf(s, h);
  if (!start && !launch) return null;
  const f = launch?.fields ?? {};
  const checks = launch?.checks ?? {};
  const opened = launch?.status === "open";
  const people = incoming(s, h.id);
  const name = (p: Placement) => s.people.find((x) => x.id === p.personId)?.name.split(" ")[0] ?? "Member";

  const depositsDue = isDay(f.depositsDue) ? f.depositsDue : start;
  const paid = people.filter((p) => p.checks.deposit).length;
  const arrive = isDay(f.arriveOn) ? f.arriveOn : start ? addDays(start, ARRIVE_AFTER) : undefined;
  const moves = people.filter((p) => isDay(p.fields.moveIn)).sort((a, b) => a.fields.moveIn.localeCompare(b.fields.moveIn));
  const movedIn = people.filter((p) => p.status === "moved_in").length;
  const open = isDay(f.openDate) ? f.openDate : undefined;
  const rentBill = s.bills.find((b) => b.houseId === h.id && b.kind === "rent");
  const firstRentPaid = !!(start && rentBill?.paid[start.slice(0, 7)]);
  const lastArrival = [arrive, ...moves.map((p) => p.fields.moveIn)].filter(isDay).sort().pop();
  const launchHref = launch ? `/launch/${launch.id}` : undefined;

  const items: Milestone[] = [
    {
      key: "told", label: "Tell the caseworkers the house is almost ready, when members arrive, and that deposits are due on lease start",
      date: start ? addDays(start, -1) : undefined, by: true, done: !!checks[TIMELINE_CHECK.told!] || (!!start && start <= today && opened), check: launch ? TIMELINE_CHECK.told : undefined, href: launchHref, ch: "5.1",
    },
    { key: "lease_start", label: "Lease starts: you get the house", date: start, done: !!start && start <= today, href: h.dealId ? `/deals/${h.dealId}` : undefined, ch: "5.1" },
    {
      key: "deposits", label: "Every member's deposit is due", date: depositsDue, done: people.length > 0 && paid === people.length, field: launch ? "depositsDue" : undefined,
      detail: people.length ? `${paid} of ${people.length} ${people.length === 1 ? "deposit" : "deposits"} paid` : "No approved applicants yet", ch: "5.1",
    },
    {
      key: "landlord", label: "Pay the landlord the first rent, from the deposits or your own money", date: start, by: true, done: !!checks.bk_landlordPaid || firstRentPaid,
      check: launch ? TIMELINE_CHECK.landlord : undefined, detail: rentBill ? `${rentBill.payee} · $${Math.round(rentBill.amount).toLocaleString("en-US")}` : undefined, href: "/money", ch: "5.1",
    },
    {
      key: "arrive", label: "Members move in and start paying", date: arrive, done: !!arrive && arrive <= today && (movedIn > 0 || !people.length), field: launch ? "arriveOn" : undefined,
      detail: moves.length ? moves.map((p) => `${name(p)} ${short(p.fields.moveIn)}`).join(" · ") : `Plan on ${ARRIVE_AFTER} days after the lease starts: 3 to 4 days to set up`, ch: "5.1",
    },
    {
      key: "grand_opening", label: "Grand opening for caseworkers", date: open, done: !!checks.bk_grandOpening || (opened && !!open && open <= today),
      field: launch ? "openDate" : undefined, check: launch ? TIMELINE_CHECK.grand_opening : undefined, href: launchHref, ch: "5.6",
    },
    { key: "full_month", label: "Everyone pays a full month", date: lastArrival ? firstOfNextMonth(lastArrival) : undefined, done: !!lastArrival && firstOfNextMonth(lastArrival) <= today, href: "/money", ch: "5.1" },
  ];
  return { house: h, launch, start, items };
}

/** Milestones that are behind: their date has passed and they aren't done. */
export const behind = (t: OpeningTimeline, today: string) => t.items.filter((m) => !m.done && !!m.date && m.date < today);

/** Houses with a timeline worth showing on the calendar: still opening, or opened in the last 60 days. */
export function openingTimelines(s: AppState, today: string): OpeningTimeline[] {
  const out: OpeningTimeline[] = [];
  for (const h of s.houses) {
    const t = openingTimeline(s, h, today);
    if (!t) continue;
    const last = t.items.map((m) => m.date).filter(isDay).sort().pop();
    if (t.launch?.status === "active" || (last && last >= addDays(today, -60))) out.push(t);
  }
  return out;
}

/** Saves a planned date (or clears it, back to the book's plan) on the house's launch. */
export function setPlannedDate(s: AppState, launchId: string, field: PlannedField, day: string, now: string): AppState {
  return {
    ...s,
    launches: s.launches.map((l) => {
      if (l.id !== launchId) return l;
      const fields = { ...l.fields };
      if (isDay(day)) fields[field] = day;
      else if (field !== "openDate") delete fields[field];
      return { ...l, fields, savedAt: now };
    }),
  };
}

/** Ticks or unticks a timeline check on the launch. */
export function setTimelineCheck(s: AppState, launchId: string, key: string, on: boolean, now: string): AppState {
  return { ...s, launches: s.launches.map((l) => (l.id === launchId ? { ...l, checks: { ...l.checks, [key]: on }, savedAt: now } : l)) };
}
