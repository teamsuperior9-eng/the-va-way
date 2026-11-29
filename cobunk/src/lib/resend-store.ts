"use client";

// Email through the company's own Resend account, from the browser (functions/src/mail-model.ts
// has the whole picture).
//   accounts mode  connectResend, disconnectResend, resendSetup, saveMailbox and sendEmailReply
//                  (functions/src/mail-*.ts). orgs/{orgId}/mail/status, mailboxes, emailThreads and
//                  emailMessages are read here; the team only moves, marks read or links a thread.
//   sample mode    a Sample connection and Sample conversations in this browser
//                  (resend-sample.ts). Nothing is connected, received or sent, and no key is kept.

import { useCallback, useEffect, useMemo, useState } from "react";
import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { useAccount } from "./cloud/auth";
import { firebase } from "./cloud/firebase";
import { friendly } from "./stripe";
import { useStore } from "./store";
import { queueSampleIntake } from "./inbound-store";
import { sampleAlert, sampleInbound } from "./inbound-email";
import { SAMPLE_DOMAIN, SAMPLE_ROUTE, sampleBoxes, sampleMail, sampleReply, sampleSend, sampleStatus } from "./resend-sample";
import type { AppState } from "./types";
import type { InboundEmailDoc } from "../../functions/src/inbound";
import {
  cleanDomain, okLocalPart, okResendKey, receivingName, snippetOf, type ComposeMode, type DnsRecord, type EmailMessageDoc, type EmailThreadDoc, type MailboxDoc, type MailFolder, type MailStatusDoc,
} from "../../functions/src/mail-model";

const KEY = "cobunk:resend:sample";
const EVENT = "cobunk:resend";

type Local = { status: MailStatusDoc; boxes: MailboxDoc[]; threads: EmailThreadDoc[]; messages: EmailMessageDoc[] };

function readLocal(): Local | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as Local | null;
  } catch {
    return null;
  }
}
function writeLocal(v: Local) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* private window: the sample just doesn't remember */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Sample mode's mail, made the first time it's looked at. Its Sample emails also go to the leads' records. */
function seeded(s: AppState): Local {
  const have = readLocal();
  if (have) return have;
  const now = new Date().toISOString();
  const mail = sampleMail(s, now);
  const v: Local = { status: sampleStatus(now), boxes: sampleBoxes(now), threads: mail.threads, messages: mail.messages };
  writeLocal(v);
  queueSampleIntake(mail.intake);
  return v;
}
const update = (s: AppState, fn: (v: Local) => Local) => writeLocal(fn(seeded(s)));

