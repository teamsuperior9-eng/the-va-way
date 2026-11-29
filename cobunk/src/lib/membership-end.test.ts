import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import {
  NOTICE_TEMPLATES, cancelNotice, countdownLabel, daysLeft, earliestMoveOut, giveNotice, moveOutsDue, noticeMessage, noticeProblem, noticesAt, openNotice, startMoveOut,
} from "./membership-end";
import { snippetOf } from "./message-library";
import { LP_FILES } from "./launch-pack-data";
import { automationSettings } from "./workflows";

const NOW = "2026-11-29T15:00:00.000Z";
const MEMBER = "p-oak-1a";

/** The sample company, with 30 days of notice in its agreement and a caseworker who placed the member. */
function base(days = 30): AppState {
  const s = seed();
  const at = "2026-01-01T00:00:00.000Z";
  return {
    ...s,
    settings: { ...s.settings, notice: days ? { days } : {} },
    people: s.people.map((p) => (p.id === MEMBER ? { ...p, email: "member@example.com" } : p)),
    placements: [{ id: "pl-x", orgId: s.org.id, personId: MEMBER, source: "referral", caseworkerId: "p-alvarez", step: 5, completed: [], checks: {}, fields: {}, screen: {}, status: "moved_in", createdAt: at, savedAt: at }, ...s.placements],
  };
}
const input = (x: Partial<Parameters<typeof giveNotice>[1]> = {}) => ({ personId: MEMBER, by: "company" as const, reason: "ongoing late payments", givenOn: "2026-11-29", moveOutOn: "2026-12-29", ...x });

