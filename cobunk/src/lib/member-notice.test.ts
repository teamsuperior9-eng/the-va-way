import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import type { AppState } from "./types";
import { appNoticesWaiting, noticesFromApp, openNotice } from "./membership-end";
import { addMemberMessage, buildPortal } from "./portal";
import { earliestMoveOutFor, moveOutProblem, noticeWords } from "./member-home";

// Written notice from the member app: sent as a message, saved by the team's app as the notice.

const NOW = "2026-11-29T15:00:00.000Z";
const MEMBER = "p-oak-1a";
const base = (days = 30): AppState => { const s = seed(); return { ...s, settings: { ...s.settings, notice: days ? { days } : {} } }; };
const send = (s: AppState, moveOutOn: string, reason = "moving closer to work") => addMemberMessage(s, MEMBER, noticeWords(moveOutOn, reason), NOW, { moveOutOn, reason });

describe("notice from the member app", () => {
  it("asks for the Member Agreement's days", () => {
    const p = buildPortal(base(), MEMBER)!;
    expect(earliestMoveOutFor(p, "2026-11-29")).toBe("2026-12-29");
    expect(moveOutProblem(p, "2026-11-29", "2026-12-20")).toMatch(/30 days/);
    expect(moveOutProblem(p, "2026-11-29", "2026-12-31")).toBeNull();
    expect(noticeWords("2026-12-31", " ")).toBe("This is my written notice that I'm moving out. My move-out date is Thursday, December 31, 2026.");
  });

  it("is saved as their notice, with the countdown and the move-out day", () => {
    const sent = send(base(), "2026-12-31");
    expect(appNoticesWaiting(sent)).toBe(true);
    expect(buildPortal(sent, MEMBER)!.noticeSent).toMatchObject({ moveOutOn: "2026-12-31", held: false });
    const s = noticesFromApp(sent, NOW);
    const n = openNotice(s.people.find((p) => p.id === MEMBER))!;
    expect(n).toMatchObject({ by: "member", moveOutOn: "2026-12-31", givenOn: "2026-11-29", reason: "moving closer to work" });
    expect(n.messageId).toBe(s.messages.at(-1)!.id);
    expect(s.messages.at(-1)!.notice!.noticeId).toBe(n.id);
    expect(s.tasks.some((t) => t.title.startsWith("Move-out day:") && t.due === "2026-12-31")).toBe(true);
    expect(appNoticesWaiting(s)).toBe(false);
    expect(noticesFromApp(s, NOW)).toBe(s);
    const p = buildPortal(s, MEMBER)!;
    expect(p.notice?.moveOutOn).toBe("2026-12-31");
    expect(p.noticeSent).toBeUndefined();
  });

  it("gives the team a task to write back when it can't be saved", () => {
    const s = noticesFromApp(send(base(0), "2026-12-31"), NOW);
    expect(openNotice(s.people.find((p) => p.id === MEMBER))).toBeUndefined();
    expect(s.messages.at(-1)!.notice!.problem).toMatch(/how many days/);
    expect(s.tasks.filter((t) => t.title.startsWith("Write back to")).length).toBe(1);
    expect(buildPortal(s, MEMBER)!.noticeSent?.held).toBe(true);
    expect(noticesFromApp(s, NOW)).toBe(s);
  });
});
