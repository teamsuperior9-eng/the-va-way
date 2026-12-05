// Writing email from CoBunk, like Cycle Leads' composer: a new email (Compose), Reply, Reply all and
// Forward, sent from the company's own mailbox through its own Resend key when a person presses
// Send (mail-model.ts has the whole picture). Exported from index.ts.
// A person presses Send, or an automation sends one email to one person (sendAutomatic, from automations.ts).
//
// The server builds everything that matters from what it stored: In-Reply-To and References (the
// Message-ID of the email being answered), the quoted earlier email, the subject of a reply, and
// Reply-To (the receiving route tagged with the thread, when the sending address doesn't receive
// itself). The app sends the mode, the thread, the people, the subject, the words, which mailbox,
// and a request id that makes a retry send once.

import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { assertRecipientsSendable } from "./email-verify";
import { tidy } from "./inbound";
import {
  COMPOSE_MODES, MAIL_LIMITS, answerParent, answerRecipients, composeProblem, forwardSubject, newThreadId, okThreadId, quoteOf, receivingDomains, replyHeaders,
  replySubject, replyToFor, snippetOf, splitAddresses,
  type ComposeMode, type EmailMessageDoc, type EmailThreadDoc, type MailboxDoc, type MailStatusDoc,
} from "./mail-model";
import { TWILIO_CRED_KEY, clientFor, compact, loadAccount, member, mustBeWritable, resendFail, statusRef } from "./mail-server";
import { EMAIL_ATTEMPTS, MAYBE_EMAIL, attemptKey, emailAttempt } from "./send-checks";

type Rec = Record<string, unknown>;
const okRequest = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9-]{8,64}$/.test(x);

type Send = {
  /** An automation sending, not a person: who it's from, for the record. */
  system?: string;
  orgId: unknown; uid: string | undefined; mode: ComposeMode; threadId?: unknown; mailboxId?: unknown; requestId: unknown;
  text: unknown; subject?: unknown; to?: unknown; cc?: unknown; bcc?: unknown;
};

const list = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string").slice(0, 50) : typeof x === "string" ? [x] : []);

