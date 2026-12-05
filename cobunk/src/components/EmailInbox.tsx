"use client";

// Inbox → Email: the company's email, from its own Resend account, by folder, with a reader and
// the writing tools of Cycle Leads' inbox: Compose (a new email), Reply, Reply all and Forward,
// Cc and Bcc, a From picker, and a draft kept in this browser while you write. An email is sent
// only when a person presses Send. Emails are shown as plain text: no HTML, no remote images,
// attachments listed by name and size (not downloaded).

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { logMessage } from "@/lib/ops-run";
import { inboundMark, linkChoices, linkEmails } from "@/lib/inbound-email";
import { folderCounts, newRequestId, useEmailMessages, useEmailThreads, useResend, useSendEmail } from "@/lib/resend-store";
import type { AppState } from "@/lib/types";
import { relayOf, type InboundEmailDoc } from "../../functions/src/inbound";
import {
  FOLDERS, answerParent, answerRecipients, composeProblem, forwardSubject, receivingDomains, replySubject, splitAddresses,
  type ComposeMode, type EmailMessageDoc, type EmailThreadDoc, type MailboxDoc, type MailFolder,
} from "../../functions/src/mail-model";
import { Linkify } from "@/components/Linkify";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const size = (n?: number) => (n === undefined ? "" : n < 1024 ? `${n} B` : n < 1_048_576 ? `${Math.round(n / 1024)} KB` : `${(n / 1_048_576).toFixed(1)} MB`);
const STATUS: Record<string, string> = { sending: "Handed to Resend", sent: "Sent", delivery_delayed: "Delayed", delivered: "Delivered", bounced: "Bounced", complained: "Marked as spam", failed: "Failed" };

/** The thread's emails from them, as the lead's records take them (inbound-email.ts). */
function asIntake(m: EmailMessageDoc): InboundEmailDoc {
  return {
    id: m.intakeId ?? (m.emailId ? `e-${m.emailId}` : m.id), orgId: m.orgId, from: m.from, fromName: m.fromName ?? "", subject: m.subject, text: m.text,
    attachments: m.attachments.map((a) => a.name), relay: !!relayOf(m.from), senderCheck: m.auth?.dmarc === "pass" ? "pass" : m.auth?.dmarc === "fail" ? "fail" : "unknown",
    receivedAt: m.at, ...(m.sample ? { sample: true } : {}),
  };
}

/** The person on the company's records with this email address, if any. */
const personByEmail = (s: AppState, emails: string[]) => s.people.find((p) => p.email && emails.includes(p.email.trim().toLowerCase()));

