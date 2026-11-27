import { describe, expect, it } from "vitest";
import { currentAccount, dueDates, dueRows, MAX_DUES, onlinePayments, partsText, readParts, toPay, total, type Schedule } from "./rent";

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
