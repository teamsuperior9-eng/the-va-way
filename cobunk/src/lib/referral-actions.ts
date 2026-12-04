// What the script library does to the calendar and tasks, shared by the combined calls workspace.
// A person still makes every call and sends every message.

import type { Agency, AppState, Person } from "./types";
import type { ReferralScript, ReferralSequence } from "./referral-scripts";
import { activity, addDays, task } from "./ops";
import { addEvent } from "./ops-launch";

export type Act = (fn: (s: AppState, now: string) => AppState, opts?: { member?: boolean }) => void;

export function scheduleFollowUp(act: Act, script: ReferralScript, agency: Agency | undefined, personId: string | undefined, days: number) {
  act((s, now) => {
    let out = task(s, {
      title: `${script.channel === "phone" ? "Call" : "Follow up with"} ${agency?.name ?? "a referral partner"} — ${script.title}`,
      owner: "VA",
      due: addDays(now, Math.max(1, days)),
      ...(agency ? { agencyId: agency.id } : {}),
      ...(personId ? { personId } : {}),
      fromWorkflow: "Referral playbook",
      cal: "care",
    }, now);
    out = activity(out, { at: now, kind: "note", text: `Scheduled a referral follow-up: ${script.title}${agency ? ` with ${agency.name}` : ""} in ${days} day${days === 1 ? "" : "s"}.`, ...(agency ? { agencyId: agency.id } : {}), ...(personId ? { personId } : {}) });
    return out;
  });
}

export function scheduleMeeting(act: Act, script: ReferralScript, agency: Agency | undefined, personId: string | undefined) {
  act((s, now) => {
    const date = addDays(now, 3);
    let out = addEvent(s, { date, time: "10:00", title: `Referral meeting · ${agency?.name ?? "partner"}`, kind: "tour", ...(personId ? { personId } : {}) });
    out = task(out, {
      title: `Meet ${agency?.name ?? "a referral partner"} — ${script.title}`,
      owner: "VA",
      due: date,
      ...(agency ? { agencyId: agency.id } : {}),
      ...(personId ? { personId } : {}),
      fromWorkflow: "Referral playbook",
      cal: "tour",
    }, now);
    out = activity(out, { at: now, kind: "note", text: `Booked a referral meeting with ${agency?.name ?? "a partner"} on ${date} at 10:00.`, ...(agency ? { agencyId: agency.id } : {}), ...(personId ? { personId } : {}) });
    return out;
  });
}

export function startReferralSequence(act: Act, seq: ReferralSequence, agency: Agency, contact?: Person) {
  act((s, now) => {
    let out = s;
    for (const step of seq.steps) {
      out = task(out, {
        title: `${step.title} · ${agency.name}`,
        owner: "VA",
        due: addDays(now, Math.max(0, step.day)),
        agencyId: agency.id,
        ...(contact ? { personId: contact.id } : {}),
        fromWorkflow: `Referral sequence · ${seq.title}`,
        cal: "care",
      }, now);
    }
    return activity(out, { at: now, kind: "note", text: `Started “${seq.title}” for ${agency.name}: ${seq.steps.length} follow-ups scheduled.`, agencyId: agency.id, ...(contact ? { personId: contact.id } : {}) });
  });
}
