// The counts at the top of the calls page, and what the finished panel may claim.

import { dayString } from "./ops";
import { AGENCY_CALL_LABEL } from "./ops-fill";
import type { Activity, AgencyCall } from "./types";

/** Outcomes where we actually spoke to someone: a conversation, a booking, a partner, or a clear not-now. */
const SPOKE: Exclude<AgencyCall, "not_called">[] = ["talked", "meeting", "partner", "not_now"];
const SPOKE_LABELS = SPOKE.map((outcome) => `: ${AGENCY_CALL_LABEL[outcome]}.`);
const MEETING_LABEL = `: ${AGENCY_CALL_LABEL.meeting}.`;

export type CallStats = {
  /** Calls logged today. */
  calls: number;
  /** Of those, the ones where someone picked up. */
  talked: number;
  meetings: number;
  /** The agencies already called today, which the queue walk skips. */
  logged: ReadonlySet<string>;
};

/** One pass over today's calls. The activity reads “Called <agency>: <outcome>.”, with the note after it. */
export function callStats(activities: Activity[], now: Date): CallStats {
  const today = dayString(now);
  const stats: { calls: number; talked: number; meetings: number; logged: Set<string> } = { calls: 0, talked: 0, meetings: 0, logged: new Set() };
  for (const a of activities) {
    const id = a.agencyId;
    if (a.kind !== "call" || !id || dayString(new Date(a.at)) !== today) continue;
    stats.calls += 1;
    stats.logged.add(id);
    if (SPOKE_LABELS.some((label) => a.text.includes(label))) stats.talked += 1;
    if (a.text.includes(MEETING_LABEL)) stats.meetings += 1;
  }
  return stats;
}

/** The done panel only points at the calendar when this session actually put a next touch there. */
export function doneLine(nextTouches: number): string {
  return nextTouches ? "The next touches are on Calendar & tasks." : "No next touches were scheduled from this session.";
}
