// One reply to an email thread, sent from the company's own mailbox through its own Resend key,
// when a person presses Send (mail-model.ts has the whole picture). Exported from index.ts.
// Nothing here runs on its own: no automatic replies, no schedule, one recipient per press.
//
// The server builds everything that matters from what it stored: who it goes to (the email being
// answered), In-Reply-To and References (that email's Message-ID), and Reply-To (the receiving
// route tagged with the thread, when the sending address doesn't receive itself). The app sends
// only the thread, the words, which mailbox, and a request id that makes a retry send once.

import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { tidy } from "./inbound";
import {
  MAIL_LIMITS, okThreadId, receivingDomains, replyHeaders, replySubject, replyToFor, snippetOf,
  type EmailMessageDoc, type EmailThreadDoc, type MailboxDoc, type MailStatusDoc,
} from "./mail-model";
import { TWILIO_CRED_KEY, clientFor, compact, loadAccount, member, mustBeWritable, resendFail, statusRef } from "./mail-server";

type Rec = Record<string, unknown>;
const okRequest = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9-]{8,64}$/.test(x);

export const sendEmailReply = onCall({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 30 }, async (req) => {
  const { orgId, threadId, mailboxId, text, requestId } = (req.data ?? {}) as Rec;
  const me = await member(orgId, req.auth?.uid);
  const org = orgId as string;
  if (!okThreadId(threadId)) throw new HttpsError("invalid-argument", "Which conversation?");
  if (!okRequest(requestId)) throw new HttpsError("invalid-argument", "Try again.");
  const body = typeof text === "string" ? tidy(text) : "";
  if (!body) throw new HttpsError("invalid-argument", "Write your reply first.");
  if (body.length > MAIL_LIMITS.text) throw new HttpsError("invalid-argument", `Keep it under ${MAIL_LIMITS.text.toLocaleString()} characters.`);
  await mustBeWritable(org);

  const db = getFirestore();
  const outRef = db.doc(`orgs/${org}/emailMessages/out-${requestId}`);
  const already = (await outRef.get()).data() as EmailMessageDoc | undefined;
  if (already) return { id: already.id, status: already.status ?? "sending" };

  const threadRef = db.doc(`orgs/${org}/emailThreads/${threadId}`);
  const thread = (await threadRef.get()).data() as EmailThreadDoc | undefined;
  if (!thread) throw new HttpsError("not-found", "That conversation is gone. Refresh.");
  const msgs = (await db.collection(`orgs/${org}/emailMessages`).where("threadId", "==", threadId).limit(200).get()).docs
    .map((d) => d.data() as EmailMessageDoc)
    .sort((a, b) => a.at.localeCompare(b.at));
  const parent = [...msgs].reverse().find((m) => m.dir === "in" && !m.spam);
  if (!parent) throw new HttpsError("failed-precondition", "There's no email from them in this conversation to reply to.");
  const to = parent.replyTo || parent.from;
  if (!to) throw new HttpsError("failed-precondition", "CoBunk can't tell who this email is from.");

  const boxes = (await db.collection(`orgs/${org}/mailboxes`).get()).docs.map((d) => d.data() as MailboxDoc);
  const identities = boxes.filter((b) => b.kind === "identity");
  const from = identities.find((b) => b.id === mailboxId) ?? identities.find((b) => b.id === thread.mailboxId) ?? identities.find((b) => b.isDefault) ?? identities[0];
  if (!from) throw new HttpsError("failed-precondition", "Add the address your team replies from in Settings → Integrations → Email.");
  const status = ((await statusRef(org).get()).data() as MailStatusDoc | undefined) ?? { connected: false, domains: [] };
  const replyTo = replyToFor(from, boxes, receivingDomains(status).map((d) => d.name), thread.id);
  const headers = replyHeaders(parent);
  const subject = replySubject(parent.subject || thread.subject);

  const account = await loadAccount(org);
  if (!account) throw new HttpsError("failed-precondition", "Connect your Resend account in Settings → Integrations.");
  const now = new Date().toISOString();
  const out: EmailMessageDoc = compact({
    id: outRef.id, orgId: org, threadId: thread.id, dir: "out" as const, from: from.address, fromName: from.name, to: [to], subject, text: body, attachments: [],
    references: parent.messageId ? [...(parent.references ?? []), parent.messageId].slice(-MAIL_LIMITS.references) : undefined,
    at: now, status: "sending" as const, sentBy: me.name || me.email || me.uid,
  });
  try {
    await outRef.create(out);
  } catch {
    const cur = (await outRef.get()).data() as EmailMessageDoc | undefined;
    return { id: outRef.id, status: cur?.status ?? "sending" };
  }

  let emailId: string;
  try {
    emailId = await clientFor(account.key).send({ from: `"${from.name ?? ""}" <${from.address}>`, to: [to], subject, text: body, replyTo, headers }, `cobunk-reply/${org}/${requestId}`);
  } catch (e) {
    const err = resendFail(e, org, "a reply");
    await outRef.update({ status: "failed", problem: err.message });
    throw err;
  }
  await outRef.update({ emailId });
  await threadRef.set({ lastAt: now, lastFrom: from.address, lastFromName: from.name ?? "", snippet: snippetOf(body), count: (thread.count ?? 0) + 1, unread: 0, ...(thread.folder === "spam" ? {} : { folder: "inbox" }) }, { merge: true });
  logger.info("Email reply sent", { orgId: org, threadId: thread.id });
  return { id: outRef.id, status: "sending", emailId };
});
