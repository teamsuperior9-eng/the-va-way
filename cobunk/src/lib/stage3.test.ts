import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState, RentAccount } from "./types";
import { balloonAmount, billsFor, dueDates, incomeSummary, lateRows, loanBalance, loanPayment, monthCsv, monthSummary, profitByHouse, rentRows, schedule } from "./money";
import { addRepair, assignSafetyChecks, changePlan, finishRepair, leadReplied, logMessage, logSafety, markThreadRead, recordLoanPayment, recordPayment, recordSignedLease, scheduleRepair, settleDeposit, tickTurnover } from "./ops-run";
import { bedReady, startTurnover } from "./ops-launch";
import { completePlacementStep, updatePlacement } from "./ops-fill";
import { firstPayment } from "./placement-steps";
import { safetyCell, threads, unreadCount } from "./run-data";
import { fromSaved } from "./migrate";
import { PLACEMENT_BOOK } from "./book-checks";

// The operating manual's checks on every placement step, all ticked (book-checks.test.ts covers them).
const PLACEMENT_DONE = Object.fromEntries(Object.values(PLACEMENT_BOOK).flat().map((c) => [c.key, true]));

const NOW = "2026-11-27T18:00:00.000Z";
const TODAY = "2026-11-27";
const bed = (s: AppState, houseId: string, bedId: string) => s.houses.find((h) => h.id === houseId)!.rooms.flatMap((r) => r.beds).find((b) => b.id === bedId)!;
const acct = (x: Partial<RentAccount>): RentAccount => ({ id: "a", orgId: "o", houseId: "h", plan: "monthly", amount: 1000, dueDay: 1, startOn: "2026-01-01", payer: "member", autopay: false, createdAt: NOW, ...x });

describe("rent schedules", () => {
  it("puts weekly rent on the weekday and monthly rent on the day of the month", () => {
    expect(dueDates(acct({ plan: "weekly", dueDay: 5 }), "2026-11-01", "2026-11-30")).toEqual(["2026-11-06", "2026-11-13", "2026-11-20", "2026-11-27"]);
    expect(dueDates(acct({ plan: "biweekly", dueDay: 5, startOn: "2026-11-01" }), "2026-11-01", "2026-12-31")).toEqual(["2026-11-06", "2026-11-20", "2026-12-04", "2026-12-18"]);
    expect(dueDates(acct({ dueDay: 31 }), "2026-02-01", "2026-03-31")).toEqual(["2026-02-28", "2026-03-31"]);
    expect(dueDates(acct({ endOn: "2026-02-15" }), "2026-01-01", "2026-12-31")).toEqual(["2026-01-01", "2026-02-01"]);
  });

  it("makes the first payment run from move-in day to the first regular due date", () => {
    expect(firstPayment(1000, "monthly", "2026-12-20", 1)).toEqual({ amount: 388, until: "2026-12-31" });
    expect(firstPayment(1000, "weekly", "2026-12-20", 5)).toEqual({ amount: 165, until: "2026-12-24" });
    expect(firstPayment(1000, "monthly", "2026-12-01", 1)!.amount).toBe(1000);
  });
});

describe("money in the sample company", () => {
  it("shows who is late after the grace period", () => {
    const s = seed();
    const late = lateRows(s, TODAY);
    expect(late.map((r) => r.person?.name).sort()).toEqual(["Andre W.", "Chris N."]);
    expect(late.find((r) => r.person?.name === "Andre W.")!.daysLate).toBe(7);
    expect(bed(s, "elm", "elm-1b").late).toBe(true);
  });

  it("adds up the month and keeps deposits apart from income", () => {
    const s = seed();
    const m = monthSummary(s, "2026-11", TODAY);
    expect(m.collected).toBeLessThan(m.expected);
    expect(m.lateAmount).toBe(243 + 800);
    expect(m.deposits).toBeGreaterThan(0);
    expect(m.profit).toBe(m.expected - m.billTotal);
    const parts = m.rows.find((r) => r.account?.id === "ra-birch-2a")!;
    expect(parts.payments).toHaveLength(2);
    expect(parts.status).toBe("paid");
    const byHouse = profitByHouse(s, "2026-11", TODAY);
    expect(byHouse.find((x) => x.house?.id === "elm")!.rent).toBe(1800);
    expect(byHouse.at(-1)!.house).toBeUndefined(); // bills shared by all houses
  });

  it("only charges Pine St rent from the month the lease starts", () => {
    const s = seed();
    expect(billsFor(s, "2026-11").some((b) => b.bill.id === "bill-pine-rent")).toBe(false);
    expect(billsFor(s, "2026-12").some((b) => b.bill.id === "bill-pine-rent")).toBe(true);
  });

  it("clears the late light and the reminder task when the rent comes in", () => {
    let s = seed();
    s = recordPayment(s, { accountId: "ra-elm-1b", amount: 243, on: TODAY, forDue: "2026-11-20", method: "cash" }, NOW);
    expect(bed(s, "elm", "elm-1b").late).toBe(false);
    expect(s.tasks.find((t) => t.id === "t4")!.done).toBe(true);
    expect(lateRows(s, TODAY).map((r) => r.person?.name)).toEqual(["Chris N."]);
  });

  it("moves a member to weekly rent at the bed price", () => {
    const s = changePlan(seed(), "ra-oak-1b", "weekly", undefined, NOW);
    const a = s.accounts.find((x) => x.id === "ra-oak-1b")!;
    expect(a).toMatchObject({ plan: "weekly", dueDay: 5, amount: 208, startOn: "2026-11-28" });
  });

  it("exports the month for QuickBooks and the income summary from real payments only", () => {
    const s = seed();
    const csv = monthCsv(s, "2026-11").split("\r\n");
    expect(csv[0]).toBe("Date,Type,Name,House,Category,Amount,Method,Memo");
    expect(csv.length).toBeGreaterThan(20);
    const sum = incomeSummary(s, "2026-11");
    expect(sum).toHaveLength(12);
    expect(sum[0].collected).toBe(0); // December 2025: before any records
    expect(sum.at(-1)!.collected).toBeGreaterThan(0);
  });
});

