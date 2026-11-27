// One calendar from everything that has a date: tasks, events, launch open days,
// move-ins and rent due dates. Nothing is entered twice.

import type { AppState, CalKind } from "./types";
import { addDays } from "./ops";

export type CalItem = { id: string; date: string; time?: string; title: string; kind: CalKind; href?: string; from: "task" | "event" | "launch" | "move-in" | "rent"; done?: boolean; owner?: string };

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
    const href = t.dealId ? `/deals/${t.dealId}` : t.launchId ? `/launch/${t.launchId}` : t.placementId ? `/placements/${t.placementId}` : t.houseId ? `/houses/${t.houseId}` : undefined;
    out.push({ id: t.id, date: t.due!, title: t.title, kind: t.cal ?? guessKind(t.title), href, from: "task", done: t.done, owner: t.owner });
  }
  for (const e of s.events) {
    if (!inRange(e.date)) continue;
    out.push({ id: e.id, date: e.date, time: e.time, title: e.title, kind: e.kind, href: e.houseId ? `/houses/${e.houseId}` : undefined, from: "event" });
  }
  for (const l of s.launches) {
    const h = s.houses.find((x) => x.id === l.houseId);
    if (l.status === "active" && inRange(l.fields.openDate)) out.push({ id: `open-${l.id}`, date: l.fields.openDate, title: `Open day · ${h?.address ?? "house"}`, kind: "move", href: `/launch/${l.id}`, from: "launch" });
  }
  for (const p of s.placements) {
    if (p.status !== "active" || p.decision !== "approved" || !inRange(p.fields.moveIn)) continue;
    const who = s.people.find((x) => x.id === p.personId);
    out.push({ id: `mi-${p.id}`, date: p.fields.moveIn, time: p.fields.moveInTime, title: `Move-in · ${who?.name ?? "member"}`, kind: "move", href: `/placements/${p.id}`, from: "move-in" });
  }
  // Rent is due on the 1st for every house with members.
  const running = s.houses.some((h) => h.rooms.some((r) => r.beds.some((b) => b.status === "filled")));
  if (running) {
    for (let d = from.slice(0, 8) + "01"; d <= to; d = addDays(d.slice(0, 8) + "28", 7).slice(0, 8) + "01") {
      if (d >= from) out.push({ id: `rent-${d}`, date: d, title: "Rent due · all houses", kind: "money", href: "/rooms", from: "rent" });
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
