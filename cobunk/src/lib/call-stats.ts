// The counts at the top of the calls page, and what the finished panel may claim.

import { dayString } from "./ops";
import { AGENCY_CALL_LABEL } from "./ops-fill";
import type { Activity, AgencyCall } from "./types";

type LoggedCall = Exclude<AgencyCall, "not_called">;

/** Outcomes where we actually spoke to someone: a conversation, a booking, a partner, or a clear not-now. */
const SPOKE: LoggedCall[] = ["talked", "meeting", "partner", "not_now"];
const EVERY: LoggedCall[] = ["call_back", "voicemail", "talked", "meeting", "partner", "not_now"];

/** Calls logged before the outcome was stored on the activity: read it off the label once, here. */
const legacyOutcome = (text: string) => EVERY.find((outcome) => text.includes(`: ${AGENCY_CALL_LABEL[outcome]}.`));

export type CallStats = {
  /** Calls logged today. */
  calls: number;
  /** Of those, the ones where someone picked up. */
  talked: number;
  meetings: number;
  /** The agencies already called today, which the queue walk skips. */
  logged: ReadonlySet<string>;
};

/** One pass over today's calls. The outcome comes from the activity itself, not from its wording. */
export function callStats(activities: Activity[], now: Date): CallStats {
  const today = dayString(now);
  const stats: { calls: number; talked: number; meetings: number; logged: Set<string> } = { calls: 0, talked: 0, meetings: 0, logged: new Set() };
  for (const a of activities) {
    const id = a.agencyId;
    if (a.kind !== "call" || !id || dayString(new Date(a.at)) !== today) continue;
    stats.calls += 1;
    stats.logged.add(id);
    const outcome = a.outcome ?? legacyOutcome(a.text);
    if (outcome && SPOKE.includes(outcome)) stats.talked += 1;
    if (outcome === "meeting") stats.meetings += 1;
  }
  return stats;
}

/** The done panel only points at the calendar when this session actually put a next touch there. */
export function doneLine(nextTouches: number): string {
  return nextTouches ? "The next touches are on Calendar & tasks." : "No next touches were scheduled from this session.";
}
