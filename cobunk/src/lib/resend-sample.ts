// Sample mode's email: a Sample Resend connection and Sample conversations, made in this browser
// from the company's own sample records. Nothing is connected, received or sent. Pure, so it's
// tested on its own (resend-sample.test.ts).

import type { AppState } from "./types";
import { sampleAlert, sampleInbound } from "./inbound-email";
import type { InboundEmailDoc } from "../../functions/src/inbound";
import {
  answerParent, forwardSubject, newThreadId, quoteOf, replySubject, snippetOf, type ComposeMode, type EmailMessageDoc, type EmailThreadDoc, type MailboxDoc, type MailStatusDoc,
} from "../../functions/src/mail-model";

export const SAMPLE_DOMAIN = "sunrise-sample.test";
export const SAMPLE_ROUTE = "replies@sample0123.resend.app";

export function sampleStatus(now: string): MailStatusDoc {
  return {
    connected: true, keyEnd: "Sample", connectedAt: now, connectedBy: "Sample", sample: true, checkedAt: now,
    webhook: { state: "on", id: "sample-webhook", endpoint: "https://us-central1-YOUR-PROJECT.cloudfunctions.net/inboundEmail?org=sunrise" },
    domains: [{
      id: "sample-domain", name: SAMPLE_DOMAIN, status: "verified", region: "us-east-1", sending: "enabled", receiving: "disabled",
      records: [
        { record: "SPF", name: "send", type: "MX", value: "feedback-smtp.us-east-1.amazonses.com", priority: 10, ttl: "Auto", status: "verified" },
        { record: "SPF", name: "send", type: "TXT", value: "v=spf1 include:amazonses.com ~all", ttl: "Auto", status: "verified" },
        { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQ-Sample", ttl: "Auto", status: "verified" },
      ],
    }],
  };
}

export function sampleBoxes(now: string): MailboxDoc[] {
  return [
    { id: "mb-sample-1", kind: "identity", address: `team@${SAMPLE_DOMAIN}`, name: "Sunrise Homes", domain: SAMPLE_DOMAIN, isDefault: true, createdAt: now, sample: true },
    { id: "mb-sample-2", kind: "receiving", address: SAMPLE_ROUTE, domain: "sample0123.resend.app", verifyToken: "CB-VERIFY-5A3B1E0C9D21", verifiedAt: now, createdAt: now, sample: true },
  ];
}

export type SampleMail = { threads: EmailThreadDoc[]; messages: EmailMessageDoc[]; intake: InboundEmailDoc[] };

const ago = (now: string, mins: number) => new Date(Date.parse(now) - mins * 60_000).toISOString();

function inbound(orgId: string, threadId: string, q: InboundEmailDoc, x: Partial<EmailMessageDoc> = {}): EmailMessageDoc {
  return {
    id: `in-${q.id}`, orgId, threadId, dir: "in", from: q.from, fromName: q.fromName, to: [SAMPLE_ROUTE], subject: q.subject, text: q.text,
    attachments: q.attachments.map((name) => ({ name })), messageId: `${q.id}@sample.test`, at: q.receivedAt, intakeId: q.id, sample: true, ...x,
  };
}

function thread(orgId: string, id: string, m: EmailMessageDoc, folder: EmailThreadDoc["folder"], unread: number): EmailThreadDoc {
  return { id, orgId, subject: m.subject, folder, unread, count: 1, lastAt: m.at, lastFrom: m.from, lastFromName: m.fromName, snippet: snippetOf(m.text), people: [m.from], mailboxId: "mb-sample-2", sample: true };
}

/**
 * The Sample conversations: an owner's reply through Zillow on one of the leads (it also goes to
 * the lead's thread, like a real one), a Zillow saved-search alert (its listings become New finds),
 * a forged-looking email in Spam, and a finished one in Done.
 */
export function sampleMail(s: AppState, now: string): SampleMail {
  const org = s.org.id;
  const out: SampleMail = { threads: [], messages: [], intake: [] };
  const reply = sampleInbound(s, ago(now, 25), "e-sample-reply");
  if (reply) {
    const m = inbound(org, "t-sample0reply", reply, { text: `${reply.text}\n\nOn Tue, Sunrise Homes wrote:\n> Is the house still available for a company lease?` });
    out.messages.push(m);
    out.threads.push(thread(org, "t-sample0reply", m, "inbox", 1));
    out.intake.push({ ...reply, threadId: "t-sample0reply" });
  }
  const alert = sampleAlert(s, ago(now, 90), "e-sample-alert");
  if (alert) {
    const m = inbound(org, "t-sample0alert", alert);
    out.messages.push(m);
    out.threads.push(thread(org, "t-sample0alert", m, "other", 1));
    out.intake.push({ ...alert, threadId: "t-sample0alert" });
  }
  const spam: EmailMessageDoc = {
    id: "in-e-sample-spam", orgId: org, threadId: "t-sample00spam", dir: "in", from: "billing@paypa1-alerts.test", fromName: "Account Team", to: [SAMPLE_ROUTE],
    subject: "Sample: your account is on hold", text: "Sample: a forged-looking email. Its sender failed DMARC, so CoBunk put it in Spam and didn't add it to any lead.",
    attachments: [], at: ago(now, 300), spam: true, auth: { spf: "fail", dkim: "fail", dmarc: "fail" }, sample: true,
  };
  out.messages.push(spam);
  out.threads.push(thread(org, "t-sample00spam", spam, "spam", 0));
  const done: EmailMessageDoc = {
    id: "in-e-sample-done", orgId: org, threadId: "t-sample00done", dir: "in", from: "dana.ruiz@mail.test", fromName: "Dana Ruiz", to: [SAMPLE_ROUTE],
    subject: "Sample: keys for 4127 Larkspur", text: "Sample: I left the keys in the lockbox. Code is the same as before.", attachments: [{ name: "lockbox.jpg", size: 182_000 }],
    messageId: "e-sample-done@sample.test", at: ago(now, 2880), sample: true,
  };
  out.messages.push(done);
  out.threads.push(thread(org, "t-sample00done", done, "done", 0));
  return out;
}

/** Sample mode's reply: recorded in this browser only, never sent. */
export function sampleReply(t: EmailThreadDoc, from: MailboxDoc, to: string, text: string, now: string, id: string): EmailMessageDoc {
  return {
    id: `out-${id}`, orgId: t.orgId, threadId: t.id, dir: "out", from: from.address, fromName: from.name, to: [to], subject: replySubject(t.subject),
    text, attachments: [], at: now, status: "sending", sentBy: "You", sample: true,
  };
}

/**
 * Sample mode's Compose, Reply, Reply all and Forward: recorded in this browser only, never sent.
 * Built the way the server builds a real one (mail-reply.ts): the earlier email quoted under it,
 * a new conversation in Sent for a new email.
 */
export function sampleSend(orgId: string, e: { mode: ComposeMode; thread?: EmailThreadDoc; mailbox?: MailboxDoc; to: string[]; cc: string[]; bcc: string[]; subject: string; text: string; requestId: string }, threadMsgs: EmailMessageDoc[], now: string): { thread: EmailThreadDoc; message: EmailMessageDoc } {
  const from = e.mailbox!;
  const parent = answerParent(threadMsgs, e.mode);
  const subject = e.subject.trim() || (parent ? (e.mode === "forward" ? forwardSubject(parent.subject) : replySubject(parent.subject)) : "");
  const threadId = e.thread?.id ?? newThreadId(e.requestId);
  const message: EmailMessageDoc = {
    id: `out-${e.requestId}`, orgId, threadId, dir: "out", from: from.address, fromName: from.name, to: e.to, ...(e.cc.length ? { cc: e.cc } : {}), ...(e.bcc.length ? { bcc: e.bcc } : {}),
    subject, text: parent ? `${e.text}${quoteOf(parent, e.mode)}` : e.text, attachments: [], at: now, status: "sending", sentBy: "You", sample: true,
  };
  const people = [...new Set([...(e.thread?.people ?? []), ...e.to, ...e.cc])];
  const thread: EmailThreadDoc = e.thread
    ? { ...e.thread, lastAt: now, lastFrom: from.address, lastFromName: from.name, snippet: snippetOf(e.text || message.text), count: e.thread.count + 1, unread: 0, people, folder: e.thread.folder === "spam" || e.thread.folder === "sent" ? e.thread.folder : "inbox" }
    : { id: threadId, orgId, subject, folder: "sent", unread: 0, count: 1, lastAt: now, lastFrom: from.address, lastFromName: from.name, snippet: snippetOf(e.text), people, mailboxId: from.id, sample: true };
  return { thread, message };
}
