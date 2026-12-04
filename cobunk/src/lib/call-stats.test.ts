import { describe, expect, it } from "vitest";
import { callStats, doneLine } from "./call-stats";
import { logAgencyCall } from "./ops-fill";
import { seed } from "./seed";
import type { Activity } from "./types";

const NOW = new Date("2026-12-04T15:00:00.000Z");
const today = (id: string, text: string, extra: Partial<Activity> = {}): Activity => ({
  id, orgId: "org", at: "2026-12-04T12:00:00.000Z", kind: "call", text, agencyId: "ag", ...extra,
});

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

  it("reads the outcome from the activity, not from its wording", () => {
    const misleading = [
      today("x", "Called X: Talked to someone.", { outcome: "not_now" }),
      today("y", "Called Y: Not now.", { outcome: "voicemail" }),
      today("z", "Called Z: Left voicemail.", { outcome: "meeting" }),
    ];
    const stats = callStats(misleading, NOW);
    expect(stats.calls).toBe(3);
    // not_now and meeting both mean someone picked up; the voicemail does not.
    expect(stats.talked).toBe(2);
    expect(stats.meetings).toBe(1);
  });

  it("still counts a call logged before the outcome was stored, from its label", () => {
    expect(callStats([today("old", "Called X: Not now.")], NOW).talked).toBe(1);
    expect(callStats([today("old", "Called X: Left voicemail.")], NOW).talked).toBe(0);
  });

  it("counts a not-now as talked, because someone picked up", () => {
    expect(callStats([today("a", "Called X.", { outcome: "not_now" })], NOW).talked).toBe(1);
  });

  it("leaves out yesterday's call and the agencies for other days", () => {
    expect(callStats([today("y", "Called X: Talked to someone.", { outcome: "talked" })], new Date("2026-12-05T09:00:00.000Z")).calls).toBe(0);
  });

  it("lists the agencies called today, for the queue walk to skip", () => {
    expect([...callStats(activities, NOW).logged]).toEqual(["ag"]);
  });
});

describe("logging a call", () => {
  it("stores the outcome on the activity, so the stats never parse the wording", () => {
    const s = logAgencyCall(seed(), "ag-social", "meeting", "Housing contact is R. Lee.", "2026-12-04T12:00:00.000Z");
    const logged = s.activities.filter((a) => a.kind === "call" && a.agencyId === "ag-social");
    expect(logged).toHaveLength(1);
    expect(logged[0].outcome).toBe("meeting");
    expect(callStats(s.activities, new Date("2026-12-04T15:00:00.000Z")).meetings).toBe(1);
  });
});

describe("doneLine", () => {
  it("points at the calendar only when a next touch was added", () => {
    expect(doneLine(3)).toBe("The next touches are on Calendar & tasks.");
    expect(doneLine(0)).toBe("No next touches were scheduled from this session.");
  });
});
