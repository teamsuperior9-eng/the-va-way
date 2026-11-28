"use client";

// Inbox → Email: the conversations the company's own Resend account received, by folder, with a
// reader and Reply. A reply is sent only when a person presses Send. Emails are shown as plain
// text: no HTML, no remote images, attachments listed by name and size (not downloaded).

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { logMessage } from "@/lib/ops-run";
import { inboundMark, linkChoices, linkEmails } from "@/lib/inbound-email";
import { folderCounts, useEmailMessages, useEmailThreads, useResend, useSendReply } from "@/lib/resend-store";
import { relayOf, type InboundEmailDoc } from "../../functions/src/inbound";
import { FOLDERS, replySubject, type EmailMessageDoc, type EmailThreadDoc, type MailFolder } from "../../functions/src/mail-model";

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

export function EmailInbox() {
  const { threads, change, local } = useEmailThreads();
  const mail = useResend();
  const [folder, setFolder] = useState<MailFolder>("inbox");
  const [sel, setSel] = useState<string | null>(null);
  const counts = folderCounts(threads ?? []);
  const list = (threads ?? []).filter((t) => t.folder === folder);
  const open = (threads ?? []).find((t) => t.id === (sel ?? list[0]?.id));
  const notSetUp = !local && mail.status && !mail.status.connected;

  return (
    <div className="flex flex-col gap-3">
      {notSetUp ? <p className="card text-[13.5px]">Email isn&apos;t connected yet. An owner connects your company&apos;s Resend account in <Link className="underline" href="/settings/integrations">Settings → Integrations</Link>.</p> : null}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Folders">
        {FOLDERS.map((f) => (
          <button key={f.id} role="tab" aria-selected={folder === f.id} className={`btn sm ${folder === f.id ? "pri" : ""}`} onClick={() => { setFolder(f.id); setSel(null); }}>
            {f.label} <span className="opacity-70">{counts[f.id].all}</span>{counts[f.id].unread ? <span className="ml-1 inline-block h-2 w-2 rounded-full bg-[#e2563f]" aria-label={`${counts[f.id].unread} unread`} /> : null}
          </button>
        ))}
        {local ? <span className="chip y ml-auto self-center">Sample emails</span> : null}
      </div>
      <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section className="card flex flex-col !p-2" aria-label="Email conversations">
          {threads === null ? <p className="faint p-6 text-center text-[13px]">Loading…</p> : null}
          {list.map((t) => (
            <button key={t.id} onClick={() => { setSel(t.id); if (t.unread) change(t.id, { unread: 0 }).catch(() => undefined); }} aria-current={t.id === open?.id} className={`flex flex-col gap-0.5 rounded-[14px] p-3 text-left transition-colors ${t.id === open?.id ? "bg-[#eef8f3]" : "hover:bg-[#f4f8f6]"}`}>
              <span className="flex items-baseline gap-2">
                <b className={`truncate text-[14px] ${t.unread ? "" : "font-semibold"}`}>{t.lastFromName || t.lastFrom}</b>
                <span className="faint ml-auto flex-none text-[12px]">{when(t.lastAt)}</span>
              </span>
              <span className={`block truncate text-[13px] ${t.unread ? "font-semibold text-[#14252e]" : ""}`}>{t.subject || "(no subject)"}{t.count > 1 ? <span className="muted"> · {t.count}</span> : null}</span>
              <span className="muted block truncate text-[12.5px]">{t.snippet}</span>
            </button>
          ))}
          {threads !== null && !list.length ? <p className="faint p-6 text-center text-[13px]">Nothing in {FOLDERS.find((f) => f.id === folder)?.label}.</p> : null}
        </section>
        {open ? <Reader key={open.id} t={open} change={change} jump={sel !== null} /> : <section className="card text-center text-[13.5px]"><p className="muted">No email open.</p></section>}
      </div>
    </div>
  );
}