export function EmailInbox({ compose }: { compose?: string }) {
  const { threads, change, local } = useEmailThreads();
  const mail = useResend();
  const [folder, setFolder] = useState<MailFolder>("inbox");
  const [sel, setSel] = useState<string | null>(null);
  // A new email being written (Compose). `to` comes from a link such as /inbox/email?compose=owner@x.com.
  const [writing, setWriting] = useState<{ to: string } | null>(compose ? { to: compose } : null);
  const counts = folderCounts(threads ?? []);
  const list = (threads ?? []).filter((t) => t.folder === folder);
  const open = (threads ?? []).find((t) => t.id === (sel ?? list[0]?.id));
  const notSetUp = !local && mail.status && !mail.status.connected;

  return (
    <div className="flex flex-col gap-3">
      {notSetUp ? <p className="card text-[13.5px]">Email isn&apos;t connected yet. An owner connects your company&apos;s Resend account in <Link className="underline" href="/settings/integrations">Settings → Integrations</Link>.</p> : null}
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className="btn pri sm" onClick={() => setWriting({ to: "" })}>Compose</button>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Folders">
          {FOLDERS.map((f) => (
            <button key={f.id} role="tab" aria-selected={folder === f.id && !writing} className={`btn sm ${folder === f.id && !writing ? "pri" : ""}`} onClick={() => { setFolder(f.id); setSel(null); setWriting(null); }}>
              {f.label} <span className="opacity-70">{counts[f.id].all}</span>{counts[f.id].unread ? <span className="ml-1 inline-block h-2 w-2 rounded-full bg-[#e2563f]" aria-label={`${counts[f.id].unread} unread`} /> : null}
            </button>
          ))}
        </div>
        {local ? <span className="chip y ml-auto self-center">Sample emails</span> : null}
      </div>
      <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section className={`card flex flex-col !p-2 ${writing ? "max-lg:hidden" : ""}`} aria-label="Email conversations">
          {threads === null ? <p className="faint p-6 text-center text-[13px]">Loading…</p> : null}
          {list.map((t) => (
            <button key={t.id} onClick={() => { setSel(t.id); setWriting(null); if (t.unread) change(t.id, { unread: 0 }).catch(() => undefined); }} aria-current={t.id === open?.id && !writing} className={`flex flex-col gap-0.5 rounded-[14px] p-3 text-left transition-colors ${t.id === open?.id && !writing ? "bg-[#eef8f3]" : "hover:bg-[#f4f8f6]"}`}>
              <span className="flex items-baseline gap-2">
                <b className={`truncate text-[14px] ${t.unread ? "" : "font-semibold"}`}>{t.folder === "sent" ? `To: ${t.people.join(", ") || "—"}` : t.lastFromName || t.lastFrom}</b>
                <span className="faint ml-auto flex-none text-[12px]">{when(t.lastAt)}</span>
              </span>
              <span className={`block truncate text-[13px] ${t.unread ? "font-semibold text-[#14252e]" : ""}`}>{t.subject || "(no subject)"}{t.count > 1 ? <span className="muted"> · {t.count}</span> : null}</span>
              <span className="muted block truncate text-[12.5px]">{t.snippet}</span>
            </button>
          ))}
          {threads !== null && !list.length ? <p className="faint p-6 text-center text-[13px]">Nothing in {FOLDERS.find((f) => f.id === folder)?.label}.</p> : null}
        </section>
        {writing ? (
          <section className="card flex min-w-0 flex-col gap-3" aria-label="New email">
            <div className="flex items-center gap-2">
              <h3 className="mr-auto text-[17px]">New email</h3>
              <button type="button" className="btn sm ghost" onClick={() => setWriting(null)}>Close</button>
            </div>
            <Composer mode="new" initialTo={writing.to} boxes={mail.boxes} onSent={(threadId) => { setWriting(null); setFolder("sent"); setSel(threadId); }} />
          </section>
        ) : open ? <Reader key={open.id} t={open} change={change} jump={sel !== null} /> : <section className="card text-center text-[13.5px]"><p className="muted">No email open.</p><button type="button" className="btn pri sm mx-auto mt-2" onClick={() => setWriting({ to: "" })}>Compose</button></section>}
      </div>
    </div>
  );
}

