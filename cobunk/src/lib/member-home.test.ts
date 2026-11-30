import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { addMemberMessage, buildPortal, memberMessage, portalPayLinks, type Portal } from "./portal";
import type { PayLink } from "./pay-links";
import { PLACEMENT_STEPS } from "./placement-steps";
import { applicationStatus, attention, firstName, gettingStarted, greeting, linkState, MOVE_IN_STEPS, noticeCountdown, payMonths, payTotals, rentRing, showGettingStarted } from "./member-home";

const base = (extra: Partial<Portal> = {}): Portal => ({
  personId: "p1",
  name: "Ms. Gloria Diaz",
  orgName: "Sunrise",
  house: { id: "h1", address: "12 Elm St", city: "Akron", bed: "Room 1 · A" },
  rules: [{ t: "Quiet after 10", d: "" }],
  payHow: "Cash App",
  graceDays: 3,
  lateFee: 25,
  payments: [],
  repairs: [],
  ...extra,
});

const monthly = { id: "a1", plan: "monthly" as const, amount: 900, dueDay: 1, startOn: "2026-06-01", payer: "member" as const, autopay: false };

describe("names and greetings", () => {
  it("uses the first name without a title", () => {
    expect(firstName("Ms. Gloria Diaz")).toBe("Gloria");
    expect(firstName("Calvin B.")).toBe("Calvin");
  });
  it("greets by the time of day", () => {
    expect(greeting(8)).toBe("Good morning");
    expect(greeting(13)).toBe("Good afternoon");
    expect(greeting(20)).toBe("Good evening");
  });
});

describe("the rent ring", () => {
  it("counts the days to the next rent and fills with the month", () => {
    const paid = (d: string) => ({ id: d, amount: 900, on: d, forDue: d, method: "card" as const });
    const p = base({ account: monthly, payments: ["2026-09-01", "2026-10-01", "2026-11-01"].map(paid) });
    const r = rentRing(p, "2026-11-21");
    expect(r.tone).toBe("ok");
    expect(r.big).toBe("10");
    expect(r.small).toBe("days to rent");
    expect(r.progress).toBeCloseTo(20 / 30, 2);
  });
  it("is full and red when rent is late", () => {
    const r = rentRing(base({ account: monthly }), "2026-11-10");
    expect(r.tone).toBe("late");
    expect(r.progress).toBe(1);
    expect(r.small).toBe("days late");
  });
  it("says the agency pays, and shows nothing without a plan", () => {
    expect(rentRing(base({ account: { ...monthly, payer: "agency" } }), "2026-11-10").tone).toBe("agency");
    expect(rentRing(base(), "2026-11-10").tone).toBe("none");
  });
});

describe("the payments chart", () => {
  it("adds up each month's payments and the rent due in it", () => {
    const p = base({
      account: { ...monthly, first: { due: "2026-06-01", amount: 450 } },
      payments: [
        { id: "a", amount: 450, on: "2026-06-02", forDue: "2026-06-01", method: "cash" },
        { id: "b", amount: 900, on: "2026-10-01", forDue: "2026-10-01", method: "card" },
        { id: "c", amount: 400, on: "2026-11-03", forDue: "2026-11-01", method: "card" },
        { id: "d", amount: 500, on: "2026-11-09", forDue: "2026-11-01", method: "card" },
      ],
    });
    const m = payMonths(p, "2026-11-20");
    expect(m.map((x) => x.label)).toEqual(["Jun", "Jul", "Aug", "Sep", "Oct", "Nov"]);
    expect(m[0]).toMatchObject({ ym: "2026-06", paid: 450, expected: 450 });
    expect(m[1]).toMatchObject({ paid: 0, expected: 900 });
    expect(m[5]).toMatchObject({ paid: 900, expected: 900 });
  });
  it("expects nothing before the plan starts, and counts weekly due days", () => {
    const p = base({ account: { id: "a", plan: "weekly", amount: 200, dueDay: 5, startOn: "2026-11-01", payer: "member", autopay: false } });
    const m = payMonths(p, "2026-11-20", 2);
    expect(m[0].expected).toBe(0);
    // Fridays in November 2026: 6, 13, 20, 27.
    expect(m[1].expected).toBe(800);
  });
  it("totals this year's payments", () => {
    const p = base({ payments: [{ id: "a", amount: 100, on: "2026-02-01", forDue: "2026-02-01", method: "cash" }, { id: "b", amount: 50, on: "2025-12-01", forDue: "2025-12-01", method: "cash" }] });
    expect(payTotals(p, "2026-11-20")).toMatchObject({ year: 100, count: 2 });
  });
});

