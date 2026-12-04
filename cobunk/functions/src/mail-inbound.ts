// Resend's webhook for one company's account, and the retries (mail-model.ts has the whole picture).
// Exported from index.ts.
//   inboundEmail      POST .../inboundEmail?org=<orgId>. Checked with that company's signing secret
//                     only (svix.ts), recorded once by its svix-id before the 200, then handled:
//                     email.received becomes an email in the company's Inbox (and, unless it's spam,
//                     an item for the team's app to add to the lead's thread as a reply); the other
//                     events update a sent email's delivery status.
//   retryMailEvents   every 10 minutes: events that failed to be handled, with backoff.
// Nothing here ever sends an email or replies to one.

import { randomBytes } from "node:crypto";
import { FieldValue, getFirestore, type DocumentReference } from "firebase-admin/firestore";
import { onRequest } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { onSchedule } from "firebase-functions/scheduler";
import { markEmailEvent } from "./email-verify";
import { attachmentNames, gmailConfirmation, htmlToText, inboundId, okEmailId, tidy, toInboundDoc, type ReceivedEmail } from "./inbound";
import {
  MAIL_LIMITS, baseAddress, findMailbox, forCompany, header, ownDomains, type MailStatusDoc, messageIdsIn, nextStatus, normalizeMessageId, retryDelay, snippetOf, suspicious, threadTokenOf, verifyTokenIn,
  type EmailMessageDoc, type EmailThreadDoc, type MailboxDoc, type MailFolder,
} from "./mail-model";
import { TWILIO_CRED_KEY, clientFor, compact, emulated, loadAccount, okId, statusRef } from "./mail-server";
import type { ResendReceived } from "./resend-api";
import { verifySvix } from "./svix";
import { withAlert } from "./zillow-alert";

type Rec = Record<string, unknown>;
type ResendEvent = { type?: string; created_at?: string; data?: Rec };
type EventDoc = { orgId: string; svixId: string; type: string; payload: string; status: "working" | "failed" | "done" | "ignored" | "dead"; attempts: number; nextAttemptAt?: number; receivedAt: string; error?: string; result?: string };

const LEASE = 2 * 60_000;
const list = (x: unknown) => (Array.isArray(x) ? x.slice(0, 50) : typeof x === "string" ? [x] : []);
const eventRef = (orgId: string, svixId: string) => getFirestore().doc(`resendEvents/${orgId}_${svixId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 100)}`);

export const inboundEmail = onRequest({ secrets: [TWILIO_CRED_KEY], maxInstances: 10, timeoutSeconds: 60, memory: "256MiB" }, async (req, res) => {
  if (req.method !== "POST") { res.status(405).send("POST only"); return; }
  const orgId = req.query.org;
  if (!okId(orgId)) { res.status(400).send("Which company?"); return; }
  // Real webhooks carry metadata only; the emulator's test ones carry the body too.
  if ((req.rawBody?.length ?? 0) > 256_000) { res.status(413).send("Too large"); return; }
  const svix = { id: req.get("svix-id"), timestamp: req.get("svix-timestamp"), signature: req.get("svix-signature") };
  if (!svix.id || !svix.timestamp || !svix.signature) { res.status(400).send("Missing signature headers"); return; }

  let account: Awaited<ReturnType<typeof loadAccount>>;
  try {
    account = await loadAccount(orgId);
  } catch (e) {
    logger.error("inboundEmail: couldn't open the account", { orgId, error: String(e) });
    res.status(500).send("Try again");
    return;
  }
  // Only this company's secret is checked: one HMAC per request, whoever sends it.
  if (!account?.secret) { res.status(404).send("Not connected"); return; }
  if (!verifySvix(req.rawBody, svix, account.secret, Math.floor(Date.now() / 1000))) { res.status(401).send("Bad signature"); return; }

  const payload = req.rawBody.toString("utf8");
  let event: ResendEvent;
  try { event = JSON.parse(payload) as ResendEvent; } catch { res.status(400).send("Bad JSON"); return; }
  const type = typeof event.type === "string" ? event.type.slice(0, 60) : "";

  // Recorded once, by svix-id, before the 200: a retry of the same event is a duplicate.
  const ref = eventRef(orgId, svix.id);
  const now = Date.now();
  let fresh: boolean;
  try {
    fresh = await getFirestore().runTransaction(async (tx) => {
      if ((await tx.get(ref)).exists) return false;
      const doc: EventDoc = { orgId, svixId: svix.id!, type, payload, status: "working", attempts: 1, nextAttemptAt: now + LEASE, receivedAt: new Date(now).toISOString() };
      tx.create(ref, doc);
      return true;
    });
  } catch (e) {
    logger.error("inboundEmail: couldn't record the event", { orgId, error: String(e) });
    res.status(500).send("Try again");
    return;
  }
  if (!fresh) { res.json({ received: true, duplicate: true }); return; }
  // Handled now; if that fails, retryMailEvents tries again. Resend gets its 200 either way.
  await run(ref, orgId, event, 1, account.key);
  res.json({ received: true });
});

