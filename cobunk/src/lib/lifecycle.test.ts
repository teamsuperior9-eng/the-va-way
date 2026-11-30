import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState, Placement } from "./types";
import { placementStage, STAGE, FLOW } from "./stages";
import { memberRows, rowFor, stageCounts } from "./lifecycle";
import { placementLabel } from "./placement-steps";

const NOW = "2026-11-26T18:00:00.000Z";
const pl = (s: AppState, id: string) => s.placements.find((p) => p.id === id)!;

describe("stages", () => {
  it("puts every placement in the seed at its stage", () => {
    const s = seed();
    const at = Object.fromEntries(s.placements.map((p) => [p.id, placementStage(p)]));
    expect(at).toMatchObject({ "pl-derrick": "ready", "pl-marcus": "documents", "pl-tanya": "decision", "pl-rob": "documents", "pl-greg": "applied", "pl-sam": "interested" });
  });

  it("keeps someone at the decision until they're approved, wherever the step is", () => {
    const p = { ...pl(seed(), "pl-marcus"), step: 4 } as Placement;
    expect(placementStage(p)).toBe("decision");
    expect(placementStage({ ...p, decision: "approved", step: 5 })).toBe("moving_in");
    expect(placementStage({ ...p, status: "declined" })).toBe("declined");
    expect(placementStage({ ...p, status: "withdrawn" })).toBe("withdrew");
    expect(placementStage({ ...p, status: "moved_in" })).toBe("living");
  });

  it("labels a placement the same way the funnel does", () => {
    const s = seed();
    expect(placementLabel(pl(s, "pl-tanya"))).toMatchObject({ text: STAGE.decision.status });
    expect(FLOW[0]).toBe("interested");
  });
});

describe("member rows", () => {
  it("has one row for everyone on the way in or living here", () => {
    const s = seed();
    const rows = memberRows(s, NOW);
    expect(new Set(rows.map((r) => r.personId)).size).toBe(rows.length);
    for (const id of ["p-derrick", "p-marcus", "p-tanya", "p-sam"]) expect(rows.some((r) => r.personId === id)).toBe(true);
    const living = rows.filter((r) => r.stage === "living");
    expect(living.length).toBeGreaterThan(0);
    expect(living.every((r) => r.href.startsWith("/people/") && r.bedId)).toBe(true);
    const counts = stageCounts(rows);
    expect(counts.reduce((n, c) => n + c.count, 0)).toBe(rows.length);
  });

  it("says what a decision waits on", () => {
    const s = seed();
    const r = rowFor(s, s.people.find((p) => p.id === "p-tanya")!, NOW)!;
    expect(r.stage).toBe("decision");
    expect(r.waitingOn).toContain("A bed");
    expect(r.href).toBe("/placements/pl-tanya");
  });

  it("shows someone as stuck past the days you set for the stage", () => {
    const s = seed();
    const rob = (x: AppState) => rowFor(x, x.people.find((p) => p.id === "p-rob")!, NOW)!;
    expect(rob(s)).toMatchObject({ stage: "documents", stuck: false });
    const later = "2026-12-15T18:00:00.000Z";
    expect(rowFor(s, s.people.find((p) => p.id === "p-rob")!, later)!.stuck).toBe(true); // past the 3 days Documents allows
    const patient: AppState = { ...s, settings: { ...s.settings, stageDays: { documents: 60 } } };
    expect(rowFor(patient, patient.people.find((p) => p.id === "p-rob")!, later)!.stuck).toBe(false);
  });
});