function Reader({ t, change, jump }: { t: EmailThreadDoc; change: ReturnType<typeof useEmailThreads>["change"]; jump: boolean }) {
  const { state, act } = useStore();
  const msgs = useEmailMessages(t.id);
  const mail = useResend();
  const send = useSendReply();
  const ref = useRef<HTMLElement>(null);
  const identities = mail.boxes.filter((b) => b.kind === "identity");
  const [from, setFrom] = useState("");
  const [text, setText] = useState("");
  const [lead, setLead] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  // On phones the reader sits under the list: bring it into view when someone picks a conversation.
  useEffect(() => {
    if (jump && window.matchMedia("(max-width: 1023px)").matches) ref.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }, [jump]);

  // Whose this is: linked by the team, or matched when it came in (its message on the lead's thread).
  const personId = useMemo(() => t.personId ?? msgs.map((m) => (m.intakeId ? state.messages.find((x) => x.id === inboundMark(m.intakeId!))?.personId : undefined)).find(Boolean), [t.personId, msgs, state.messages]);
  const person = personId ? state.people.find((p) => p.id === personId) : undefined;
  const parent = [...msgs].reverse().find((m) => m.dir === "in" && !m.spam);
  const to = parent ? (parent.replyTo || parent.from) : "";
  const box = identities.find((b) => b.id === from) ?? identities.find((b) => b.id === t.mailboxId) ?? identities.find((b) => b.isDefault) ?? identities[0];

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
  const reply = async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await send(t, text, box, to);
      if (personId) {
        act((s, now) => logMessage(s, { id: `msg-${r.id}`, personId, channel: "email", dir: "out", at: now, subject: replySubject(t.subject), body: text, via: "sent", ...(r.sample ? { simulated: true as const } : {}) }));
      }
      setText("");
      setNote({ text: r.sample ? `Sample: shown as sent to ${to}. Nothing was sent.` : `Sending to ${to} from ${box?.address}.` });
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section ref={ref} className="card flex min-w-0 flex-col gap-3" aria-label="Email">
      <div className="flex flex-wrap items-start gap-2">
        <h3 className="mr-auto min-w-0 text-[17px] [overflow-wrap:anywhere]">{t.subject || "(no subject)"}{t.sample ? <span className="chip y ml-2 align-middle">Sample</span> : null}</h3>
        <div className="flex flex-wrap gap-1.5">
          {t.folder !== "done" ? <button type="button" className="btn sm" onClick={() => move("done")}>Done</button> : <button type="button" className="btn sm" onClick={() => move("inbox")}>Back to Inbox</button>}
          {t.folder === "spam" ? <button type="button" className="btn sm" onClick={() => move("inbox")}>Not spam</button> : <button type="button" className="btn sm ghost" onClick={() => move("spam")}>Spam</button>}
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
            <div className="faint text-[12px] [overflow-wrap:anywhere]">to {m.to.join(", ") || "—"}{m.dir === "out" && m.sentBy ? ` · sent by ${m.sentBy}` : ""}{m.dir === "out" ? ` · ${m.sample ? "Sample: not sent" : STATUS[m.status ?? "sending"] ?? m.status}` : ""}</div>
            {m.spam ? <p className="mt-1.5 text-[12.5px] font-semibold text-[#b42318]">Looks forged: {m.auth?.dmarc === "fail" ? "DMARC failed" : "SPF and DKIM both failed"}. Don&apos;t click its links or reply with personal details.</p> : null}
            <p className="mt-2 whitespace-pre-wrap text-[14px] [overflow-wrap:anywhere]">{m.text || "(No message text.)"}</p>
            {m.attachments.length ? <p className="muted mt-2 text-[12.5px]">Attachments (not downloaded to CoBunk): {m.attachments.map((a) => `${a.name}${a.size !== undefined ? ` (${size(a.size)})` : ""}`).join(", ")}</p> : null}
          </li>
        ))}
        {!msgs.length ? <li className="faint text-[13px]">Loading…</li> : null}
      </ol>

      {t.folder !== "spam" && parent ? (
        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) reply(); }}>
          <label className="field">Reply to {to}
            <textarea className="input min-h-[110px]" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {identities.length > 1 ? (
              <label className="flex items-center gap-1.5 text-[13px]">From
                <select className="input" value={box?.id ?? ""} onChange={(e) => setFrom(e.target.value)}>{identities.map((b) => <option key={b.id} value={b.id}>{b.name} &lt;{b.address}&gt;</option>)}</select>
              </label>
            ) : box ? <span className="muted text-[13px] [overflow-wrap:anywhere]">From {box.name} &lt;{box.address}&gt;</span> : <span className="muted text-[13px]">Add a sending address in <Link className="underline" href="/settings/integrations">Settings → Integrations</Link>.</span>}
            <button className="btn pri ml-auto" disabled={busy || !text.trim() || !box}>{busy ? "Sending…" : "Send"}</button>
          </div>
        </form>
      ) : null}
      {note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0b7a55]"}`}>{note.text}</p> : null}
    </section>
  );
}