/** Handles one recorded event and writes how it went. Never throws. */
async function run(ref: DocumentReference, orgId: string, event: ResendEvent, attempts: number, key: string) {
  try {
    const result = await handle(orgId, event, key);
    await ref.update({ status: result === "ignored" ? "ignored" : "done", result, nextAttemptAt: FieldValue.delete(), error: FieldValue.delete() });
  } catch (e) {
    const wait = retryDelay(attempts);
    logger.error("Email event failed", { orgId, type: event.type, attempts, error: String(e).slice(0, 300) });
    await ref.update({ status: wait === null ? "dead" : "failed", error: String(e).slice(0, 300), nextAttemptAt: wait === null ? FieldValue.delete() : Date.now() + wait }).catch(() => undefined);
  }
}

/** Events that failed (or whose handler stopped halfway), with backoff. At most 25 a run. */
export const retryMailEvents = onSchedule({ schedule: "every 10 minutes", secrets: [TWILIO_CRED_KEY], maxInstances: 1, timeoutSeconds: 300 }, async () => {
  const db = getFirestore();
  const due = await db.collection("resendEvents").where("nextAttemptAt", "<=", Date.now()).limit(25).get();
  for (const d of due.docs) {
    const claimed = await db.runTransaction(async (tx) => {
      const cur = (await tx.get(d.ref)).data() as EventDoc | undefined;
      if (!cur || typeof cur.nextAttemptAt !== "number" || cur.nextAttemptAt > Date.now()) return null;
      tx.update(d.ref, { status: "working", attempts: cur.attempts + 1, nextAttemptAt: Date.now() + LEASE });
      return cur;
    });
    if (!claimed) continue;
    const account = await loadAccount(claimed.orgId).catch(() => null);
    if (!account) { await d.ref.update({ status: "ignored", result: "not connected", nextAttemptAt: FieldValue.delete() }); continue; }
    let event: ResendEvent;
    try { event = JSON.parse(claimed.payload) as ResendEvent; } catch { await d.ref.update({ status: "dead", nextAttemptAt: FieldValue.delete() }); continue; }
    await run(d.ref, claimed.orgId, event, claimed.attempts + 1, account.key);
  }
});

async function handle(orgId: string, event: ResendEvent, key: string): Promise<string> {
  const d = event.data ?? {};
  if (event.type === "email.received") return received(orgId, d, key);
  // Resend adds an address to its team-wide suppression list after a hard bounce or complaint,
  // and when someone adds one by hand. The send guard should know before the next attempt.
  if (event.type === "suppression.added") {
    await markEmailEvent(orgId, String(d.email ?? ""), "email.suppressed");
    return "suppressed";
  }
  if (typeof event.type === "string" && /^email\.(sent|delivered|delivery_delayed|bounced|complained|suppressed|failed)$/.test(event.type)) return delivery(orgId, event.type, d);
  return "ignored";
}

// ---------- delivery of sent email ----------

