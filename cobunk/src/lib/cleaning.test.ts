import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { seed } from "./seed";
import type { AppState } from "./types";
import { LP_FILES } from "./launch-pack-data";
import {
  NO_CHORE, SELF_CHECKLIST, STARTER_CHORES, STARTER_MONTHLY, addChore, choreChart, choreWeekEvents, choresFor, cleaningDue, cleaningFields, feeRows, houseLead,
  markFeePaid, membersOf, monthlyCleanEvents, monthlyDue, monthlyHistory, monthlyState, portalCleaning, removeChore, startCleaning, tickChore, tickMonthly, updateCleaning, weekOf,
} from "./cleaning";
import { BUILT_INS, eventsFor, extraFields } from "./workflows";
import { SNIPPETS } from "./starter-library";
import { buildPortal } from "./portal";
import { fillTemplate, templateConflicts, afterHandSend } from "./message-center";

const elm = (s: AppState) => s.houses.find((h) => h.id === "elm")!;
const NOW = "2026-11-26T15:00:00.000Z";

describe("the starting lists come from the book and the Launch Pack, word for word", () => {
  it("chores: the rotating weekly tasks from file 25", () => {
    expect(STARTER_CHORES).toEqual(["Wipe counters", "Vacuum common areas", "Take out trash"]);
    const text = LP_FILES.find((f) => f.id === "25")!.text!;
    for (const c of STARTER_CHORES) expect(text.toLowerCase()).toContain(c.toLowerCase());
    expect(text).toContain(SELF_CHECKLIST);
    expect(SELF_CHECKLIST).toBe("If you use it, wipe it. If it’s full, empty it.");
  });

  // The book is private and stays on this PC: checked here, skipped in Cloud Build.
  const chapter = new URL("../../../playbook/manual/ch/6-03-keep-it-clean-without-cleaning-it-yourse.md", import.meta.url);
  it.skipIf(!existsSync(chapter))("monthly list: the three steps of Chapter 6.3's monthly strip", () => {
    const ch = readFileSync(chapter, "utf8");
    for (const t of STARTER_MONTHLY) expect(ch).toContain(t);
  });

  it("setting up a house starts with both lists, once", () => {
    let s = seed();
    s = startCleaning(s, "oak", NOW);
    const c = s.houses.find((h) => h.id === "oak")!.cleaning!;
    expect(c.chores.map((x) => x.t)).toEqual(STARTER_CHORES);
    expect(c.monthly.map((x) => x.t)).toEqual(STARTER_MONTHLY);
    expect(c.since).toBe("2026-11-23");
    expect(startCleaning(s, "oak", "2027-01-05T15:00:00.000Z").houses.find((h) => h.id === "oak")!.cleaning!.since).toBe("2026-11-23");
  });
});

