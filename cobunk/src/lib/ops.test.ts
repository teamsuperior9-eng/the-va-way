import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { addLead, completeStep, logCall, missingForStep, startDeal, totals, updateDeal, updateHouse } from "./ops";
import { DEAL_BOOK } from "./book-checks";

// The operating manual's checks on every deal step, all ticked (book-checks.test.ts covers them).
const BOOK_DONE = Object.fromEntries(Object.values(DEAL_BOOK).flat().map((c) => [c.key, true]));

const NOW = "2026-11-26T18:00:00.000Z";

describe("sample data", () => {
  it("adds up to the street on the landing page: 31 of 34 beds, $27,900", () => {
    const t = totals(seed());
    expect(t.filled).toBe(31);
    expect(t.total).toBe(34);
    expect(t.rent).toBe(27900);
    expect(t.late).toBe(2);
  });

  it("links every lead, deal and bed to records that exist", () => {
    const s = seed();
    const ids = new Set(s.people.map((p) => p.id));
    for (const l of s.leads) expect(ids.has(l.personId)).toBe(true);
    for (const d of s.deals) expect(ids.has(d.ownerId)).toBe(true);
    for (const h of s.houses) for (const r of h.rooms) for (const b of r.beds) if (b.memberId) expect(ids.has(b.memberId)).toBe(true);
    for (const t of s.tasks) if (t.personId) expect(ids.has(t.personId)).toBe(true);
  });
});

describe("addLead", () => {
  const input = { address: "5 Larch Ct", city: "Riverside", bedrooms: 4, askingRent: 1600, source: "listing" as const, ownerName: "Nina V.", phone: "(555) 222-1000", textOk: false };

  it("creates a person, a house and a lead", () => {
    const s0 = seed();
    const { state, leadId, reused } = addLead(s0, input, NOW);
    expect(reused).toEqual({ person: false, house: false });
    expect(state.people.length).toBe(s0.people.length + 1);
    const lead = state.leads.find((l) => l.id === leadId)!;
    expect(state.houses.find((h) => h.id === lead.houseId)?.address).toBe("5 Larch Ct");
  });

  it("reuses the person when the phone matches, and the house when the address matches", () => {
    const s0 = seed();
    const a = addLead(s0, { ...input, phone: "555.019.4410", ownerName: "Paul Rivera" }, NOW);
    expect(a.reused.person).toBe(true);
    expect(a.state.people.length).toBe(s0.people.length);
    const b = addLead(s0, { ...input, address: "2210 cedar rd", phone: "" }, NOW);
    expect(b.reused.house).toBe(true);
    expect(b.leadId).toBe("l-cedar");
  });
});