async function delivery(orgId: string, type: string, d: Rec): Promise<string> {
  if (!okEmailId(d.email_id)) {
    // A suppression event can arrive without a sent-message id; the address is still bad.
    if (type === "email.suppressed") await Promise.all(list(d.to).map((to) => markEmailEvent(orgId, String(to), type)));
    return "ignored";
  }
  const db = getFirestore();
  const found = await db.collection(`orgs/${orgId}/emailMessages`).where("emailId", "==", d.email_id).limit(1).get();
  if (found.empty) return "ignored"; // not sent from CoBunk
  const ref = found.docs[0].ref;
  // Bounces, complaints and Resend suppressions teach the send guard this address is bad.
  if (/^email\.(bounced|complained|suppressed)$/.test(type)) {
    await Promise.all(list(d.to).map((to) => markEmailEvent(orgId, String(to), type)));
  }
  await db.runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data() as EmailMessageDoc | undefined;
    if (!cur) return;
    const next = nextStatus(cur.status, type);
    const update: Rec = {};
    if (next) update.status = next;
    const mid = normalizeMessageId(d.message_id);
    if (!cur.messageId && mid) update.messageId = mid;
    if (Object.keys(update).length) tx.update(ref, update);
  });
  return type;
}

// ---------- email in ----------

/** The full email: Resend's API in production; in the emulator, the test webhook carries it. */
async function fullEmail(key: string, d: Rec): Promise<ResendReceived> {
  if (emulated()) {
    const h = (d.headers ?? {}) as Record<string, string>;
    return { from: d.from as string, to: list(d.to) as string[], cc: list(d.cc) as string[], subject: d.subject as string, text: d.text as string, html: d.html as string, headers: h, message_id: d.message_id as string, received_for: list(d.received_for) as string[], attachments: d.attachments as ResendReceived["attachments"], authentication: (d.authentication as ResendReceived["authentication"]) ?? null };
  }
  return clientFor(key).received(d.email_id as string);
}