describe("getting started", () => {
  it("lists only the steps that apply, done or not", () => {
    const p = base({ account: monthly, toSign: [{ token: "t", title: "Member Agreement", sentOn: "2026-11-01" }] });
    const steps = gettingStarted(p, "2026-05-20", false);
    expect(steps.map((s) => s.key)).toEqual(["sign", "rent", "movein", "rules"]);
    expect(steps.every((s) => !s.done)).toBe(true);
    expect(showGettingStarted(p, steps, "2026-05-20")).toBe(true);
  });
  it("ticks steps off as they happen, and goes away two weeks after move-in", () => {
    const p = base({
      account: monthly,
      deposit: { amount: 500, status: "held" },
      payments: [{ id: "a", amount: 900, on: "2026-06-01", forDue: "2026-06-01", method: "card" }],
      moveIn: { status: "moved_in", step: 5, completed: [0, 1, 2, 3, 4, 5], appliedOn: "2026-05-10", movedInOn: "2026-06-01" },
    });
    const steps = gettingStarted(p, "2026-06-05", true);
    expect(steps.map((s) => s.key)).toEqual(["application", "sign", "deposit", "rent", "movein", "rules"]);
    expect(steps.every((s) => s.done)).toBe(true);
    expect(showGettingStarted(p, steps, "2026-06-05")).toBe(true);
    expect(showGettingStarted(p, steps, "2026-07-01")).toBe(false);
  });
  it("doesn't come back for a settled member just to read the rules", () => {
    const p = base({ account: monthly, payments: [{ id: "a", amount: 900, on: "2026-06-01", forDue: "2026-06-01", method: "card" }] });
    expect(showGettingStarted(p, gettingStarted(p, "2026-06-20", false), "2026-06-20")).toBe(true);
    expect(showGettingStarted(p, gettingStarted(p, "2026-11-20", false), "2026-11-20")).toBe(false);
  });
});

describe("the Member Application status", () => {
  it("follows the placement steps", () => {
    expect(MOVE_IN_STEPS.map((s) => s.key)).toEqual(PLACEMENT_STEPS.map((s) => s.key));
    expect(applicationStatus(undefined)).toBeNull();
    expect(applicationStatus({ status: "active", step: 1, completed: [0] })).toMatchObject({ label: "In progress", done: 1 });
    expect(applicationStatus({ status: "active", step: 2, completed: [0], appliedOn: "2026-11-01" })).toMatchObject({ label: "Application received", done: 2 });
    expect(applicationStatus({ status: "active", step: 4, completed: [0, 1, 2], decision: "approved" })).toMatchObject({ label: "Approved", done: 4 });
    expect(applicationStatus({ status: "moved_in", step: 5, completed: [] })).toMatchObject({ label: "Moved in", done: 6, total: 6 });
  });

  it("says the team's own stage for them, in a member's words", () => {
    expect(applicationStatus({ status: "active", step: 2, completed: [0, 1], appliedOn: "2026-11-01", stage: "documents" })).toMatchObject({ label: "Documents needed", tone: "y" });
    expect(applicationStatus({ status: "active", step: 3, completed: [0, 1, 2], appliedOn: "2026-11-01", stage: "decision" })).toMatchObject({ label: "Being reviewed" });
    expect(applicationStatus({ status: "active", step: 5, completed: [0, 1, 2, 3, 4], decision: "approved", stage: "moving_in" })).toMatchObject({ label: "Moving in", tone: "g" });
    expect(applicationStatus({ status: "withdrawn", step: 1, completed: [0], stage: "withdrew" })).toMatchObject({ label: "Withdrawn" });
  });
});