function Reader({ t, change, jump }: { t: EmailThreadDoc; change: ReturnType<typeof useEmailThreads>["change"]; jump: boolean }) {
  const { state, act } = useStore();
  const msgs = useEmailMessages(t.id);
  const mail = useResend();
  const ref = useRef<HTMLElement>(null);
  const [lead, setLead] = useState("");
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  // On phones the reader sits under the list: bring it into view when someone picks a conversation.
  useEffect(() => {
    if (jump && window.matchMedia("(max-width: 1023px)").matches) ref.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }, [jump]);

  // Whose this is: linked by the team, or matched when it came in (its message on the lead's thread).
  const personId = useMemo(() => t.personId ?? msgs.map((m) => (m.intakeId ? state.messages.find((x) => x.id === inboundMark(m.intakeId!))?.personId : undefined)).find(Boolean), [t.personId, msgs, state.messages]);
  const person = personId ? state.people.find((p) => p.id === personId) : undefined;

  const move = (folder: MailFolder) => change(t.id, { folder }).catch((e) => setNote({ text: (e as Error).message, bad: true }));
  const link = async () => {
    const choice = state.leads.find((l) => l.id === lead);
    if (!choice) return;
    try {
      await change(t.id, { personId: choice.personId, leadId: choice.id });
      act((s, now) => linkEmails(s, choice.id, msgs.filter((m) => m.dir === "in" && !m.spam).map(asIntake), now));
      setNote({ text: "Linked. Their emails are on the lead's thread and count as their reply." });
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    }
  };

  return (
    <section ref={ref} className="card flex min-w-0 flex-col gap-3" aria-label="Email">
      <div className="flex flex-wrap items-start gap-2">
        <h3 className="mr-auto min-w-0 text-[17px] [overflow-wrap:anywhere]">{t.subject || "(no subject)"}{t.sample ? <span className="chip y ml-2 align-middle">Sample</span> : null}</h3>
        <div className="flex flex-wrap gap-1.5">
          {t.folder !== "done" ? <button type="button" className="btn sm" onClick={() => move("done")}>Done</button> : <button type="button" className="btn sm" onClick={() => move("inbox")}>Back to Inbox</button>}
          {t.folder === "spam" ? <button type="button" className="btn sm" onClick={() => move("inbox")}>Not spam</button> : t.folder !== "sent" ? <button type="button" className="btn sm ghost" onClick={() => move("spam")}>Spam</button> : null}
          {t.folder === "inbox" ? <button type="button" className="btn sm ghost" onClick={() => move("other")}>Other</button> : null}
        </div>
      </div>

      {person ? (
        <p className="rounded-[10px] bg-[#eef8f3] px-2.5 py-2 text-[13px]">On <Link className="font-semibold underline" href={`/inbox?p=${person.id}`}>{person.name}</Link>&apos;s thread: their emails here count as their reply.</p>
      ) : t.folder !== "spam" && msgs.some((m) => m.dir === "in") ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[var(--line)] px-2.5 py-2 text-[13px]">
          <span className="mr-auto">Not matched to a lead.</span>
          <label className="sr-only" htmlFor={`lead-${t.id}`}>Lead</label>
          <select id={`lead-${t.id}`} className="input max-w-full sm:w-[260px]" value={lead} onChange={(e) => setLead(e.target.value)}>
            <option value="">Pick a lead…</option>
            {linkChoices(state).map((c) => <option key={c.leadId} value={c.leadId}>{c.label}</option>)}
          </select>
          <button type="button" className="btn sm" disabled={!lead} onClick={link}>Link to a lead</button>
        </div>
      ) : null}

      <ol className="flex flex-col gap-3">
        {msgs.map((m) => (
          <li key={m.id} className={`rounded-[12px] border p-3 ${m.dir === "out" ? "border-[#cfe6db] bg-[#f6fbf8]" : "border-[var(--line)]"}`}>
            <div className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
              <b className="[overflow-wrap:anywhere]">{m.dir === "out" ? `${m.fromName ?? "You"} <${m.from}>` : m.fromName ? `${m.fromName} <${m.from}>` : m.from}</b>
              <span className="faint ml-auto">{when(m.at)}</span>
            </div>
            <div className="faint text-[12px] [overflow-wrap:anywhere]">
              to {m.to.join(", ") || "—"}{m.cc?.length ? ` · cc ${m.cc.join(", ")}` : ""}{m.bcc?.length ? ` · bcc ${m.bcc.join(", ")}` : ""}
              {m.dir === "out" && m.sentBy ? ` · sent by ${m.sentBy}` : ""}{m.dir === "out" ? ` · ${m.sample ? "Sample: not sent" : STATUS[m.status ?? "sending"] ?? m.status}` : ""}
            </div>
            {m.spam ? <p className="mt-1.5 text-[12.5px] font-semibold text-[#b42318]">Looks forged: {m.auth?.dmarc === "fail" ? "DMARC failed" : "SPF and DKIM both failed"}. Don&apos;t click its links or reply with personal details.</p> : null}
            <p className="mt-2 whitespace-pre-wrap text-[14px] [overflow-wrap:anywhere]">{!m.text ? "(No message text.)" : m.spam ? m.text : <Linkify text={m.text} />}</p>
            {m.attachments.length ? <p className="muted mt-2 text-[12.5px]">Attachments (not downloaded to CoBunk): {m.attachments.map((a) => `${a.name}${a.size !== undefined ? ` (${size(a.size)})` : ""}`).join(", ")}</p> : null}
          </li>
        ))}
        {!msgs.length ? <li className="faint text-[13px]">Loading…</li> : null}
      </ol>

      {t.folder !== "spam" && msgs.length ? (
        <Composer key={t.id} thread={t} msgs={msgs} mode="reply" boxes={mail.boxes} personId={personId} />
      ) : null}
      {note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0b7a55]"}`}>{note.text}</p> : null}
    </section>
  );
}

const TABS: { id: ComposeMode; label: string }[] = [{ id: "reply", label: "Reply" }, { id: "replyAll", label: "Reply all" }, { id: "forward", label: "Forward" }];

/**
 * Writing an email: a new one (Compose), or Reply, Reply all and Forward under a conversation.
 * Like Cycle Leads' composer: From, To, Cc and Bcc, a subject, the words, a draft kept while you
 * write, Ctrl+Enter to send, and a plain "why it can't be sent yet" instead of a dead button.
 */
