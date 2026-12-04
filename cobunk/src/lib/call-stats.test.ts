import { describe, expect, it } from "vitest";
import { callsLoggedToday, doneLine, meetingsToday, talkedToday } from "./call-stats";
import type { Activity } from "./types";

const NOW = new Date("2026-12-04T15:00:00.000Z");
const today = (id: string, text: string): Activity => ({ id, orgId: "org", at: "2026-12-04T12:00:00.000Z", kind: "call", text, agencyId: "ag" });

describe("call stats", () => {
  const activities: Activity[] = [
    today("a", "Called County Re-entry Office: Not now."),
    today("b", "Called County Hospital: Talked to someone. Talked about beds and the portal."),
    today("c", "Called St. Luke Hospital: Left voicemail."),
    today("d", "Called Hope Street SSVF: Meeting booked."),
    today("e", "Called Mecklenburg County CoC: Partner."),
    { id: "f", orgId: "org", at: "2026-12-03T12:00:00.000Z", kind: "call", text: "Called County Social Services: Talked to someone.", agencyId: "ag" },
  ];

  it("counts a not-now as talked, because someone picked up", () => {
    expect(talkedToday(activities, NOW)).toBe(4);
  });

  it("does not count a voicemail, or a word in the note, or yesterday's call", () => {
    expect(talkedToday([today("v", "Called St. Luke Hospital: Left voicemail.")], NOW)).toBe(0);
    expect(talkedToday([today("n", "Called X: Left voicemail. Talked to the front desk first.")], NOW)).toBe(0);
    expect(callsLoggedToday(activities, NOW).map((a) => a.id)).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("counts only the calls that booked a meeting", () => {
    expect(meetingsToday(activities, NOW)).toBe(1);
  });
});

describe("doneLine", () => {
  it("points at the calendar only when a next touch was added", () => {
    expect(doneLine(3)).toBe("The next touches are on Calendar & tasks.");
    expect(doneLine(0)).toBe("No next touches were scheduled from this session.");
  });
});
