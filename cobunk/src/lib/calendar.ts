// One calendar from everything that has a date: tasks, events, launch open days,
// move-ins, rent due dates and bills. Nothing is entered twice.

import type { AppState, CalKind } from "./types";
import { addDays, dayString } from "./ops";
import { billsFor, dueDates } from "./money";
import { openingTimelines, type MilestoneKey } from "./opening-timeline";
import { openNotice } from "./membership-end";

const ON_CALENDAR: MilestoneKey[] = ["lease_start", "deposits", "arrive", "grand_opening"];
const CAL_TITLE: Partial<Record<MilestoneKey, string>> = { lease_start: "Lease starts", deposits: "Deposits due", arrive: "Members arrive", grand_opening: "Grand opening" };

export type CalItem = { id: string; date: string; time?: string; title: string; kind: CalKind; href?: string; from: "task" | "event" | "launch" | "move-in" | "move-out" | "lease" | "rent" | "bill"; done?: boolean; owner?: string };

export const CAL_KIND: Record<CalKind, { label: string; tone: string }> = {
  money: { label: "Rent, bills & loans", tone: "y" },
  tour: { label: "Tours, meetings & offers", tone: "b" },
  move: { label: "Move-ins, move-outs & launches", tone: "g" },
  safe: { label: "Safety checks & deadlines", tone: "r" },
  care: { label: "Cleaning, repairs & chores", tone: "" },
};

/** Best guess for tasks made before they carried a calendar kind. */
function guessKind(title: string): CalKind {
  const t = title.toLowerCase();
  if (/(rent|bill|deposit|payout|loan|pay)/.test(t)) return "money";
  if (/(tour|offer|landlord|lease|meet|call )/.test(t)) return "tour";
  if (/(move|launch|furnish|open|utilities|poster|listing)/.test(t)) return "move";
  if (/(safety|alarm|insurance|extinguisher|inspect|renew)/.test(t)) return "safe";
  return "care";
}

export function calendarItems(s: AppState, from: string, to: string): CalItem[] {
  const out: CalItem[] = [];
  const inRange = (d?: string) => !!d && d >= from && d <= to;

  for (const t of s.tasks) {
    if (!inRange(t.due)) continue;
    const href = t.dealId ? `/deals/${t.dealId}` : t.launchId ? `/launch/${t.launchId}` : t.placementId && t.personId ? `/members/${t.personId}` : t.houseId ? `/houses/${t.houseId}` : undefined;
    out.push({ id: t.id, date: t.due!, title: t.title, kind: t.cal ?? guessKind(t.title), href, from: "task", done: t.done, owner: t.owner });
  }
  for (const e of s.events) {
    if (!inRange(e.date)) continue;
    out.push({ id: e.id, date: e.date, time: e.time, title: e.title, kind: e.kind, href: e.houseId ? `/houses/${e.houseId}` : undefined, from: "event" });
  }
  // Each house's opening timeline: lease start, deposits due, arrival day and grand opening.
  // The first landlord rent is a bill below, and each member's move-in has its own line.
  for (const t of openingTimelines(s, dayString(new Date()))) {
    for (const m of t.items) {
      if (!ON_CALENDAR.includes(m.key) || !inRange(m.date)) continue;
      out.push({ id: `${m.key}-${t.house.id}`, date: m.date!, title: `${CAL_TITLE[m.key]} · ${t.house.address}`, kind: m.key === "deposits" ? "money" : "move", href: `/houses/${t.house.id}`, from: "launch", done: m.done });
    }
  }
  for (const p of s.placements) {
    if (p.status !== "active" || p.decision !== "approved" || !inRange(p.fields.moveIn)) continue;
    const who = s.people.find((x) => x.id === p.personId);
    out.push({ id: `mi-${p.id}`, date: p.fields.moveIn, time: p.fields.moveInTime, title: `Move-in · ${who?.name ?? "member"}`, kind: "move", href: `/members/${p.personId}`, from: "move-in" });
  }
  // Move-outs from each open notice, and the end of each house's lease with the landlord.
  for (const person of s.people) {
    const n = openNotice(person);
    if (n && inRange(n.moveOutOn)) out.push({ id: `mo-${n.id}`, date: n.moveOutOn, title: `Move-out · ${person.name}`, kind: "move", href: `/members/${person.id}`, from: "move-out" });
  }
  for (const h of s.houses) {
    if (h.lease?.end && inRange(h.lease.end)) out.push({ id: `le-${h.id}`, date: h.lease.end, title: `Lease ends · ${h.address}`, kind: "safe", href: `/houses/${h.id}`, from: "lease" });
  }
  // Rent from each member's schedule (weekly, every two weeks or monthly), one line per day.
  const rent = new Map<string, { n: number; total: number }>();
  for (const a of s.accounts) {
    const dates = dueDates(a, from, to);
    if (a.first && inRange(a.first.due) && !dates.includes(a.first.due)) dates.push(a.first.due);
    for (const d of dates) {
      const cur = rent.get(d) ?? { n: 0, total: 0 };
      rent.set(d, { n: cur.n + 1, total: cur.total + (a.first?.due === d ? a.first.amount : a.amount) });
    }
  }
  for (const [d, r] of rent) out.push({ id: `rent-${d}`, date: d, title: `Rent due · ${r.n} ${r.n === 1 ? "member" : "members"} · $${Math.round(r.total).toLocaleString()}`, kind: "money", href: "/money", from: "rent" });
  // Bills you pay: landlord rent, loan payments, utilities.
  for (let ym = from.slice(0, 7); ym <= to.slice(0, 7); ym = addDays(ym + "-28", 7).slice(0, 7)) {
    for (const b of billsFor(s, ym)) {
      if (inRange(b.due)) out.push({ id: `bill-${b.bill.id}-${ym}`, date: b.due, title: `Pay ${b.bill.payee} · $${Math.round(b.bill.amount).toLocaleString()}${b.house ? ` · ${b.house.address}` : ""}`, kind: "money", href: "/money", from: "bill", done: !!b.paidOn });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "99").localeCompare(b.time ?? "99"));
}

/** The weeks shown for a month grid (Sunday first), as yyyy-mm-dd strings. */
export function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1, 12);
  const start = new Date(first);
  start.setDate(1 - first.getDay());
  const days: string[] = [];
  const pad = (n: number) => String(n).padStart(2, "0");
  for (let i = 0; i < 42; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    days.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
    if (i === 34 && d.getMonth() !== month) break;
  }
  return days;
}
