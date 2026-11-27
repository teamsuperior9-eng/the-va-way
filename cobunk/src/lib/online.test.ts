import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { payOnlineSample, settleOnline, unsettled } from "./online";
import { buildPortal, memberRent } from "./portal";
import { onlinePayments } from "../../functions/src/rent";
import { dayString } from "./ops";
import type { AppState } from "./types";

const NOW = new Date().toISOString();
const TODAY = dayString(new Date());

/** A sample member who pays their own rent and owes or has rent coming up. */
function payer(s: AppState) {
  for (const a of s.accounts.filter((x) => x.personId && !x.endOn && x.payer === "member")) {
    const p = buildPortal(s, a.personId!);
    const r = p && memberRent(p, TODAY);
    if (r?.pay.length) return { account: a, rent: r };
  }
  throw new Error("no sample member pays their own rent");
}

describe("rent paid online", () => {
  it("in sample mode pays what's owed (or the next rent), with no money moved", () => {
    const s = seed();
    const { account, rent } = payer(s);
    const r = payOnlineSample(s, account.personId!, NOW);
    expect(r.amount).toBe(rent.payTotal);
    const added = r.state.payments.filter((p) => p.online);
    expect(added.map((p) => [p.forDue, p.amount])).toEqual(rent.pay.map((p) => [p.due, p.amount]));
    expect(added.every((p) => p.online?.test && p.online.settled && p.accountId === account.id)).toBe(true);
    expect(r.state.activities[0].text).toMatch(/^Rent paid online: .*Test: no money moved\.$/);
    // Paid up now: the next payment would be the next rent, early.
    const after = memberRent(buildPortal(r.state, account.personId!)!, TODAY)!;
    expect(after.owed).toHaveLength(0);
  });

  it("settles payments the server saved once: logs them, clears the late flag and reminder", () => {
    const s0 = seed();
    const { account, rent } = payer(s0);
    const s: AppState = {
      ...s0,
      houses: s0.houses.map((h) => (h.id === account.houseId ? { ...h, rooms: h.rooms.map((rm) => ({ ...rm, beds: rm.beds.map((b) => (b.id === account.bedId ? { ...b, late: true } : b)) })) } : h)),
      payments: [...s0.payments, ...onlinePayments({ orgId: s0.org.id, account, parts: rent.pay, session: "cs_live_1", method: "card", now: NOW })],
    };
    expect(unsettled(s)).toHaveLength(rent.pay.length);
    const a = settleOnline(s, NOW);
    expect(unsettled(a)).toHaveLength(0);
    const logs = a.activities.filter((x) => x.text.startsWith("Rent paid online"));
    expect(logs).toHaveLength(1);
    expect(logs[0].id).toBe(`a-pay-online-cs_live_1-0`);
    if (account.bedId) {
      const bed = a.houses.find((h) => h.id === account.houseId)!.rooms.flatMap((r) => r.beds).find((b) => b.id === account.bedId)!;
      expect(bed.late).toBe(false);
    }
    // Settling again (another team app) changes nothing.
    expect(settleOnline(a, NOW)).toBe(a);
  });
});
