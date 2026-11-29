import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState, House, Loan, Payment } from "./types";
import {
  BOOK_FURNISH, QUIT_SIGNS, addAddOn, addComp, addFunding, addLoanFunding, addOnMonthly, addOnsOf, addOnsTotal, depositsHeld, fundingRows, fundingTotals,
  furnishStart, furnishTotals, openingNeed, oneRoomRent, planOf, quitCheck, researchStats, setQuit, setTour, startFurnishing, steadyMonths,
  tourLinkFor, tourProblem, tourRecipients, undercutBeds, unlinkedLoans, updateAddOn, updateFurnishItem,
} from "./house-plan";
import { factsFor, fill } from "./workflows";
import { fillBrackets } from "./launch-pack";

const TODAY = "2026-11-29";
const fresh = (): AppState => seed();
const openHouse = (s: AppState) => s.houses.find((h) => h.status === "open" || h.status === "full")!;
const house = (s: AppState, id: string) => s.houses.find((h) => h.id === id)!;

describe("market research", () => {
  it("prices with the nicer rooms nearby: weekly prices count by the month", () => {
    let s = fresh();
    const h = openHouse(s);
    for (const [price, per] of [[500, "month"], [800, "month"], [900, "month"], [1000, "month"], [1100, "month"], [254, "week"]] as const) {
      s = addComp(s, h.id, { where: "Room", price, per, on: TODAY });
    }
    const st = researchStats(planOf(house(s, h.id)).research)!;
    expect(st.count).toBe(6);
    expect(st.low).toBe(500);
    expect(st.high).toBe(1101); // $254 a week
    expect(st.median).toBe(950);
    expect(st.nicer).toBe(1100); // the middle of the top half
    expect(oneRoomRent(st)).toBe(2200);
    expect(researchStats({ comps: [] })).toBeNull();
  });

  it("flags beds priced under the nicer rooms (never undercut)", () => {
    let s = fresh();
    const h = openHouse(s);
    const top = Math.max(...h.rooms.flatMap((r) => r.beds).map((b) => b.price));
    s = addComp(s, h.id, { where: "Room", price: top + 100, per: "month", on: TODAY });
    const st = researchStats(planOf(house(s, h.id)).research);
    expect(undercutBeds(house(s, h.id), st).length).toBe(h.rooms.flatMap((r) => r.beds).filter((b) => b.price > 0).length);
  });
});

describe("tour video", () => {
  it("checks the link, saves it on the house and fills it into the tour messages", () => {
    expect(tourProblem("")).toBeTruthy();
    expect(tourProblem("not a link")).toBeTruthy();
    expect(tourProblem("drive.google.com/file/d/abc")).toBeNull();
    let s = fresh();
    const h = openHouse(s);
    s = setTour(s, h.id, "drive.google.com/file/d/abc", TODAY);
    expect(planOf(house(s, h.id)).tour).toEqual({ url: "https://drive.google.com/file/d/abc", savedOn: TODAY });
    expect(tourLinkFor(s, h.id)).toBe("https://drive.google.com/file/d/abc");
    // CoBunk's {tour_link} and her [Insert Google Drive or Dropbox link here] both fill in with the house's video.
    const f = factsFor(s, { houseId: h.id });
    expect(fill("Tour: {tour_link}", s, f)).toBe("Tour: https://drive.google.com/file/d/abc");
    expect(fill("👉 [Insert Google Drive or Dropbox link here]", s, f)).toBe("👉 https://drive.google.com/file/d/abc");
    expect(fillBrackets("[Insert Google Drive or Dropbox link here]", {})).toBe("[Insert Google Drive or Dropbox link here]");
    s = setTour(s, h.id, null, TODAY);
    expect(planOf(house(s, h.id)).tour).toBeUndefined();
  });

  it("lists applicants for the house and their caseworkers first, then other caseworkers", () => {
    const s = fresh();
    const pl = s.placements.find((p) => p.houseId && p.status === "active");
    const who = tourRecipients(s, pl?.houseId ?? openHouse(s).id);
    expect(new Set(who.map((w) => w.person.id)).size).toBe(who.length);
    if (pl) expect(who[0].person.id).toBe(pl.personId);
    expect(who.some((w) => w.person.roles.includes("caseworker"))).toBe(s.people.some((p) => p.roles.includes("caseworker")));
  });
});

describe("furnishing", () => {
  it("sizes the book's list for the house: a bedroom set per room, bathroom items per bathroom", () => {
    const h: House = { ...openHouse(fresh()), rooms: [], bedrooms: 3, bathrooms: 2 };
    const list = furnishStart(h);
    expect(list).toHaveLength(BOOK_FURNISH.length);
    const q = (name: string) => list.find((x) => x.item === name)!;
    expect(q("Metal twin bed frame (no tools, no screws)")).toMatchObject({ qty: 3, cost: 44 });
    expect(q("Pillows").qty).toBe(6);
    expect(q("Clear shower liner")).toMatchObject({ qty: 2, cost: 3 });
    expect(q("Mainstays 7-piece cookware set")).toMatchObject({ qty: 1, cost: 17 });
    expect(q("Onn fixed TV mount").qty).toBe(0); // only for smaller bedrooms
  });

  it("adds up the list against the budget", () => {
    let s = fresh();
    const h = openHouse(s);
    s = startFurnishing(s, h.id);
    let p = planOf(house(s, h.id));
    expect(p.furnishBudget).toBe(500);
    const frame = p.furnish!.find((x) => x.item.startsWith("Metal twin"))!;
    s = updateFurnishItem(s, h.id, frame.id, { bought: true });
    const tv = p.furnish!.find((x) => x.item.startsWith("Onn 32"))!;
    s = updateFurnishItem(s, h.id, tv.id, { cost: 98 });
    p = planOf(house(s, h.id));
    const t = furnishTotals(p);
    expect(t.spent).toBe(44 * frame.qty);
    expect(t.planned).toBeGreaterThan(98 * tv.qty);
    expect(t.left).toBe(Math.round((500 - t.planned) * 100) / 100);
    expect(t.over).toBe(t.planned > 500);
    // Starting again keeps what's there.
    expect(planOf(house(startFurnishing(s, h.id), h.id)).furnish).toEqual(p.furnish);
  });
});