async function sendOne(s: Send): Promise<{ id: string; threadId: string; status: string; emailId?: string }> {
  const me = s.system ? { name: s.system, email: "", uid: "automation" } : await member(s.orgId, s.uid);
  const org = s.orgId as string;
  if (!COMPOSE_MODES.includes(s.mode)) throw new HttpsError("invalid-argument", "Reply, reply all, forward or a new email?");
  if (!okRequest(s.requestId)) throw new HttpsError("invalid-argument", "Try again.");
  const requestId = s.requestId;
  const words = typeof s.text === "string" ? tidy(s.text) : "";
  await mustBeWritable(org);

  const db = getFirestore();
  const outRef = db.doc(`orgs/${org}/emailMessages/out-${requestId}`);
  const already = (await outRef.get()).data() as EmailMessageDoc | undefined;
  if (already) return { id: already.id, threadId: already.threadId, status: already.status ?? "sending" };

  const boxes = (await db.collection(`orgs/${org}/mailboxes`).get()).docs.map((d) => d.data() as MailboxDoc);
  const identities = boxes.filter((b) => b.kind === "identity");
  const status = ((await statusRef(org).get()).data() as MailStatusDoc | undefined) ?? { connected: false, domains: [] };
  const ourDomains = receivingDomains(status).map((d) => d.name);

  // The conversation and the email being answered or forwarded (none for a new email).
  let thread: EmailThreadDoc | undefined;
  let parent: EmailMessageDoc | undefined;
  if (s.mode !== "new") {
    if (!okThreadId(s.threadId)) throw new HttpsError("invalid-argument", "Which conversation?");
    thread = (await db.doc(`orgs/${org}/emailThreads/${s.threadId}`).get()).data() as EmailThreadDoc | undefined;
    if (!thread) throw new HttpsError("not-found", "That conversation is gone. Refresh.");
    const msgs = (await db.collection(`orgs/${org}/emailMessages`).where("threadId", "==", s.threadId).limit(200).get()).docs
      .map((d) => d.data() as EmailMessageDoc)
      .sort((a, b) => a.at.localeCompare(b.at));
    parent = answerParent(msgs, s.mode);
    if (!parent) throw new HttpsError("failed-precondition", s.mode === "forward" ? "There's no email in this conversation to forward." : "There's no email in this conversation to answer.");
  }

  // Who it goes to: typed by the person; for a reply with nobody typed, the server's own answer.
  const to = splitAddresses(list(s.to));
  const cc = splitAddresses(list(s.cc));
  const bcc = splitAddresses(list(s.bcc));
  if ((s.mode === "reply" || s.mode === "replyAll") && parent && !to.ok.length && !cc.ok.length && !bcc.ok.length) {
    const r = answerRecipients(parent, s.mode, boxes.map((b) => b.address), ourDomains);
    to.ok.push(...r.to);
    cc.ok.push(...r.cc);
  }
  const subject = typeof s.subject === "string" && s.subject.trim()
    ? tidy(s.subject).replace(/\s+/g, " ")
    : parent ? (s.mode === "forward" ? forwardSubject(parent.subject || thread!.subject) : replySubject(parent.subject || thread!.subject)) : "";
  const problem = composeProblem({ mode: s.mode, to: to.ok, cc: cc.ok, bcc: bcc.ok, subject, text: words }, [...to.bad, ...cc.bad, ...bcc.bad]);
  if (problem) throw new HttpsError("invalid-argument", problem);

  const from = identities.find((b) => b.id === s.mailboxId) ?? identities.find((b) => b.id === thread?.mailboxId) ?? identities.find((b) => b.isDefault) ?? identities[0];
  if (!from) throw new HttpsError("failed-precondition", "Add the address your team sends from in Settings → Integrations → Email.");
  const account = await loadAccount(org);
  if (!account) throw new HttpsError("failed-precondition", "Connect your Resend account in Settings → Integrations.");
  // No address goes to Resend unchecked: a bounce or complaint blocks it, catch-all/unknown holds it.
  await assertRecipientsSendable(org, [...to.ok, ...cc.ok, ...bcc.ok]);

  const threadId = thread?.id ?? newThreadId(requestId);
  const threadRef = db.doc(`orgs/${org}/emailThreads/${threadId}`);
  const replyTo = replyToFor(from, boxes, ourDomains, threadId);
  const headers = parent && s.mode !== "forward" ? replyHeaders(parent) : {};
  const body = parent ? `${words}${quoteOf(parent, s.mode)}` : words;
  const now = new Date().toISOString();
  const out: EmailMessageDoc = compact({
    id: outRef.id, orgId: org, threadId, dir: "out" as const, from: from.address, fromName: from.name, to: to.ok, cc: cc.ok.length ? cc.ok : undefined,
    bcc: bcc.ok.length ? bcc.ok : undefined, subject, text: body, attachments: [],
    references: parent?.messageId && s.mode !== "forward" ? [...(parent.references ?? []), parent.messageId].slice(-MAIL_LIMITS.references) : undefined,
    at: now, status: "sending" as const, sentBy: me.name || me.email || me.uid,
  });
  try {
    await outRef.create(out);
  } catch {
    const cur = (await outRef.get()).data() as EmailMessageDoc | undefined;
    return { id: outRef.id, threadId, status: cur?.status ?? "sending" };
  }

  let emailId: string;
  try {
    emailId = await clientFor(account.key).send(
      { from: `"${from.name ?? ""}" <${from.address}>`, to: to.ok, cc: cc.ok.length ? cc.ok : undefined, bcc: bcc.ok.length ? bcc.ok : undefined, subject, text: body, replyTo, headers },
      `cobunk-mail/${org}/${requestId}`,
    );
  } catch (e) {
    const err = resendFail(e, org, s.mode === "new" ? "an email" : "a reply");
    await outRef.update({ status: "failed", problem: err.message });
    throw err;
  }
  await outRef.update({ emailId });
  const people = [...new Set([...(thread?.people ?? []), ...to.ok, ...cc.ok])].slice(0, 20);
  if (thread) {
    await threadRef.set({ lastAt: now, lastFrom: from.address, lastFromName: from.name ?? "", snippet: snippetOf(words || body), count: (thread.count ?? 0) + 1, unread: 0, people, ...(thread.folder === "spam" ? {} : { folder: thread.folder === "sent" ? "sent" : "inbox" }) }, { merge: true });
  } else {
    const t: EmailThreadDoc = compact({ id: threadId, orgId: org, subject, folder: "sent" as const, unread: 0, count: 1, lastAt: now, lastFrom: from.address, lastFromName: from.name ?? "", snippet: snippetOf(words), people, mailboxId: from.id });
    await threadRef.set(t);
  }
  logger.info("Email sent", { orgId: org, threadId, mode: s.mode });
  return { id: outRef.id, threadId, status: "sending", emailId };
}

