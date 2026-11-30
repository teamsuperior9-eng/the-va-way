import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { bedReady, completeLaunchStep, missingForLaunch, setLate, startTurnover, updateLaunch } from "./ops-launch";
import { addApplicant, bedChoices, completePlacementStep, declinePlacement, holdBed, logAgencyCall, missingForPlacement, updatePlacement } from "./ops-fill";
import { checkAd, fixAd, SHOTS } from "./listing";
import { planAmount, proRated } from "./placement-steps";
import { calendarItems, monthGrid } from "./calendar";
import { setupDone } from "./settings-data";
import { LAUNCH_BOOK, PLACEMENT_BOOK } from "./book-checks";

// The operating manual's checks on every launch and placement step, all ticked (book-checks.test.ts covers them).
const LAUNCH_DONE = Object.fromEntries(Object.values(LAUNCH_BOOK).flat().map((c) => [c.key, true]));
const PLACEMENT_DONE = Object.fromEntries(Object.values(PLACEMENT_BOOK).flat().map((c) => [c.key, true]));

const NOW = "2026-11-26T18:00:00.000Z";
const bed = (s: AppState, houseId: string, bedId: string) => s.houses.find((h) => h.id === houseId)!.rooms.flatMap((r) => r.beds).find((b) => b.id === bedId)!;

describe("sample data, stage 2", () => {
  it("links every launch, placement and caseworker to records that exist", () => {
    const s = seed();
    for (const l of s.launches) expect(s.houses.some((h) => h.id === l.houseId)).toBe(true);
    for (const p of s.placements) {
      expect(s.people.some((x) => x.id === p.personId)).toBe(true);
      if (p.caseworkerId) expect(s.people.some((x) => x.id === p.caseworkerId)).toBe(true);
      if (p.agencyId) expect(s.agencies.some((a) => a.id === p.agencyId)).toBe(true);
      if (p.bedId) expect(bed(s, p.houseId!, p.bedId)).toBeTruthy();
    }
    for (const cw of s.people.filter((p) => p.roles.includes("caseworker"))) expect(s.agencies.some((a) => a.id === cw.agencyId)).toBe(true);
  });
});

describe("guided launch (418 Pine St)", () => {
  it("won't finish the safety check until every item is done", () => {
    const s = seed();
    expect(missingForLaunch(s, "ln-pine")).toEqual(["Carbon monoxide alarm", "Fire extinguisher in the kitchen", "Exits clear, bedroom windows open"]);
    expect(completeLaunchStep(s, "ln-pine", NOW).missing.length).toBe(3);
  });

  it("walks to open beds, fixing the ad on the way, and tells the matched caseworker", () => {
    let s = seed();
    const go = () => {
      const r = completeLaunchStep(s, "ln-pine", NOW);
      expect(r.missing).toEqual([]);
      s = r.state;
    };
    s = updateLaunch(s, "ln-pine", (l) => ({ ...l, checks: { ...l.checks, ...LAUNCH_DONE, co: true, extinguisher: true, exits: true } }), NOW);
    go(); // safety
    expect(s.events.some((e) => e.title.startsWith("Yearly safety check · 418 Pine St"))).toBe(true);
    expect(missingForLaunch(s, "ln-pine")).toEqual(["Poster printed and posted"]);
    s = updateLaunch(s, "ln-pine", (l) => ({ ...l, checks: { ...l.checks, poster: true } }), NOW);
    go(); // poster
    expect(missingForLaunch(s, "ln-pine")).toEqual(["Photos", "Ad wording check"]);
    s = updateLaunch(s, "ln-pine", (l) => ({ ...l, shots: Object.fromEntries(SHOTS.map((x) => [x.key, true])), fields: { ...l.fields, ad: fixAd(l.fields.ad) } }), NOW);
    go(); // listing
    expect(bed(s, "pine", "pine-1a").status).toBe("setup");
    go(); // open
    const l = s.launches.find((x) => x.id === "ln-pine")!;
    expect(l.status).toBe("open");
    expect(s.houses.find((h) => h.id === "pine")!.status).toBe("open");
    expect(bed(s, "pine", "pine-1a").status).toBe("open");
    expect(bed(s, "pine", "pine-2a").matchedId).toBe("p-derrick");
    expect(s.activities.some((a) => a.text.startsWith("Ms. Alvarez was told Derrick H."))).toBe(true);
  });
});