describe("add-ons", () => {
  it("starts from the book's list, all off, and counts weekly prices by the month", () => {
    let s = fresh();
    const h = openHouse(s);
    const list = addOnsOf(planOf(h));
    expect(list.map((a) => a.name)).toContain("Laundry service");
    expect(list.map((a) => a.name)).toContain("Parking space");
    expect(addOnsTotal(planOf(h))).toBe(0);
    const laundry = list.find((a) => a.name === "Laundry service")!;
    s = updateAddOn(s, h.id, laundry.id, { on: true, price: 10, takers: 3 });
    s = addAddOn(s, h.id, "Garage storage");
    const g = addOnsOf(planOf(house(s, h.id))).find((a) => a.name === "Garage storage")!;
    s = updateAddOn(s, h.id, g.id, { price: 40, takers: 1 });
    expect(addOnMonthly({ ...laundry, on: true, price: 10, takers: 3 })).toBe(130);
    expect(addOnsTotal(planOf(house(s, h.id)))).toBe(170);
  });
});

describe("funding", () => {
  it("works out what it takes to open, what's raised and what's still to find", () => {
    let s = fresh();
    const h = openHouse(s);
    const need = openingNeed(s, h);
    expect(need.set).toBe(false);
    s = addFunding(s, h.id, { kind: "own", from: "Savings", amount: 1000 });
    s = addFunding(s, h.id, { kind: "vendor_credit", from: "Vendor", amount: 600, owed: 600 });
    const t = fundingTotals(s, house(s, h.id));
    expect(t.raised).toBe(1600);
    expect(t.owed).toBe(600);
    expect(t.gap).toBe(Math.max(0, need.need - 1600));
  });

  it("reads a linked loan's balance from Money", () => {
    let s = fresh();
    const h = openHouse(s);
    const loan: Loan = { id: "ln-x", orgId: s.org.id, kind: "card", name: "Business card", lender: "Chase", houseId: h.id, principal: 5000, ratePct: 0, years: 0, interestOnly: false, balance: 3200, monthly: 150, paidCount: 0, createdAt: "2026-01-01T00:00:00.000Z" };
    s = { ...s, loans: [...s.loans, loan] };
    expect(unlinkedLoans(s, house(s, h.id)).map((l) => l.id)).toContain("ln-x");
    s = addLoanFunding(s, h.id, "ln-x");
    const row = fundingRows(s, house(s, h.id)).find((r) => r.loanId === "ln-x")!;
    expect(row).toMatchObject({ kind: "bank_card", from: "Chase", amount: 3200, owedNow: 3200, monthly: 150 });
    expect(unlinkedLoans(s, house(s, h.id)).map((l) => l.id)).not.toContain("ln-x");
    s = { ...s, loans: s.loans.map((l) => (l.id === "ln-x" ? { ...l, balance: 2000 } : l)) };
    expect(fundingRows(s, house(s, h.id)).find((r) => r.loanId === "ln-x")!.owedNow).toBe(2000);
  });

  it("counts deposits held at the house", () => {
    const s = fresh();
    const d = s.deposits.find((x) => x.status === "held");
    if (!d) return;
    expect(depositsHeld(s, d.houseId)).toBeGreaterThanOrEqual(d.amount);
  });
});

describe("quit your 9-5", () => {
  const pay = (s: AppState, houseId: string, on: string, amount: number): Payment => ({ id: `p-${houseId}-${on}`, orgId: s.org.id, houseId, amount, on, forDue: on, method: "cash", createdAt: `${on}T12:00:00.000Z` });

  it("counts months in a row with rent from three houses", () => {
    let s = fresh();
    const ids = ["h-a", "h-b", "h-c"];
    s = { ...s, payments: [] };
    for (const m of ["2026-08", "2026-09", "2026-10"]) for (const id of ids) s.payments.push(pay(s, id, `${m}-03`, 900));
    expect(steadyMonths(s, TODAY)).toBe(3);
    s = { ...s, payments: s.payments.filter((p) => !(p.houseId === "h-c" && p.on.startsWith("2026-09"))) };
    expect(steadyMonths(s, TODAY)).toBe(1);
  });

  it("checks the four signs, with her headings", () => {
    let s = fresh();
    let c = quitCheck(s, TODAY);
    expect(c.signs.map((x) => x.title)).toEqual([...QUIT_SIGNS]);
    expect(c.signs[0].yes).toBeNull(); // no personal budget yet
    expect(c.ready).toBe(false);
    s = setQuit(s, { budget: 1, savings: 10, sign2: { yes: true }, sign3: { yes: true } });
    c = quitCheck(s, TODAY);
    expect(c.signs[0].yes).toBe(c.income >= 1);
    expect(c.signs[1].yes).toBe(true);
    expect(c.ready).toBe(c.houses >= 3 && c.signs.every((x) => x.yes === true));
  });
});
