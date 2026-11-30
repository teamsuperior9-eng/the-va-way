// The open rooms a company's own website shows (functions openRooms → the site's Rooms section).
// One card per room that has a bed someone could take: open now, ready after a turnover, or in a house
// that's launching. Only what a renter needs: no street number, no members, no owner, no lease.
// A bed held for someone (matched) isn't open. PadSplit houses are filled on PadSplit, so they're left out.

import type { House, Launch } from "./types";

export type PublicRoom = {
  id: string;
  /** "Maple Ave House": the street, never the house number. */
  house: string;
  /** "Rock Hill, SC" */
  area: string;
  kind: "Private room" | "Shared room";
  /** The lowest open bed's rent, a month, as CoBunk keeps it. */
  monthly: number;
  /** "Now", or the day the first bed is ready, "2026-12-12". */
  available: string;
  openBeds: number;
  bedsInRoom: number;
};

const LIVE: House["status"][] = ["open", "full", "launching"];

/** "1234 Maple Ave, Unit B" → "Maple Ave". */
export function streetOf(address: string) {
  const line = address.split(",")[0].replace(/#.*$|\b(apt|unit|suite|ste)\b.*$/i, "").trim();
  return line.replace(/^\d+[A-Za-z]?(-\d+)?\s+/, "").trim();
}

const day = (x: unknown) => (typeof x === "string" && /^\d{4}-\d{2}-\d{2}/.test(x) ? x.slice(0, 10) : "");

/** `today` is the company's calendar day ("2026-11-30"): a ready day that has come counts as open now. */
export function publicRooms(houses: House[], launches: Launch[], today: string): PublicRoom[] {
  const out: (PublicRoom & { sort: string })[] = [];
  for (const h of houses) {
    if (!LIVE.includes(h.status) || h.channel === "padsplit" || h.listing?.sample) continue;
    const opens = day(launches.find((l) => l.houseId === h.id)?.fields.openDate);
    const street = streetOf(h.address);
    for (const r of h.rooms ?? []) {
      const beds = r.beds ?? [];
      const free = beds.filter((b) => b.status !== "filled" && !b.matchedId && b.price > 0);
      if (!free.length) continue;
      // A launching house's beds open on its open date, whatever each bed says.
      const when = free
        .map((b) => (b.status === "turnover" ? day(b.readyOn) : b.status === "open" && h.status !== "launching" ? "Now" : opens))
        .map((d) => (d && d !== "Now" && d <= today ? "Now" : d));
      // Open now beats any date. A room whose beds have no date yet waits until they do.
      const available = when.includes("Now") ? "Now" : when.filter(Boolean).sort()[0] ?? "";
      if (!available) continue;
      out.push({
        id: `${h.id}-${r.id}`,
        house: street ? `${street} House` : `${h.city} house`,
        area: [h.city, h.state].filter(Boolean).join(", "),
        kind: beds.length > 1 ? "Shared room" : "Private room",
        monthly: Math.min(...free.map((b) => b.price)),
        available,
        openBeds: free.length,
        bedsInRoom: beds.length,
        sort: available === "Now" ? "0" : `1${available}`,
      });
    }
  }
  return out.sort((a, b) => a.sort.localeCompare(b.sort) || a.monthly - b.monthly).map(({ sort: _s, ...room }) => (void _s, room));
}
