// The message center: one place for every conversation, every person and every message template.
// Pure helpers: which templates fit, filling one in for a person, and whether an automation already
// sent, is sending, or will send the same message, so nobody sends it twice.

import type { AppState, Message, Person } from "./types";
import type { RunSubject, ToSend, TemplateMode, Workflow, WorkflowRun } from "./workflow-types";
import type { Snippet } from "./starter-library";
import { snippetFor, templateCatalog } from "./template-library";
import { bracketsIn } from "./launch-pack";
import { MANUAL_GUARD_DAYS, extraFields, factsFor, fill, flatSteps, isTextStep, templateMode, unfilled } from "./workflows";
import { groupOf, houseFor } from "./run-data";
import { sourceOf } from "./campaign-send";

export type Channel2 = "email" | "text";

/** Templates you can send: emails and texts (call scripts are read, not sent). Pass the company's
 *  state to include its edits, hidden templates and own templates. */
export function templateChoices(s?: AppState, channel?: Channel2): Snippet[] {
  return templateCatalog(s).filter((x) => x.channel !== "script" && (!channel || x.channel === channel));
}

/** Which group of templates fits this person first. */
export function groupsFor(p: Person): Snippet["group"][] {
  const g = groupOf(p);
  if (g === "landlords") return ["owners"];
  if (g === "caseworkers") return ["partners"];
  if (g === "members") return ["members"];
  if (g === "applicants") return ["leads", "members"];
  return [];
}

const runEnded = (r: WorkflowRun) => r.status === "done" || r.status === "exited" || r.status === "failed";
const stepsOf = (w: Workflow) => w.published?.steps ?? w.steps;

/** The workflows that use a template, and whether each is on. */
export function templateUses(s: AppState, key: string): { workflow: Workflow; live: boolean }[] {
  return s.workflows
    .filter((w) => flatSteps(stepsOf(w)).some((x) => x.config.snippet === key))
    .map((workflow) => ({ workflow, live: workflow.status === "live" }));
}

/** How often automations sent a template in the last 30 days, by itself or from a draft. */
export function templateSends(s: AppState, key: string, now: string): { auto: number; byHand: number } {
  const since = new Date(new Date(now).getTime() - 30 * 86_400_000).toISOString();
  const sent = s.toSend.filter((t) => t.template === key && t.status === "sent" && (t.doneAt ?? t.createdAt) >= since);
  const hand = s.messages.filter((m) => m.template === key && m.dir === "out" && m.at >= since).length;
  return { auto: sent.filter((t) => t.auto).length, byHand: hand + sent.filter((t) => !t.auto).length };
}

function subjectFor(s: AppState, p: Person): RunSubject {
  const pl = s.placements.filter((x) => x.personId === p.id && x.status !== "withdrawn" && x.status !== "declined").sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
  const h = houseFor(s, p);
  return { personId: p.id, ...(h ? { houseId: h.id } : pl?.houseId ? { houseId: pl.houseId } : {}), ...(pl ? { placementId: pl.id, ...(pl.bedId ? { bedId: pl.bedId } : {}) } : {}) };
}

/** A template filled in from this person's record. `missing`: what's still to fill in by hand. */
export function fillTemplate(s: AppState, p: Person, key: string, now: string): { subject?: string; body: string; missing: string[] } {
  const x = snippetFor(s, key);
  if (!x) return { body: "", missing: [] };
  const sub = subjectFor(s, p);
  const f = factsFor(s, sub);
  const extra = extraFields(s, sub, now);
  const body = fill(x.body, s, f, extra);
  const subject = x.channel === "email" ? fill(x.subject ?? x.title, s, f, extra) : undefined;
  return { ...(subject !== undefined ? { subject } : {}), body, missing: missingIn(`${subject ?? ""}\n${body}`) };
}

/** Any words filled in from this person's record: merge fields like {first_name} and [Bracket] placeholders. */
export function fillFor(s: AppState, p: Person, text: string, now: string): string {
  const sub = subjectFor(s, p);
  return fill(text, s, factsFor(s, sub), extraFields(s, sub, now));
}

