import { describe, expect, it } from "vitest";
import { callStats, doneLine } from "./call-stats";
import type { Activity } from "./types";

const NOW = new Date("2026-12-04T15:00:00.000Z");
const today = (id: string, text: string, agencyId = "ag"): Activity => ({ id, orgId: "org", at: "2026-12-04T12:00:00.000Z", kind: "call", text, agencyId });

describe("callStats", () => {
  const activities: Activity[] = [
    today("a", "Called County Re-entry Office: Not now."),
    today("b", "Called County Hospital: Talked to someone. Talked about beds and the portal."),
    today("c", "Called St. Luke Hospital: Left voicemail."),
    today("d", "Called Hope Street SSVF: Meeting booked."),
    today("e", "Called Mecklenburg County CoC: Partner."),
    { id: "f", orgId: "org", at: "2026-12-03T12:00:00.000Z", kind: "call", text: "Called County Social Services: Talked to someone.", agencyId: "yesterday" },
  ];

  it("counts today's calls in one pass", () => {
    const stats = callStats(activities, NOW);
    expect(stats.calls).toBe(5);
    expect(stats.talked).toBe(4);
    expect(stats.meetings).toBe(1);
  });

  it("counts a not-now as talked, because someone picked up", () => {
    expect(callStats([today("a", "Called X: Not now.")], NOW).talked).toBe(1);
  });

  it("leaves out a voicemail, a word in the note, and yesterday's call", () => {
    expect(callStats([today("v", "Called X: Left voicemail.")], NOW).talked).toBe(0);
    expect(callStats([today("n", "Called X: Left voicemail. Talked to the front desk first.")], NOW).talked).toBe(0);
    expect(callStats([today("y", "Called X: Talked to someone.", "yesterday")], new Date("2026-12-05T09:00:00.000Z")).calls).toBe(0);
  });

  it("lists the agencies called today, for the queue walk to skip", () => {
    expect([...callStats(activities, NOW).logged]).toEqual(["ag"]);
  });
});

describe("doneLine", () => {
  it("points at the calendar only when a next touch was added", () => {
    expect(doneLine(3)).toBe("The next touches are on Calendar & tasks.");
    expect(doneLine(0)).toBe("No next touches were scheduled from this session.");
  });
});