describe("the chore chart", () => {
  it("weeks start on Monday", () => {
    expect(weekOf("2026-11-26")).toBe("2026-11-23"); // Thursday
    expect(weekOf("2026-11-29")).toBe("2026-11-23"); // Sunday
    expect(weekOf("2026-11-30")).toBe("2026-11-30"); // Monday
  });

  it("every task moves to the next member each week, so everyone takes a turn", () => {
    const s = seed();
    const h = elm(s);
    const members = membersOf(s, h).map((p) => p.id);
    expect(members).toEqual(["p-elm-1a", "p-elm-1b", "p-elm-2a", "p-elm-2b", "p-elm-3a", "p-elm-4a"]);
    const who = (d: string) => choreChart(s, h, d).rows.map((r) => r.person?.id);
    // Since Oct 5: Nov 23 is week 7, so "Wipe counters" (task 0) is with member 7 mod 6 = 1.
    expect(choreChart(s, h, "2026-11-26").n).toBe(7);
    expect(who("2026-11-26")).toEqual(["p-elm-1b", "p-elm-2a", "p-elm-2b"]);
    expect(who("2026-11-30")).toEqual(["p-elm-2a", "p-elm-2b", "p-elm-3a"]);
    // Over six weeks each member has each task once.
    const turns = new Map<string, Set<string>>();
    for (let w = 0; w < 6; w += 1) {
      const d = new Date(2026, 10, 30 + w * 7, 12);
      for (const r of choreChart(s, h, d.toISOString().slice(0, 10)).rows) turns.set(r.person!.id, new Set([...(turns.get(r.person!.id) ?? []), r.chore.id]));
    }
    for (const id of members) expect(turns.get(id)?.size, id).toBe(3);
    expect(choresFor(s, h, "p-elm-1a", "2026-11-26")).toEqual([]);
    expect(choresFor(s, h, "p-elm-2a", "2026-11-26").map((c) => c.t)).toEqual(["Vacuum common areas"]);
  });

  it("with more tasks than members, someone has two", () => {
    let s = seed();
    s = { ...s, houses: s.houses.map((h) => (h.id === "elm" ? { ...h, rooms: h.rooms.map((r) => ({ ...r, beds: r.beds.map((b) => (b.memberId === "p-elm-1a" || b.memberId === "p-elm-1b" ? b : { ...b, memberId: undefined, status: "open" as const })) })) } : h)) };
    const rows = choreChart(s, elm(s), "2026-11-26").rows;
    expect(rows.map((r) => r.person?.id)).toEqual(["p-elm-1b", "p-elm-1a", "p-elm-1b"]);
  });

  it("adds and removes tasks, and checks them off by week", () => {
    let s = addChore(seed(), "elm", "  Mop the kitchen  ");
    expect(elm(s).cleaning!.chores.map((c) => c.t)).toEqual([...STARTER_CHORES, "Mop the kitchen"]);
    const id = elm(s).cleaning!.chores[3].id;
    s = tickChore(s, "elm", "2026-11-23", id, NOW);
    expect(choreChart(s, elm(s), "2026-11-26").rows[3].done).toBe(NOW);
    s = tickChore(s, "elm", "2026-11-23", id, NOW);
    expect(choreChart(s, elm(s), "2026-11-26").rows[3].done).toBeUndefined();
    s = removeChore(s, "elm", id);
    expect(elm(s).cleaning!.chores).toHaveLength(3);
  });
});

describe("the house lead", () => {
  it("is one member who still lives in the house", () => {
    const s = seed();
    expect(houseLead(s, elm(s))?.name).toBe("Calvin B.");
    const moved = updateCleaning(s, "elm", { leadId: "p-marco" });
    expect(houseLead(moved, elm(moved))).toBeUndefined();
  });
});

