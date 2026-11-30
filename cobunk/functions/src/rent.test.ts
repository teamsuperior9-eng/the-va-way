import { describe, expect, it } from "vitest";
import { currentAccount, dueDates, dueRows, MAX_DUES, onlinePayments, partsText, readParts, toPay, total, type Schedule } from "./rent";
import { checkoutParams } from "./stripe";

const monthly: Schedule = { id: "acc-1", plan: "monthly", amount: 900, dueDay: 1, startOn: "2026-06-01" };

describe("rent schedules", () => {
  it("fall on the due day, clamped to short months, and on the right weekday", () => {
    expect(dueDates(monthly, "2026-10-15", "2026-12-31")).toEqual(["2026-11-01", "2026-12-01"]);
    expect(dueDates({ ...monthly, dueDay: 31 }, "2027-02-01", "2027-02-28")).toEqual(["2027-02-28"]);
    // 2026-11-27 is a Friday; weekly on Fridays (5).
    expect(dueDates({ ...monthly, plan: "weekly", amount: 225, dueDay: 5, startOn: "2026-11-01" }, "2026-11-20", "2026-12-05")).toEqual(["2026-11-20", "2026-11-27", "2026-12-04"]);
    expect(dueDates({ ...monthly, endOn: "2026-11-15" }, "2026-10-15", "2026-12-31")).toEqual(["2026-11-01"]);
  });

  it("picks the account someone pays on now", () => {
    const a = [{ id: "old", personId: "p", startOn: "2025-01-01", endOn: "2025-12-31" }, { id: "new", personId: "p", startOn: "2026-01-01" }, { id: "x", personId: "q", startOn: "2026-05-01" }];
    expect(currentAccount(a, "p")?.id).toBe("new");
    expect(currentAccount(a.slice(0, 1), "p")?.id).toBe("old");
    expect(currentAccount(a, "nobody")).toBeUndefined();
  });
});

describe("what paying online covers", () => {
  it("is everything owed now, oldest first, minus what was paid", () => {
    const rows = dueRows(monthly, [{ amount: 900, forDue: "2026-09-01" }, { amount: 900, forDue: "2026-10-01" }, { amount: 400, forDue: "2026-11-01" }], "2026-11-27", 2);
    expect(rows.find((r) => r.due === "2026-11-01")).toMatchObject({ paid: 400, status: "late" });
    expect(toPay(rows, "2026-11-27")).toEqual([{ due: "2026-11-01", amount: 500 }]);
    const behind = dueRows(monthly, [], "2026-11-27", 2);
    const parts = toPay(behind, "2026-11-27");
    expect(parts.map((p) => p.due)).toEqual(["2026-09-01", "2026-10-01", "2026-11-01"]);
    expect(total(parts)).toBe(2700);
  });

  it("is the next rent, early, when nothing is owed", () => {
    const rows = dueRows(monthly, [{ amount: 900, forDue: "2026-11-01" }, { amount: 900, forDue: "2026-10-01" }, { amount: 900, forDue: "2026-09-01" }], "2026-11-27", 2);
    expect(toPay(rows, "2026-11-27")).toEqual([{ due: "2026-12-01", amount: 900 }]);
  });

  it("uses the pro-rated first payment and never covers more than a handful of due dates", () => {
    const first = { ...monthly, startOn: "2026-11-20", first: { due: "2026-11-20", amount: 330 } };
    expect(toPay(dueRows(first, [], "2026-11-27", 2), "2026-11-27")).toEqual([{ due: "2026-11-20", amount: 330 }]);
    const weekly: Schedule = { id: "w", plan: "weekly", amount: 200, dueDay: 5, startOn: "2026-08-01" };
    expect(toPay(dueRows(weekly, [], "2026-11-27", 2), "2026-11-27")).toHaveLength(MAX_DUES);
  });

  it("is saved as one payment per due date, with ids that repeat for the same checkout", () => {
    const parts = [{ due: "2026-10-01", amount: 900 }, { due: "2026-11-01", amount: 500 }];
    const a = onlinePayments({ orgId: "org", account: { id: "acc-1", personId: "p-roy", houseId: "oak" }, parts, session: "cs_test_abc", method: "card", now: "2026-11-27T18:00:00.000Z" });
    expect(a).toHaveLength(2);
    expect(a[0]).toMatchObject({ id: "pay-online-cs_test_abc-0", accountId: "acc-1", personId: "p-roy", houseId: "oak", amount: 900, forDue: "2026-10-01", method: "card", label: "Paid online", online: { session: "cs_test_abc" } });
    expect(onlinePayments({ orgId: "org", account: { id: "acc-1", houseId: "oak" }, parts, session: "cs_test_abc", method: "card", now: "2026-11-28T09:00:00.000Z" }).map((p) => p.id)).toEqual(a.map((p) => p.id));
    const t = onlinePayments({ orgId: "org", account: { id: "acc-1", houseId: "oak" }, parts, session: "test-1", method: "card", now: "2026-11-27T18:00:00.000Z", test: true });
    expect(t[0].label).toMatch(/no money moved/);
    expect(t[0].online).toEqual({ session: "test-1", test: true });
  });

  it("are carried through Stripe as text and read back safely", () => {
    const parts = [{ due: "2026-10-01", amount: 900 }, { due: "2026-11-01", amount: 512.5 }];
    expect(readParts(partsText(parts))).toEqual(parts);
    expect(readParts("2026-10-01:900,nonsense,2026-11-01:-5,../x:1")).toEqual([{ due: "2026-10-01", amount: 900 }]);
    expect(readParts(undefined)).toEqual([]);
  });
});

