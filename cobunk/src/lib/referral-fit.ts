// What a referral asks for, and what CoBunk can say about it straight away:
//   bedsThatFit   open (or soon-open) beds that match the room type, the area and the move-in date
//   programsIn    the ways to pay that come from a program, so its paperwork goes out on time
//   partnerRecord a referral partner's track record: sent, moved in, days to a bed
// A website referral (web-inquiry.ts) saves its answers on the placement's fields: room, area, when,
// moveInDate, staying and funding. Nothing here turns anyone away; it only helps the team answer fast.

import type { AppState, Placement } from "./types";
import { bedChoices } from "./ops-fill";
import { addDays, dayString } from "./ops";

export type Want = { room?: string; area?: string; wantsBy?: string };
export type BedFit = { houseId: string; bedId: string; label: string; when: string };

const low = (x?: string) => (x ?? "").trim().toLowerCase();
const any = (x?: string) => !low(x) || low(x) === "either";

/** The referral form's "No preference" for the room: any room type fits. */
export const anyRoom = (room?: string) => /^no preference$/i.test((room ?? "").trim());

/** "2026-12-15" → "Dec 15", the calendar day as written (no time zone shift). "" for anything else. */
export function dayLabel(day?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? "");
  if (!m) return "";
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** "As soon as possible" → today, "Within 7 days" → a week from the day it was sent, "Flexible" → none. */
export function wantsByFrom(when: string, sentAt: string): string {
  const day = dayString(new Date(sentAt));
  if (when === "As soon as possible") return day;
  if (when === "Within 7 days") return addDays(day, 7);
  if (when === "Within 30 days") return addDays(day, 30);
  return "";
}

/**
 * Beds that fit, best first: a private room is a room with one bed, a shared room has more; the area
 * matches the house's city; the bed is open by the date they need it. At most `max`.
 */
export function bedsThatFit(s: AppState, w: Want, max = 3): BedFit[] {
  const out: BedFit[] = [];
  for (const c of bedChoices(s)) {
    const room = c.house.rooms.find((r) => r.beds.some((b) => b.id === c.bed.id));
    const beds = room?.beds.length ?? 0;
    if (low(w.room).startsWith("private") && beds !== 1) continue;
    if (low(w.room).startsWith("shared") && beds < 2) continue;
    if (!any(w.area)) {
      const city = low(c.house.city);
      if (!city || !(city.includes(low(w.area)) || low(w.area).includes(city))) continue;
    }
    if (w.wantsBy && c.when !== "Open now" && (!c.on || c.on > w.wantsBy)) continue;
    out.push({ houseId: c.house.id, bedId: c.bed.id, label: `${c.house.address}, ${c.room}${beds > 1 ? ` (${beds} beds)` : ""}`, when: c.when });
    if (out.length >= max) break;
  }
  return out;
}

/** A placement's own wants, from its saved fields. */
export const wantsOf = (p: Placement): Want => ({ room: p.fields.room, area: p.fields.area, wantsBy: p.fields.wantsBy || p.fields.moveIn });

const PROGRAM = /\b(va benefits|hud-vash|ssvf|agency|program|voucher|community funding)\b/i;
/** The ways to pay that come from a program (and so come with paperwork), in the order given. */
export const programsIn = (funding: string[]) => funding.filter((f) => PROGRAM.test(f));

export type PartnerRecord = { sent: number; movedIn: number; waiting: number; days: number | null };
/** Referrals from one partner: how many, how many moved in, how many still on the way, and the average days from referral to a bed. */
export function partnerRecord(placements: Placement[]): PartnerRecord {
  const moved = placements.filter((p) => p.status === "moved_in" && p.movedInAt);
  const spans = moved.map((p) => Math.max(0, (Date.parse(p.movedInAt!) - Date.parse(p.createdAt)) / 86_400_000));
  return {
    sent: placements.length,
    movedIn: moved.length,
    waiting: placements.filter((p) => p.status === "active").length,
    days: spans.length ? Math.round(spans.reduce((a, b) => a + b, 0) / spans.length) : null,
  };
}
