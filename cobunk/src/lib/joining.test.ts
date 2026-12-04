import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState, Message } from "./types";
import { completePlacementStep, updatePlacement } from "./ops-fill";
import { PLACEMENT_BOOK } from "./book-checks";
import { partnerClients } from "./partner-clients";
import { giveNotice } from "./membership-end";
import {
  INVENTORY, bedsOpening, holdProblem, inventoryLeft, logHold, moveOutInspection, nextForBed, recordRelease, released, setInventoryItem, setPrescreen, signInventory, tourSentOn,
} from "./joining";

const NOW = "2026-11-26T18:00:00.000Z";
const DONE = Object.fromEntries(Object.values(PLACEMENT_BOOK).flat().map((c) => [c.key, true]));
const pl = (s: AppState, id: string) => s.placements.find((p) => p.id === id)!;

function fillInventory(s: AppState, id: string) {
  for (const i of INVENTORY) s = setInventoryItem(s, id, i.key, { condition: i.options[0] }, NOW);
  return s;
}

/** Derrick, moved in with the inventory signed and his hold payment logged. */
function derrickMovedIn() {
  let s = seed();
  s = logHold(s, "pl-derrick", { amount: 165, on: "2026-11-25", method: "cash" }, NOW);
  s = fillInventory(s, "pl-derrick");
  s = signInventory(s, "pl-derrick", NOW);
  s = updatePlacement(s, "pl-derrick", (p) => ({ ...p, checks: { ...p.checks, ...DONE, agreement: true, deposit: true } }), NOW);
  s = completePlacementStep(s, "pl-derrick", NOW).state;
  s = updatePlacement(s, "pl-derrick", (p) => ({ ...p, checks: { ...p.checks, keys: true, walkthrough: true } }), NOW);
  return completePlacementStep(s, "pl-derrick", NOW).state;
}

describe("pre-screen", () => {
  it("ticks the book's checks from the answers, never turning anyone away", () => {
    let s = seed();
    s = setPrescreen(s, "pl-greg", { income: "no", intent: "serious" }, NOW);
    expect(pl(s, "pl-greg").checks).toMatchObject({ bk_qualified: true, bk_serious: true, bk_tourSent: false });
    expect(pl(s, "pl-greg").status).toBe("active");
    s = setPrescreen(s, "pl-greg", { intent: "asking" }, NOW);
    expect(pl(s, "pl-greg").checks.bk_serious).toBe(false);
  });

  it("counts the tour as sent from the video-tour message", () => {
    let s = seed();
    expect(tourSentOn(s, pl(s, "pl-sam"))).toBeUndefined();
    const m: Message = { id: "m-tour", orgId: s.org.id, personId: "p-sam", channel: "text", dir: "out", at: NOW, body: "tour", template: "video-tour", read: true, via: "copied" };
    s = { ...s, messages: [...s.messages, m] };
    expect(tourSentOn(s, pl(s, "pl-sam"))).toBe("2026-11-26");
    s = setPrescreen(s, "pl-sam", { income: "yes" }, NOW);
    expect(pl(s, "pl-sam").checks.bk_tourSent).toBe(true);
  });
});

describe("hold payment", () => {
  it("only once someone is approved with a bed, and logs it in Money", () => {
    const s = seed();
    expect(holdProblem(s, pl(s, "pl-tanya"), 100)).toMatch(/bed/);
    const after = logHold(s, "pl-derrick", { amount: 165, on: "2026-11-25", method: "cash" }, NOW);
    const p = pl(after, "pl-derrick");
    expect(p.checks.hold).toBe(true);
    expect(after.payments.find((x) => x.id === p.hold!.paymentId)).toMatchObject({ amount: 165, label: "Hold payment", personId: "p-derrick" });
    expect(logHold(after, "pl-derrick", { amount: 165, on: "2026-11-25", method: "cash" }, NOW).payments.length).toBe(after.payments.length);
  });

  it("counts toward the first payment at move-in", () => {
    const s = derrickMovedIn();
    const p = pl(s, "pl-derrick");
    const account = s.accounts.find((a) => a.personId === "p-derrick")!;
    expect(s.payments.find((x) => x.id === p.hold!.paymentId)).toMatchObject({ accountId: account.id, forDue: account.first?.due ?? account.startOn });
  });
});