/** Merge fields and [Bracket] placeholders still in the words. */
export function missingIn(text: string): string[] {
  return [...new Set([...unfilled(text).map((k) => `{${k}}`), ...bracketsIn(text)])];
}

export type Conflict = {
  kind: "sent" | "queued" | "waiting" | "hand" | "upcoming" | "setting";
  text: string;
  toSendId?: string;
  runId?: string;
};

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/**
 * Before a person sends a template by hand: what automations already did or will do with the same
 * message for them. Sent or queued items warn; waiting drafts and later steps are skipped for them
 * once it's sent by hand (see afterHandSend and sentByHand).
 */
export function templateConflicts(s: AppState, personId: string, key: string, channel: Channel2, now: string): Conflict[] {
  const since = new Date(new Date(now).getTime() - MANUAL_GUARD_DAYS * 86_400_000).toISOString();
  const out: Conflict[] = [];
  const wfName = (id?: string) => sourceOf(s, { workflowId: id, campaignId: id })?.name ?? "An automation";
  for (const t of s.toSend.filter((x) => x.personId === personId && x.template === key && x.channel === channel)) {
    if (t.status === "sent" && (t.doneAt ?? t.createdAt) >= since) out.push({ kind: "sent", toSendId: t.id, text: `${wfName(t.workflowId ?? t.campaignId)} ${t.auto ? "already sent this" : "had this sent from To send"} on ${day(t.doneAt ?? t.createdAt)}.` });
    else if (t.status === "queued") out.push({ kind: "queued", toSendId: t.id, text: `${wfName(t.workflowId ?? t.campaignId)} is about to send this by itself.` });
    else if (t.status === "waiting" || t.status === "failed") out.push({ kind: "waiting", toSendId: t.id, text: `A draft of this from ${wfName(t.workflowId ?? t.campaignId)} is waiting in To send.` });
  }
  const hand = s.messages.filter((m) => m.personId === personId && m.template === key && m.channel === channel && m.dir === "out" && m.at >= since).sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  if (hand) out.push({ kind: "hand", text: `Your team sent this by hand on ${day(hand.at)}.` });
  for (const r of s.workflowRuns.filter((x) => x.subject.personId === personId && !runEnded(x))) {
    const w = s.workflows.find((x) => x.id === r.workflowId);
    if (!w) continue;
    const passed = new Set(r.log.map((e) => e.stepId).filter(Boolean));
    const later = flatSteps(stepsOf(w)).find((x) => x.config.snippet === key && !passed.has(x.id) && (isTextStep(x.type) ? "text" : "email") === channel && !out.some((c) => c.toSendId?.startsWith(`${r.id}~${x.id}`)));
    if (later) out.push({ kind: "upcoming", runId: r.id, text: `${w.name} sends this later. Once you send it by hand, it skips it for ${MANUAL_GUARD_DAYS} days.` });
  }
  return out;
}

/** What blocks the send outright: a draft or an automatic one already going. */
export const blocksSend = (c: Conflict[]) => c.some((x) => x.kind === "queued");

/** After a person sends a template by hand: drafts and automatic ones of the same message for them are skipped. */
export function afterHandSend(s: AppState, personId: string, key: string | undefined, channel: Channel2, by: string, now: string): AppState {
  if (!key) return s;
  const hit = (t: ToSend) => t.personId === personId && t.template === key && t.channel === channel && (t.status === "waiting" || t.status === "queued" || t.status === "failed");
  if (!s.toSend.some(hit)) return s;
  return { ...s, toSend: s.toSend.map((t) => (hit(t) ? { ...t, status: "skipped", doneAt: now, note: `${by} sent it by hand, so this one didn't go.` } : t)) };
}

// ---------- the list of everyone ----------

export type Lane = "needs" | "ai" | "all" | "quiet";

