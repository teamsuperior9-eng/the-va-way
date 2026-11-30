// Members and beds as one flow: a bed's state is read from the person in it, never set apart from them.
// Open while people are on the way in, held for someone Ready to move in, filled while they live here,
// opening on the move-out date once they give notice, turning over after, then open again. Late rent comes
// from Money. Tested in bed-flow.test.ts.

import type { AppState, Bed, House, ID, ISO, Person, Room } from "./types";
import { dayString } from "./ops";
import { memberRows, type MemberRow } from "./lifecycle";
import { lateRows } from "./money";
import type { StageKey } from "./stages";

export type BedState = "open" | "held" | "moving_in" | "filled" | "leaving" | "turnover" | "setup";

/** Each bed state, the member stage it sits under, and its window. */
export const BED_STATE: Record<BedState, { label: string; under: StageKey | null; win: string }> = {
  open: { label: "Open", under: null, win: "open" },
  held: { label: "Held", under: "ready", win: "setup" },
  moving_in: { label: "Moving in", under: "moving_in", win: "lit" },
  filled: { label: "Filled", under: "living", win: "lit" },
  leaving: { label: "Opening", under: "leaving", win: "lit" },
  turnover: { label: "Turning over", under: "moved_out", win: "turn" },
  setup: { label: "Not open yet", under: null, win: "setup" },
};

export type BedRow = {
  house: House;
  room: Room;
  bed: Bed;
  state: BedState;
  /** Who's in it, or who it's held for. */
  person?: Person;
  row?: MemberRow;
  /** When it changes next: the move-in, the move-out, ready after turnover. */
  on?: string;
  /** Money says their rent is late. */
  late: boolean;
};

const BOARD = ["open", "full", "launching"];

/** Every bed in a running or launching house, with its state from the member flow. */
export function bedRows(s: AppState, now: ISO, rows: MemberRow[] = memberRows(s, now)): BedRow[] {
  const today = dayString(new Date(now));
  const byPerson = new Map(rows.map((r) => [r.personId, r]));
  const late = new Set(lateRows(s, today).map((r) => r.person?.id).filter(Boolean));
  const out: BedRow[] = [];
  for (const house of s.houses.filter((h) => BOARD.includes(h.status))) {
    for (const room of house.rooms) {
      for (const bed of room.beds) {
        const id = bed.memberId ?? bed.matchedId;
        const person = id ? s.people.find((p) => p.id === id) : undefined;
        const row = id ? byPerson.get(id) : undefined;
        const pl = bed.matchedId ? s.placements.find((p) => p.personId === bed.matchedId && p.status === "active") : undefined;
        let state: BedState;
        let on: string | undefined;
        if (bed.status === "turnover") { state = "turnover"; on = bed.readyOn; }
        else if (bed.memberId) { state = row?.stage === "leaving" ? "leaving" : "filled"; on = row?.stage === "leaving" ? row.moveOutOn : undefined; }
        else if (bed.matchedId) { state = row?.stage === "moving_in" ? "moving_in" : "held"; on = pl?.fields.moveIn || undefined; }
        else if (bed.status === "setup" || house.status === "launching") state = "setup";
        else state = "open";
        out.push({ house, room, bed, state, person, row, on, late: !!bed.memberId && late.has(bed.memberId) });
      }
    }
  }
  return out;
}

/** The day a bed is free for someone new: today when open, else its move-out or ready day. */
export function opensOn(b: BedRow, today: string): string | undefined {
  if (b.state === "open") return today;
  if (b.state === "leaving" || b.state === "turnover") return b.on ?? today;
  return undefined;
}

/** How many beds in each state. */
export function bedCounts(beds: BedRow[]): Record<BedState, number> {
  const c = { open: 0, held: 0, moving_in: 0, filled: 0, leaving: 0, turnover: 0, setup: 0 } as Record<BedState, number>;
  for (const b of beds) c[b.state]++;
  return c;
}

export const findBed = (beds: BedRow[], houseId: ID, bedId: ID) => beds.find((b) => b.house.id === houseId && b.bed.id === bedId);