describe("the notice period", () => {
  it("comes from the Member Agreement's days, and isn't assumed", () => {
    expect(noticeProblem(base(0), input())).toMatch(/how many days/);
    expect(earliestMoveOut(base(0), "2026-11-29")).toBe("");
    expect(earliestMoveOut(base(30), "2026-11-29")).toBe("2026-12-29");
  });

  it("won't take a move-out date sooner than that", () => {
    expect(noticeProblem(base(30), input({ moveOutOn: "2026-12-20" }))).toMatch(/at least 30 days/);
    expect(noticeProblem(base(30), input())).toBeNull();
    expect(noticeProblem(base(30), input({ reason: " " }))).toMatch(/reason/);
    expect(noticeProblem(base(30), input({ personId: "p-alvarez" }))).toMatch(/aren't in a bed/);
  });

  it("counts down to the move-out date", () => {
    const n = { moveOutOn: "2026-12-29" };
    expect(daysLeft(n, "2026-11-29")).toBe(30);
    expect(countdownLabel(n, "2026-12-28")).toBe("Move-out is tomorrow");
    expect(countdownLabel(n, "2026-12-29")).toBe("Move-out is today");
    expect(countdownLabel(n, "2026-12-31")).toBe("Move-out was 2 days ago");
  });
});

describe("giving notice", () => {
  it("saves who gave it and why, and shows it at the house", () => {
    const { state, noticeId } = giveNotice(base(), input(), NOW);
    const n = openNotice(state.people.find((p) => p.id === MEMBER))!;
    expect(n).toMatchObject({ id: noticeId, by: "company", reason: "ongoing late payments", days: 30, houseId: "oak", bedId: "oak-1a", moveOutOn: "2026-12-29" });
    expect(noticesAt(state, "oak").map((x) => x.member.id)).toEqual([MEMBER]);
    expect(giveNotice(state, input(), NOW).problem).toMatch(/already/);
  });

  it("puts a call to the caseworker on Today, and the move-out day on the calendar", () => {
    const { state } = giveNotice(base(), input({ by: "member", reason: "moving closer to work" }), NOW);
    const call = state.tasks.find((t) => t.title.startsWith("Call Ms. Alvarez"));
    expect(call).toMatchObject({ due: "2026-11-29", owner: "VA", personId: "p-alvarez" });
    expect(state.tasks.find((t) => t.title.startsWith("Move-out day:"))).toMatchObject({ due: "2026-12-29", cal: "move" });
    // A member's own notice sends no notice emails: the company's cancellation words don't fit it.
    expect(state.toSend.filter((t) => t.id.includes("ts-notice-")).length).toBe(0);
  });

  it("emails the company's notice to the member and copies the caseworker, in the Launch Pack's words", () => {
    const { state, noticeId } = giveNotice(base(), input(), NOW);
    const member = state.toSend.find((t) => t.id === `ts-notice-${noticeId}-member`);
    const cw = state.toSend.find((t) => t.id === `ts-notice-${noticeId}-caseworker`);
    expect(member?.template).toBe(NOTICE_TEMPLATES.member);
    expect(cw?.template).toBe(NOTICE_TEMPLATES.caseworker);
    expect(cw?.personId).toBe("p-alvarez");
    expect(member?.body).toContain("we’re officially ending the agreement for your room at 77 Oak Ct, effective Tuesday, December 29, 2026");
    expect(member?.body).toContain("Based on ongoing late payments, we’ve decided");
    expect(member?.body).not.toContain("Optional Line");
    // [Your Email] is still blank, so it waits as a draft for a person.
    expect(member?.status).toBe("waiting");
    expect(member?.note).toMatch(/\[Your Email\]/);
  });

  it("follows each template's switch", () => {
    const s = base();
    const manual = { ...s, settings: { ...s.settings, automations: { ...automationSettings(s), templates: { [NOTICE_TEMPLATES.caseworker]: "manual" as const } } } };
    const { state } = giveNotice(manual, input(), NOW);
    expect(state.toSend.some((t) => t.template === NOTICE_TEMPLATES.caseworker)).toBe(false);
    expect(state.toSend.some((t) => t.template === NOTICE_TEMPLATES.member)).toBe(true);
  });

  it("uses the caseworker copy word for word from the Launch Pack", () => {
    const lp = LP_FILES.find((f) => f.id === "12")!.pieces![0];
    expect(snippetOf(NOTICE_TEMPLATES.caseworker)).toMatchObject({ subject: lp.subject, body: lp.body, channel: "email" });
    const s = base();
    const m = noticeMessage(s, s.people.find((p) => p.id === MEMBER)!, { id: "n", houseId: "oak", by: "company", reason: "no longer a fit", givenOn: "2026-11-29", days: 30, moveOutOn: "2026-12-29", createdAt: NOW }, "caseworker", NOW);
    expect(m.subject).toBe("Ending of Agreement for Room at 77 Oak Ct");
    expect(m.body.startsWith(`Hi ${s.people.find((p) => p.id === MEMBER)!.name.split(" ")[0]},`)).toBe(true);
  });
});

describe("the move-out", () => {
  it("is due on the date, and hands off to the Room board's move-out", () => {
    const { state, noticeId } = giveNotice(base(), input(), NOW);
    expect(moveOutsDue(state, "2026-12-28")).toEqual([]);
    expect(moveOutsDue(state, "2026-12-29").map((x) => x.member.id)).toEqual([MEMBER]);
    const out = startMoveOut(state, MEMBER, noticeId!, "2026-12-29T15:00:00.000Z");
    const bed = out.houses.find((h) => h.id === "oak")!.rooms.flatMap((r) => r.beds).find((b) => b.id === "oak-1a")!;
    expect(bed).toMatchObject({ status: "turnover", memberId: undefined });
    expect(out.turnovers.some((t) => t.bedId === "oak-1a" && t.fromPersonId === MEMBER && t.status === "active")).toBe(true);
    expect(out.accounts.filter((a) => a.personId === MEMBER && a.bedId === "oak-1a").every((a) => a.endOn === "2026-12-29")).toBe(true);
    expect(openNotice(out.people.find((p) => p.id === MEMBER))).toBeUndefined();
    expect(out.tasks.filter((t) => t.fromWorkflow === "Ending a membership" && !t.done).length).toBe(0);
    // Unsent notice drafts don't linger.
    expect(out.toSend.filter((t) => t.id.startsWith(`ts-notice-${noticeId}-`)).every((t) => t.status === "skipped")).toBe(true);
  });

  it("can be called off before the date", () => {
    const { state, noticeId } = giveNotice(base(), input(), NOW);
    const back = cancelNotice(state, MEMBER, noticeId!, NOW);
    expect(openNotice(back.people.find((p) => p.id === MEMBER))).toBeUndefined();
    expect(back.houses.find((h) => h.id === "oak")!.rooms.flatMap((r) => r.beds).find((b) => b.id === "oak-1a")!.memberId).toBe(MEMBER);
    expect(back.tasks.filter((t) => t.fromWorkflow === "Ending a membership" && !t.done).length).toBe(0);
  });
});
