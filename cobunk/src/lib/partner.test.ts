import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { BLANK_REFERRAL, buildPartnerPage, newReferral, partnerBeds, partnerWrites, referralProblem, referralTaken, takeReferrals, type ReferralInput } from "./partner";

const NOW = "2026-11-27T15:00:00.000Z";
const GOOD: ReferralInput = { ...BLANK_REFERRAL, first: " Dana ", last: "k", phone: "(555) 010-2233", by: "2026-12-15", income: "VA benefits", amount: "1450", note: "Ground floor if possible." };
const ref = (id = "ref-1", caseworkerId = "p-alvarez") => newReferral(GOOD, { id, orgId: "org", caseworkerId, sentBy: "uid-1", now: NOW });

describe("the partner portal", () => {
  it("shows open beds without house numbers", () => {
    const s = seed();
    const beds = partnerBeds(s);
    expect(beds.length).toBeGreaterThan(0);
    for (const b of beds) {
      expect(b.near).not.toMatch(/^\d/);
      expect(b.count).toBeGreaterThan(0);
    }
    const addresses = s.houses.map((h) => h.address);
    expect(JSON.stringify(beds)).not.toContain(addresses.find((a) => /^\d/.test(a)) ?? "~");
  });

  it("holds only that caseworker's referrals, and nothing about members", () => {
    const s = seed();
    const page = buildPartnerPage(s, "p-alvarez")!;
    expect(page.name).toBe("Ms. Alvarez");
    const mine = s.placements.filter((p) => p.caseworkerId === "p-alvarez").map((p) => p.id).sort();
    expect(page.referrals.map((r) => r.id).sort()).toEqual(mine);
    const text = JSON.stringify(page);
    for (const p of s.people.filter((x) => x.roles.includes("member"))) {
      if (p.phone) expect(text).not.toContain(p.phone);
      if (p.email) expect(text).not.toContain(p.email);
    }
  });

  it("has no page for someone who isn't a caseworker", () => {
    const s = seed();
    const other = s.people.find((p) => !p.roles.includes("caseworker"))!;
    expect(buildPartnerPage(s, other.id)).toBeNull();
  });

  it("writes pages that changed and removes ones no longer wanted", () => {
    const s = seed();
    const page = buildPartnerPage(s, "p-alvarez")!;
    expect(partnerWrites(s, ["p-alvarez"], new Map())).toHaveLength(1);
    expect(partnerWrites(s, ["p-alvarez"], new Map([["p-alvarez", page]]))).toHaveLength(0);
    expect(partnerWrites(s, [], new Map([["p-alvarez", page]]))).toEqual([{ kind: "delete", path: ["partnerPages", "p-alvarez"] }]);
  });
});

describe("referrals", () => {
  it("checks the form", () => {
    expect(referralProblem(GOOD)).toBeNull();
    expect(referralProblem({ ...GOOD, first: " " })).toMatch(/first name/);
    expect(referralProblem({ ...GOOD, last: "" })).toMatch(/last name/);
    expect(referralProblem({ ...GOOD, phone: "123" })).toMatch(/phone/);
    expect(referralProblem({ ...GOOD, income: "Lottery" })).toMatch(/income/);
    expect(referralProblem({ ...GOOD, amount: "12.5" })).toMatch(/number/);
  });

  it("trims and uppercases what's sent", () => {
    const r = ref();
    expect(r.first).toBe("Dana");
    expect(r.last).toBe("K");
    expect(Object.keys(r).sort()).toEqual(["amount", "by", "caseworkerId", "createdAt", "first", "id", "income", "last", "note", "orgId", "phone", "sentBy"]);
  });

  it("puts a referral on the waitlist once, even when two team apps take it", () => {
    const s = seed();
    const r = ref();
    const once = takeReferrals(s, [r], NOW);
    expect(referralTaken(once, r.id)).toBe(true);
    const pl = once.placements.find((p) => p.id === "pl-ref-1")!;
    expect(pl.caseworkerId).toBe("p-alvarez");
    expect(once.people.find((p) => p.id === pl.personId)!.name).toBe("Dana K.");
    const twice = takeReferrals(once, [r], NOW);
    expect(twice).toBe(once);
    // Another app taking it from the same starting point makes the same records.
    expect(takeReferrals(s, [r], NOW).placements.map((p) => p.id)).toEqual(once.placements.map((p) => p.id));
    expect(buildPartnerPage(once, "p-alvarez")!.referrals.some((x) => x.id === "pl-ref-1")).toBe(true);
  });

  it("ignores a referral from someone who isn't a caseworker", () => {
    const s = seed();
    const notCw = s.people.find((p) => !p.roles.includes("caseworker"))!;
    expect(takeReferrals(s, [ref("ref-2", notCw.id)], NOW)).toBe(s);
  });
});