describe("room inventory and move-out", () => {
  it("is signed only once every item has its condition", () => {
    let s = seed();
    s = setInventoryItem(s, "pl-derrick", "bed", { condition: "Good" }, NOW);
    expect(inventoryLeft(pl(s, "pl-derrick").inventory)).toHaveLength(INVENTORY.length - 1);
    expect(signInventory(s, "pl-derrick", NOW)).toBe(s);
    s = signInventory(fillInventory(s, "pl-derrick"), "pl-derrick", NOW);
    expect(pl(s, "pl-derrick").inventory?.signedOn).toBe("2026-11-26");
    expect(pl(s, "pl-derrick").checks.bk_inventory).toBe(true);
    expect(setInventoryItem(s, "pl-derrick", "bed", { condition: "Worn" }, NOW).placements.find((p) => p.id === "pl-derrick")!.inventory!.items.bed.condition).toBe("New"); // signed: locked
  });

  it("puts move-out charges on the deposit, with the item and what changed", () => {
    let s = derrickMovedIn();
    s = giveNotice(s, { personId: "p-derrick", by: "member", reason: "moving closer to work", givenOn: "2026-11-26", moveOutOn: "2026-12-30" }, NOW).state;
    s = moveOutInspection(s, "p-derrick", { walls: { condition: "Damaged", note: "hole by the door", charge: 80 }, bed: { condition: "New" } }, NOW);
    const d = s.deposits.find((x) => x.personId === "p-derrick")!;
    expect(d.charges).toEqual([{ what: "Walls & Paint: Damaged (hole by the door)", amount: 80 }]);
    s = moveOutInspection(s, "p-derrick", { walls: { condition: "Minor marks", charge: 30 } }, NOW);
    expect(s.deposits.find((x) => x.personId === "p-derrick")!.charges).toEqual([{ what: "Walls & Paint: Minor marks", amount: 30 }]); // saved again: replaced
    expect(pl(s, "pl-derrick").inventory?.out?.on).toBe("2026-11-26");
  });
});

describe("caseworker release", () => {
  it("shows a caseworker only that their client is on the waitlist until the client says yes", () => {
    let s = seed();
    expect(released(pl(s, "pl-rob"))).toBe(false);
    const before = partnerClients(s, "p-shah", [], NOW).find((c) => c.id === "pl-rob")!;
    expect(before).toMatchObject({ status: "Waiting for their OK to share updates", docs: [], pay: [] });
    expect(before.near).toBeUndefined();
    s = recordRelease(s, "pl-rob", "in writing", NOW);
    const after = partnerClients(s, "p-shah", [], NOW).find((c) => c.id === "pl-rob")!;
    expect(after.status).not.toBe("Waiting for their OK to share updates");
    expect(released(pl(s, "pl-tanya"))).toBe(true); // no caseworker: nothing to release
  });
});

describe("who gets the next bed", () => {
  it("lists beds opening, and ranks people without a bed by fit", () => {
    let s = seed();
    const beds = bedsOpening(s, NOW);
    expect(beds.length).toBeGreaterThan(0);
    expect(beds.every((b, i) => i === 0 || beds[i - 1].on <= b.on)).toBe(true);
    s = setPrescreen(s, "pl-sam", { intent: "serious", income: "yes" }, NOW);
    const ranked = nextForBed(s, NOW, beds[0].on);
    expect(ranked.some((r) => r.personId === "p-derrick")).toBe(false); // holding a bed already
    expect(ranked.every((r, i) => i === 0 || ranked[i - 1].score >= r.score)).toBe(true);
    expect(ranked.find((r) => r.personId === "p-sam")!.why).toContain("Serious");
  });
});