async function received(orgId: string, d: Rec, key: string): Promise<string> {
  if (!okEmailId(d.email_id)) return "ignored";
  const emailId = d.email_id;
  const db = getFirestore();
  const msgRef = db.doc(`orgs/${orgId}/emailMessages/in-${emailId}`);
  if ((await msgRef.get()).exists) return "already saved";

  const full = await fullEmail(key, d);
  const recipients = [...list(full.to ?? d.to), ...list(d.cc), ...list(d.bcc), ...list(full.received_for ?? d.received_for)];
  const subject = typeof full.subject === "string" ? full.subject : typeof d.subject === "string" ? d.subject : "";
  const rawText = typeof full.text === "string" && full.text.trim() ? tidy(full.text.slice(0, 300_000)) : typeof full.html === "string" ? htmlToText(full.html) : "";
  const spam = suspicious(full.authentication);
  const boxesSnap = await db.collection(`orgs/${orgId}/mailboxes`).get();
  const boxes = boxesSnap.docs.map((x) => x.data() as MailboxDoc);
  // A shared Resend account receives for other businesses' domains too: only this company's is kept.
  const setup = ((await statusRef(orgId).get()).data() as MailStatusDoc | undefined)?.setup;
  if (!forCompany(recipients, ownDomains(boxes, setup))) return "ignored";

  // A receiving test: its code marks the route verified. It isn't kept as an email.
  const token = verifyTokenIn(subject, rawText);
  const testing = token ? boxes.find((b) => b.verifyToken === token && findMailbox([b], recipients)) : undefined;
  if (testing && !spam) {
    await db.doc(`orgs/${orgId}/mailboxes/${testing.id}`).set({ verifiedAt: new Date().toISOString() }, { merge: true });
    return "verified";
  }
  // An email that reached a sending address itself: that address receives, so replies need no Reply-To.
  if (!spam) {
    const direct = list(full.received_for ?? d.received_for).map(baseAddress);
    for (const b of boxes) if (b.kind === "identity" && !b.receivesAt && direct.includes(b.address)) await db.doc(`orgs/${orgId}/mailboxes/${b.id}`).set({ receivesAt: new Date().toISOString() }, { merge: true });
  }
  const box = findMailbox(boxes, recipients);

  const e: ReceivedEmail = { from: full.from ?? d.from, headerFrom: full.headers?.from, subject, text: full.text, html: full.html, attachments: full.attachments ?? d.attachments, dmarc: full.authentication?.dmarc };
  const now = new Date().toISOString();
  const intake = withAlert(toInboundDoc(e, { id: inboundId(emailId), orgId, now }), e);
  const gmail = gmailConfirmation(intake.from, subject, rawText);
  const folder: MailFolder = spam ? "spam" : gmail || intake.alert?.length ? "other" : "inbox";

  // The thread: the newest Message-ID it refers to that CoBunk has, then the "+t_" tag, then a new one.
  const messageId = normalizeMessageId(full.message_id ?? d.message_id ?? header(full.headers, "message-id"));
  const refs = [...messageIdsIn(header(full.headers, "references")), ...messageIdsIn(header(full.headers, "in-reply-to"))];
  let threadId: string | null = null;
  const recent = [...new Set(refs.reverse())].slice(0, 30);
  if (recent.length) {
    const hits = await db.collection(`orgs/${orgId}/emailMessages`).where("messageId", "in", recent).limit(10).get();
    const byId = new Map(hits.docs.map((x) => [x.get("messageId") as string, x.get("threadId") as string]));
    threadId = recent.map((r) => byId.get(r)).find(Boolean) ?? null;
  }
  if (!threadId) {
    const tagged = threadTokenOf(recipients);
    if (tagged && (await db.doc(`orgs/${orgId}/emailThreads/${tagged}`).get()).exists) threadId = tagged;
  }
  const threadRef = db.doc(`orgs/${orgId}/emailThreads/${threadId ?? `t-${randomBytes(8).toString("hex")}`}`);

  const attachments = (Array.isArray(full.attachments) ? full.attachments : []).slice(0, 20).map((a, i) => compact({ name: attachmentNames([a])[0] ?? `attachment ${i + 1}`, size: typeof a?.size === "number" ? a.size : undefined }));
  const msg: EmailMessageDoc = compact({
    id: msgRef.id, orgId, threadId: threadRef.id, dir: "in" as const, from: intake.from, fromName: intake.fromName || undefined,
    to: list(full.to ?? d.to).map((x) => baseAddress(x)).filter(Boolean).slice(0, MAIL_LIMITS.to),
    cc: ((c) => (c.length ? c : undefined))(list(full.cc ?? d.cc).map((x) => baseAddress(x)).filter(Boolean).slice(0, MAIL_LIMITS.to)),
    subject: subject.slice(0, MAIL_LIMITS.subject), text: rawText.slice(0, MAIL_LIMITS.text), attachments,
    messageId: messageId || undefined, references: [...new Set(refs)].slice(-MAIL_LIMITS.references), at: now, emailId,
    replyTo: list(full.reply_to).map((x) => baseAddress(x)).filter(Boolean)[0],
    spam: spam || undefined, auth: full.authentication ? compact({ spf: full.authentication.spf, dkim: full.authentication.dkim, dmarc: full.authentication.dmarc }) : undefined,
    intakeId: spam || gmail ? undefined : intake.id,
  });

  const intakeRef = db.doc(`orgs/${orgId}/inboundEmails/${intake.id}`);
  const saved = await db.runTransaction(async (tx) => {
    if ((await tx.get(msgRef)).exists) return false;
    const cur = (await tx.get(threadRef)).data() as EmailThreadDoc | undefined;
    const thread: EmailThreadDoc = cur
      ? {
        ...cur,
        // New mail brings a finished or "Other" thread back to the Inbox; spam never moves a thread.
        folder: spam ? cur.folder : cur.folder === "spam" ? "spam" : folder === "inbox" ? "inbox" : cur.folder,
        unread: (cur.unread ?? 0) + 1, count: (cur.count ?? 0) + 1, lastAt: now, lastFrom: msg.from, lastFromName: msg.fromName ?? "", snippet: snippetOf(intake.text || rawText),
        people: [...new Set([...(cur.people ?? []), msg.from])].slice(0, 10),
      }
      : compact({
        id: threadRef.id, orgId, subject: msg.subject, folder, unread: 1, count: 1, lastAt: now, lastFrom: msg.from, lastFromName: msg.fromName ?? "",
        snippet: snippetOf(intake.text || rawText), people: [msg.from].filter(Boolean), mailboxId: box?.id,
      });
    tx.set(threadRef, thread);
    tx.create(msgRef, msg);
    // For the team's app: the lead's reply (or a Zillow alert's New finds). Not spam, not Gmail's code.
    if (!spam && !gmail) tx.set(intakeRef, compact({ ...intake, threadId: threadRef.id, personId: thread.personId }));
    return true;
  });
  if (!saved) return "already saved";
  return spam ? "spam" : "received";
}