describe("guided deal", () => {
  it("walks a new lead from first call to a signed lease", () => {
    let s = seed();
    s = logCall(s, "l-aspen", "interested", "Wants steady rent.", NOW);
    expect(s.leads.find((l) => l.id === "l-aspen")!.attempts).toBe(1);

    const started = startDeal(s, "l-aspen", NOW);
    s = started.state;
    const id = started.dealId;
    s = updateDeal(s, id, (d) => ({ ...d, checks: BOOK_DONE }), NOW);
    expect(s.houses.find((h) => h.id === "aspen")!.status).toBe("deal");
    expect(startDeal(s, "l-aspen", NOW).dealId).toBe(id); // no duplicate deals

    // Step 1: lead found — the records already have what it needs.
    expect(missingForStep(s, id)).toEqual([]);
    s = completeStep(s, id, NOW).state;
    expect(s.tasks.some((t) => t.title === "Call Mike S. about 14 Aspen Dr")).toBe(true);

    // Step 2: the call logged in Leads carries over; the rest blocks until answered.
    expect(s.deals.find((d) => d.id === id)!.fields.callOutcome).toBe("Interested");
    const blocked = completeStep(s, id, NOW);
    expect(blocked.missing).toEqual(["Open to renting by the room?", "Best time to tour"]);
    expect(blocked.state).toBe(s);
    s = updateDeal(s, id, (d) => ({ ...d, fields: { ...d.fields, callOutcome: "Interested", openToRooms: "Yes", tourTime: "Friday 4pm" } }), NOW);
    s = completeStep(s, id, NOW).state;

    // Step 3: numbers save profit to the house record.
    s = completeStep(s, id, NOW).state;
    expect(s.houses.find((h) => h.id === "aspen")!.monthlyProfit).toBeGreaterThan(0);

    // Step 4: tour needs every must-have.
    s = updateDeal(s, id, (d) => ({ ...d, tour: { bedrooms: true, egress: true, smoke: true, bath: true } }), NOW);
    expect(completeStep(s, id, NOW).missing).toContain("Must-haves");
    s = updateDeal(s, id, (d) => ({ ...d, tour: { ...d.tour, repairs: true } }), NOW);
    s = completeStep(s, id, NOW).state;

    // Step 5: offer must be sent.
    expect(completeStep(s, id, NOW).missing).toContain("Offer sent");
    s = updateDeal(s, id, (d) => ({ ...d, offer: { ...d.offer, sentAt: NOW } }), NOW);
    s = completeStep(s, id, NOW).state;

    // Step 6: sign → launch.
    s = updateDeal(s, id, (d) => ({ ...d, fields: { ...d.fields, leaseSigned: "Yes", permissionSigned: "Yes", leaseStart: "2026-12-15" } }), NOW);
    s = completeStep(s, id, NOW).state;
    const deal = s.deals.find((d) => d.id === id)!;
    const house = s.houses.find((h) => h.id === "aspen")!;
    expect(deal.status).toBe("signed");
    expect(deal.completed).toEqual([0, 1, 2, 3, 4, 5]);
    expect(house.status).toBe("launching");
    expect(house.rooms.flatMap((r) => r.beds).length).toBe(4);
    expect(s.people.find((p) => p.id === "p-mike")!.roles).toContain("landlord");
    expect(house.rooms.flatMap((r) => r.beds).every((b) => b.status === "setup")).toBe(true);
    // Signing hands the house to the guided launch, with the lease step already done.
    const launch = s.launches.find((l) => l.houseId === "aspen")!;
    expect(launch).toMatchObject({ dealId: id, step: 1, completed: [0], status: "active" });
    expect(launch.fields.openDate).toBe("2027-01-03");
    expect(s.tasks.some((t) => t.launchId === launch.id && t.title.startsWith("City rules & insurance"))).toBe(true);
  });

  it("runs a buy-mode deal (58 Willow Way) with purchase steps", () => {
    let s = seed();
    const id = "d-willow";
    s = updateDeal(s, id, (d) => ({ ...d, checks: BOOK_DONE }), NOW);
    s = updateDeal(s, id, (d) => ({ ...d, fields: { ...d.fields, callOutcome: "Interested", openToRooms: "Yes", tourTime: "Monday" } }), NOW);
    s = completeStep(s, id, NOW).state; // call
    expect(missingForStep(s, id)).toEqual([]); // numbers come from the buy inputs
    s = completeStep(s, id, NOW).state;
    expect(s.houses.find((h) => h.id === "willow")!.monthlyProfit).toBeGreaterThan(0);
    s = updateDeal(s, id, (d) => ({ ...d, tour: { bedrooms: true, egress: true, smoke: true, bath: true, repairs: true } }), NOW);
    s = completeStep(s, id, NOW).state; // tour
    expect(missingForStep(s, id)).toContain("Offer price");
    s = updateDeal(s, id, (d) => ({ ...d, fields: { ...d.fields, offerPrice: "120000" }, offer: { ...d.offer, sentAt: NOW } }), NOW);
    s = completeStep(s, id, NOW).state; // offer
    expect(missingForStep(s, id)).toEqual(["Purchase agreement signed", "Closing date"]);
    s = updateDeal(s, id, (d) => ({ ...d, fields: { ...d.fields, purchaseSigned: "Yes", closingDate: "2027-01-10" } }), NOW);
    s = completeStep(s, id, NOW).state;
    expect(s.deals.find((d) => d.id === id)!.status).toBe("signed");
    expect(s.houses.find((h) => h.id === "willow")!.rooms.length).toBe(4);
    expect(s.people.find((p) => p.id === "p-dana")!.roles).not.toContain("landlord");
  });

  it("uses the house record for the first step", () => {
    let s = seed();
    s = startDeal(s, "l-hickory", NOW).state;
    const id = s.deals[s.deals.length - 1].id;
    s = updateHouse(s, "hickory", { askingRent: undefined });
    expect(missingForStep(s, id)).toContain("Asking rent");
  });
});