describe("moving out", () => {
  it("counts down the notice", () => {
    const p = base({ notice: { by: "member", givenOn: "2026-11-01", moveOutOn: "2026-12-01", days: 30 } });
    expect(noticeCountdown(p, "2026-11-21")).toMatchObject({ left: 10, total: 30 });
    expect(noticeCountdown(p, "2026-11-21")!.progress).toBeCloseTo(20 / 30, 5);
    expect(noticeCountdown(base(), "2026-11-21")).toBeNull();
  });
});

describe("what needs you now", () => {
  it("puts late rent first, then documents, the move-out and a visit", () => {
    const p = base({
      account: monthly,
      toSign: [{ token: "t", title: "House rules", sentOn: "2026-11-01" }],
      notice: { by: "member", givenOn: "2026-11-01", moveOutOn: "2026-11-25", days: 30 },
      repairs: [{ id: "r", title: "Sink", status: "scheduled", when: "2026-11-21", createdAt: "2026-11-18T00:00:00Z" }],
    });
    expect(attention(p, "2026-11-20").map((a) => a.key)).toEqual(["late", "sign", "moveout", "repair"]);
  });

  const paidUp = [
    { id: "x1", amount: 900, on: "2026-10-01", forDue: "2026-10-01", method: "card" as const },
    { id: "x2", amount: 900, on: "2026-11-01", forDue: "2026-11-01", method: "card" as const },
  ];
  const paidToOct = paidUp.slice(0, 1).concat([
    { id: "x0", amount: 900, on: "2026-09-01", forDue: "2026-09-01", method: "card" as const },
    ...["06", "07", "08"].map((m) => ({ id: `x${m}`, amount: 900, on: `2026-${m}-01`, forDue: `2026-${m}-01`, method: "card" as const })),
  ]);

  it("tells the member autopay pays rent that's due, and flags a declined card", () => {
    const p = base({ account: monthly, payments: paidToOct });
    expect(attention(p, "2026-11-01").find((a) => a.key === "due")?.tone).toBe("y");
    const on = attention(p, "2026-11-01", { autopay: true, card: { last4: "4242" } });
    expect(on.find((a) => a.key === "due")).toMatchObject({ tone: "b", text: expect.stringContaining("Autopay pays it") });
    const failed = attention(p, "2026-11-01", { autopay: true, card: {}, lastCharge: { status: "failed" } });
    expect(failed[0]).toMatchObject({ key: "autopay", tone: "r", href: "/my/rent#card" });
    // Paid up: an old decline doesn't nag.
    const settled = base({ account: monthly, payments: [...paidToOct, ...paidUp.slice(1)] });
    expect(attention(settled, "2026-11-05", { autopay: true, card: {}, lastCharge: { status: "failed" } }).map((a) => a.key)).toEqual([]);
  });

  it("lists open pay links, late ones in red, and not paid ones", () => {
    const p = base({
      payLinks: [
        { token: "tok-dep", kind: "deposit", amount: 500, dueOn: "2026-11-10", payerName: "Gloria", createdAt: "2026-11-01T00:00:00Z" },
        { token: "tok-hold", kind: "hold", amount: 150, payerName: "Gloria", createdAt: "2026-11-02T00:00:00Z" },
        { token: "tok-paid", kind: "hold", amount: 150, paidAt: "2026-11-03T00:00:00Z", payerName: "Gloria", createdAt: "2026-10-30T00:00:00Z" },
      ],
    });
    const a = attention(p, "2026-11-20");
    expect(a.map((x) => [x.key, x.tone, x.href])).toEqual([
      ["link-tok-dep", "r", "/pay/tok-dep"],
      ["link-tok-hold", "y", "/pay/tok-hold"],
    ]);
    expect(linkState({ dueOn: "2026-11-10" }, "2026-11-10")).toBe("open");
    expect(linkState({ dueOn: "2026-11-10" }, "2026-11-11")).toBe("late");
    expect(linkState({ paidAt: "2026-11-03T00:00:00Z" }, "2026-12-01")).toBe("paid");
  });
});

