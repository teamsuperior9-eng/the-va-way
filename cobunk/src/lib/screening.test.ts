import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState, Placement } from "./types";
import { completePlacementStep, declineProblem, holdBed, bedChoices, updatePlacement } from "./ops-fill";
import { approveProblem, autoVerdict, incomeOf, kindOf, ratioOf, ruleProblem, rulesOf, screeningOf, verdict } from "./screening";

const NOW = "2026-11-26T18:00:00.000Z";
const pl = (s: AppState, id: string) => s.placements.find((p) => p.id === id)!;
const rule = (s: AppState, id: string) => rulesOf(s).find((r) => r.id === id)!;
const set = (s: AppState, id: string, fn: (p: Placement) => Placement) => updatePlacement(s, id, fn, NOW);

describe("screening rules", () => {
  it("reads the kind of each older rule from its words", () => {
    const s = seed();
    expect(rulesOf(s).map((r) => r.kind)).toEqual(["income", "review", "agrees", "date"]);
    expect(ratioOf(rule(s, "sr1"))).toBe(2);
    expect(kindOf({ id: "x", text: "Photo ID on file" })).toBe("document");
    expect(kindOf({ id: "x", text: "Income at least 3 times the rent" })).toBe("income");
    expect(ratioOf({ id: "x", text: "Income at least 3 times the rent" })).toBe(3);
    expect(kindOf({ id: "x", text: "Agrees to the house rules", kind: "review" })).toBe("review"); // a saved kind wins
  });

  it("won't take a rule about who someone is or where their income comes from", () => {
    for (const t of ["No emotional support animals", "No one coming from a shelter", "Not on assistance", "Must be a US citizen", "No Section 8"]) expect(ruleProblem(t)).not.toBeNull();
    expect(ruleProblem("No evictions in the last 3 years")).toBeNull();
    expect(ruleProblem("  ")).toBe("Write the rule.");
  });

  it("reads income against the bed, and waits for the proof", () => {
    let s = seed();
    expect(autoVerdict(s, pl(s, "pl-marcus"), rule(s, "sr1"), NOW)).toMatchObject({ result: "waiting", why: "Their monthly income (Documents)" });
    s = set(s, "pl-marcus", (p) => ({ ...p, fields: { ...p.fields, income: "100" } }));
    expect(autoVerdict(s, pl(s, "pl-marcus"), rule(s, "sr1"), NOW)!.result).toBe("fail");
    s = set(s, "pl-marcus", (p) => ({ ...p, fields: { ...p.fields, income: "9000" } }));
    expect(autoVerdict(s, pl(s, "pl-marcus"), rule(s, "sr1"), NOW)).toMatchObject({ result: "waiting" });
    expect(autoVerdict(s, pl(s, "pl-marcus"), rule(s, "sr1"), NOW)!.why).toMatch(/^Proof of income\. \$9,000 a month against/);
    s = set(s, "pl-marcus", (p) => ({ ...p, checks: { ...p.checks, income: true } }));
    expect(autoVerdict(s, pl(s, "pl-marcus"), rule(s, "sr1"), NOW)!.result).toBe("pass");
  });

  it("takes the amount from an older referral note", () => {
    expect(incomeOf({ fields: { note: "VA pension · $1,450/mo" } })).toBe(1450);
    expect(incomeOf({ fields: { income: "1800", note: "$900/mo" } })).toBe(1800);
    expect(incomeOf({ fields: {} })).toBeNull();
  });

  it("checks the move-in date against the held bed", () => {
    let s = seed();
    s = set(s, "pl-derrick", (p) => ({ ...p, screen: {}, fields: { ...p.fields, moveIn: "2027-06-01" } }));
    expect(autoVerdict(s, pl(s, "pl-derrick"), rule(s, "sr4"), NOW)!.result).toBe("fail");
    s = set(s, "pl-derrick", (p) => ({ ...p, fields: { ...p.fields, moveIn: "" } }));
    expect(autoVerdict(s, pl(s, "pl-derrick"), rule(s, "sr4"), NOW)).toEqual({ result: "waiting", why: "A move-in date" });
  });

  it("lets a person's call win, and keeps CoBunk's reading beside it", () => {
    let s = seed();
    s = set(s, "pl-marcus", (p) => ({ ...p, fields: { ...p.fields, income: "100" }, screen: { sr1: "pass" }, screenWhy: { sr1: "Second job starts Monday, offer letter seen" } }));
    const v = verdict(s, pl(s, "pl-marcus"), rule(s, "sr1"), NOW);
    expect(v).toMatchObject({ result: "pass", by: "you", why: "Second job starts Monday, offer letter seen" });
    expect(v.auto?.result).toBe("fail");
    expect(verdict(s, pl(s, "pl-marcus"), rule(s, "sr2"), NOW)).toMatchObject({ result: "waiting", by: "auto" }); // case by case: a person decides
  });
});

describe("the screening decision", () => {
  it("can't be skipped, even with a reason", () => {
    const s = seed();
    const sc = screeningOf(s, pl(s, "pl-tanya"), NOW);
    expect(approveProblem(sc)).toMatch(/^Waiting on /);
    const r = completePlacementStep(s, "pl-tanya", NOW, "Owner said yes on the phone");
    expect(r.missing.length).toBeGreaterThan(0);
    expect(pl(r.state, "pl-tanya").step).toBe(3);
    expect(pl(r.state, "pl-tanya").decision).toBeUndefined();
  });

  it("won't reach the agreement without an approval", () => {
    let s = seed();
    s = set(s, "pl-marcus", (p) => ({ ...p, step: 4 }));
    const r = completePlacementStep(s, "pl-marcus", NOW, "Skipping ahead");
    expect(r.missing).toEqual(["An approval: go back to the Screening decision"]);
    expect(pl(r.state, "pl-marcus").step).toBe(4);
  });

  it("saves the rules and results it approved on", () => {
    let s = seed();
    s = set(s, "pl-tanya", (p) => ({ ...p, screen: { ...p.screen, sr2: "pass" } }));
    const c = bedChoices(s, "p-tanya")[0];
    s = holdBed(s, "pl-tanya", c.house.id, c.bed.id, NOW);
    s = completePlacementStep(s, "pl-tanya", NOW).state;
    const p = pl(s, "pl-tanya");
    expect(p.decision).toBe("approved");
    expect(p.screenedWith).toMatchObject({ at: NOW });
    expect(p.screenedWith!.rules.map((x) => x.result)).toEqual(["pass", "pass", "pass", "pass"]);
  });

  it("only declines on a rule they don't meet", () => {
    let s = seed();
    expect(declineProblem(s, "pl-tanya", "sr3", NOW)).not.toBeNull();
    s = set(s, "pl-tanya", (p) => ({ ...p, screen: { ...p.screen, sr2: "fail" } }));
    expect(declineProblem(s, "pl-tanya", "sr2", NOW)).toBeNull();
  });
});