describe("loans", () => {
  it("works out the Birch Ln seller note", () => {
    const s = seed();
    const l = s.loans.find((x) => x.id === "loan-birch")!;
    expect(loanPayment(l)).toBeCloseTo(1672.06, 2);
    expect(Math.round(loanBalance(l))).toBe(326478);
    expect(schedule(l, 9, 9)[0].due).toBe("2026-12-01");
    expect(balloonAmount(l)).toBeGreaterThan(280000);
    expect(balloonAmount(l)).toBeLessThan(295000);
    const after = recordLoanPayment(s, l.id, NOW);
    expect(after.loans.find((x) => x.id === l.id)!.paidCount).toBe(9);
    expect(after.bills.find((b) => b.id === "bill-birch-note")!.paid["2026-12"]).toBe(TODAY);
  });
});

describe("move-in, turnover and deposits", () => {
  it("starts rent, holds the deposit and files the agreement when someone moves in", () => {
    let s = seed();
    s = updatePlacement(s, "pl-derrick", (p) => ({ ...p, checks: { ...p.checks, ...PLACEMENT_DONE, agreement: true, deposit: true } }), NOW);
    s = completePlacementStep(s, "pl-derrick", NOW).state;
    expect(s.docs.some((d) => d.placementId === "pl-derrick" && d.status === "signed")).toBe(true);
    s = updatePlacement(s, "pl-derrick", (p) => ({ ...p, checks: { ...p.checks, keys: true, walkthrough: true } }), NOW);
    s = completePlacementStep(s, "pl-derrick", NOW).state;
    const a = s.accounts.find((x) => x.personId === "p-derrick")!;
    expect(a).toMatchObject({ plan: "weekly", amount: 231, dueDay: 5, startOn: "2026-12-21", first: { due: "2026-12-20", amount: 165 } });
    expect(s.deposits.find((d) => d.personId === "p-derrick")).toMatchObject({ amount: 300, status: "held" });
    expect(rentRows(s, "2026-12-01", "2026-12-31", TODAY).filter((r) => r.person?.id === "p-derrick").map((r) => r.due)).toEqual(["2026-12-20", "2026-12-25"]);
  });

  it("opens a turnover checklist, ends the rent and sets the deposit deadline", () => {
    let s = seed();
    const member = bed(s, "oak", "oak-1a").memberId!;
    s = startTurnover(s, "oak", "oak-1a", "2026-12-04", NOW);
    const t = s.turnovers.find((x) => x.bedId === "oak-1a")!;
    expect(t.status).toBe("active");
    expect(s.accounts.find((a) => a.personId === member)!.endOn).toBe(TODAY);
    expect(s.deposits.find((d) => d.personId === member)!.returnBy).toBe("2026-12-11");
    s = settleDeposit(s, s.deposits.find((d) => d.personId === member)!.id, [{ what: "Broken blinds", amount: 40 }], NOW);
    expect(s.deposits.find((d) => d.personId === member)!.status).toBe("kept_part");
    expect(s.turnovers.find((x) => x.id === t.id)!.checks.deposit).toBe(true);
    s = tickTurnover(s, t.id, "reopen", true, NOW);
    expect(bed(s, "oak", "oak-1a").status).toBe("open");
    expect(s.turnovers.find((x) => x.id === t.id)!.status).toBe("done");
  });

  it("finishes the turnover when the bed is reopened from Members › Beds", () => {
    const s = bedReady(seed(), "elm", "elm-4b", NOW);
    expect(s.turnovers.find((x) => x.id === "to-elm-4b")!.status).toBe("done");
  });
});