describe("the monthly list", () => {
  it("is due by the last day of the month unless the house picks a day", () => {
    const s = seed();
    expect(monthlyDue(elm(s), "2026-11")).toBe("2026-11-30");
    expect(monthlyDue(elm(updateCleaning(s, "elm", { monthlyBy: 15 })), "2026-11")).toBe("2026-11-15");
  });

  it("shows on Today 3 days before it's due, and stays until it's done", () => {
    let s = seed();
    expect(monthlyState(elm(s), "2026-11", "2026-11-20")).toBe("open");
    expect(monthlyState(elm(s), "2026-11", "2026-11-27")).toBe("due");
    expect(cleaningDue(s, "2026-11-20")).toEqual([]);
    expect(cleaningDue(s, "2026-11-27").map((x) => [x.h.id, x.state, x.due])).toEqual([["elm", "due", "2026-11-30"]]);
    s = updateCleaning(s, "elm", { monthlyBy: 25 });
    expect(cleaningDue(s, "2026-11-27").map((x) => x.state)).toEqual(["overdue"]);
    for (const x of elm(s).cleaning!.monthly) s = tickMonthly(s, "elm", "2026-11", x.id, "Calvin B. (house lead)", NOW);
    expect(cleaningDue(s, "2026-11-27")).toEqual([]);
    expect(monthlyState(elm(s), "2026-11", "2026-11-27")).toBe("done");
  });

  it("ticking every item marks the month's strip done in the monthly rhythm, and unticking undoes it", () => {
    let s = seed();
    const items = elm(s).cleaning!.monthly;
    s = tickMonthly(s, "elm", "2026-11", items[0].id, "Jordan (house manager)", NOW);
    expect(elm(s).cleaning!.months!["2026-11"].done[items[0].id]).toEqual({ at: NOW, by: "Jordan (house manager)" });
    expect(elm(s).rhythm?.["2026-11"]?.done?.strip).toBeUndefined();
    for (const x of items.slice(1)) s = tickMonthly(s, "elm", "2026-11", x.id, "Calvin B. (house lead)", NOW);
    expect(elm(s).rhythm!["2026-11"].done!.strip).toBe(NOW);
    s = tickMonthly(s, "elm", "2026-11", items[2].id, "Calvin B. (house lead)", NOW);
    expect(elm(s).rhythm!["2026-11"].done!.strip).toBeUndefined();
  });

  it("keeps a history of past months", () => {
    const s = seed();
    const hist = monthlyHistory(elm(s), "2026-11-26");
    expect(hist[0]).toMatchObject({ ym: "2026-10", done: 3, total: 3 });
    expect(hist[0].finished).toBeTruthy();
    expect(hist.map((m) => m.ym)).toEqual(["2026-10"]); // the chart started in October
    const dec = monthlyHistory(elm(s), "2026-12-05");
    expect(dec.map((m) => [m.ym, m.done])).toEqual([["2026-11", 0], ["2026-10", 3]]);
  });
});

describe("the cleaning supply fee", () => {
  it("is a monthly charge per member, separate from rent, with what supplies cost", () => {
    let s = seed();
    const [row] = feeRows(s, "2026-11");
    expect(row.house.id).toBe("elm");
    expect(row.fee).toBe(15);
    expect(row.expected).toBe(90);
    expect(row.collected).toBe(60);
    expect(row.members.find((m) => m.lead)?.p.name).toBe("Calvin B.");
    s = markFeePaid(s, "elm", "2026-11", "p-elm-1b", "2026-11-26");
    expect(feeRows(s, "2026-11")[0].collected).toBe(75);
    s = markFeePaid(s, "elm", "2026-11", "p-elm-1b", undefined);
    expect(feeRows(s, "2026-11")[0].collected).toBe(60);
    s = { ...s, bills: [...s.bills, { id: "b-sup", orgId: s.org.id, houseId: "elm", payee: "Walmart", kind: "supplies", amount: 42, dueDay: 5, repeat: "once", month: "2026-11", estimated: false, paid: {}, createdAt: NOW }] };
    expect(feeRows(s, "2026-11")[0].supplies).toBe(42);
    expect(feeRows(updateCleaning(s, "elm", { fee: undefined }), "2026-11")).toEqual([]);
  });

  it("doesn't change rent: rent rows are the same with or without it", async () => {
    const { rentRows } = await import("./money");
    const s = seed();
    const off = updateCleaning(s, "elm", { fee: undefined });
    expect(rentRows(s, "2026-11-01", "2026-11-30", "2026-11-26").map((r) => r.amount)).toEqual(rentRows(off, "2026-11-01", "2026-11-30", "2026-11-26").map((r) => r.amount));
  });
});

