// Follow-ups after a first message to an owner. Pure functions with tests (follow-ups.test.ts).
//
// The course: most owners don't answer the first message, so check in twice. When a first message
// is sent or logged (a text or email from CoBunk, a call with no answer, a message pasted on the
// listing site, a Facebook message), CoBunk adds two nudge tasks, FOLLOW_UP_DAYS after it, moved
// off the weekend. Each task carries a nudge drafted for it, ready to copy or send. A person sends
// every nudge, one at a time; nothing is sent on its own.
//
// A nudge closes by itself (closeFollowUps) when:
//   replied     a message came in from that person after the first message, or you said they replied
//   answered    the lead moved to Interested, Not interested or In a deal
//   opted_out   they unsubscribed or texted STOP
//   gone        the lead or the post isn't there any more, or the post was skipped
// The store runs closeFollowUps whenever one of these is true (useFollowUpSweep), so replies that
// come in on the server (texts to the Twilio number) close them too.

import type { AppState, FbPost, FollowUpClosed, FollowVia, House, Lead, LeadStatus, Person, Task } from "./types";
import { activity, addDays, dayString, OUTCOME_LABEL, task } from "./ops";
import { markPostMessaged } from "./ops-grow";

/** Days after the first message that each nudge is due (nudge 1, nudge 2). A weekend moves to Monday. */
export const FOLLOW_UP_DAYS = [2, 5] as const;
export const FOLLOW_UP_WORKFLOW = "Follow-up";
/** A second first message within this many days doesn't start the nudges again. */
const RESTART_AFTER_DAYS = 7;

const ANSWERED: LeadStatus[] = ["interested", "not_interested", "deal"];
const VIA_WORD: Record<FollowVia, string> = { text: "text", email: "email", call: "call", "listing-message": "listing message", facebook: "Facebook message" };
export const CLOSED_LABEL: Record<FollowUpClosed, string> = { sent: "sent", replied: "they replied", answered: "they answered", opted_out: "they opted out", gone: "no longer needed" };

const weekday = (day: string) => new Date(`${day}T12:00:00`).getDay();

/** Owner nudges as Plans shows them: on unless turned off there, and the days after the first message each is due. */
export function nudgeSettings(s: Pick<AppState, "settings">): { on: boolean; days: [number, number] } {
  const n = s.settings.automations?.nudges;
  const d = n?.days;
  const ok = !!d && d[0] >= 1 && d[1] > d[0] && d[1] <= 30;
  return { on: !n?.off, days: ok ? [d[0], d[1]] : [FOLLOW_UP_DAYS[0], FOLLOW_UP_DAYS[1]] };
}

/** The day nudge `n` (1 or 2) is due after a first message sent on `sentDay` (yyyy-mm-dd, your own day). */
export function nudgeDay(sentDay: string, n: number, days: readonly number[] = FOLLOW_UP_DAYS): string {
  const d = addDays(sentDay, days[Math.min(Math.max(n, 1), days.length) - 1]);
  const w = weekday(d);
  return w === 6 ? addDays(d, 2) : w === 0 ? addDays(d, 1) : d;
}

export type FollowTarget = { lead?: Lead; post?: FbPost; person?: Person; house?: House; name: string };

/** The lead (or post), person and house a follow-up is about. */
export function followTarget(s: AppState, f: { leadId?: string; postId?: string }): FollowTarget {
  const post = f.postId ? s.posts.find((p) => p.id === f.postId) : s.posts.find((p) => !!f.leadId && p.leadId === f.leadId);
  const lead = s.leads.find((l) => l.id === (f.leadId ?? post?.leadId));
  const person = s.people.find((p) => p.id === lead?.personId);
  const house = s.houses.find((h) => h.id === lead?.houseId);
  const raw = person && !/^Owner of |^Unknown number/.test(person.name) ? person.name : post?.author;
  return { lead, post, person, house, name: raw?.trim() || "the owner" };
}

const first = (name: string) => (name === "the owner" ? name : name.split(" ")[0]);
const isPending = (t: Task) => !!t.followUp && !t.done && !t.followUp.closed;
/** Does this follow-up task belong to this lead or post? */
function belongs(s: AppState, t: Task, f: { leadId?: string; postId?: string }) {
  const u = t.followUp;
  if (!u) return false;
  if (f.leadId && u.leadId === f.leadId) return true;
  if (f.postId && u.postId === f.postId) return true;
  // A post that became a lead: its nudges count for the lead.
  if (f.leadId && u.postId && s.posts.find((p) => p.id === u.postId)?.leadId === f.leadId) return true;
  return false;
}