describe("ad wording check", () => {
  it("flags the three phrases in the sample ad and fixes them", () => {
    const ad = seed().launches[0].fields.ad;
    expect(checkAd(ad).map((f) => f.text)).toEqual(["Perfect for single working men", "No Section 8", "Christian household"]);
    const fixed = fixAd(ad);
    expect(checkAd(fixed)).toEqual([]);
    expect(fixed).toContain("Utilities, Wi-Fi and laundry included.");
  });

  it("leaves plain wording alone", () => {
    expect(checkAd("Furnished room near the bus line. Quiet hours 10pm to 7am. Assistance animals welcome.")).toEqual([]);
  });
});

describe("placements", () => {
  it("adds an applicant once, linked to their caseworker", () => {
    let s = seed();
    const r = addApplicant(s, { name: "Leo P.", phone: "(555) 015-0001", textOk: false, source: "referral", caseworkerId: "p-alvarez", wantsBy: "2026-12-15" }, NOW);
    s = r.state;
    const again = addApplicant(s, { name: "Leo P", phone: "555-015-0001", textOk: false, source: "referral" }, NOW);
    expect(again.placementId).toBe(r.placementId);
    expect(again.reused).toBe(true);
    const p = s.placements.find((x) => x.id === r.placementId)!;
    expect(p.agencyId).toBe("ag-va");
  });

  it("moves Derrick in: bed lit, member role, caseworker told", () => {
    let s = seed();
    s = updatePlacement(s, "pl-derrick", (p) => ({ ...p, checks: { ...p.checks, ...PLACEMENT_DONE } }), NOW);
    expect(missingForPlacement(s, "pl-derrick")).toEqual(["Agreement signed", "Deposit paid"]);
    s = updatePlacement(s, "pl-derrick", (p) => ({ ...p, checks: { ...p.checks, agreement: true, deposit: true } }), NOW);
    s = completePlacementStep(s, "pl-derrick", NOW).state;
    expect(s.tasks.some((t) => t.title.startsWith("Move in Derrick H.") && t.due === "2026-12-20" && t.cal === "move")).toBe(true);
    s = updatePlacement(s, "pl-derrick", (p) => ({ ...p, checks: { ...p.checks, keys: true, walkthrough: true } }), NOW);
    s = completePlacementStep(s, "pl-derrick", NOW).state;
    expect(s.placements.find((p) => p.id === "pl-derrick")!.status).toBe("moved_in");
    expect(bed(s, "pine", "pine-2a")).toMatchObject({ status: "filled", memberId: "p-derrick", matchedId: undefined });
    expect(s.people.find((p) => p.id === "p-derrick")!.roles).toEqual(["member"]);
    expect(s.activities.some((a) => a.text === "Ms. Alvarez was told Derrick H. moved in.")).toBe(true);
  });

  it("needs every written rule to pass and a bed before approving", () => {
    let s = seed();
    expect(missingForPlacement(s, "pl-tanya")).toEqual(["Screening rules", "Bed"]);
    s = updatePlacement(s, "pl-tanya", (p) => ({ ...p, screen: { ...p.screen, sr2: "pass" } }), NOW);
    const choice = bedChoices(s, "p-tanya")[0];
    expect(choice.when).toBe("Open now");
    const later = bedChoices(s, "p-tanya").filter((c) => c.when !== "Open now").map((c) => c.when);
    expect(later[0]).toBe("Ready Dec 2"); // soonest date first, shown as a readable day
    expect(later.every((w) => !/\d{4}-\d{2}/.test(w))).toBe(true);
    s = holdBed(s, "pl-tanya", choice.house.id, choice.bed.id, NOW);
    expect(bed(s, choice.house.id, choice.bed.id).matchedId).toBe("p-tanya");
    s = completePlacementStep(s, "pl-tanya", NOW).state;
    expect(s.placements.find((p) => p.id === "pl-tanya")!.decision).toBe("approved");
  });

  it("saves the rule a no was based on and frees the bed", () => {
    let s = seed();
    s = declinePlacement(s, "pl-derrick", "nope", NOW);
    expect(s.placements.find((p) => p.id === "pl-derrick")!.status).toBe("active"); // no rule, no decline
    s = declinePlacement(s, "pl-derrick", "sr4", NOW);
    expect(s.placements.find((p) => p.id === "pl-derrick")!.status).toBe("active"); // a rule they meet can't be the reason
    s = updatePlacement(s, "pl-derrick", (p) => ({ ...p, screen: { ...p.screen, sr4: "fail" } }), NOW);
    s = declinePlacement(s, "pl-derrick", "sr4", NOW);
    const p = s.placements.find((x) => x.id === "pl-derrick")!;
    expect(p.screenedWith?.rules.find((r) => r.id === "sr4")?.result).toBe("fail");
    expect(p).toMatchObject({ status: "declined", declineRule: "Can move in by the date" });
    expect(bed(s, "pine", "pine-2a").matchedId).toBeUndefined();
    expect(s.tasks.some((t) => t.title.includes("written notice"))).toBe(true);
  });

  it("works out rent plans", () => {
    expect(planAmount(1000, "weekly")).toBe(231);
    expect(planAmount(1000, "biweekly")).toBe(462);
    expect(proRated(1000, "2026-12-20")).toBe(387);
  });
});