describe("messages: templates in the library, automations and the hand-send guard", () => {
  const keys = ["chores-week", "chores-week-text", "monthly-clean", "monthly-clean-text", "house-lead-ask", "house-lead-intro"];

  it("every cleaning message is a template in the library", () => {
    for (const k of keys) expect(SNIPPETS.find((x) => x.key === k), k).toBeDefined();
    const wf = (k: string) => BUILT_INS.find((b) => b.key === k)!;
    expect(wf("weekly-chores").trigger.kind).toBe("chores_week");
    expect(wf("monthly-clean").trigger.kind).toBe("monthly_clean_soon");
  });

  it("each member's own chores fill in", () => {
    const s = seed();
    const calvin = s.people.find((p) => p.id === "p-elm-2a")!;
    const ray = s.people.find((p) => p.id === "p-elm-1a")!;
    const out = fillTemplate(s, calvin, "chores-week", NOW);
    expect(out.body).toContain("Your turn on the chore chart this week: Vacuum common areas.");
    expect(out.missing).toEqual([]);
    expect(fillTemplate(s, ray, "chores-week", NOW).body).toContain(`this week: ${NO_CHORE}.`);
    expect(fillTemplate(s, ray, "monthly-clean", NOW).subject).toBe("Monthly cleaning by Monday, November 30");
    expect(fillTemplate(s, ray, "house-lead-intro", NOW).body).toContain("Calvin B. is now the house lead at 305 Elm St");
    expect(fillTemplate(s, ray, "house-lead-intro", NOW).missing).toEqual([]);
    expect(cleaningFields(s, { personId: "p-elm-2a", houseId: "elm" }, NOW)).toMatchObject({ chores: "Vacuum common areas", house_lead: "Calvin B.", cleaning_fee: "$15" });
    expect(extraFields(s, { personId: "p-elm-2a", houseId: "elm" }, NOW).chores).toBe("Vacuum common areas");
  });

  it("the weekly chores start each Monday for members with a chore; the monthly reminder 3 days before, until it's done", () => {
    const s = seed();
    const week = choreWeekEvents(s, "2026-11-26");
    expect(week.map((e) => e.subject.personId)).toEqual(["p-elm-1b", "p-elm-2a", "p-elm-2b"]);
    expect(week[0].key).toBe("chores:elm:p-elm-1b:2026-11-23");
    expect(week[0].at).toBe(new Date("2026-11-23T09:00:00").toISOString());
    expect(eventsFor(s, { kind: "chores_week" }, NOW)).toEqual(week);
    const month = monthlyCleanEvents(s, "2026-11-26");
    expect(month).toHaveLength(6);
    expect(month[0].at).toBe(new Date("2026-11-27T09:00:00").toISOString());
    let done = s;
    for (const x of elm(s).cleaning!.monthly) done = tickMonthly(done, "elm", "2026-11", x.id, "x", NOW);
    expect(monthlyCleanEvents(done, "2026-11-26")).toEqual([]);
  });

  it("sending this week's chores by hand uses the guard: an automatic one waiting for them is skipped", () => {
    const s = seed();
    const t = { id: "ts-1", orgId: s.org.id, personId: "p-elm-2a", channel: "email" as const, subject: "Your chores this week", body: "…", status: "queued" as const, auto: true, template: "chores-week", workflowId: "bi-weekly-chores", createdAt: NOW };
    const q = { ...s, toSend: [...s.toSend, t] };
    expect(templateConflicts(q, "p-elm-2a", "chores-week", "email", NOW).map((c) => c.kind)).toEqual(["queued"]);
    const after = afterHandSend(q, "p-elm-2a", "chores-week", "email", "Alex", NOW);
    expect(after.toSend.find((x) => x.id === "ts-1")!.status).toBe("skipped");
  });
});

describe("the member app", () => {
  it("shows their chores this week, the whole chart with first names, the house lead, the fee and the monthly list", () => {
    const s = seed();
    const c = portalCleaning(s, "p-elm-2a", "2026-11-26")!;
    expect(c.mine).toEqual(["Vacuum common areas"]);
    expect(c.chart.map((r) => r.who)).toEqual(["Andre", "Calvin", "Terrence"]);
    expect(c.chart[0].done).toBe(true);
    expect(c.lead).toEqual({ name: "Calvin B.", phone: "(555) 015-2210", you: true });
    expect(c.fee).toBe(15);
    expect(c.monthly).toEqual({ due: "2026-11-30", items: STARTER_MONTHLY.map((t) => ({ t, done: false })) });
    expect(portalCleaning(s, "p-oak-1a", "2026-11-26")).toBeUndefined();
    expect(buildPortal(s, "p-elm-1a")!.cleaning?.lead?.you).toBe(false);
  });
});