/** Nudges still to send for a lead or post, soonest first. */
export function pendingFollowUps(s: AppState, f: { leadId?: string; postId?: string }): Task[] {
  return s.tasks.filter((t) => isPending(t) && belongs(s, t, f)).sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
}

/** Every nudge due today or earlier (your own day), soonest first. */
export function dueFollowUps(s: AppState, now: string): Task[] {
  const today = dayString(new Date(now));
  return s.tasks.filter((t) => isPending(t) && (t.due ?? "") <= today).sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
}

/**
 * A first message went to an owner: adds nudge 1 and nudge 2. Not when the owner already
 * answered, opted out, or this lead already got nudges for a first message in the last week.
 */
export function startFollowUps(s: AppState, i: { leadId?: string; postId?: string; via: FollowVia; at?: string }, now: string): AppState {
  const at = i.at ?? now;
  const set = nudgeSettings(s);
  if (!set.on) return s;
  const t = followTarget(s, i);
  if (!t.lead && !t.post) return s;
  if (t.lead && ANSWERED.includes(t.lead.status)) return s;
  if (t.person?.unsubscribed || (i.via === "text" && t.person?.textOptOut)) return s;
  const recent = addDays(dayString(new Date(at)), -RESTART_AFTER_DAYS);
  const key = { leadId: t.lead?.id, postId: t.post?.id };
  if (s.tasks.some((x) => x.followUp && belongs(s, x, key) && (isPending(x) || dayString(new Date(x.followUp.sentAt)) > recent))) return s;
  const sentDay = dayString(new Date(at));
  let state = s;
  set.days.forEach((_, k) => {
    const n = k + 1;
    state = task(state, {
      title: `Nudge ${first(t.name)} (${n} of ${set.days.length}): no answer to your ${VIA_WORD[i.via]} yet`,
      owner: "VA",
      due: nudgeDay(sentDay, n, set.days),
      houseId: t.house?.id,
      personId: t.person?.id,
      fromWorkflow: FOLLOW_UP_WORKFLOW,
      followUp: { leadId: t.lead?.id, postId: t.lead ? undefined : t.post?.id, n, via: i.via, sentAt: at },
    }, now);
  });
  return state;
}

/** Why a pending nudge should close now, or null. */
export function closeReason(s: AppState, t: Task): FollowUpClosed | null {
  const u = t.followUp;
  if (!u || !isPending(t)) return null;
  const post = u.postId ? s.posts.find((p) => p.id === u.postId) : undefined;
  if (u.postId && (!post || post.status === "skipped")) return "gone";
  const leadId = u.leadId ?? post?.leadId;
  const lead = leadId ? s.leads.find((l) => l.id === leadId) : undefined;
  if (u.leadId && !lead) return "gone";
  const personId = lead?.personId ?? t.personId;
  const person = personId ? s.people.find((p) => p.id === personId) : undefined;
  if (person?.unsubscribed || person?.textOptOut) return "opted_out";
  if (lead && ANSWERED.includes(lead.status)) return "answered";
  if (personId && s.messages.some((m) => m.dir === "in" && m.personId === personId && m.at > u.sentAt)) return "replied";
  return null;
}

/** Pending nudges that should close, and why. */
export function staleFollowUps(s: AppState): { id: string; reason: FollowUpClosed }[] {
  const out: { id: string; reason: FollowUpClosed }[] = [];
  for (const t of s.tasks) {
    const reason = closeReason(s, t);
    if (reason) out.push({ id: t.id, reason });
  }
  return out;
}

