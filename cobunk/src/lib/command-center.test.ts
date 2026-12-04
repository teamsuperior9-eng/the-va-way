import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState, Message } from "./types";
import { doFirst, markRoutine, pulseLine, routineToday, weekAhead } from "./command-center";
import { giveNotice, openNotice } from "./membership-end";
import { updatePlacement } from "./ops-fill";
import { addDays, dayString } from "./ops";

const NOW = new Date().toISOString();
const TODAY = dayString(new Date());
const msg = (s: AppState, personId: string, dir: "in" | "out", at: string, extra: Partial<Message> = {}): AppState => ({
  ...s,
  messages: [...s.messages, { id: `m-${personId}-${dir}-${at}`, orgId: s.org.id, personId, channel: "text", dir, at, body: "hi", read: dir === "out", via: dir === "out" ? "copied" : "logged", ...extra }],
});
const member = (s: AppState) => s.people.find((p) => p.roles.includes("member") && !openNotice(p) && s.houses.some((h) => h.rooms.some((r) => r.beds.some((b) => b.memberId === p.id))))!;
const withNotice = (s: AppState): AppState => ({ ...s, settings: { ...s.settings, notice: { ...s.settings.notice, days: 30 } as NonNullable<AppState["settings"]["notice"]> } });

describe("do these first", () => {
  it("is ranked by rules: decisions and move-ins before messages, money and stuck people", () => {
    let s = seed();
    s = updatePlacement(s, "pl-derrick", (p) => ({ ...p, fields: { ...p.fields, moveIn: addDays(TODAY, 2) } }), NOW);
    const items = doFirst(s, NOW);
    expect(items.every((x, i) => i === 0 || items[i - 1].rank <= x.rank)).toBe(true);
    const moveIn = items.find((x) => x.key === "in-pl-derrick")!;
    expect(moveIn.href).toBe("/members/p-derrick");
    // Listed once: Derrick's move-in, not also as stuck.
    expect(items.filter((x) => x.key.endsWith("p-derrick")).length).toBe(0);
  });

  it("lists a message waiting on a reply until someone answers it", () => {
    const m = member(seed());
    let s = msg(seed(), m.id, "in", NOW);
    expect(doFirst(s, NOW).find((x) => x.key === `reply-${m.id}`)).toMatchObject({ action: "Reply", href: `/inbox?p=${m.id}` });
    s = msg(s, m.id, "out", new Date(Date.now() + 1000).toISOString());
    expect(doFirst(s, NOW).find((x) => x.key === `reply-${m.id}`)).toBeUndefined();
  });

  it("lists move-outs in the next 3 days and new notices", () => {
    const m = member(seed());
    const s = giveNotice(withNotice(seed()), { personId: m.id, by: "member", reason: "moving", givenOn: addDays(TODAY, -40), moveOutOn: addDays(TODAY, 1) }, NOW).state;
    expect(doFirst(s, NOW).some((x) => x.title === `${m.name} moves out tomorrow`)).toBe(true);
  });

  it("shows each role its own work", () => {
    const s = msg(seed(), member(seed()).id, "in", NOW);
    const book = doFirst(s, NOW, "Bookkeeper");
    expect(book.every((x) => !x.owners.length || x.owners.includes("Bookkeeper"))).toBe(true);
    expect(doFirst(s, NOW).length).toBeGreaterThanOrEqual(book.length);
  });
});

describe("the book's daily routine", () => {
  it("ticks itself from what happened today", () => {
    const s0 = seed();
    const cw = s0.people.find((p) => p.roles.includes("caseworker"))!;
    const before = routineToday(s0, NOW);
    expect(before).toHaveLength(7);
    expect(before.find((r) => r.key === "contact")!.done).toBe(false);
    let s = msg(s0, cw.id, "out", NOW);
    s = msg(s, "p-sam", "out", NOW, { template: "video-tour" });
    const after = routineToday(s, NOW);
    expect(after.find((r) => r.key === "contact")!.done).toBe(true);
    expect(after.find((r) => r.key === "tour")!.done).toBe(true);
    expect(after.find((r) => r.key === "follow")!.done).toBe(false); // the tour isn't also the follow-up
  });

  it("can be ticked by hand, once, and taken back", () => {
    let s = markRoutine(seed(), "rooms", true, NOW);
    s = markRoutine(s, "rooms", true, NOW);
    expect(s.activities.filter((a) => a.routine === "rooms")).toHaveLength(1);
    expect(routineToday(s, NOW).find((r) => r.key === "rooms")).toMatchObject({ done: true, byHand: true });
    s = markRoutine(s, "rooms", false, NOW);
    expect(routineToday(s, NOW).find((r) => r.key === "rooms")!.done).toBe(false);
  });
});

describe("the pulse and the week", () => {
  it("says how much needs you in one sentence", () => {
    const s = seed();
    expect(pulseLine(doFirst(s, NOW), routineToday(s, NOW))).toMatch(/need|Nothing is waiting/);
    expect(pulseLine([], routineToday(s, NOW))).toMatch(/^Nothing is waiting on you\. 7 of the book's daily moves left\.$/);
  });

  it("gives the next 7 days with move-outs on them", () => {
    const m = member(seed());
    const s = giveNotice(withNotice(seed()), { personId: m.id, by: "member", reason: "moving", givenOn: addDays(TODAY, -40), moveOutOn: addDays(TODAY, 4) }, NOW).state;
    const week = weekAhead(s, NOW);
    expect(week.map((d) => d.date)).toEqual(Array.from({ length: 7 }, (_, i) => addDays(TODAY, i)));
    expect(week[4].items.some((i) => i.title === `Move-out · ${m.name}` && i.href === `/members/${m.id}`)).toBe(true);
  });
});
