import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { addressKey, guessColumns, guessKind, importPayouts, importRooms, matchHouse, parseAmount, parseCsv, parseDate, planPayouts, planRooms } from "./padsplit";

const NOW = "2026-11-27T15:00:00.000Z";

const PAYOUTS = `Payout Date,Property Address,Room,Amount,Payout ID
11/03/2026,"1420 Maple Avenue, Riverside, CA",Room 1,"$1,020.50",PO-881
11/03/2026,"1420 Maple Avenue, Riverside, CA",Room 2,$980.00,PO-882
11/10/2026,1420 Maple Ave,Room 1,($35.00),PO-883
11/10/2026,99 Nowhere Rd,Room 1,$500.00,PO-884
bad date,1420 Maple Ave,Room 1,$500.00,PO-885
`;

describe("reading a PadSplit CSV", () => {
  it("reads quotes, commas inside quotes and Windows line endings", () => {
    const rows = parseCsv('a,b\r\n"1,2","say ""hi"""\r\n\r\n3,4');
    expect(rows).toEqual([["a", "b"], ["1,2", 'say "hi"'], ["3", "4"]]);
  });

  it("guesses what each column holds", () => {
    const [head] = parseCsv(PAYOUTS);
    expect(guessKind(head)).toBe("payouts");
    expect(guessColumns(head, "payouts")).toEqual({ reference: 4, date: 0, amount: 3, property: 1, room: 2 });
    const rooms = ["Property", "Room Name", "Weekly Price", "Status"];
    expect(guessKind(rooms)).toBe("rooms");
    expect(guessColumns(rooms, "rooms")).toEqual({ property: 0, room: 1, price: 2, status: 3 });
  });

  it("reads money and dates the ways reports write them", () => {
    expect(parseAmount("$1,020.50")).toBe(1020.5);
    expect(parseAmount("(35.00)")).toBe(-35);
    expect(parseAmount("-12")).toBe(-12);
    expect(parseAmount("n/a")).toBeNaN();
    expect(parseDate("2026-11-03")).toBe("2026-11-03");
    expect(parseDate("11/3/2026")).toBe("2026-11-03");
    expect(parseDate("11/3/26")).toBe("2026-11-03");
    expect(parseDate("Nov 3, 2026")).toBe("2026-11-03");
    expect(parseDate("2/30/2026")).toBeNull();
    expect(parseDate("soon")).toBeNull();
  });

  it("matches a property to a house by number and street", () => {
    const s = seed();
    expect(addressKey("1420 Maple Avenue, Riverside, CA")).toBe("1420 maple");
    expect(matchHouse(s.houses, "1420 MAPLE AVE.")?.id).toBe("maple");
    expect(matchHouse(s.houses, "99 Nowhere Rd")).toBeUndefined();
  });
});

describe("importing payouts", () => {
  it("adds each payout once as a PadSplit payment, and says why rows were left out", () => {
    const s = seed();
    const [head, ...rows] = parseCsv(PAYOUTS);
    const plan = planPayouts(s, rows, guessColumns(head, "payouts"));
    expect(plan.rows.map((r) => [r.houseId, r.on, r.amount])).toEqual([["maple", "2026-11-03", 1020.5], ["maple", "2026-11-03", 980]]);
    expect(plan.skipped.map((x) => x.line)).toEqual([4, 5, 6]);
    expect(plan.skipped[1].why).toMatch(/Nowhere/);

    const { state, added, total } = importPayouts(s, plan, NOW);
    expect(added).toBe(2);
    expect(total).toBe(2000.5);
    const mine = state.payments.filter((p) => p.id.startsWith("pay-ps-"));
    expect(mine).toHaveLength(2);
    expect(mine.every((p) => p.method === "padsplit" && p.accountId === "ra-maple" && p.houseId === "maple")).toBe(true);
    expect(mine[0].label).toBe("PadSplit payout · Room 1 · PO-881");
    expect(state.activities[0].text).toMatch(/Imported 2 PadSplit payouts \(\$2,000.5\) for 1420 Maple Ave/);

    // The same file again changes nothing.
    const again = planPayouts(state, rows, guessColumns(head, "payouts"));
    expect(again.rows.every((r) => r.dupe)).toBe(true);
    expect(importPayouts(state, again, NOW).state).toBe(state);
  });

  it("uses the house you pick when the report has no property column, and sets up its PadSplit account", () => {
    const s = seed();
    const rows = parseCsv("Date,Net\n2026-11-02,700\n2026-11-09,700");
    const plan = planPayouts(s, rows.slice(1), guessColumns(rows[0], "payouts"), "oak");
    expect(plan.rows).toHaveLength(2);
    // Two identical payouts a week apart are two payouts; so are two on the same day.
    const { state } = importPayouts(s, plan, NOW);
    const acct = state.accounts.find((a) => a.houseId === "oak" && a.payer === "padsplit")!;
    expect(acct).toMatchObject({ plan: "weekly", amount: 700, startOn: "2026-11-02" });
    expect(state.houses.find((h) => h.id === "oak")!.channel).toBe("padsplit");
    const same = planPayouts(s, parseCsv("Date,Net\n2026-11-02,700\n2026-11-02,700").slice(1), { date: 0, amount: 1 }, "oak");
    expect(new Set(same.rows.map((r) => r.id)).size).toBe(2);
  });
});

describe("importing rooms", () => {
  it("adds new rooms as one bed each, and updates prices and open beds", () => {
    const s = seed();
    const csv = parseCsv(`Property,Room Name,Weekly Price,Status
1420 Maple Ave,Room 1,240,Occupied
1420 Maple Ave,Room 9,215,Vacant
1420 Maple Ave,Room 10,230,Occupied`);
    const plan = planRooms(s, csv.slice(1), guessColumns(csv[0], "rooms"));
    expect(plan.skipped).toEqual([]);
    const { state, added } = importRooms(s, plan, NOW);
    expect(added).toBe(2);
    const maple = state.houses.find((h) => h.id === "maple")!;
    const r9 = maple.rooms.find((r) => r.name === "Room 9")!;
    expect(r9.beds).toEqual([expect.objectContaining({ label: "Room 9", price: 215, status: "open" })]);
    expect(maple.rooms.find((r) => r.name === "Room 10")!.beds[0].status).toBe("filled");
    // The same list again: nothing changes.
    expect(importRooms(state, planRooms(state, csv.slice(1), guessColumns(csv[0], "rooms")), NOW).state).toBe(state);
  });
});

describe("payout due dates", () => {
  it("counts a payout toward the latest due date on or before it arrived", () => {
    const s = seed();
    // ra-maple is weekly on Tuesdays; Nov 5, 2026 is a Thursday.
    const plan = planPayouts(s, [["2026-11-05", "500"]], { date: 0, amount: 1 }, "maple");
    const { state } = importPayouts(s, plan, NOW);
    expect(state.payments.find((p) => p.id === plan.rows[0].id)!.forDue).toBe("2026-11-03");
  });
});