function close(s: AppState, ids: Map<string, FollowUpClosed>, now: string, note = true): AppState {
  if (!ids.size) return s;
  const notes = new Map<string, { reason: FollowUpClosed; t: Task }>();
  const tasks = s.tasks.map((t) => {
    const reason = ids.get(t.id);
    if (!reason || !t.followUp) return t;
    const k = t.followUp.leadId ?? t.followUp.postId ?? t.id;
    if (!notes.has(k)) notes.set(k, { reason, t });
    return { ...t, done: true, followUp: { ...t.followUp, closed: reason, closedAt: now } };
  });
  let state: AppState = { ...s, tasks };
  if (note) {
    for (const { reason, t } of notes.values()) {
      if (reason === "sent" || reason === "gone") continue;
      const who = followTarget(s, t.followUp!);
      state = activity(state, { at: now, kind: "system", text: `Nudges to ${who.name} closed: ${CLOSED_LABEL[reason]}.`, personId: who.person?.id, houseId: who.house?.id });
    }
  }
  return state;
}

/** Closes every nudge that no longer needs sending (see the top of this file). Returns the same state when there's nothing to close. */
export function closeFollowUps(s: AppState, now: string): AppState {
  return close(s, new Map(staleFollowUps(s).map((x) => [x.id, x.reason])), now);
}

/** You sent this nudge. */
export function nudgeSent(s: AppState, taskId: string, now: string): AppState {
  const t = s.tasks.find((x) => x.id === taskId);
  if (!t || !isPending(t)) return s;
  return close(s, new Map([[taskId, "sent" as FollowUpClosed]]), now, false);
}

/** The owner answered somewhere CoBunk can't see (the listing site, Facebook, your own phone): closes their nudges. */
export function markReplied(s: AppState, f: { leadId?: string; postId?: string }, where: string, now: string): AppState {
  const pending = pendingFollowUps(s, f);
  const t = followTarget(s, f);
  const state = activity(s, { at: now, kind: "note", text: `${t.name === "the owner" ? "The owner" : t.name} replied${where ? ` ${where}` : ""}.`, personId: t.person?.id, houseId: t.house?.id });
  return close(state, new Map(pending.map((x) => [x.id, "replied" as FollowUpClosed])), now);
}

/** Saves the nudge drafted for a task, so it's ready to copy or send next time. */
export function saveNudgeDraft(s: AppState, taskId: string, d: { body: string; subject?: string }): AppState {
  const t = s.tasks.find((x) => x.id === taskId);
  if (!t?.followUp || (t.followUp.draft === d.body && t.followUp.subject === d.subject)) return s;
  return { ...s, tasks: s.tasks.map((x) => (x.id === taskId ? { ...x, followUp: { ...x.followUp!, draft: d.body, subject: d.subject } } : x)) };
}

export type Answer = "interested" | "not_interested" | "call_back";

/** The owner's answer, however it came (a reply, a call, the listing site): moves the lead and closes its nudges. */
export function setLeadAnswer(s: AppState, leadId: string, answer: Answer, now: string): AppState {
  const lead = s.leads.find((l) => l.id === leadId);
  if (!lead || lead.status === "deal" || lead.status === answer) return s;
  const t = followTarget(s, { leadId });
  let state: AppState = { ...s, leads: s.leads.map((l) => (l.id === leadId ? { ...l, status: answer } : l)) };
  state = activity(state, { at: now, kind: "note", text: `${t.name === "the owner" ? "The owner" : t.name}: ${OUTCOME_LABEL[answer]}.`, personId: lead.personId, houseId: lead.houseId });
  return closeFollowUps(state, now);
}

/** You sent the first message on Facebook yourself: marks the post messaged and starts the nudges. */
export function postMessaged(s: AppState, postId: string, now: string): AppState {
  const p = s.posts.find((x) => x.id === postId);
  if (!p) return s;
  return startFollowUps(markPostMessaged(s, postId, now), { postId, leadId: p.leadId, via: "facebook" }, now);
}

/** How to send a nudge: the way the first message went (a call or Facebook message gets a text if CoBunk can, otherwise a message to paste). */
export function nudgeVia(via: FollowVia, person?: Person): "text" | "email" | "listing-message" {
  if (via === "text" || via === "email") return via;
  if (via === "call" && person?.phone && !person.textOptOut) return "text";
  return "listing-message";
}

/** A listing's web address, from the house or the post it came from. Only http(s) links. */
export function listingUrlOf(house?: House, post?: FbPost): string | undefined {
  const l = house?.listing as (House["listing"] & { url?: string }) | undefined;
  const raw = [house?.listingUrl, l?.url, post?.url].find((u) => typeof u === "string" && u.trim());
  if (!raw) return undefined;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}
