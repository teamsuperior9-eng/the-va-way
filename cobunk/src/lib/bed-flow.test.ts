import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { bedCounts, bedRows, findBed, opensOn } from "./bed-flow";
import { giveNotice, openNotice } from "./membership-end";
import { addDays, dayString } from "./ops";
import { lateRows } from "./money";

const NOW = new Date().toISOString();
const TODAY = dayString(new Date());
const withNotice = (s: AppState): AppState => ({ ...s, settings: { ...s.settings, notice: { ...s.settings.notice, days: 30 } as NonNullable<AppState["settings"]["notice"]> } });

describe("a bed's state comes from the person in it", () => {
  it("held for someone ready to move in, filled while they live here, open when empty", () => {
    const beds = bedRows(seed(), NOW);
    expect(findBed(beds, "pine", "pine-2a")).toMatchObject({ state: "held", person: { id: "p-derrick" }, on: "2026-12-20" });
    expect(beds.some((b) => b.state === "filled" && b.row?.stage === "living")).toBe(true);
    expect(beds.find((b) => b.bed.status === "open" && !b.bed.matchedId)?.state).toBe("open");
    const c = bedCounts(beds);
    expect(Object.values(c).reduce((a, n) => a + n, 0)).toBe(beds.length);
  });

  it("opens on the move-out date once they give notice", () => {
    const s0 = withNotice(seed());
    const filled = bedRows(s0, NOW).find((b) => b.state === "filled" && !openNotice(b.person))!;
    const s = giveNotice(s0, { personId: filled.person!.id, by: "member", reason: "moving", givenOn: TODAY, moveOutOn: addDays(TODAY, 30) }, NOW).state;
    const b = findBed(bedRows(s, NOW), filled.house.id, filled.bed.id)!;
    expect(b).toMatchObject({ state: "leaving", on: addDays(TODAY, 30) });
    expect(opensOn(b, TODAY)).toBe(addDays(TODAY, 30));
  });

  it("takes late rent from Money, not a flag on the bed", () => {
    const s = seed();
    const late = new Set(lateRows(s, TODAY).map((r) => r.person?.id));
    for (const b of bedRows(s, NOW).filter((x) => x.bed.memberId)) expect(b.late).toBe(late.has(b.bed.memberId));
    const flagged = s.houses.flatMap((h) => h.rooms.flatMap((r) => r.beds)).find((b) => b.memberId && !late.has(b.memberId))!;
    const marked: AppState = { ...s, houses: s.houses.map((h) => ({ ...h, rooms: h.rooms.map((r) => ({ ...r, beds: r.beds.map((b) => (b.id === flagged.id ? { ...b, late: true } : b)) })) })) };
    expect(bedRows(marked, NOW).find((b) => b.bed.id === flagged.id)!.late).toBe(false);
  });
});