describe("charges on the account (late fees, one-time fees)", () => {
  const fee = { id: "late-2026-11-01", kind: "late" as const, label: "Late fee", amount: 25, due: "2026-11-04", forDue: "2026-11-01", addedAt: "2026-11-04T10:00:00.000Z" };
  const withFee: Schedule = { ...monthly, charges: [fee, { ...fee, id: "fee-x", kind: "fee", label: "Lost key", amount: 40, waived: "2026-11-05T10:00:00.000Z" }] };

  it("are owed like rent, paid on their own, and gone once waived", () => {
    const rows = dueRows(withFee, [{ amount: 900, forDue: "2026-11-01" }, { amount: 10, forDue: "2026-11-04", charge: fee.id }], "2026-11-27", 2);
    expect(rows.find((r) => r.due === "2026-11-01" && !r.charge)).toMatchObject({ paid: 900, status: "paid" });
    expect(rows.find((r) => r.charge === fee.id)).toMatchObject({ amount: 25, paid: 10, status: "late", label: "Late fee" });
    expect(rows.some((r) => r.charge === "fee-x")).toBe(false);
    // A payment for a fee never counts toward rent due the same day.
    const sameDay: Schedule = { ...monthly, charges: [{ ...fee, due: "2026-11-01" }] };
    expect(dueRows(sameDay, [{ amount: 25, forDue: "2026-11-01", charge: fee.id }], "2026-11-27", 2).find((r) => !r.charge && r.due === "2026-11-01")).toMatchObject({ paid: 0, status: "late" });
  });

  it("are covered by paying online, and the checkout remembers which charge each part pays", () => {
    const rows = dueRows(withFee, [{ amount: 900, forDue: "2026-11-01" }], "2026-11-27", 2);
    const parts = toPay(rows, "2026-11-27");
    expect(parts).toContainEqual({ due: "2026-11-04", amount: 25, charge: fee.id, label: "Late fee" });
    const text = partsText(parts);
    expect(readParts(text)).toEqual(parts.map((p) => ({ due: p.due, amount: p.amount, ...(p.charge ? { charge: p.charge } : {}) })));
    expect(checkoutParams({ orgName: "Sunrise", houseAddress: "", parts, partsText: text, meta: { orgId: "o", personId: "p", accountId: "acc-1" }, returnTo: "https://cobunk.com" }).line_items)
      .toContainEqual(expect.objectContaining({ price_data: expect.objectContaining({ product_data: expect.objectContaining({ name: "Late fee, due 2026-11-04" }) }) }));
    expect(readParts("2026-11-04:25:bad id!")).toEqual([]);
    const pays = onlinePayments({ orgId: "o", account: { id: "acc-1", houseId: "h" }, parts, session: "cs_1", method: "card", now: "2026-11-27T12:00:00.000Z" });
    expect(pays.find((x) => x.forDue === "2026-11-04")).toMatchObject({ charge: fee.id, amount: 25 });
    expect(pays.find((x) => x.forDue !== "2026-11-04")?.charge).toBeUndefined();
  });
});