function useLocal(on: boolean, s: AppState): Local | null {
  const [v, setV] = useState<Local | null>(null);
  useEffect(() => {
    if (!on) return;
    const fn = () => setV(readLocal());
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setV(seeded(s));
    window.addEventListener(EVENT, fn);
    return () => window.removeEventListener(EVENT, fn);
    // Seeded once from the records as they are; later changes to the records don't re-seed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  return v;
}

async function call<O>(name: string, data: Record<string, unknown>): Promise<O> {
  try {
    return (await httpsCallable<Record<string, unknown>, O>(firebase().functions, name)(data)).data;
  } catch (e) {
    throw new Error(friendly(e));
  }
}

const rid = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

/** The one-step setup: the company's domain, the name before @, and the name people see. */
export type AutoSetup = { domain: string; local?: string; name?: string };
export type SetupResult = { ready?: boolean; problem?: string | null };
export type SetupAction = ({ action: "auto" } & AutoSetup) | { action: "check" } | { action: "refresh" } | { action: "receive"; domainId: string } | { action: "receivingDomain"; domainId: string; sub: string } | { action: "webhook" };
export type MailboxAction =
  | { action: "add"; kind: "identity"; address: string; name: string }
  | { action: "add"; kind: "receiving"; address: string }
  | { action: "remove" | "default" | "test"; id: string };

/**
 * Sample mode's one-step setup: the domain goes in with its records waiting, and the sending
 * address becomes the default. Nothing is looked up or sent.
 */
function sampleAuto(v: Local, a: AutoSetup, now: string): Local {
  const domain = cleanDomain(a.domain) ?? SAMPLE_DOMAIN;
  const local = a.local && okLocalPart(a.local) ? a.local.trim().toLowerCase() : "team";
  const name = (a.name ?? "").trim() || "Sunrise Homes";
  const address = `${local}@${domain}`;
  const pending = (r: DnsRecord): DnsRecord => ({ ...r, status: "not_started" });
  const have = v.status.domains.find((d) => d.name === domain);
  const records: DnsRecord[] = [
    { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQ-Sample", ttl: "Auto" },
    { record: "SPF", name: "send", type: "MX", value: "feedback-smtp.us-east-1.amazonses.com", priority: 10, ttl: "Auto" },
    { record: "SPF", name: "send", type: "TXT", value: "v=spf1 include:amazonses.com ~all", ttl: "Auto" },
    { record: "Receiving", name: "", type: "MX", value: "inbound-smtp.us-east-1.amazonaws.com", priority: 10, ttl: "Auto" },
  ].map(pending);
  const domains = have ? v.status.domains : [...v.status.domains, { id: `sample-${domain}`, name: domain, status: "not_started", region: "us-east-1", sending: "enabled" as const, receiving: "enabled" as const, records }];
  const exists = v.boxes.find((b) => b.kind === "identity" && b.address === address);
  const boxes: MailboxDoc[] = [
    ...v.boxes.map((b) => (b.kind === "identity" ? { ...b, isDefault: b.address === address, ...(b.address === address ? { name } : {}) } : b)),
    ...(exists ? [] : [{ id: `mb-sample-${rid().slice(0, 8)}`, kind: "identity" as const, address, name, domain, isDefault: true, createdAt: now, sample: true }]),
  ];
  return { ...v, boxes, status: { ...v.status, domains, checkedAt: now, setup: { domain, address, name, receiving: "same", at: now } } };
}

/** The company's Resend connection and mailboxes, for Settings and the Inbox. */
export function useResend() {
  const { mode, state } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? state.org.id;
  const local = mode === "local";
  const sample = useLocal(local, state);
  const [status, setStatus] = useState<MailStatusDoc | null | undefined>(undefined);
  const [boxes, setBoxes] = useState<MailboxDoc[]>([]);

  useEffect(() => {
    if (local || !orgId) return;
    const db = firebase().db;
    const a = onSnapshot(doc(db, "orgs", orgId, "mail", "status"), (d) => setStatus(d.exists() ? (d.data() as MailStatusDoc) : { connected: false, domains: [] }), () => setStatus({ connected: false, domains: [] }));
    const b = onSnapshot(collection(db, "orgs", orgId, "mailboxes"), (s) => setBoxes(s.docs.map((d) => d.data() as MailboxDoc)), () => setBoxes([]));
    return () => { a(); b(); };
  }, [local, orgId]);

  const connect = useCallback(async (apiKey: string, auto?: AutoSetup): Promise<SetupResult> => {
    if (local) {
      // Sample mode never keeps a key, Sample or not.
      if (!okResendKey(apiKey)) throw new Error("That doesn't look like a Resend API key. It starts with re_.");
      if (auto && !cleanDomain(auto.domain)) throw new Error("Type your company's domain, like yourcompany.com.");
      const now = new Date().toISOString();
      update(state, (v) => {
        const base = { ...v, status: sampleStatus(now), boxes: v.boxes.length ? v.boxes : sampleBoxes(now) };
        return auto ? sampleAuto(base, auto, now) : base;
      });
      return { ready: false, problem: null };
    }
    return call("connectResend", { orgId, apiKey, ...(auto ?? {}) });
  }, [local, orgId, state]);

  const disconnect = useCallback(async () => {
    if (local) return update(state, (v) => ({ ...v, status: { connected: false, domains: [], sample: true } }));
    await call("disconnectResend", { orgId });
  }, [local, orgId, state]);

  const setup = useCallback(async (a: SetupAction): Promise<SetupResult> => {
    if (local) {
      if (a.action === "auto" && !cleanDomain(a.domain)) throw new Error("Type your company's domain, like yourcompany.com.");
      let out: SetupResult = {};
      update(state, (v) => {
        const now = new Date().toISOString();
        if (a.action === "auto") return sampleAuto(v, a, now);
        if (a.action === "check") {
          // Sample: the records show as found the first time they're checked.
          const names = [v.status.setup?.domain, v.status.setup?.receivingDomain];
          out = { ready: true };
          return { ...v, status: { ...v.status, checkedAt: now, domains: v.status.domains.map((d) => (names.includes(d.name) ? { ...d, status: "verified", records: d.records.map((r) => ({ ...r, status: "verified" })) } : d)) } };
        }
        const st = { ...v.status, domains: v.status.domains.map((d) => ({ ...d, records: [...d.records] })) };
        if (a.action === "webhook") st.webhook = sampleStatus(new Date().toISOString()).webhook;
        if (a.action === "receive") {
          const d = st.domains.find((x) => x.id === a.domainId);
          if (d) { d.receiving = "enabled"; d.records.push({ record: "Receiving", name: "@", type: "MX", value: "inbound-smtp.us-east-1.amazonaws.com", priority: 10, ttl: "Auto", status: "pending" }); }
        }
        if (a.action === "receivingDomain") {
          const parent = st.domains.find((x) => x.id === a.domainId);
          const name = parent && receivingName(a.sub, parent.name);
          if (!name) throw new Error(`Type a subdomain such as “mail”, which makes mail.${parent?.name ?? SAMPLE_DOMAIN}.`);
          st.domains.push({ id: `sample-${name}`, name, status: "not_started", sending: "disabled", receiving: "enabled", records: [{ record: "Receiving", name: name.split(".")[0], type: "MX", value: "inbound-smtp.us-east-1.amazonaws.com", priority: 10, ttl: "Auto", status: "not_started" }] });
        }
        return { ...v, status: { ...st, checkedAt: now } };
      });
      return out;
    }
    return call<SetupResult>("resendSetup", { orgId, ...a });
  }, [local, orgId, state]);

  const saveMailbox = useCallback(async (a: MailboxAction): Promise<{ warning?: string; sentTo?: string }> => {
    if (local) {
      const now = new Date().toISOString();
      let out: { warning?: string; sentTo?: string } = {};
      update(state, (v) => {
        if (a.action === "add") {
          const address = a.address.trim().toLowerCase();
          const domain = address.slice(address.lastIndexOf("@") + 1);
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) throw new Error("Type a whole email address, like replies@yourdomain.com.");
          const id = `mb-sample-${rid().slice(0, 8)}`;
          const box: MailboxDoc = a.kind === "identity"
            ? { id, kind: "identity", address, name: a.name.trim() || "Sunrise Homes", domain, createdAt: now, sample: true }
            : { id, kind: "receiving", address, domain, verifyToken: `CB-VERIFY-${rid().replace(/[^0-9a-f]/gi, "").slice(0, 12).toUpperCase().padEnd(12, "0")}`, createdAt: now, sample: true };
          return { ...v, boxes: [...v.boxes, box] };
        }
        if (a.action === "remove") return { ...v, boxes: v.boxes.filter((b) => b.id !== a.id) };
        if (a.action === "default") return { ...v, boxes: v.boxes.map((b) => (b.kind === "identity" ? { ...b, isDefault: b.id === a.id } : b)) };
        const box = v.boxes.find((b) => b.id === a.id);
        out = { sentTo: box?.address };
        // Sample: shown as arrived at once.
        return { ...v, boxes: v.boxes.map((b) => (b.id === a.id ? { ...b, verifiedAt: now } : b)) };
      });
      return out;
    }
    return call("saveMailbox", { orgId, ...a });
  }, [local, orgId, state]);

  /** Sample mode: a new Sample email arrives, a reply on a lead or a Zillow alert. */
  const receiveSample = useCallback((kind: "reply" | "alert"): string | null => {
    const now = new Date().toISOString();
    const id = `e-sample-${Date.now().toString(36)}`;
    const q: InboundEmailDoc | null = kind === "reply" ? sampleInbound(state, now, id) : sampleAlert(state, now, id);
    if (!q) return null;
    const threadId = `t-sample${Date.now().toString(36)}`;
    const m: EmailMessageDoc = { id: `in-${id}`, orgId: state.org.id, threadId, dir: "in", from: q.from, fromName: q.fromName, to: [SAMPLE_ROUTE], subject: q.subject, text: q.text, attachments: [], at: now, intakeId: q.id, sample: true };
    const t: EmailThreadDoc = { id: threadId, orgId: state.org.id, subject: q.subject, folder: q.alert?.length ? "other" : "inbox", unread: 1, count: 1, lastAt: now, lastFrom: q.from, lastFromName: q.fromName, snippet: snippetOf(q.text), people: [q.from], sample: true };
    update(state, (v) => ({ ...v, threads: [t, ...v.threads], messages: [...v.messages, m] }));
    queueSampleIntake([{ ...q, threadId }]);
    return threadId;
  }, [state]);

  const view = local ? sample : null;
  return {
    mode, local, orgId, role: acc?.role ?? "owner",
    status: local ? (view?.status ?? undefined) : status,
    boxes: local ? (view?.boxes ?? []) : boxes,
    connect, disconnect, setup, saveMailbox, receiveSample,
  };
}

/** The company's email conversations, newest first. Folders are sorted here, so no index is needed. */
export function useEmailThreads() {
  const { mode, state } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? state.org.id;
  const local = mode === "local";
  const sample = useLocal(local, state);
  const [threads, setThreads] = useState<EmailThreadDoc[] | null>(null);
  useEffect(() => {
    if (local || !orgId) return;
    return onSnapshot(query(collection(firebase().db, "orgs", orgId, "emailThreads"), orderBy("lastAt", "desc"), limit(200)), (s) => setThreads(s.docs.map((d) => d.data() as EmailThreadDoc)), () => setThreads([]));
  }, [local, orgId]);
  const list = useMemo(() => (local ? [...(sample?.threads ?? [])].sort((a, b) => b.lastAt.localeCompare(a.lastAt)) : threads), [local, sample, threads]);

  const change = useCallback(async (id: string, patch: Partial<Pick<EmailThreadDoc, "folder" | "unread" | "personId" | "leadId">>) => {
    if (local) return update(state, (v) => ({ ...v, threads: v.threads.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
    await updateDoc(doc(firebase().db, "orgs", orgId, "emailThreads", id), patch);
  }, [local, orgId, state]);

  return { threads: list, change, local };
}

/** One conversation's emails, oldest first. */
export function useEmailMessages(threadId: string | null) {
  const { mode, state } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? state.org.id;
  const local = mode === "local";
  const sample = useLocal(local, state);
  const [msgs, setMsgs] = useState<{ id: string | null; list: EmailMessageDoc[] }>({ id: null, list: [] });
  useEffect(() => {
    if (local || !orgId || !threadId) return;
    return onSnapshot(query(collection(firebase().db, "orgs", orgId, "emailMessages"), where("threadId", "==", threadId), limit(200)), (s) => setMsgs({ id: threadId, list: s.docs.map((d) => d.data() as EmailMessageDoc) }), () => setMsgs({ id: threadId, list: [] }));
  }, [local, orgId, threadId]);
  return useMemo(() => {
    const list = local ? (sample?.messages ?? []).filter((m) => m.threadId === threadId) : msgs.id === threadId ? msgs.list : [];
    return [...list].sort((a, b) => a.at.localeCompare(b.at));
  }, [local, sample, msgs, threadId]);
}

export type FolderCounts = Record<MailFolder, { all: number; unread: number }>;
export function folderCounts(threads: EmailThreadDoc[]): FolderCounts {
  const c: FolderCounts = { inbox: { all: 0, unread: 0 }, sent: { all: 0, unread: 0 }, other: { all: 0, unread: 0 }, spam: { all: 0, unread: 0 }, done: { all: 0, unread: 0 } };
  for (const t of threads) { c[t.folder].all += 1; c[t.folder].unread += t.unread ? 1 : 0; }
  return c;
}

/** One reply, when a person presses Send. The server builds the headers; the app sends only the words. */
export function useSendReply() {
  const { mode, state } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? state.org.id;
  return useCallback(async (t: EmailThreadDoc, text: string, mailbox: MailboxDoc | undefined, to: string): Promise<{ id: string; sample: boolean }> => {
    const requestId = rid();
    if (mode === "local") {
      if (!mailbox) throw new Error("Add the address your team replies from in Settings → Integrations → Email.");
      const now = new Date().toISOString();
      const m = sampleReply(t, mailbox, to, text, now, requestId);
      update(state, (v) => ({ ...v, messages: [...v.messages, m], threads: v.threads.map((x) => (x.id === t.id ? { ...x, lastAt: now, lastFrom: mailbox.address, lastFromName: mailbox.name, snippet: snippetOf(text), count: x.count + 1, unread: 0 } : x)) }));
      return { id: m.id, sample: true };
    }
    const r = await call<{ id: string }>("sendEmailReply", { orgId, threadId: t.id, text, mailboxId: mailbox?.id, requestId });
    return { id: r.id, sample: false };
  }, [mode, orgId, state]);
}

export type SendEmailInput = { mode: ComposeMode; thread?: EmailThreadDoc; mailbox: MailboxDoc | undefined; to: string[]; cc: string[]; bcc: string[]; subject: string; text: string; requestId: string };

/**
 * A new email, reply, reply all or forward, when a person presses Send (like Cycle Leads' composer).
 * The server adds the quoted email, the threading headers and Reply-To; the request id makes a retry send once.
 */
export function useSendEmail() {
  const { mode, state } = useStore();
  const acc = useAccount();
  const orgId = acc?.orgId ?? state.org.id;
  return useCallback(async (e: SendEmailInput): Promise<{ id: string; threadId: string; sample: boolean }> => {
    if (mode === "local") {
      if (!e.mailbox) throw new Error("Add the address your team sends from in Settings → Integrations → Email.");
      const now = new Date().toISOString();
      const parentMsgs = e.thread ? seeded(state).messages.filter((m) => m.threadId === e.thread!.id) : [];
      const { thread, message } = sampleSend(state.org.id, e, parentMsgs, now);
      update(state, (v) => ({
        ...v,
        messages: [...v.messages, message],
        threads: v.threads.some((x) => x.id === thread.id) ? v.threads.map((x) => (x.id === thread.id ? thread : x)) : [thread, ...v.threads],
      }));
      return { id: message.id, threadId: thread.id, sample: true };
    }
    const r = await call<{ id: string; threadId: string }>("sendEmail", {
      orgId, mode: e.mode, threadId: e.thread?.id, mailboxId: e.mailbox?.id, to: e.to, cc: e.cc, bcc: e.bcc, subject: e.subject, text: e.text, requestId: e.requestId,
    });
    return { id: r.id, threadId: r.threadId, sample: false };
  }, [mode, orgId, state]);
}

export const newRequestId = rid;