/**
 * An email an automation sends from the company's default mailbox: a new conversation, or a reply
 * in `threadId`. `key` makes it send once: each try has its own record and Resend key (key, key-2…),
 * so a try after a failed one sends the words as they are now, and one that went is never sent again.
 * `already`: it had gone on an earlier try. Throws an HttpsError with the reason when it can't go.
 * `retry`: a person pressed Send after being told an earlier try may have gone; it goes again.
 */
export async function sendAutomatic(orgId: string, e: { key: string; to: string; subject: string; text: string; threadId?: string; by: string; retry?: boolean }): Promise<{ already: boolean; emailId?: string }> {
  const db = getFirestore();
  for (let n = 1; n <= EMAIL_ATTEMPTS; n++) {
    const requestId = attemptKey(e.key, n);
    const ref = db.doc(`orgs/${orgId}/emailMessages/out-${requestId}`);
    const rec = (await ref.get()).data() as (EmailMessageDoc & { retried?: boolean }) | undefined;
    const was = emailAttempt(rec);
    if (was === "next") continue;
    if (was === "went") return { already: true, emailId: rec?.emailId };
    if (was === "unknown") {
      if (!e.retry) throw new HttpsError("failed-precondition", MAYBE_EMAIL);
      await ref.update({ retried: true });
      continue;
    }
    const out = await sendOne({ system: e.by, orgId, uid: undefined, mode: e.threadId ? "reply" : "new", threadId: e.threadId, requestId, text: e.text, subject: e.subject, to: [e.to] });
    // Another server made this try's record first: it's that one's send.
    if (!out.emailId) {
      const now = emailAttempt((await ref.get()).data() as EmailMessageDoc | undefined);
      if (now === "went") return { already: true };
      throw new HttpsError("failed-precondition", now === "next" ? "It didn't send." : MAYBE_EMAIL);
    }
    return { already: false, emailId: out.emailId };
  }
  throw new HttpsError("failed-precondition", "This email failed too many times. Check Settings → Integrations → Email, then send it yourself.");
}

/** A new email, a reply, a reply to everyone, or a forward. */
export const sendEmail = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const d = (req.data ?? {}) as Rec;
  return sendOne({ orgId: d.orgId, uid: req.auth?.uid, mode: d.mode as ComposeMode, threadId: d.threadId, mailboxId: d.mailboxId, requestId: d.requestId, text: d.text, subject: d.subject, to: d.to, cc: d.cc, bcc: d.bcc });
});

/** The first version's reply (the thread and the words; the server picks who it goes to). Kept so older app builds still work. */
export const sendEmailReply = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const d = (req.data ?? {}) as Rec;
  if (!(typeof d.text === "string" && tidy(d.text))) {
    await member(d.orgId, req.auth?.uid);
    throw new HttpsError("invalid-argument", "Write your reply first.");
  }
  return sendOne({ orgId: d.orgId, uid: req.auth?.uid, mode: "reply", threadId: d.threadId, mailboxId: d.mailboxId, requestId: d.requestId, text: d.text });
});