function Composer({ mode: start, thread, msgs = [], boxes, initialTo = "", personId, onSent }: {
  mode: ComposeMode; thread?: EmailThreadDoc; msgs?: EmailMessageDoc[]; boxes: MailboxDoc[]; initialTo?: string; personId?: string; onSent?: (threadId: string) => void;
}) {
  const { state, act } = useStore();
  const mail = useResend();
  const send = useSendEmail();
  const identities = boxes.filter((b) => b.kind === "identity");
  const draftKey = `cobunk:mail-draft:${state.org.id}:${thread?.id ?? "new"}`;
  const ours = useMemo(() => boxes.map((b) => b.address), [boxes]);
  const ourDomains = useMemo(() => (mail.status ? receivingDomains(mail.status).map((d) => d.name) : []), [mail.status]);
  const hasIn = msgs.some((m) => m.dir === "in" && !m.spam);
  const parentFor = useCallback((m: ComposeMode) => answerParent(msgs, m), [msgs]);

  // Who it goes to and the subject, from the email being answered (the server checks them again).
  const seed = useCallback((m: ComposeMode) => {
    const p = parentFor(m);
    if (!p || m === "new") return { to: initialTo, cc: "", subject: "" };
    if (m === "forward") return { to: "", cc: "", subject: forwardSubject(p.subject || thread?.subject || "") };
    const r = answerRecipients(p, m, ours, ourDomains);
    return { to: r.to.join(", "), cc: r.cc.join(", "), subject: replySubject(p.subject || thread?.subject || "") };
  }, [parentFor, initialTo, ours, ourDomains, thread?.subject]);

  const saved = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(draftKey) ?? "null") as { mode: ComposeMode; from: string; to: string; cc: string; bcc: string; subject: string; text: string } | null;
    } catch {
      return null;
    }
  }, [draftKey]);
  const first = saved && (start === "new" || saved.mode !== "new") ? saved : null;
  const [mode, setMode] = useState<ComposeMode>(first?.mode ?? start);
  const [from, setFrom] = useState(first?.from ?? "");
  const [to, setTo] = useState(first?.to ?? seed(start).to);
  const [cc, setCc] = useState(first?.cc ?? seed(start).cc);
  const [bcc, setBcc] = useState(first?.bcc ?? "");
  const [subject, setSubject] = useState(first?.subject ?? seed(start).subject);
  const [text, setText] = useState(first?.text ?? "");
  const [showCc, setShowCc] = useState(!!(first?.cc || first?.bcc || seed(start).cc));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(first ? "earlier" : null);
  const requestId = useRef(newRequestId());

  const box = identities.find((b) => b.id === from) ?? identities.find((b) => b.id === thread?.mailboxId) ?? identities.find((b) => b.isDefault) ?? identities[0];

  // The draft stays in this browser while you write, 1.5 s after the last change.
  useEffect(() => {
    if (!text.trim() && !(mode === "new" && (to.trim() || subject.trim()))) return;
    const id = setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify({ mode, from, to, cc, bcc, subject, text }));
        setSavedAt(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
      } catch {
        /* private window: no draft */
      }
    }, 1500);
    return () => clearTimeout(id);
  }, [draftKey, mode, from, to, cc, bcc, subject, text]);

  const pick = (m: ComposeMode) => {
    setMode(m);
    const s = seed(m);
    setTo(s.to);
    setCc(s.cc);
    setShowCc(showCc || !!s.cc);
    setSubject(s.subject);
    setNote(null);
  };
  const discard = () => {
    try { localStorage.removeItem(draftKey); } catch { /* nothing saved */ }
    const s = seed(mode);
    setText(""); setTo(s.to); setCc(s.cc); setBcc(""); setSubject(s.subject); setSavedAt(null); setNote(null);
    requestId.current = newRequestId();
  };

  const parsed = { to: splitAddresses(to), cc: splitAddresses(cc), bcc: splitAddresses(bcc) };
  const bad = [...parsed.to.bad, ...parsed.cc.bad, ...parsed.bcc.bad];
  const problem = !box ? "Add the address your team sends from in Settings → Integrations → Email." : composeProblem({ mode, to: parsed.to.ok, cc: parsed.cc.ok, bcc: parsed.bcc.ok, subject, text }, bad);

  const go = async () => {
    if (busy) return;
    if (problem) { setNote({ text: problem, bad: true }); if (/Cc|cc/.test(problem)) setShowCc(true); return; }
    setBusy(true);
    setNote(null);
    try {
      const r = await send({ mode, thread, mailbox: box, to: parsed.to.ok, cc: parsed.cc.ok, bcc: parsed.bcc.ok, subject, text, requestId: requestId.current });
      // On the person's records too: the thread's person, or whoever on the records has this address.
      const who = personId ? state.people.find((p) => p.id === personId) : personByEmail(state, [...parsed.to.ok, ...parsed.cc.ok]);
      if (who) {
        act((s, now) => logMessage(s, { id: `msg-${r.id}`, personId: who.id, channel: "email", dir: "out", at: now, subject: subject || (thread ? replySubject(thread.subject) : ""), body: text, via: "sent", ...(r.sample ? { simulated: true as const } : {}) }));
      }
      try { localStorage.removeItem(draftKey); } catch { /* nothing saved */ }
      const all = [...parsed.to.ok, ...parsed.cc.ok, ...parsed.bcc.ok].join(", ");
      setNote({ text: r.sample ? `Sample: shown as sent to ${all}. Nothing was sent.` : `Sending to ${all} from ${box!.address}.` });
      requestId.current = newRequestId();
      const s = seed(mode === "forward" ? "reply" : mode);
      setText(""); setSavedAt(null);
      if (mode === "forward") { setMode("reply"); setTo(s.to); setCc(s.cc); setSubject(s.subject); }
      onSent?.(r.threadId);
    } catch (e) {
      // A refusal is final for this press: a new request id lets the person fix it and try again.
      requestId.current = newRequestId();
      setNote({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };

  const id = thread?.id ?? "new";
  return (
    <form className="flex flex-col gap-2 border-t border-[var(--line)] pt-3" onSubmit={(e) => { e.preventDefault(); go(); }}
      onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); go(); } }}>
      {thread ? (
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Answer">
          {TABS.filter((x) => hasIn || x.id !== "replyAll").map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={mode === x.id} className={`btn sm ${mode === x.id ? "pri" : "ghost"}`} onClick={() => pick(x.id)}>{!hasIn && x.id === "reply" ? "Follow up" : x.label}</button>
          ))}
        </div>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-[64px_minmax(0,1fr)] sm:items-center">
        <label htmlFor={`from-${id}`} className="text-[13px] font-semibold">From</label>
        {identities.length > 1 ? (
          <select id={`from-${id}`} className="input" value={box?.id ?? ""} onChange={(e) => setFrom(e.target.value)}>{identities.map((b) => <option key={b.id} value={b.id}>{b.name} &lt;{b.address}&gt;</option>)}</select>
        ) : box ? <span id={`from-${id}`} className="muted text-[13px] [overflow-wrap:anywhere]">{box.name} &lt;{box.address}&gt;</span>
          : <span id={`from-${id}`} className="muted text-[13px]">Add a sending address in <Link className="underline" href="/settings/integrations">Settings → Integrations</Link>.</span>}
        <label htmlFor={`to-${id}`} className="text-[13px] font-semibold">To</label>
        <div className="flex min-w-0 items-center gap-2">
          <input id={`to-${id}`} className="input min-w-0 flex-1" value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@example.com, another@example.com" autoComplete="email" inputMode="email" autoFocus={!thread} />
          {!showCc ? <button type="button" className="btn sm ghost flex-none" onClick={() => setShowCc(true)}>Cc / Bcc</button> : null}
        </div>
        {showCc ? (
          <>
            <label htmlFor={`cc-${id}`} className="text-[13px] font-semibold">Cc</label>
            <input id={`cc-${id}`} className="input" value={cc} onChange={(e) => setCc(e.target.value)} inputMode="email" />
            <label htmlFor={`bcc-${id}`} className="text-[13px] font-semibold">Bcc</label>
            <input id={`bcc-${id}`} className="input" value={bcc} onChange={(e) => setBcc(e.target.value)} inputMode="email" />
          </>
        ) : null}
        <label htmlFor={`subject-${id}`} className="text-[13px] font-semibold">Subject</label>
        <input id={`subject-${id}`} className="input" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={300} />
      </div>
      <label className="sr-only" htmlFor={`text-${id}`}>Message</label>
      <textarea id={`text-${id}`} className="input !min-h-[150px]" value={text} onChange={(e) => setText(e.target.value)}
        placeholder={mode === "forward" ? "Add a message (optional)…" : mode === "new" ? "Write your email…" : "Write your reply…"} />
      {mode !== "new" ? <p className="faint text-[12px]">{mode === "forward" ? "The email is added under your message." : hasIn ? "Their email is quoted under your reply." : "Your last email is quoted under this one."}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <span className="faint text-[12px]">{savedAt ? (savedAt === "earlier" ? "Draft from earlier" : `Draft saved ${savedAt}`) : "Ctrl + Enter sends"}</span>
        {savedAt || text ? <button type="button" className="btn sm ghost" onClick={discard}>Discard</button> : null}
        <button className="btn pri ml-auto" disabled={busy} aria-disabled={!!problem}>{busy ? "Sending…" : mode === "forward" ? "Forward" : mode === "new" ? "Send" : "Send reply"}</button>
      </div>
      {note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0b7a55]"}`}>{note.text}</p> : null}
    </form>
  );
}