describe("pay links in the member app", () => {
  const link = (over: Partial<PayLink>): PayLink => ({
    token: "t1", orgId: "o1", kind: "deposit", personId: "p1", placementId: "pl1", houseId: "h1", amount: 500,
    orgName: "Sunrise", houseAddress: "12 Elm St", payerName: "Gloria", createdAt: "2026-11-01T00:00:00Z", ...over,
  });

  it("shows the member's own open links and recently paid ones, not taken-back or other companies' links", () => {
    const now = "2026-11-29T12:00:00Z";
    const got = portalPayLinks([
      link({ token: "open" }),
      link({ token: "paid-recent", paidAt: "2026-11-20T00:00:00Z", createdAt: "2026-11-02T00:00:00Z" }),
      link({ token: "paid-old", paidAt: "2026-08-01T00:00:00Z" }),
      link({ token: "cancelled", cancelledAt: "2026-11-05T00:00:00Z" }),
      link({ token: "someone-else", personId: "p2" }),
      link({ token: "other-company", orgId: "o2" }),
    ], "o1", "p1", now);
    expect(got.map((l) => l.token)).toEqual(["paid-recent", "open"]);
    expect(Object.keys(JSON.parse(JSON.stringify(got[1]))).sort()).toEqual(["amount", "createdAt", "kind", "payerName", "token"]);
  });

  it("makes the deposit step a Pay button while the deposit link is open", () => {
    const open = base({ payLinks: [{ token: "tok-dep", kind: "deposit", amount: 500, payerName: "Gloria", createdAt: "2026-11-01T00:00:00Z" }] });
    expect(gettingStarted(open, "2026-11-20", false).find((s) => s.key === "deposit")).toMatchObject({ href: "/pay/tok-dep", action: "Pay it now", done: false });
    const paid = base({ payLinks: [{ token: "tok-dep", kind: "deposit", amount: 500, paidAt: "2026-11-05T00:00:00Z", payerName: "Gloria", createdAt: "2026-11-01T00:00:00Z" }] });
    expect(gettingStarted(paid, "2026-11-20", false).find((s) => s.key === "deposit")).toMatchObject({ href: "/my/rent", done: true });
  });
});

describe("messages from the member app", () => {
  it("land in the company's messages as unread, from the member", () => {
    const s = seed();
    const id = s.accounts.find((a) => a.personId && a.payer === "member" && !a.endOn)!.personId!;
    const next = addMemberMessage(s, id, "  Is the washer fixed?  ", "2026-11-27T15:00:00.000Z");
    const m = next.messages.at(-1)!;
    expect(m).toMatchObject({ personId: id, channel: "app", dir: "in", body: "Is the washer fixed?", read: false, via: "received", orgId: s.org.id });
    expect(buildPortal(next, id)!.messages!.at(-1)!.body).toBe("Is the washer fixed?");
    expect(addMemberMessage(s, id, "   ", "2026-11-27T15:00:00.000Z")).toBe(s);
  });
  it("keep to the fields the rules allow", () => {
    const m = memberMessage(base(), "org1", "x".repeat(3000), "2026-11-27T15:00:00.000Z");
    expect(Object.keys(m).sort()).toEqual(["at", "body", "channel", "dir", "houseId", "id", "orgId", "personId", "read", "via"]);
    expect(m.body.length).toBe(2000);
  });
});