describe("upkeep and safety", () => {
  it("schedules a repair and puts its cost in Money", () => {
    let s = seed();
    const r = addRepair(s, { houseId: "elm", title: "Closet door off track", where: "Room 3", from: "member", whose: "ours" }, NOW);
    s = scheduleRepair(r.state, r.repairId, { vendorId: "ven-mike", when: "2026-11-30", quote: 80 }, NOW);
    expect(s.tasks.some((t) => t.title.startsWith("Closet door off track") && t.due === "2026-11-30")).toBe(true);
    s = finishRepair(s, r.repairId, 75, NOW);
    const rep = s.repairs.find((x) => x.id === r.repairId)!;
    expect(rep.status).toBe("done");
    const b = s.bills.find((x) => x.id === rep.billId)!;
    expect(b).toMatchObject({ kind: "repairs", amount: 75, repeat: "once", month: "2026-11" });
    expect(b.paid["2026-11"]).toBe(TODAY);
    expect(s.tasks.find((t) => t.title.startsWith("Closet door off track"))!.done).toBe(true);
  });

  it("shows which safety checks are due or expired", () => {
    const s = seed();
    expect(safetyCell(s, "oak", "smoke", TODAY).tone).toBe("g");
    expect(safetyCell(s, "birch", "smoke", TODAY)).toMatchObject({ tone: "y", text: "Due Nov 30" });
    expect(safetyCell(s, "elm", "extinguisher", TODAY)).toMatchObject({ tone: "r", text: "Expired Oct" });
    expect(safetyCell(s, "pine", "co", TODAY).text).toBe("Never checked");
    const done = logSafety(s, "elm", ["smoke", "co", "exits"], TODAY, NOW, "2027-11-01");
    expect(safetyCell(done, "elm", "smoke", TODAY).tone).toBe("g");
    expect(safetyCell(done, "elm", "extinguisher", TODAY).text).not.toMatch(/Expired/);
    const a = assignSafetyChecks(s, ["birch", "elm"], "2026-11-30", NOW);
    expect(a.made).toBe(2);
    expect(assignSafetyChecks(a.state, ["birch"], "2026-11-30", NOW).made).toBe(0);
  });
});

describe("documents and inbox", () => {
  it("records a signed lease: documents, renewal date and the rent bill from its first month", () => {
    const s = recordSignedLease(seed(), { houseId: "cedar", dealId: "d-cedar", ownerId: "p-paul", start: "2027-01-01", termMonths: 12, rent: 1650 }, NOW);
    expect(s.docs.filter((d) => d.houseId === "cedar" && d.status.startsWith("signed")).map((d) => d.template).sort()).toEqual(["lease", "permission"]);
    expect(s.houses.find((h) => h.id === "cedar")!.lease).toEqual({ start: "2027-01-01", end: "2027-12-31", rent: 1650 });
    expect(billsFor(s, "2026-12").some((b) => b.house?.id === "cedar")).toBe(false);
    expect(billsFor(s, "2027-01").find((b) => b.house?.id === "cedar")!.bill.amount).toBe(1650);
  });

  it("groups messages by person and moves an owner's lead forward when they reply", () => {
    let s = seed();
    expect(unreadCount(s)).toBe(5);
    const t = threads(s);
    expect(t[0].person.name).toBe("Linda P.");
    expect(t.find((x) => x.person.id === "p-paul")!.group).toBe("landlords");
    s = leadReplied(s, "p-linda", NOW);
    expect(s.leads.find((l) => l.personId === "p-linda")!.status).toBe("interested");
    s = markThreadRead(s, "p-linda");
    expect(unreadCount(s)).toBe(4);
    s = logMessage(s, { personId: "p-paul", channel: "email", dir: "out", at: NOW, body: "Thursday at 10 works.", via: "copied" });
    expect(threads(s)[0].person.id).toBe("p-paul");
    expect(s.activities[0].text).toMatch(/you sent it/);
  });
});

describe("saved data", () => {
  it("upgrades stage 2 data and keeps what the operator changed", () => {
    const fresh = seed();
    const v2: Record<string, unknown> = { ...fresh };
    for (const k of ["accounts", "payments", "bills", "deposits", "loans", "repairs", "vendors", "turnovers", "safety", "policies", "incidents", "docs", "files", "messages"]) delete v2[k];
    const old = { ...v2, version: 2, org: { ...fresh.org, name: "My Co-Living" }, settings: { ...fresh.settings, money: undefined, supportServices: undefined } };
    const up = fromSaved(JSON.parse(JSON.stringify(old)))!;
    expect(up.version).toBe(4);
    expect(up.org.name).toBe("My Co-Living");
    expect(up.accounts.length).toBe(fresh.accounts.length);
    expect(up.settings.money.graceDays).toBe(2);
    expect(up.settings.supportServices).toBe(false);
    expect(fromSaved({ version: 9 })).toBeNull();
  });
});
