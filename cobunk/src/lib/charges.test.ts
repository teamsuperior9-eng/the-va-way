import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { lateRows, rentReminder, rentRows } from "./money";
import { addCharge, addLateFee, addLateFees, chargeProblem, lateFeesToAdd, lateId, setAutoLate, waiveCharge } from "./charges";
import { moveInCharges, recordPayment } from "./ops-run";
import { completePlacementStep, updatePlacement } from "./ops-fill";
import { buildPortal, memberRent } from "./portal";
import { PLACEMENT_BOOK } from "./book-checks";

const NOW = "2026-11-27T18:00:00.000Z";
const TODAY = "2026-11-27";
const PLACEMENT_DONE = Object.fromEntries(Object.values(PLACEMENT_BOOK).flat().map((c) => [c.key, true]));

/** The sample company with a $25 late fee set (companies start with none). */
const withFee = (): AppState => {
  const s = seed();
  return { ...s, settings: { ...s.settings, money: { ...s.settings.money, lateFee: 25 } } };
};

/** The seed's first late rent a member pays themselves. */
function lateOne(s: AppState) {
  const r = lateRows(s, TODAY).find((x) => x.account?.payer === "member" && x.person);
  if (!r) throw new Error("The seed has no late rent");
  return r;
}

describe("late fees", () => {
  it("are never added while no late fee is set", () => {
    const s0 = seed();
    expect(s0.settings.money.lateFee).toBe(0);
    const r = lateOne(s0);
    expect(addLateFee(s0, r.account!.id, r.due, NOW)).toBe(s0);
    const on: AppState = { ...s0, settings: { ...s0.settings, money: { ...s0.settings.money, autoLateFrom: "2026-09-01" } } };
    expect(lateFeesToAdd(on, NOW)).toEqual([]);
  });

  it("are added once per late rent, at the fee in Money › Plans, and owed like rent", () => {
    const s0 = withFee();
    const r = lateOne(s0);
    const s = addLateFee(s0, r.account!.id, r.due, NOW);
    const c = s.accounts.find((a) => a.id === r.account!.id)!.charges!.find((x) => x.id === lateId(r.due))!;
    expect(c).toMatchObject({ kind: "late", label: "Late fee", amount: s0.settings.money.lateFee, due: TODAY, forDue: r.due });
    expect(addLateFee(s, r.account!.id, r.due, NOW)).toBe(s);
    const row = rentRows(s, TODAY, TODAY, TODAY).find((x) => x.charge?.id === c.id)!;
    expect(row).toMatchObject({ amount: c.amount, paid: 0, status: "due" });
    expect(row.label).toMatch(/^Late fee for /);
    // The reminder for the rent no longer warns about a fee that's already on the account.
    expect(rentReminder(s, rentRows(s, r.due, r.due, TODAY).find((x) => x.key === r.key)!)).not.toMatch(/late fee applies/);
  });

  it("go on by themselves only when Plans says so, and only for rent late after that day", () => {
    const s0 = withFee();
    expect(lateFeesToAdd(s0, NOW)).toEqual([]);
    // Turned on today: rent that was already late doesn't get a fee.
    expect(lateFeesToAdd(setAutoLate(s0, true, NOW), NOW)).toEqual([]);
    // Turned on a while back: it does, once.
    const on: AppState = { ...s0, settings: { ...s0.settings, money: { ...s0.settings.money, autoLateFrom: "2026-09-01" } } };
    const todo = lateFeesToAdd(on, NOW);
    expect(todo.length).toBeGreaterThan(0);
    const after = addLateFees(on, NOW);
    expect(lateFeesToAdd(after, NOW)).toEqual([]);
    expect(addLateFees(after, NOW)).toBe(after);
    // Off again.
    expect(setAutoLate(on, false, NOW).settings.money.autoLateFrom).toBeUndefined();
  });

  it("can be waived, and a waived fee isn't added again or owed", () => {
    const s0 = withFee();
    const r = lateOne(s0);
    const s1 = addLateFee(s0, r.account!.id, r.due, NOW);
    const s = waiveCharge(s1, r.account!.id, lateId(r.due), NOW);
    expect(s.accounts.find((a) => a.id === r.account!.id)!.charges![0].waived).toBe(NOW);
    expect(rentRows(s, TODAY, TODAY, TODAY).some((x) => x.charge)).toBe(false);
    const on: AppState = { ...s, settings: { ...s.settings, money: { ...s.settings.money, autoLateFrom: "2026-09-01" } } };
    expect(lateFeesToAdd(on, NOW).some((x) => x.accountId === r.account!.id && x.due === r.due)).toBe(false);
  });
});

