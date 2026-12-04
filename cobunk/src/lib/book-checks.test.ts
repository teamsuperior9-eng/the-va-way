import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { completeStep, missingForStep, updateDeal } from "./ops";
import { completeLaunchStep, updateLaunch } from "./ops-launch";
import { completePlacementStep, updatePlacement } from "./ops-fill";
import { DEAL_BOOK, LAUNCH_BOOK, PLACEMENT_BOOK, RHYTHM, bookChecks, rhythmDue, rhythmState } from "./book-checks";
import { DEAL_STEPS } from "./deal-steps";
import { openSkips, stepsJumped } from "./step-skips";
import { jumpSkips, markRhythm, skipAhead, skipRhythm, stepNeeds, trackerRows } from "./step-tracker";
import { CALL_SCRIPTS, SITUATIONS, scriptById, scriptsFor, situationFor } from "./call-scripts";
import { LP_FILES } from "./launch-pack-data";
import { BOOK_SCRIPTS } from "./book-scripts-data";

const NOW = "2026-11-27T18:00:00.000Z";
const TODAY = "2026-11-27";
const deal = (s: AppState, id: string) => s.deals.find((d) => d.id === id)!;

describe("the manual's checks on each step", () => {
  it("adds the tour chapter's checks to the deal tour step, required until ticked", () => {
    const s = seed();
    const cedar = deal(s, "d-cedar"); // step 3: tour
    expect(DEAL_STEPS[cedar.step].key).toBe("tour");
    const missing = missingForStep(s, "d-cedar");
    expect(missing).toContain("$5 Starbucks gift card given to the owner");
    expect(missing).toContain("Two-minute tour filmed, uploaded as unlisted, link saved");
    const ticked = updateDeal(s, "d-cedar", (d) => ({ ...d, checks: Object.fromEntries(DEAL_BOOK.tour.map((c) => [c.key, true])) }), NOW);
    expect(missingForStep(ticked, "d-cedar").filter((m) => DEAL_BOOK.tour.some((c) => c.label === m))).toEqual([]);
  });

  it("leaves out checks that don't apply, and never requires optional ones", () => {
    const s = seed();
    const willow = deal(s, "d-willow"); // buying, from public records
    const h = s.houses.find((x) => x.id === willow.houseId)!;
    const p = s.people.find((x) => x.id === willow.ownerId)!;
    expect(bookChecks("deal", "offer", { d: willow, h, p })).toEqual([]); // lease-only checks
    expect(bookChecks("deal", "found", { d: willow, h, p })).toEqual([]); // not from a listing
    const cedar = deal(s, "d-cedar");
    const ch = s.houses.find((x) => x.id === cedar.houseId)!;
    const cp = s.people.find((x) => x.id === cedar.ownerId)!;
    const sign = DEAL_STEPS.find((x) => x.key === "sign")!.needs(cedar, ch, cp).map((n) => n.label);
    expect(sign).toContain("Asked the owner for their next property");
    expect(sign).not.toContain("Exit clause added if the owner asked about selling");
  });

  it("puts a caseworker thank-you on move-in only when there is a caseworker", () => {
    const s = seed();
    const withCw = stepNeeds(s, "placement", "pl-derrick", 5).map((n) => n.label);
    const without = stepNeeds(s, "placement", "pl-tanya", 5).map((n) => n.label);
    expect(withCw).toContain("A thank-you sent to their caseworker");
    expect(without).not.toContain("A thank-you sent to their caseworker");
  });

  it("uses keys that never collide with the app's own checks", () => {
    const keys = [...Object.values(DEAL_BOOK), ...Object.values(LAUNCH_BOOK), ...Object.values(PLACEMENT_BOOK)].flat().map((c) => c.key);
    // "hold" is the one shared on purpose: the hold pay link and the hold form tick the book's own check.
    expect(keys.filter((k) => !k.startsWith("bk_"))).toEqual(["hold"]);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("Skip it? Why?", () => {
  it("holds a step with unfinished items unless there's a reason, then logs the skip", () => {
    let s = seed();
    const held = completeStep(s, "d-cedar", NOW);
    expect(held.state).toBe(s);
    expect(completeStep(s, "d-cedar", NOW, "   ").state).toBe(s); // a blank reason isn't a reason
    const r = completeStep(s, "d-cedar", NOW, "Owner wanted the offer before a second visit");
    s = r.state;
    const d = deal(s, "d-cedar");
    expect(d.step).toBe(4);
    expect(d.skips).toHaveLength(1);
    expect(d.skips![0]).toMatchObject({ step: 3, reason: "Owner wanted the offer before a second visit" });
    expect(d.skips![0].missing).toEqual(held.missing);
    expect(s.activities[0].text).toMatch(/^Skipped "Tour the house" for 2210 Cedar Rd\. Why: Owner wanted the offer before a second visit\. Not done: /);
  });

  it("logs skips on launches and placements the same way", () => {
    let s = seed();
    s = completeLaunchStep(s, "ln-pine", NOW, "Alarms are on order").state;
    expect(s.launches.find((l) => l.id === "ln-pine")!.skips![0]).toMatchObject({ step: 4, reason: "Alarms are on order" });
    s = completePlacementStep(s, "pl-greg", NOW, "Applying in person on Monday").state;
    const p = s.placements.find((x) => x.id === "pl-greg")!;
    expect(p.step).toBe(2);
    expect(p.skips![0].missing).toContain("Application filled in");
  });

  it("asks before jumping ahead past unfinished steps, and only going forward", () => {
    let s = seed();
    expect(stepsJumped([0], 3)).toEqual([1, 2]);
    expect(jumpSkips(s, "deal", "d-willow", 0)).toEqual([]); // going back never asks
    const passed = jumpSkips(s, "deal", "d-willow", 3);
    expect(passed.map((x) => x.title)).toEqual(["First call"]); // the numbers step already has everything
    s = skipAhead(s, "deal", "d-willow", 3, "Seller called us first; touring tomorrow", NOW);
    const d = deal(s, "d-willow");
    expect(d.step).toBe(3);
    expect(d.completed).toEqual([0]);
    expect(d.skips!.map((k) => k.step)).toEqual([1]);
    expect(d.skips![0].reason).toBe("Seller called us first; touring tomorrow");
    expect(skipAhead(s, "deal", "d-willow", 5, " ", NOW)).toBe(s);
  });

  it("closes a skip once everything that step needs is done", () => {
    let s = completeStep(seed(), "d-cedar", NOW, "Later").state;
    const open = (x: AppState) => openSkips(deal(x, "d-cedar").skips, (step) => stepNeeds(x, "deal", "d-cedar", step));
    expect(open(s)).toHaveLength(1);
    s = updateDeal(s, "d-cedar", (d) => ({ ...d, checks: Object.fromEntries(DEAL_BOOK.tour.map((c) => [c.key, true])), tour: { bedrooms: true, egress: true, smoke: true, bath: true, repairs: true } }), NOW);
    expect(open(s)).toEqual([]);
  });
});

describe("the tracker on Today", () => {
  it("lists skipped steps with the reason, overdue step tasks, and what's next, each linking to its page", () => {
    let s = seed();
    s = completeStep(s, "d-cedar", NOW, "Owner wanted the offer first").state;
    const rows = trackerRows(s, TODAY);
    const cedar = rows.find((r) => r.key === "d-cedar")!;
    expect(cedar).toMatchObject({ kind: "Deal", title: "2210 Cedar Rd", href: "/deals/d-cedar" });
    expect(cedar.skipped[0]).toMatchObject({ step: "Tour the house", reason: "Owner wanted the offer first" });
    expect(cedar.next).toMatch(/^Step 5: Make the offer/);
    const willow = rows.find((r) => r.key === "d-willow")!;
    expect(willow.overdue).toEqual([{ text: "Call Dana K. about 58 Willow Way", due: "2026-11-26" }]);
    expect(rows.some((r) => r.key === "pl-sam")).toBe(false); // nothing skipped or overdue
  });

  it("shows a running house's overdue monthly items, and drops them once done or skipped with a reason", () => {
    let s = seed();
    const elm = s.houses.find((h) => h.id === "elm")!;
    const due = Object.fromEntries(RHYTHM.map((i) => [i.key, rhythmDue(elm, "2026-11", i)]));
    expect(due).toMatchObject({ logged: "2026-11-01", dashboard: "2026-11-02", checkin: "2026-11-17", reminder: "2026-11-26", strip: "2026-11-30" });
    let row = trackerRows(s, TODAY).find((r) => r.key === "elm")!;
    expect(row.href).toBe("/houses/elm#this-month");
    expect(row.overdue.map((o) => o.text)).toContain("Mid-month check-in sent to every member around the 15th");
    expect(row.overdue.map((o) => o.text)).not.toContain("Whole house stripped this month");
    // Once the house used the rhythm last month, last month's leftovers stay overdue too.
    const used = markRhythm(s, "elm", "2026-10", "logged", true, NOW);
    expect(trackerRows(used, TODAY).find((r) => r.key === "elm")!.overdue).toContainEqual({ text: "Whole house stripped this month", due: "2026-10-31" });
    s = markRhythm(s, "elm", "2026-11", "checkin", true, NOW);
    expect(rhythmState(s.houses.find((h) => h.id === "elm")!, "2026-11", RHYTHM.find((i) => i.key === "checkin")!, TODAY)).toBe("done");
    s = skipRhythm(s, "elm", "2026-11", "nudge", "Everyone paid on time", NOW);
    row = trackerRows(s, TODAY).find((r) => r.key === "elm")!;
    expect(row.overdue.map((o) => o.text)).not.toContain("Mid-month check-in sent to every member around the 15th");
    expect(row.skipped).toEqual([{ step: "Nudge sent to every member with a balance owed", reason: "Everyone paid on time", at: NOW, missing: [] }]);
    expect(s.activities[0].text).toBe('Skipped "Nudge sent to every member with a balance owed" for 305 Elm St (2026-11). Why: Everyone paid on time.');
  });

  it("puts the rent reminder before a later due day in the same month", () => {
    const h = { ...seed().houses.find((x) => x.id === "elm")!, defaultPlan: { plan: "monthly" as const, dueDay: 15 } };
    expect(rhythmDue(h, "2026-11", RHYTHM.find((i) => i.key === "reminder")!)).toBe("2026-11-10");
    expect(rhythmDue({ ...h, defaultPlan: undefined }, "2026-02", RHYTHM.find((i) => i.key === "reminder")!)).toBe("2026-02-24");
  });
});

describe("scripts while you call", () => {
  it("shows Brandi's words exactly as written", () => {
    for (const x of CALL_SCRIPTS) {
      if (x.id.startsWith("bk-")) {
        expect(x.body).toBe(BOOK_SCRIPTS.find((b) => b.id === x.id)!.body);
        continue;
      }
      const m = /^lp-([\d]+(?:-\d+)?)-(\d+)$/.exec(x.id);
      const f = LP_FILES.find((y) => y.id === (m ? m[1] : x.id.slice(3)))!;
      expect(x.body).toBe(m ? f.pieces![Number(m[2]) - 1].body : f.text);
    }
  });

  it("matches the manual's spoken scripts word for word", () => {
    const dir = path.resolve(process.cwd(), "../playbook/manual/ch");
    if (!fs.existsSync(dir)) return; // the manual lives beside the app in the workspace
    for (const b of BOOK_SCRIPTS) {
      const file = fs.readdirSync(dir).find((f) => f.startsWith(b.id.slice(3, 7)))!;
      const text = fs.readFileSync(path.join(dir, file), "utf8").replace(/\r\n/g, "\n");
      expect(text).toContain(`@say ${b.title}\n${b.body}\n@end`);
    }
  });

  it("has a script for every situation, and every pick exists", () => {
    for (const [k, v] of Object.entries(SITUATIONS)) {
      expect(v.scripts.length, k).toBeGreaterThan(0);
      for (const id of v.scripts) expect(scriptById(id), `${k}: ${id}`).toBeTruthy();
    }
    expect(new Set(CALL_SCRIPTS.map((x) => x.body)).size).toBe(CALL_SCRIPTS.length); // no repeats
  });

  it("picks the right script for who you're calling and where they are", () => {
    const s = seed();
    expect(situationFor(s, { personId: "p-paul", dealId: "d-cedar" })).toBe("owner_meeting"); // tour step
    expect(situationFor(s, { personId: "p-dana", dealId: "d-willow" })).toBe("owner_first"); // first call
    expect(situationFor(s, { personId: "p-mike" })).toBe("owner_first"); // new lead
    expect(situationFor(s, { personId: "p-steve" })).toBe("owner_meeting"); // interested lead
    expect(situationFor(s, { personId: "p-gloria", launchId: "ln-pine" })).toBe("landlord");
    expect(situationFor(s, { personId: "p-sam", placementId: "pl-sam" })).toBe("inquiry");
    expect(situationFor(s, { personId: "p-tanya", placementId: "pl-tanya" })).toBe("applicant");
    expect(situationFor(s, { personId: "p-alvarez", placementId: "pl-derrick" })).toBe("caseworker");
    const member = s.people.find((p) => p.roles.includes("member"))!;
    expect(situationFor(s, { personId: member.id })).toBe("member");
    expect(scriptsFor("owner_first")[0].title).toBe('The landlord script (Zillow "Ask a question")');
    expect(scriptsFor("applicant")[0].title).toBe("1 List of the 3 Questions You Need to Spot a Good Renter");
    expect(scriptsFor("member_cancel")[0].title).toBe("1 Script to Cancel a Member Agreement");
    expect(situationFor(s, { personId: "nobody" })).toBeNull();
  });
});
