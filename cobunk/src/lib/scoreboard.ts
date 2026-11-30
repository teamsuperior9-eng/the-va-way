// The Leads scoreboard: today's owners reached (toward your daily goal), the streak, and a 30-day funnel by city. Pure functions
// with tests (scoreboard.test.ts). Days are your own local day, like outreachToday in leads.ts.
//
//   contacted   a lead whose first outreach (outreachToday's rules: a call, text, email, listing
//               message or Facebook message logged on it) was in the last 30 days, today included
//   replied     the owner answered after that: a message came in from them, their nudges closed
//               because they replied, or the lead moved to Interested, Not interested, Call back
//               or In a deal
//   saw it      you toured the house with the owner: a deal on the house with its Tour step done,
//               or any of the tour checklist ticked
//   signed      the deal is signed (or the house has its company lease)
// Each stage counts the leads that got at least that far, so the numbers only go down.

import type { AppState, Deal, LeadStatus } from "./types";
import { OUTREACH_KINDS, SENT_NOTE, dailyGoalOf } from "./leads";
import { DEAL_STEPS } from "./deal-steps";
import { addDays, dayString } from "./ops";

export const FUNNEL_DAYS = 30;
const TOUR_STEP = DEAL_STEPS.findIndex((d) => d.key === "tour");
const REPLIED: LeadStatus[] = ["interested", "not_interested", "call_back", "deal"];

const dayOf = (at: string) => dayString(new Date(at));

/** Who was reached out to on each day: day -> lead ids (a Facebook post messaged before it was a lead counts by itself). */
export function outreachByDay(s: AppState): Map<string, Set<string>> {
  const byPerson = new Map<string, string>();
  const byHouse = new Map<string, string>();
  for (const l of s.leads) {
    if (!byPerson.has(l.personId)) byPerson.set(l.personId, l.id);
    byHouse.set(l.houseId, l.id);
  }
  const out = new Map<string, Set<string>>();
  const add = (at: string, id: string) => {
    const d = dayOf(at);
    if (!out.has(d)) out.set(d, new Set());
    out.get(d)!.add(id);
  };
  for (const a of s.activities) {
    if (!a.at) continue;
    if (!OUTREACH_KINDS.has(a.kind as string) && !(a.kind === "note" && SENT_NOTE.test(a.text))) continue;
    const id = (a.personId && byPerson.get(a.personId)) || (a.houseId && byHouse.get(a.houseId));
    if (id) add(a.at, id);
    else if (!a.personId && !a.houseId && /^Messaged .+ on Facebook/.test(a.text)) add(a.at, `post:${a.id}`);
  }
  for (const m of s.messages) {
    if (m.dir !== "out" || !m.at) continue;
    const id = byPerson.get(m.personId) || (m.houseId && byHouse.get(m.houseId));
    if (id) add(m.at, id);
  }
  return out;
}

/**
 * Days in a row hitting your daily goal (with no limit: reaching at least one owner). Today counts once
 * you hit it; until then the streak is the run up to yesterday, still alive. bestDay: the most owners
 * reached in one day before today.
 */
export function outreachStreak(s: AppState, now: string, goal = dailyGoalOf(s)): { days: number; today: number; hitToday: boolean; best: number; bestDay: number } {
  const by = outreachByDay(s);
  const today = dayOf(now);
  const n = (d: string) => by.get(d)?.size ?? 0;
  goal = Math.max(1, goal);
  const hitToday = n(today) >= goal;
  let d = hitToday ? today : addDays(today, -1);
  let days = 0;
  while (n(d) >= goal && days < 3660) {
    days += 1;
    d = addDays(d, -1);
  }
  // The longest run on record, for "best".
  let best = 0;
  let run = 0;
  let prev = "";
  for (const day of [...by.keys()].filter((k) => n(k) >= goal && k <= today).sort()) {
    run = prev && addDays(prev, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }
  const bestDay = Math.max(0, ...[...by.keys()].filter((k) => k < today).map(n));
  return { days, today: n(today), hitToday, best, bestDay };
}

export type FunnelRow = { area: string; contacted: number; replied: number; saw: number; signed: number };

const toured = (d?: Deal) => !!d && (d.status === "signed" || d.completed.includes(TOUR_STEP) || d.step > TOUR_STEP || Object.values(d.tour ?? {}).some(Boolean));

/** Owners contacted in the last 30 days, and how far each got, by city. Biggest city first; the total last. */
export function outreachFunnel(s: AppState, now: string, days = FUNNEL_DAYS): { rows: FunnelRow[]; total: FunnelRow; from: string } {
  const today = dayOf(now);
  const from = addDays(today, -(days - 1));
  // Each lead's first outreach day.
  const firstDay = new Map<string, string>();
  for (const [d, ids] of outreachByDay(s)) {
    for (const id of ids) if (!id.startsWith("post:") && (!firstDay.has(id) || d < firstDay.get(id)!)) firstDay.set(id, d);
  }
  const areas = new Map<string, FunnelRow>();
  for (const l of s.leads) {
    const d = firstDay.get(l.id);
    if (!d || d < from || d > today) continue;
    const house = s.houses.find((h) => h.id === l.houseId);
    const deal = s.deals.filter((x) => x.houseId === l.houseId && x.status !== "lost").sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
      ?? s.deals.find((x) => x.houseId === l.houseId && x.status === "signed");
    const signed = deal?.status === "signed" || !!house?.lease;
    const saw = signed || toured(deal);
    const replied = saw || REPLIED.includes(l.status)
      || s.messages.some((m) => m.dir === "in" && m.personId === l.personId && dayOf(m.at) >= d)
      || s.tasks.some((t) => t.followUp?.leadId === l.id && (t.followUp.closed === "replied" || t.followUp.closed === "answered"));
    const area = house?.city?.trim() || "No city";
    const row = areas.get(area) ?? { area, contacted: 0, replied: 0, saw: 0, signed: 0 };
    row.contacted += 1;
    if (replied) row.replied += 1;
    if (saw) row.saw += 1;
    if (signed) row.signed += 1;
    areas.set(area, row);
  }
  const rows = [...areas.values()].sort((a, b) => b.contacted - a.contacted || a.area.localeCompare(b.area));
  const total = rows.reduce((t, r) => ({ area: "All", contacted: t.contacted + r.contacted, replied: t.replied + r.replied, saw: t.saw + r.saw, signed: t.signed + r.signed }), { area: "All", contacted: 0, replied: 0, saw: 0, signed: 0 });
  return { rows, total, from };
}
