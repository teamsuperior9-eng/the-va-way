// The counts at the top of the calls page, and what the finished panel may claim.

import { dayString } from "./ops";
import { AGENCY_CALL_LABEL } from "./ops-fill";
import type { Activity, AgencyCall } from "./types";

/** Outcomes where we actually spoke to someone: a conversation, a booking, a partner, or a clear not-now. */
const SPOKE: Exclude<AgencyCall, "not_called">[] = ["talked", "meeting", "partner", "not_now"];

/** Calls logged today. The activity reads “Called <agency>: <outcome>.”, with the note after it. */
export function callsLoggedToday(activities: Activity[], now: Date): Activity[] {
  const today = dayString(now);
  return activities.filter((a) => a.kind === "call" && a.agencyId && dayString(new Date(a.at)) === today);
}

/** Of today's calls, the ones where someone picked up. Match the outcome label, not a word in the note. */
export function talkedToday(activities: Activity[], now: Date): number {
  const labels = SPOKE.map((outcome) => `: ${AGENCY_CALL_LABEL[outcome]}.`);
  return callsLoggedToday(activities, now).filter((a) => labels.some((label) => a.text.includes(label))).length;
}

export function meetingsToday(activities: Activity[], now: Date): number {
  return callsLoggedToday(activities, now).filter((a) => a.text.includes(`: ${AGENCY_CALL_LABEL.meeting}.`)).length;
}

/** The done panel only points at the calendar when this session actually put a next touch there. */
export function doneLine(nextTouches: number): string {
  return nextTouches ? "The next touches are on Calendar & tasks." : "No next touches were scheduled from this session.";
}
