// The rules for what a person's own calls and messages, their replies, opt-outs and status changes
// do to automations. One place, used by the workflow engine (client and server ticks), Campaigns
// and the screens that explain them, so manual work and automation never pull different ways.

import type { AppState, Message, Person } from "./types";
import type { ToSend, WorkflowRun } from "./workflow-types";

/** How long your own call or message pauses someone's automations. */
export const MANUAL_PAUSE_DAYS = 2;

/** The rules, as Automations › Settings and rules shows them. */
export const CONTACT_RULES: { when: string; does: "Stops" | "Pauses" | "Skips" | "Holds"; detail: string }[] = [
  { when: "They opt out (unsubscribe, or say stop contacting me)", does: "Stops", detail: "Every workflow and campaign for them, for good. Nothing more goes, from anyone." },
  { when: "They text STOP", does: "Stops", detail: "Workflows that text them. Emails can still go if they have an email and didn't unsubscribe." },
  { when: "They reply", does: "Stops", detail: "Workflows with the goal “They reply” on, and every campaign they're in. A Wait for a reply step takes the yes path instead." },
  { when: "You call them, or write to them yourself", does: "Pauses", detail: `Their running workflows for ${MANUAL_PAUSE_DAYS} days from your last call or message, then each picks up at the step it was on. Messages already queued wait too.` },
  { when: "You send a message they're about to get", does: "Skips", detail: "The same template, or an email with the same subject, isn't sent again for 14 days, by any workflow." },
  { when: "Another workflow already sent it", does: "Skips", detail: "The same template or subject from a different workflow within 14 days." },
  { when: "The lead goes to Not interested, the application is declined or withdrawn, or the deal is lost", does: "Stops", detail: "Workflows about that lead, application or deal." },
  { when: "They're in a running campaign", does: "Holds", detail: "A workflow's automatic message waits in To send for a person, so they don't get both." },
  { when: "Outside 8 AM to 9 PM their time", does: "Holds", detail: "Texts wait for the morning." },
];

const DAY = 86_400_000;
const addMs = (iso: string, ms: number) => new Date(Date.parse(iso) + ms).toISOString();

/** Sent by an automation: from To send, an AI answer, or a match for something To send sent (texts sent before messages kept their To send id). */
function fromAutomation(s: Pick<AppState, "toSend">, m: Message): boolean {
  if (m.toSendId || m.body.startsWith("[AI]")) return true;
  const head = m.body.trim().slice(0, 40);
  return !!head && s.toSend.some((t) => t.personId === m.personId && t.channel === m.channel && (t.status === "sent" || t.status === "queued") && t.body.trim().startsWith(head));
}

/** Your team's latest own call, text or email to them after `since`: logged, copied or sent by a person. */
export function manualContact(s: Pick<AppState, "messages" | "toSend">, personId: string | undefined, since: string): Message | undefined {
  if (!personId) return undefined;
  let best: Message | undefined;
  for (const m of s.messages) {
    if (m.personId !== personId || m.dir !== "out" || m.at <= since) continue;
    if (fromAutomation(s, m)) continue;
    if (!best || m.at > best.at) best = m;
  }
  return best;
}

/** When a pause for this call or message ends. */
export const pauseEnds = (m: Pick<Message, "at">) => addMs(m.at, MANUAL_PAUSE_DAYS * DAY);

const CONTACT_WORD: Record<Message["channel"], string> = { call: "called them", voicemail: "left them a voicemail", text: "texted them", email: "emailed them", app: "messaged them in the app" };

/** "You called them on Mon, Dec 1. Picks up Wed, Dec 3." */
export function pauseWhy(m: Pick<Message, "at" | "channel">): string {
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  return `You ${CONTACT_WORD[m.channel] ?? "contacted them"} on ${day(m.at)}. Picks up ${day(pauseEnds(m))}.`;
}

/**
 * The manual call or message that should pause this run now, or undefined. Only a new one counts
 * (not the one it already paused for), and only while it's within the pause window.
 */
export function pauseFor(s: Pick<AppState, "messages" | "toSend">, run: Pick<WorkflowRun, "startedAt" | "pausedFor" | "status">, personId: string | undefined, now: string): Message | undefined {
  if (run.status === "done" || run.status === "exited" || run.status === "failed") return undefined;
  const since = run.pausedFor && run.pausedFor > run.startedAt ? run.pausedFor : run.startedAt;
  const m = manualContact(s, personId, since);
  return m && pauseEnds(m) > now ? m : undefined;
}

/** Why a status change stops this run, or null: the lead, application or deal it's about has closed. */
export function statusStop(s: Pick<AppState, "leads" | "placements" | "deals">, run: Pick<WorkflowRun, "subject">): string | null {
  const sub = run.subject;
  const lead = sub.leadId ? s.leads.find((l) => l.id === sub.leadId) : undefined;
  if (lead?.status === "not_interested") return "The lead moved to Not interested.";
  const pl = sub.placementId ? s.placements.find((p) => p.id === sub.placementId) : undefined;
  if (pl?.status === "declined") return "The application was declined.";
  if (pl?.status === "withdrawn") return "The application was withdrawn.";
  const deal = sub.dealId ? s.deals.find((d) => d.id === sub.dealId) : undefined;
  if (deal?.status === "lost") return "The deal was marked lost.";
  return null;
}

/** Why nothing can go to them on this channel, by anyone (automation, campaign or a person), or null. */
export function cantReach(p: Person, channel: "text" | "email"): string | null {
  if (p.unsubscribed) return "They asked you to stop contacting them.";
  if (channel === "text") {
    if (p.textOptOut) return "They texted STOP.";
    if (!p.phone) return "There's no mobile number on their record.";
    if (!p.textOk) return "They haven't agreed to texts.";
  }
  if (channel === "email" && !p.email) return "There's no email on their record.";
  return null;
}

/**
 * Why a queued message waits instead of going now, or null: its run is paused (by a person, or by
 * your own call or message), or its workflow or every automation is paused. It stays queued and
 * goes when that ends; taking them out or archiving the workflow skips it instead.
 */
export function queueHold(s: Pick<AppState, "workflowRuns" | "workflows" | "settings"> & Partial<Pick<AppState, "campaigns">>, t: Pick<ToSend, "runId" | "workflowId" | "replyTo" | "campaignId">): string | null {
  if (t.replyTo) return null;
  if (s.settings.automations?.paused) return "Every automation is paused.";
  const c = t.campaignId ? s.campaigns?.find((x) => x.id === t.campaignId) : undefined;
  if (c && c.status !== "running") return `The campaign “${c.name}” is paused.`;
  const w = t.workflowId ? s.workflows.find((x) => x.id === t.workflowId) : undefined;
  if (w && w.status === "paused") return `“${w.name}” is paused.`;
  const r = t.runId ? s.workflowRuns.find((x) => x.id === t.runId) : undefined;
  if (r?.status === "paused") return r.why ?? "Paused.";
  return null;
}

/** The running campaign they're in, if any: a workflow's automatic message waits for a person instead. */
export function inCampaign(s: Pick<AppState, "enrollments" | "campaigns">, personId: string): string | undefined {
  const e = s.enrollments.find((x) => x.personId === personId && x.status === "active" && s.campaigns.some((c) => c.id === x.campaignId && c.status === "running"));
  return e ? s.campaigns.find((c) => c.id === e.campaignId)?.name : undefined;
}