export type PersonRow = {
  person: Person;
  last?: Message;
  unread: number;
  /** Drafts waiting for a person, including the AI's answers that need a look. */
  drafts: ToSend[];
  /** The AI answered by itself in the last 7 days. */
  aiAnswered: number;
  /** Something is going out by itself soon. */
  queued: number;
  needs: boolean;
  urgent: boolean;
  group: ReturnType<typeof groupOf>;
  at: string;
};

/** Every person but your team, with their conversation, drafts and what the AI did. */
export function peopleRows(s: AppState, now: string): PersonRow[] {
  const week = new Date(new Date(now).getTime() - 7 * 86_400_000).toISOString();
  const msgs = new Map<string, Message[]>();
  for (const m of s.messages) msgs.set(m.personId, [...(msgs.get(m.personId) ?? []), m]);
  const sends = new Map<string, ToSend[]>();
  for (const t of s.toSend) sends.set(t.personId, [...(sends.get(t.personId) ?? []), t]);
  return s.people.filter((p) => !p.roles.includes("team")).map((person) => {
    const list = (msgs.get(person.id) ?? []).sort((a, b) => a.at.localeCompare(b.at));
    const last = list.at(-1);
    const ts = sends.get(person.id) ?? [];
    const drafts = ts.filter((t) => t.status === "waiting" || t.status === "failed");
    const unread = list.filter((m) => m.dir === "in" && !m.read).length;
    const unanswered = !!last && last.dir === "in" && last.channel !== "call";
    const urgent = s.tasks.some((t) => t.personId === person.id && !t.done && /^Urgent:/.test(t.title));
    const needs = unread > 0 || unanswered || drafts.length > 0;
    const at = [last?.at, ...ts.map((t) => t.doneAt ?? t.createdAt)].filter((x): x is string => !!x).sort().at(-1) ?? "";
    return {
      person, last, unread, drafts, needs, urgent, group: groupOf(person), at,
      aiAnswered: ts.filter((t) => t.replyTo && t.status === "sent" && (t.doneAt ?? "") >= week).length,
      queued: ts.filter((t) => t.status === "queued").length,
    };
  }).sort((a, b) => (a.urgent !== b.urgent ? (a.urgent ? -1 : 1) : a.needs !== b.needs ? (a.needs ? -1 : 1) : a.at < b.at ? 1 : a.at > b.at ? -1 : a.person.name.localeCompare(b.person.name)));
}

export function inLane(r: PersonRow, lane: Lane): boolean {
  if (lane === "needs") return r.needs;
  if (lane === "ai") return r.aiAnswered > 0 || r.queued > 0;
  if (lane === "quiet") return !r.last && !r.drafts.length;
  return true;
}

// ---------- one person's timeline ----------

export type TimelineItem =
  | { kind: "message"; at: string; key: string; m: Message }
  | { kind: "auto"; at: string; key: string; t: ToSend }
  | { kind: "event"; at: string; key: string; text: string };

/**
 * Their messages, with what automations are doing in between: drafts waiting, ones going out by
 * themselves, ones that didn't send, and calls. Sent automatic messages are already messages.
 */
export function timeline(s: AppState, personId: string): TimelineItem[] {
  const items: TimelineItem[] = [
    ...s.messages.filter((m) => m.personId === personId).map((m): TimelineItem => ({ kind: "message", at: m.at, key: m.id, m })),
    ...s.toSend.filter((t) => t.personId === personId && (t.status === "waiting" || t.status === "queued" || t.status === "failed")).map((t): TimelineItem => ({ kind: "auto", at: t.createdAt, key: t.id, t })),
    ...s.activities.filter((a) => a.personId === personId && a.kind === "call" && !a.text.includes("(you sent it)")).map((a): TimelineItem => ({ kind: "event", at: a.at, key: a.id, text: a.text })),
    ...s.docs.filter((d) => d.personId === personId && d.signedAt).map((d): TimelineItem => ({ kind: "event", at: d.signedAt!, key: `doc-${d.id}`, text: `Signed ${d.title}` })),
  ];
  return items.sort((x, y) => x.at.localeCompare(y.at));
}

export type { TemplateMode };
export { templateMode };
