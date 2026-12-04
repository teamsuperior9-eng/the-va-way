// The call queue rules, as pure functions: the agency calls workspace renders them and the tests
// check them. Nothing here touches the store or the browser.

import type { Agency, AgencyCall } from "./types";

/** Every status that still needs a call, in the order to call them. */
export const QUEUE_STATUS: AgencyCall[] = ["call_back", "not_called", "voicemail", "talked"];

/** The agencies still to call, in call order; ties keep the agency list's own order. */
export function callQueue(agencies: Agency[]): Agency[] {
  return agencies
    .filter((a) => QUEUE_STATUS.includes(a.call))
    .sort((a, b) => QUEUE_STATUS.indexOf(a.call) - QUEUE_STATUS.indexOf(b.call));
}

/**
 * The queue for a session. A link can open an agency that is not in the queue, and logging a call
 * can move one out of it; either way the session's agency stays at the top of its own queue.
 */
export function sessionQueue(agencies: Agency[], pinned?: Agency): Agency[] {
  const queue = callQueue(agencies);
  return pinned && !queue.some((a) => a.id === pinned.id) ? [pinned, ...queue] : queue;
}

/** The agency a session is on: the pinned one even after it leaves the queue, else the head of the queue. */
export function sessionAgency(agencies: Agency[], pinnedId: string | null, queue: Agency[]): Agency | undefined {
  return agencies.find((a) => a.id === pinnedId) ?? queue[0];
}

/**
 * The queue walk: the agency after this one, or nothing when every agency has been called.
 * `skip` holds the agencies already logged today: logging a call re-sorts the agency (a “talked”
 * one sorts last), so the next one can sit earlier in the queue than where the session started.
 */
export function nextAgency(queue: Agency[], agencyId: string | null, skip: ReadonlySet<string> = new Set()): Agency | undefined {
  const at = queue.findIndex((a) => a.id === agencyId);
  if (at < 0) return queue.find((a) => !skip.has(a.id));
  return queue.slice(at + 1).find((a) => !skip.has(a.id)) ?? queue.slice(0, at).find((a) => !skip.has(a.id));
}