describe("room board", () => {
  it("turns a bed over and opens it again", () => {
    let s = seed();
    s = startTurnover(s, "elm", "elm-1a", "2026-12-01", NOW);
    expect(bed(s, "elm", "elm-1a")).toMatchObject({ status: "turnover", memberId: undefined, readyOn: "2026-12-01" });
    expect(s.people.find((p) => p.id === "p-elm-1a")!.roles).not.toContain("member");
    s = bedReady(s, "elm", "elm-1a", NOW);
    expect(bed(s, "elm", "elm-1a").status).toBe("open");
  });

  it("flags late rent with a reminder task", () => {
    const s = setLate(seed(), "oak", "oak-1a", true, NOW);
    expect(bed(s, "oak", "oak-1a").late).toBe(true);
    expect(s.tasks.some((t) => t.owner === "Bookkeeper" && t.title.startsWith("Remind"))).toBe(true);
  });
});

describe("partners & calendar & setup", () => {
  it("books a meeting from an agency call", () => {
    const s = logAgencyCall(seed(), "ag-social", "meeting", "Housing contact is R. Lee.", NOW);
    expect(s.agencies.find((a) => a.id === "ag-social")).toMatchObject({ call: "meeting", notes: "Housing contact is R. Lee." });
    expect(s.tasks.some((t) => t.title === "Meet with County Social Services about open beds" && t.cal === "tour")).toBe(true);
  });

  it("puts rent, move-ins and open day on December's calendar", () => {
    const items = calendarItems(seed(), "2026-12-01", "2026-12-31");
    const rent = items.filter((i) => i.from === "rent").map((i) => i.date);
    expect(rent).toContain("2026-12-01"); // monthly members
    expect(rent).toContain("2026-12-04"); // weekly on Friday
    expect(items.some((i) => i.from === "bill" && i.date === "2026-12-01" && i.title.startsWith("Pay "))).toBe(true);
    expect(items.some((i) => i.from === "move-in" && i.date === "2026-12-20" && i.title.includes("Derrick"))).toBe(true);
    expect(items.some((i) => i.from === "launch" && i.date === "2026-12-20")).toBe(true);
  });

  it("lays out December 2026 from Sunday Nov 29", () => {
    const g = monthGrid(2026, 11);
    expect(g[0]).toBe("2026-11-29");
    expect(g.length).toBe(35);
  });

  it("ticks setup steps it can see in the data", () => {
    const s = seed();
    expect(setupDone(s, "outreach")).toBe(true);
    expect(setupDone(s, "rent")).toBe(false);
  });
});
