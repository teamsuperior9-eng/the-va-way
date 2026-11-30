import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { bedChoices, completePlacementStep, declinePlacement, holdBed, updatePlacement } from "./ops-fill";
import { historyOf } from "./member-history";

const NOW = "2026-11-26T18:00:00.000Z";

describe("member history", () => {
  it("puts everything about a person in one list, newest first", () => {
    const s = seed();
    const h = historyOf(s, "p-derrick");
    expect(h.length).toBeGreaterThan(2);
    expect(h.some((x) => x.kind === "joined" && x.text.startsWith("Referred by Ms. Alvarez"))).toBe(true);
    expect(h.every((x, i) => i === 0 || h[i - 1].at >= x.at)).toBe(true);
    expect(new Set(h.map((x) => x.id)).size).toBe(h.length);
    expect(historyOf(s, "nobody")).toEqual([]);
  });

  it("shows the screening with every rule's result once a decision is made", () => {
    let s = seed();
    s = updatePlacement(s, "pl-tanya", (p) => ({ ...p, screen: { ...p.screen, sr2: "pass" } }), NOW);
    const c = bedChoices(s, "p-tanya")[0];
    s = holdBed(s, "pl-tanya", c.house.id, c.bed.id, NOW);
    s = completePlacementStep(s, "pl-tanya", NOW).state;
    const h = historyOf(s, "p-tanya");
    const sc = h.find((x) => x.kind === "screening")!;
    expect(sc.text).toBe("Screened on 4 written rules: 4 met");
    expect(sc.detail!.split("\n")).toHaveLength(4);
    expect(h.some((x) => x.kind === "decision" && x.text === "Approved")).toBe(true);
  });

  it("names the rule a no was based on", () => {
    let s = seed();
    s = updatePlacement(s, "pl-marcus", (p) => ({ ...p, screen: { sr4: "fail" } }), NOW);
    s = declinePlacement(s, "pl-marcus", "sr4", NOW);
    const no = historyOf(s, "p-marcus").find((x) => x.kind === "decision")!;
    expect(no).toMatchObject({ text: "Not approved", detail: "Based on the written rule: Can move in by the date" });
  });
});
