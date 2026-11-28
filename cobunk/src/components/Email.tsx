"use client";

// Sending an email from CoBunk: a draft you can edit, a one-press invite email, and how each one did.

import { useState } from "react";
import { useAccount } from "@/lib/cloud/auth";
import { footer, mailState, senderName, useMail, type About, type MailKind } from "@/lib/mail";
import { useStore } from "@/lib/store";
import type { Person } from "@/lib/types";
import { TextField } from "./ui";

/** How one email is doing: sending, sent, or why it didn't go. */
export function MailChip({ id }: { id: string }) {
  const mail = useMail();
  const m = mail.get(id);
  const s = mailState(m, mail.mode);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={`chip ${s.tone}`}>{s.text}</span>
      {m?.error ? <span className="text-[12.5px] text-[#b42318]">{m.error}</span> : null}
    </span>
  );
}

/** Who the email says it's from, and what CoBunk adds at the bottom. */
function useSignature() {
  const { state } = useStore();
  const acc = useAccount();
  const name = acc?.me?.name ?? state.org.ownerName;
  return { from: senderName(state.org.name), footer: footer({ name, orgName: state.org.name }).trim(), replyTo: acc?.me?.email };
}

export function MailNote() {
  const mail = useMail();
  const sig = useSignature();
  return (
    <p className="faint text-[12.5px]">
      From “{sig.from}”. Replies go to {sig.replyTo ?? "you"}. CoBunk adds: “{sig.footer.replace(/^--\s*/, "")}”
      {mail.mode === "local" ? " Sample mode: nothing really leaves this browser." : ""}
    </p>
  );
}

/** An email to one person, ready to edit, then send from CoBunk or copy. */
export function EmailDraft({ person, subject: s0, text: t0, about, onSent, onCancel, sendLabel = "Send email" }: {
  person: Person; subject: string; text: string; about?: About; onSent: (msg: string, mailId?: string) => void; onCancel?: () => void; sendLabel?: string;
}) {
  const mail = useMail();
  const [subject, setSubject] = useState(s0);
  const [text, setText] = useState(t0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const id = await mail.email(person, subject, text, about);
      onSent(mail.mode === "local" ? `Shown as sent to ${person.name}. Sample mode doesn't really send email.` : `Sending to ${person.name}…`, id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const copy = () => {
    navigator.clipboard?.writeText(`${subject}\n\n${text}`);
    onSent(`Copied. Send it to ${person.email ?? person.name} yourself.`);
  };

  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-[var(--line)] bg-[#fbfdfc] p-3">
      <p className="text-[13.5px]"><b>To:</b> {person.name} {person.email ? <span className="muted">({person.email})</span> : <span className="text-[#b42318]">has no email address</span>}</p>
      <TextField label="Subject" value={subject} onChange={setSubject} />
      <label className="field">Message
        <textarea className="textarea min-h-[160px]" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <MailNote />
      {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button className="btn pri" disabled={busy || !person.email || !mail.can("message") || !subject.trim() || !text.trim()} onClick={send}>{busy ? "Sending…" : sendLabel}</button>
        <button className="btn" disabled={!text.trim()} onClick={copy}>Copy instead</button>
        {onCancel ? <button className="btn ghost" onClick={onCancel}>Cancel</button> : null}
      </div>
    </div>
  );
}

/** A button that opens an email draft to someone. With no email address on file, it copies instead. */
export function EmailButton({ person, subject, text, about, label, onSent, small }: {
  person: Person; subject: string; text: string; about?: About; label: string; onSent: (msg: string) => void; small?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  if (!person.email) {
    return (
      <button className={`btn ${small ? "sm" : ""}`} onClick={() => { navigator.clipboard?.writeText(text); onSent(`Copied. ${person.name} has no email on file, so send it yourself.`); }}>
        {label.replace(/^Email/, "Copy")}
      </button>
    );
  }
  if (open) {
    return (
      <div className="w-full">
        <EmailDraft person={person} subject={subject} text={text} about={about} onCancel={() => setOpen(false)} onSent={(m, id) => { setOpen(false); if (id) setSent(id); onSent(m); }} />
      </div>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button className={`btn ${small ? "sm" : ""}`} onClick={() => setOpen(true)}>{label}</button>
      {sent ? <MailChip id={sent} /> : null}
    </span>
  );
}

/** Emails an invite in one press: the text is CoBunk's, the address is the invite's. */
export function InviteEmailButton({ kind, inviteEmail, subject, text, onDone }: {
  kind: Extract<MailKind, "invite" | "memberInvite" | "partnerInvite">; inviteEmail: string; subject: string; text: string; onDone: (msg: string) => void;
}) {
  const mail = useMail();
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!mail.can(kind)) return null;
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      setSent(await mail.send({ kind, inviteEmail, subject, text }));
      onDone(`Sending the invite to ${inviteEmail}…`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button className="btn sm pri" disabled={busy} onClick={send}>{busy ? "Sending…" : sent ? "Send again" : "Email the invite"}</button>
      {sent ? <MailChip id={sent} /> : null}
      {error ? <span role="alert" className="text-[12.5px] font-semibold text-[#b42318]">{error}</span> : null}
    </span>
  );
}
