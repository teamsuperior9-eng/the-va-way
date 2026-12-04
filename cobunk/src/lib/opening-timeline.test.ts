import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { behind, leaseStartOf, openingTimeline, setPlannedDate, setTimelineCheck } from "./opening-timeline";
import { calendarItems } from "./calendar";
import { builtInId, eventsFor, extraFields, fill, factsFor, tickWorkflows } from "./workflows";
import { setBuiltIn } from "./ops-automations";

const TODAY = "2026-11-29";
const pine = (s: AppState) => s.houses.find((h) => h.id === "pine")!;
const dateOf = (s: AppState, key: string, today = TODAY) => openingTimeline(s, pine(s), today)!.items.find((m) => m.key === key)!;

describe("opening timeline", () => {
  it("follows the book's plan from the lease start: deposits that day, members 5 days later, a full month on the 1st after", () => {
    const s = seed();
    expect(leaseStartOf(s, pine(s))).toBe("2026-12-01");
    const t = openingTimeline(s, pine(s), TODAY)!;
    const by = Object.fromEntries(t.items.map((m) => [m.key, m.date]));
    expect(by).toEqual({
      told: "2026-11-30", lease_start: "2026-12-01", deposits: "2026-12-01", landlord: "2026-12-01",
      arrive: "2026-12-06", grand_opening: "2026-12-20", full_month: "2027-01-01", // Derrick moves in Dec 20
    });
    expect(t.items.find((m) => m.key === "deposits")!.detail).toBe("0 of 1 deposit paid");
    expect(t.items.find((m) => m.key === "arrive")!.detail).toContain("Derrick Dec 20");
    expect(behind(t, TODAY)).toEqual([]);
  });

  it("keeps the dates you plan on the launch, and clearing one goes back to the book's plan", () => {
    let s = setPlannedDate(seed(), "ln-pine", "arriveOn", "2026-12-08", TODAY);
    expect(dateOf(s, "arrive").date).toBe("2026-12-08");
    s = setPlannedDate(s, "ln-pine", "depositsDue", "2026-11-30", TODAY);
    expect(dateOf(s, "deposits").date).toBe("2026-11-30");
    s = setPlannedDate(s, "ln-pine", "arriveOn", "", TODAY);
    expect(dateOf(s, "arrive").date).toBe("2026-12-06");
    s = setPlannedDate(s, "ln-pine", "openDate", "2026-12-18", TODAY);
    expect(dateOf(s, "grand_opening").date).toBe("2026-12-18");
    expect(s.launches.find((l) => l.id === "ln-pine")!.fields.openDate).toBe("2026-12-18");
  });

  it("marks what's done from the records, and what's behind", () => {
    let s = seed();
    s = { ...s, placements: s.placements.map((p) => (p.id === "pl-derrick" ? { ...p, checks: { ...p.checks, deposit: true } } : p)) };
    expect(dateOf(s, "deposits", "2026-12-02").done).toBe(true);
    // The first landlord rent: paid in Money, or ticked on the timeline.
    expect(dateOf(s, "landlord", "2026-12-02").done).toBe(false);
    expect(behind(openingTimeline(s, pine(s), "2026-12-02")!, "2026-12-02").map((m) => m.key)).toEqual(["told", "landlord"]);
    const paid = { ...s, bills: s.bills.map((b) => (b.id === "bill-pine-rent" ? { ...b, paid: { "2026-12": "2026-11-30" } } : b)) };
    expect(dateOf(paid, "landlord", "2026-12-02").done).toBe(true);
    s = setTimelineCheck(s, "ln-pine", "tl_told", true, TODAY);
    expect(dateOf(s, "told").done).toBe(true);
  });

  it("has nothing for a house with no lease date and no launch", () => {
    const s = seed();
    const lead = s.houses.find((h) => h.status === "lead" && !h.launchId && !h.lease && !s.deals.some((d) => d.houseId === h.id));
    expect(lead && openingTimeline(s, lead, TODAY)).toBeNull();
  });

  it("puts lease start, deposits due, arrival day and the grand opening on the calendar", () => {
    const items = calendarItems(seed(), "2026-12-01", "2026-12-31").filter((i) => i.href === "/houses/pine" && i.from === "launch");
    expect(items.map((i) => [i.date, i.title])).toEqual([
      ["2026-12-01", "Lease starts · 418 Pine St"],
      ["2026-12-01", "Deposits due · 418 Pine St"],
      ["2026-12-06", "Members arrive · 418 Pine St"],
      ["2026-12-20", "Grand opening · 418 Pine St"],
    ]);
  });
});

describe("landlord rent reminder", () => {
  const NOW = "2026-11-26T15:00:00.000Z";

  it("starts once per landlord bill and month, the set number of days before it's due, and not once it's paid", () => {
    const s = seed();
    const ev = eventsFor(s, { kind: "landlord_rent_due" }, NOW);
    const pineEv = ev.find((e) => e.key === "llrent:bill-pine-rent:2026-12")!;
    expect(pineEv.subject).toMatchObject({ billId: "bill-pine-rent", month: "2026-12", houseId: "pine", personId: "p-gloria" });
    expect(pineEv.at.slice(0, 10)).toBe("2026-11-26"); // 5 days before Dec 1
    expect(ev.filter((e) => e.key.startsWith("llrent:bill-pine-rent:"))).toHaveLength(1); // no November bill for Pine
    const later = { ...s, settings: { ...s.settings, money: { ...s.settings.money, landlordDays: 2 } } };
    expect(eventsFor(later, { kind: "landlord_rent_due" }, NOW).find((e) => e.key === pineEv.key)!.at.slice(0, 10)).toBe("2026-11-29");
    const paid = { ...s, bills: s.bills.map((b) => (b.id === "bill-pine-rent" ? { ...b, paid: { "2026-12": "2026-11-25" } } : b)) };
    expect(eventsFor(paid, { kind: "landlord_rent_due" }, NOW).some((e) => e.key === pineEv.key)).toBe(false);
  });

  it("fills the payee, amount and due date into the task", () => {
    const s = seed();
    const sub = { billId: "bill-pine-rent", month: "2026-12", houseId: "pine", personId: "p-gloria" };
    const text = fill("Pay {payee} {rent_amount} for {address} by {due_date}", s, factsFor(s, sub), extraFields(s, sub, NOW));
    expect(text).toBe("Pay Rent · Gloria T. $1,500 for 418 Pine St by Tuesday, December 1");
  });

  it("puts one task on Today for each landlord rent once it's turned on, and never twice", () => {
    let s: AppState = { ...seed(), workflows: [], workflowRuns: [], toSend: [] };
    const on = setBuiltIn(s, "landlord-rent", true, "Alex", "2026-11-20T15:00:00.000Z");
    expect(on.problems).toEqual([]);
    s = tickWorkflows(on.state, NOW, () => null);
    s = tickWorkflows(s, "2026-11-26T21:00:00.000Z", () => null);
    const tasks = s.tasks.filter((t) => t.fromWorkflow === "Automation · Landlord rent reminder");
    expect(tasks.map((t) => t.title)).toContain("Pay Rent · Gloria T. $1,500 for 418 Pine St by Tuesday, December 1");
    expect(new Set(tasks.map((t) => t.title)).size).toBe(tasks.length);
    expect(tasks.every((t) => t.owner === "Owner" && t.due === "2026-11-26")).toBe(true);
    expect(s.workflows.find((w) => w.id === builtInId("landlord-rent"))!.status).toBe("live");
  });
});
