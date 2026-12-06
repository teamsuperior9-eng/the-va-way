import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { fromSaved } from "./migrate";
import { assemble } from "./cloud/state";
import { setRepairWhose } from "./ops-run";
import { addMemberRepair, appMembers, buildPortal, canon, memberRent, planText, portalWrites, type Portal } from "./portal";
import type { AppState } from "./types";

const NOW = "2026-11-27T15:00:00.000Z";

function member(s: AppState) {
  const a = s.accounts.find((x) => x.personId && x.payer === "member" && !x.endOn)!;
  return { a, id: a.personId! };
}

describe("a member's portal", () => {
  it("carries the company's pay-rent link, when it is an https link", () => {
    const s = seed();
    const { id } = member(s);
    const withLink = { ...s, settings: { ...s.settings, profile: { ...s.settings.profile, payLink: " https://buy.stripe.com/test_rent " } } };
    expect(buildPortal(withLink, id)!.rentLink).toBe("https://buy.stripe.com/test_rent");
    const bad = { ...s, settings: { ...s.settings, profile: { ...s.settings.profile, payLink: "buy.stripe.com/x" } } };
    expect(buildPortal(bad, id)!.rentLink).toBeUndefined();
  });

  it("holds only their own room, rent and requests", () => {
    const s = seed();
    const { a, id } = member(s);
    const p = buildPortal(s, id)!;
    expect(p.name).toBe(s.people.find((x) => x.id === id)!.name);
    expect(p.house?.id).toBe(a.houseId);
    expect(p.account?.id).toBe(a.id);
    expect(p.payments.length).toBeGreaterThan(0);
    for (const pay of p.payments) {
      const full = s.payments.find((x) => x.id === pay.id)!;
      expect(full.personId === id || full.accountId === a.id).toBe(true);
    }
    expect(p.rules.length).toBe(s.settings.houseRules.filter((r) => r.on).length);
    expect(p.payHow).toBe(s.settings.memberApp.payHow);
    // Nothing about the company's money or other people.
    const text = JSON.stringify(p);
    expect(text).not.toContain("monthlyProfit");
    expect(text).not.toContain("lease");
    expect(text).not.toContain("orgId");
    const other = s.people.find((x) => x.id !== id && x.roles.includes("member"))!;
    expect(text).not.toContain(other.name);
  });

  it("has no undefined fields, so it compares equal to what Firestore stores", () => {
    const s = seed();
    const p = buildPortal(s, member(s).id)!;
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
  });

  it("is undefined for someone who isn't in the records", () => {
    expect(buildPortal(seed(), "nobody")).toBeUndefined();
  });

  it("lists the people who can use the member app", () => {
    const s = seed();
    const ids = appMembers(s).map((p) => p.id);
    expect(ids).toContain(member(s).id);
    expect(ids).not.toContain(s.houses.find((h) => h.ownerId)!.ownerId);
  });
});

describe("keeping portals current", () => {
  it("writes new and changed portals, nothing when they match, and removes old ones", () => {
    const s = seed();
    const { id } = member(s);
    const first = portalWrites(s, [id], new Map([["gone", { personId: "gone" }]]));
    expect(first).toEqual([
      { kind: "set", path: ["portal", id], data: buildPortal(s, id) },
      { kind: "delete", path: ["portal", "gone"] },
    ]);
    const saved = new Map<string, unknown>([[id, JSON.parse(JSON.stringify(buildPortal(s, id)))]]);
    expect(portalWrites(s, [id], saved)).toEqual([]);
    const changed = { ...s, settings: { ...s.settings, memberApp: { payHow: "Money order to Max." } } };
    const w = portalWrites(changed, [id], saved);
    expect(w).toHaveLength(1);
    expect((w[0] as unknown as { data: Portal }).data.payHow).toBe("Money order to Max.");
  });

  it("compares documents whatever order their fields are in", () => {
    expect(canon({ b: 1, a: { d: [1, 2], c: "x" } })).toBe(canon({ a: { c: "x", d: [1, 2] }, b: 1 }));
    expect(canon({ a: 1, b: undefined })).toBe(canon({ a: 1 }));
    expect(canon({ a: [1, 2] })).not.toBe(canon({ a: [2, 1] }));
  });
});