describe("one-time fees", () => {
  it("are checked, added to a member's rent, and paid on their own, not toward rent", () => {
    expect(chargeProblem({ label: "", amount: 10, due: TODAY })).toBeTruthy();
    expect(chargeProblem({ label: "Admin fee", amount: 0, due: TODAY })).toBeTruthy();
    expect(chargeProblem({ label: "Admin fee", amount: 150, due: TODAY })).toBeNull();
    const s0 = seed();
    const a = s0.accounts.find((x) => x.personId && x.payer === "member" && !x.endOn)!;
    const s1 = addCharge(s0, a.id, { label: " Admin fee ", amount: 150, due: TODAY }, NOW);
    const c = s1.accounts.find((x) => x.id === a.id)!.charges![0];
    expect(c).toMatchObject({ kind: "fee", label: "Admin fee", amount: 150, due: TODAY });
    const rentBefore = rentRows(s1, TODAY, TODAY, TODAY).filter((x) => x.account?.id === a.id && !x.charge).map((x) => x.paid);
    const s = recordPayment(s1, { accountId: a.id, amount: 150, on: TODAY, forDue: TODAY, method: "cash", charge: c.id }, NOW);
    const rows = rentRows(s, TODAY, TODAY, TODAY).filter((x) => x.account?.id === a.id);
    expect(rows.find((x) => x.charge)).toMatchObject({ paid: 150, status: "paid" });
    expect(rows.filter((x) => !x.charge).map((x) => x.paid)).toEqual(rentBefore);
    // A fee that's paid can't be waived.
    expect(waiveCharge(s, a.id, c.id, NOW)).toBe(s);
  });

  it("show in the member app and are covered by paying online", () => {
    const s0 = seed();
    const a = s0.accounts.find((x) => x.personId && x.payer === "member" && !x.endOn)!;
    const s = addCharge(s0, a.id, { label: "Admin fee", amount: 150, due: TODAY }, NOW);
    const portal = buildPortal(s, a.personId!)!;
    expect(portal.account?.charges?.[0]).toMatchObject({ label: "Admin fee", amount: 150 });
    const rent = memberRent(portal, TODAY)!;
    expect(rent.rows.find((r) => r.charge)).toMatchObject({ label: "Admin fee", amount: 150 });
    expect(rent.pay.find((p) => p.charge)).toMatchObject({ due: TODAY, amount: 150 });
  });

  it("from Money › Plans are owed on move-in day, on the first move-in only", () => {
    expect(moveInCharges([{ label: "Admin fee", amount: 150 }, { label: " ", amount: 5 }], "2026-12-20", NOW)).toEqual([{ id: "movein-1", kind: "fee", label: "Admin fee", amount: 150, due: "2026-12-20", addedAt: NOW }]);
    let s = seed();
    s = { ...s, settings: { ...s.settings, money: { ...s.settings.money, fees: [{ label: "Admin fee", amount: 150 }] } } };
    s = updatePlacement(s, "pl-derrick", (p) => ({ ...p, checks: { ...p.checks, ...PLACEMENT_DONE, agreement: true, deposit: true } }), NOW);
    s = completePlacementStep(s, "pl-derrick", NOW).state;
    s = updatePlacement(s, "pl-derrick", (p) => ({ ...p, checks: { ...p.checks, keys: true, walkthrough: true } }), NOW);
    s = completePlacementStep(s, "pl-derrick", NOW).state;
    const a = s.accounts.find((x) => x.personId === "p-derrick")!;
    expect(a.charges).toEqual([expect.objectContaining({ label: "Admin fee", amount: 150, due: a.first!.due })]);
  });
});
