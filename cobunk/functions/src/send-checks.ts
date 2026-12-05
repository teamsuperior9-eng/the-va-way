// The last look before something in To send goes (automations.ts deliver), and the bookkeeping that
// makes a retry send once (mail-reply.ts sendAutomatic, outreach.ts deliverText). Pure: no Firestore,
// so the rules are tested on their own (functions/test/send-checks.test.ts).

import type { AppState } from "../../src/lib/types";
import type { ToSend, Workflow, WorkflowRun } from "../../src/lib/workflow-types";
import { manualContact } from "../../src/lib/automation-rules";
import { placeholderProblem } from "../../src/lib/placeholders";

/** How long an automatic message may wait in To send before a person checks it first. */
export const STALE_MS = 72 * 3_600_000;

/** Go, or why not: `later` stays queued, `draft` waits for a person, `skip` won't go. */
export type Verdict = { go: true } | { go: false; outcome: "later" | "draft" | "skip"; note: string };

const GO: Verdict = { go: true };
const no = (outcome: "later" | "draft" | "skip", note: string): Verdict => ({ go: false, outcome, note });

export type LastCheck = {
  item: Pick<ToSend, "id" | "personId" | "channel" | "body" | "createdAt" | "status">;
  /** A person pressed Send (their call), not the automation. */
  manual: boolean;
  /** The run it came from (orgs/{org}/workflowRuns/{runId}), when it has one. */
  run?: Pick<WorkflowRun, "status"> | null;
  /** Its workflow (orgs/{org}/workflows/{workflowId}), when it has one. */
  workflow?: Pick<Workflow, "status"> | null;
  /** Their messages and what To send has, for "you contacted them yourself". */
  contact: Pick<AppState, "messages" | "toSend">;
  now: string;
};

/**
 * Whether a message from To send still goes, checked as it goes: the run and the workflow it came
 * from, how long it waited, and whether your team got in touch by hand since it was written.
 * A person pressing Send decides for themselves, except when they were taken out of the workflow.
 */
export function lastCheck(i: LastCheck): Verdict {
  if (i.run?.status === "exited") return no("skip", "They were taken out of the workflow.");
  if (i.manual) return GO;
  if (i.workflow?.status === "archived") return no("skip", "Its workflow was archived, so it won't go.");
  if (i.run?.status === "paused") return no("later", "Waiting: their automation is paused.");
  if (i.workflow?.status === "paused") return no("later", "Waiting: the workflow is paused.");
  if (Date.parse(i.now) - Date.parse(i.item.createdAt) > STALE_MS) return no("draft", "This waited more than 3 days. Check it still fits before sending.");
  // Its own words count as the automation's (texts sent before messages kept their To send id).
  const toSend = [...i.contact.toSend.filter((t) => t.id !== i.item.id), { ...i.item, status: "queued" as const }] as ToSend[];
  if (manualContact({ messages: i.contact.messages, toSend }, i.item.personId, i.item.createdAt)) return no("draft", "You contacted them yourself since this was written, so a person decides.");
  return GO;
}

/**
 * Anything left to fill in ({first_name}, [date]), checked on the words that will really go (after
 * the AI's rewrite). A document's {signing_link} is filled in as it goes. The automation leaves it
 * for a person; a person pressing Send is told what to fill in.
 */
export function placeholderCheck(m: { subject?: string; body: string; docId?: string }): Verdict {
  const problem = placeholderProblem(`${m.subject ?? ""}\n${m.body}`, m.docId ? ["signing_link"] : []);
  return problem ? no("draft", problem) : GO;
}

// ---------- sending once ----------

/** The most times one message is tried by email before a person has to look. */
export const EMAIL_ATTEMPTS = 20;

/** Each try at an email has its own record and Resend key: the first is the message's key, then key-2, key-3… */
export const attemptKey = (key: string, n: number) => (n <= 1 ? key : `${key}-${n}`);

/**
 * What an earlier try's record (orgs/{org}/emailMessages/out-{key}) means for the next one:
 * `send` nothing there yet, `next` it failed (or a person chose to send again), `went` it went,
 * `unknown` it started and never said whether it went.
 */
export function emailAttempt(rec: { status?: string; emailId?: string; retried?: boolean } | undefined): "send" | "next" | "went" | "unknown" {
  if (!rec) return "send";
  if (rec.status === "failed" || rec.retried) return "next";
  if (rec.emailId || (rec.status && rec.status !== "sending")) return "went";
  return "unknown";
}

export const MAYBE_EMAIL = "This email may already have gone. Check your sent mail before trying again.";
export const MAYBE_TEXT = "This text may already have gone. Check their messages before trying again.";

/** A text's record (orgs/{org}/textSends/{toSendId}): written before Twilio is asked, and marked sent after. */
export type TextSend = { status: "sending" | "sent"; personId?: string; at: string; sid?: string; body?: string; simulated?: boolean };

/**
 * What an earlier try at this text means: `send` go ahead, `went` it went (don't send it again),
 * `unknown` it may have gone. `retry`: a person read that it may have gone and pressed Send anyway.
 */
export function textAttempt(rec: Pick<TextSend, "status"> | undefined, retry: boolean): "send" | "went" | "unknown" {
  if (!rec) return "send";
  if (rec.status === "sent") return "went";
  return retry ? "send" : "unknown";
}

// ---------- replies stop campaigns ----------

/** What an inbound text does to someone's campaigns (the server's copy of ops-grow stopOnReply / setUnsubscribed). */
export function enrollmentAfterText(status: string, stop: boolean): "replied" | "unsubscribed" | null {
  if (status !== "active") return null;
  return stop ? "unsubscribed" : "replied";
}