describe("rent as the member sees it", () => {
  const base = (over: Partial<Portal> = {}): Portal => ({
    personId: "p1", name: "Roy", orgName: "Sunrise", rules: [], payHow: "", graceDays: 2, lateFee: 25, repairs: [], payments: [],
    house: { id: "oak", address: "77 Oak Ct", city: "Riverside", bed: "2A" },
    account: { id: "ra1", plan: "weekly", amount: 200, dueDay: 5, startOn: "2026-10-01", payer: "member", autopay: false },
    ...over,
  });

  it("shows what's owed, late past the grace days, and what's next", () => {
    // Fridays. Nov 20 and Nov 27 are due; Nov 20 is paid, Nov 27 is due today.
    const p = base({ payments: [{ id: "x", amount: 200, on: "2026-11-20", forDue: "2026-11-20", method: "cash" }], account: { ...base().account!, startOn: "2026-11-14" } });
    const r = memberRent(p, "2026-11-27")!;
    expect(r.owed.map((d) => d.due)).toEqual(["2026-11-27"]);
    expect(r.owedTotal).toBe(200);
    expect(r.late).toEqual([]);
    expect(r.next?.due).toBe("2026-12-04");
    const later = memberRent(p, "2026-11-30")!;
    expect(later.late.map((d) => d.due)).toEqual(["2026-11-27"]);
  });

  it("counts part payments and the pro-rated first payment", () => {
    const p = base({
      account: { ...base().account!, startOn: "2026-11-18", first: { due: "2026-11-18", amount: 60 } },
      payments: [{ id: "f", amount: 60, on: "2026-11-18", forDue: "2026-11-18", method: "cash" }, { id: "g", amount: 50, on: "2026-11-21", forDue: "2026-11-20", method: "cash" }],
    });
    const r = memberRent(p, "2026-11-21")!;
    expect(r.rows[0]).toMatchObject({ due: "2026-11-18", amount: 60, status: "paid", label: "First payment, pro-rated" });
    expect(r.owed).toEqual([expect.objectContaining({ due: "2026-11-20", paid: 50, status: "due" })]);
    expect(r.owedTotal).toBe(150);
  });

  it("says the plan in words", () => {
    expect(planText({ plan: "weekly", amount: 200, dueDay: 5 })).toBe("$200 every week, due Friday");
    expect(planText({ plan: "monthly", amount: 850, dueDay: 1 })).toBe("$850 a month, due on day 1");
  });

  it("is empty without a rent plan", () => {
    expect(memberRent(base({ account: undefined }), "2026-11-27")).toBeNull();
  });
});

describe("repair requests from the member app", () => {
  it("land in Upkeep as a new request from that member, ours to fix until we say otherwise", () => {
    const s = seed();
    const { a, id } = member(s);
    const next = addMemberRepair(s, id, { title: "  Sink drips ", where: "Kitchen", note: "Since Monday" }, NOW);
    const r = next.repairs[0];
    expect(r).toMatchObject({ title: "Sink drips", where: "Kitchen", note: "Since Monday", from: "member", whose: "ours", status: "new", memberId: id, houseId: a.houseId, orgId: s.org.id });
    expect(next.repairs.length).toBe(s.repairs.length + 1);
    expect(buildPortal(next, id)!.repairs[0]).toMatchObject({ title: "Sink drips", status: "new" });
    expect(setRepairWhose(next, r.id, "landlord").repairs[0].whose).toBe("landlord");
  });

  it("need a title", () => {
    const s = seed();
    expect(addMemberRepair(s, member(s).id, { title: "  " }, NOW)).toBe(s);
  });
});

describe("member app settings", () => {
  it("are filled in for data saved before the member app", () => {
    const s = seed();
    const old = { ...s, settings: { ...s.settings, memberApp: undefined } };
    expect(fromSaved(JSON.parse(JSON.stringify(old)))!.settings.memberApp.payHow).toBe(s.settings.memberApp.payHow);
    expect(assemble(s.org, { settings: { deposit: 1 } }, {}).settings.memberApp.payHow).toBe(s.settings.memberApp.payHow);
    expect(assemble(s.org, { settings: { memberApp: { payHow: "Cash App" } } }, {}).settings.memberApp.payHow).toBe("Cash App");
  });
});
