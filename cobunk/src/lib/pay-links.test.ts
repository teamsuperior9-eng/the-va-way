import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { applyPayLinks, newPayLink, payLinkMessage, payLinkProblem, payLinkStatus, unapplied, type PayLink } from "./pay-links";

const NOW = "2026-11-28T15:00:00.000Z";
const TOKEN = "Pa3dEfGhJkLmNpQrStUvWxYz23456789";

/** A placement with a bed chosen, and nobody's deposit held yet. */
function setup(): { s: AppState; placementId: string } {
  const base = seed();
  const p = base.placements.find((x) => x.status === "active" && x.houseId)!;
  return { s: { ...base, deposits: base.deposits.filter((d) => d.personId !== p.personId) }, placementId: p.id };
}

describe("Pay links", () => {
  it("makes a link from the placement's own person and house", () => {
    const { s, placementId } = setup();
    const l = newPayLink(s, { kind: "deposit", placementId, amount: 300, dueOn: "2026-12-15" }, TOKEN, NOW)!;
    const p = s.placements.find((x) => x.id === placementId)!;
    expect(l).toMatchObject({ token: TOKEN, orgId: s.org.id, kind: "deposit", personId: p.personId, houseId: p.houseId, amount: 300, dueOn: "2026-12-15", orgName: s.org.name });
    expect(l.houseAddress).toBe(s.houses.find((h) => h.id === p.houseId)!.address);
    expect(newPayLink(s, { kind: "hold", placementId: "nope", amount: 10 }, TOKEN, NOW)).toBeNull();
  });

  it("checks the amount and date", () => {
    expect(payLinkProblem({ amount: 0 })).toMatch(/amount/);
    expect(payLinkProblem({ amount: 20000 })).toMatch(/up to/);
    expect(payLinkProblem({ amount: 12.345 })).toMatch(/cents/);
    expect(payLinkProblem({ amount: 300, dueOn: "Dec 15" })).toMatch(/date/);
    expect(payLinkProblem({ amount: 300, dueOn: "2026-12-15" })).toBeNull();
  });

  it("says where each link stands", () => {
    const l = { dueOn: "2026-12-01" } as PayLink;
    expect(payLinkStatus(l, "2026-11-30")).toBe("open");
    expect(payLinkStatus(l, "2026-12-02")).toBe("late");
    expect(payLinkStatus({ ...l, paidAt: NOW }, "2026-12-02")).toBe("paid");
    expect(payLinkStatus({ ...l, cancelledAt: NOW }, "2026-12-02")).toBe("cancelled");
  });

  it("a paid deposit ticks the placement, holds the deposit apart and logs it, once", () => {
    const { s, placementId } = setup();
    const l = { ...newPayLink(s, { kind: "deposit", placementId, amount: 300 }, TOKEN, NOW)!, paidAt: NOW, paidBy: "online" as const, method: "card" as const };
    expect(unapplied(s, [l])).toHaveLength(1);
    const a = applyPayLinks(s, [l], NOW);
    const p = a.placements.find((x) => x.id === placementId)!;
    expect(p.checks.deposit).toBe(true);
    expect(a.deposits.filter((d) => d.personId === l.personId && d.status === "held")).toHaveLength(1);
    expect(a.deposits.find((d) => d.personId === l.personId)?.amount).toBe(300);
    expect(a.activities[0].text).toMatch(/Deposit of \$300 paid online/);
    expect(applyPayLinks(a, [l], NOW)).toBe(a);
  });

  it("a hold payment paid by hand ticks the hold, holds no deposit, and unpaid links change nothing", () => {
    const { s, placementId } = setup();
    const open = newPayLink(s, { kind: "hold", placementId, amount: 200 }, TOKEN, NOW)!;
    expect(applyPayLinks(s, [open], NOW)).toBe(s);
    const paid = { ...open, paidAt: NOW, paidBy: "hand" as const, method: "cashapp" as const };
    const a = applyPayLinks(s, [paid], NOW);
    expect(a.placements.find((x) => x.id === placementId)!.checks.hold).toBe(true);
    expect(a.deposits.length).toBe(s.deposits.length);
    expect(a.activities[0].text).toMatch(/Hold payment of \$200 paid by Cash App/);
  });

  it("writes the message to the payer or their caseworker", () => {
    const { s, placementId } = setup();
    const l = newPayLink(s, { kind: "deposit", placementId, amount: 300, dueOn: "2026-12-15" }, TOKEN, NOW)!;
    const me = payLinkMessage(l, "https://x/pay/t", { name: l.payerName, isPayer: true });
    const cw = payLinkMessage(l, "https://x/pay/t", { name: "Carla Case", isPayer: false });
    expect(me.body).toContain("pay your deposit of $300");
    expect(me.body).toContain("https://x/pay/t");
    expect(me.body).toContain("December 15");
    expect(cw.body.startsWith("Hi Carla,")).toBe(true);
    expect(cw.body).toContain(`pay ${l.payerName}'s deposit`);
  });
});
