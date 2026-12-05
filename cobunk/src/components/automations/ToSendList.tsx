"use client";

// To send: everything your workflows and the AI wrote, as one flow.
//   Waiting for you      drafts a person reads, edits and sends (new owners, anything sensitive,
//                        anything the checks stopped), each with the reason it waits for a person
//   Going out by itself  queued sends to people already working with you; stop any of them
//   Sent                 what went, who sent it (the automation, the AI, or a person)
//   Didn't send          what failed, with why: try again, or make it a draft

import { toSendInScope } from "@/lib/auto-scope";
import { useAutoScope } from "./scope";
import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { useOutreach } from "@/lib/contact";
import { quietFor, sampleDraftFor } from "@/lib/ops-contact";
import { quietMessage } from "../../../functions/src/sms";
import type { ToSend } from "@/lib/workflow-types";
import { editToSend, holdToSend, markToSendSent, queueToSendSample, sendProblem, sendToSendSample, skipToSend } from "@/lib/ops-automations";
import { automationSettings } from "@/lib/workflows";
import { docChoice } from "@/lib/auto-docs";
import { sourceOf } from "@/lib/campaign-send";
import { ago, useToast } from "@/components/ui";

type Stage = "waiting" | "queued" | "sent" | "failed";

const STAGE: Record<Stage, { label: string; hint: string; icon: string; tone: string }> = {
  waiting: { label: "Waiting for you", hint: "A person reads and sends", icon: "M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z", tone: "gold" },
  queued: { label: "Going out by itself", hint: "To people already working with you", icon: "M13 2L4 14h7l-1 8 9-12h-7z", tone: "mint" },
  sent: { label: "Sent", hint: "The last 30", icon: "M20 6L9 17l-5-5", tone: "ink" },
  failed: { label: "Didn't send", hint: "Try again, or make it a draft", icon: "M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z", tone: "red" },
};

function Glyph({ d }: { d: string }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

/** The four stages as a flow: drafts and sends come in from your workflows and the AI, and move along it. */
function Flow({ counts, show, onShow }: { counts: Record<Stage, number>; show: Stage; onShow: (s: Stage) => void }) {
  const node = (k: Stage) => (
    <button key={k} type="button" className={`ts-node ${STAGE[k].tone} ${show === k ? "on" : ""}`} aria-pressed={show === k} onClick={() => onShow(k)}>
      <span className="ts-ic"><Glyph d={STAGE[k].icon} /></span>
      <span className="min-w-0"><span className="block text-[13.5px] font-bold">{STAGE[k].label}</span><span className="block text-[11.5px] opacity-80">{STAGE[k].hint}</span></span>
      <span className="ts-ct">{counts[k]}</span>
    </button>
  );
  return (
    <div className="ts-wrap"><div className="ts-flow" role="group" aria-label="To send, by stage">
      <div className="ts-src"><span className="ts-ic"><Glyph d="M4 6h16M4 12h16M4 18h10" /></span><span><b>Your workflows</b><br />and the AI&apos;s answers</span></div>
      <div className="ts-fork" aria-hidden="true"><span /><span /></div>
      <div className="ts-lanes">
        <div className="ts-lane">{node("waiting")}<span className="ts-arrow" aria-hidden="true" /><span className="ts-join faint">you press Send</span></div>
        <div className="ts-lane">{node("queued")}<span className="ts-arrow" aria-hidden="true" />{node("sent")}{counts.failed ? <><span className="ts-arrow r" aria-hidden="true" />{node("failed")}</> : null}</div>
      </div>
    </div></div>
  );
}

export function ToSendView() {
  const { state } = useStore();
  const scope = useAutoScope();
  const toast = useToast();
  const [show, setShow] = useState<Stage>("waiting");
  const by = (k: Stage) => state.toSend.filter((t) => toSendInScope(state, scope, t) && (k === "sent" ? t.status === "sent" || t.status === "skipped" : t.status === k));
  const counts = { waiting: by("waiting").length, queued: by("queued").length, sent: by("sent").length, failed: by("failed").length };
  const list = show === "sent" ? by("sent").slice(0, 30) : by(show);
  const empty: Record<Stage, string> = {
    waiting: "Nothing waiting. Drafts for new owners, and anything that needs a person, show up here.",
    queued: "Nothing going out right now. Send steps queue here for a moment, then go.",
    sent: "Nothing sent yet.",
    failed: "Everything went.",
  };
  return (
    <>
      <div>
        <h2>To send</h2>
        <p className="muted mt-0.5 max-w-[72ch] text-[13.5px]">What your workflows and the AI wrote. To people already working with you, it goes by itself. To new owners, and anything sensitive, it waits here for a person.</p>
      </div>
      <Flow counts={counts} show={show} onShow={setShow} />
      {!list.length ? <div className="card muted text-[14px]">{empty[show]}</div> : null}
      {list.map((t) => (t.status === "waiting" ? <Draft key={t.id} t={t} onDone={toast.show} /> : <Done key={t.id} t={t} onDone={toast.show} />))}
      {toast.node}
    </>
  );
}

/** What it's about, in one line: who, how, where, which workflow (or the AI). */
function Head({ t }: { t: ToSend }) {
  const { state } = useStore();
  const p = state.people.find((x) => x.id === t.personId);
  const house = state.houses.find((h) => h.id === t.houseId);
  const wf = sourceOf(state, t);
  const doc = t.doc ? docChoice(state, t.doc) : undefined;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="chip b">{t.doc ? "Document" : t.channel === "text" ? "Text" : "Email"}</span>
      <b>{p?.name ?? "Someone"}</b>
      {house ? <span className="muted text-[13px]">{house.address}</span> : null}
      {doc ? <span className="chip">{doc.title}</span> : null}
      {t.replyTo ? <span className="chip g">AI answer</span> : t.ai ? <span className="chip">AI writes it</span> : null}
      <span className="faint ml-auto text-[12.5px]">{t.replyTo ? "Answers their message · " : wf ? `${wf.name} · ` : ""}{ago(t.createdAt)}</span>
    </div>
  );
}

function Why({ note, tone = "gold" }: { note?: string; tone?: "gold" | "red" | "plain" }) {
  if (!note) return null;
  const cls = tone === "red" ? "bg-[var(--red-l)] text-[#9b1c1c]" : tone === "gold" ? "bg-[var(--gold-l)] text-[var(--gold-ink)]" : "bg-[var(--paper)] text-[var(--muted)]";
  return <p className={`rounded-[10px] px-3 py-1.5 text-[13px] ${cls}`}>{note}</p>;
}

/** Going out by itself, sent, skipped, or didn't send. */
function Done({ t, onDone }: { t: ToSend; onDone: (m: string) => void }) {
  const { act, mode } = useStore();
  const api = useOutreach();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const retry = async () => {
    setBusy(true);
    setError(null);
    try { await api.sendToSend({ id: t.id, body: t.body, subject: t.subject }); onDone("Sent."); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const hold = () => { act((s) => holdToSend(s, t.id)); onDone("Stopped. It's a draft in Waiting for you."); };
  return (
    <div className="card flex flex-col gap-2">
      <Head t={t} />
      {t.subject ? <div className="text-[13.5px] font-semibold">{t.subject}</div> : null}
      <p className="ts-body">{t.body}</p>
      {t.status === "failed" ? <Why note={t.note} tone="red" /> : t.status === "queued" ? <Why note={t.note ?? "Going out in a moment."} tone="plain" /> : t.note ? <p className="faint text-[12.5px]">{t.note}</p> : null}
      {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        {t.status === "sent" || t.status === "skipped" ? <span className={`chip ${t.status === "sent" ? "g" : ""}`}>{t.status === "sent" ? "Sent" : "Skipped"} {ago(t.doneAt)}</span> : null}
        {t.status === "failed" && !t.leadId && mode !== "local" ? <button className="btn sm pri" disabled={busy} onClick={retry}>{busy ? "Sending…" : "Try again"}</button> : null}
        {t.status === "queued" || t.status === "failed" ? <button className="btn sm" disabled={busy} onClick={hold}>{t.status === "queued" ? "Stop, make it a draft" : "Make it a draft"}</button> : null}
        {t.status === "failed" ? <button className="btn sm ghost" disabled={busy} onClick={() => act((s, now) => skipToSend(s, t.id, now))}>Skip</button> : null}
        <Link className="btn sm ghost ml-auto" href={`/people/${t.personId}`}>Open their record</Link>
      </div>
    </div>
  );
}

function Draft({ t, onDone }: { t: ToSend; onDone: (m: string) => void }) {
  const { state, act, mode } = useStore();
  const acc = useAccount();
  const api = useOutreach();
  const [body, setBody] = useState(t.body);
  const [subject, setSubject] = useState(t.subject ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const p = state.people.find((x) => x.id === t.personId);
  const house = state.houses.find((h) => h.id === t.houseId);
  const local = mode === "local";
  const edited = body !== t.body || subject !== (t.subject ?? "");
  const problem = sendProblem(state, { ...t, body });
  const quiet = t.channel === "text" && p ? quietMessage(quietFor(p, house, new Date())) : null;
  const first = p?.name.split(" ")[0] ?? "them";
  const email = t.channel === "email";
  const what = t.doc ? "document" : email ? "email" : "text";

  const keep = () => act((s) => editToSend(s, t.id, { body, ...(email ? { subject } : {}) }));
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const send = () => run(async () => {
    const words = { body, ...(email ? { subject } : {}) };
    if (local) {
      if (t.doc) act((s) => queueToSendSample(editToSend(s, t.id, words), t.id, words));
      else act((s, now) => sendToSendSample(editToSend(s, t.id, words), t.id, now));
      onDone(`Sample mode: the ${what} to ${first} is recorded, but nothing was sent.`);
      return;
    }
    if (t.leadId) {
      if (edited) keep();
      if (t.channel === "text") await api.sendText({ leadId: t.leadId, personId: t.personId, body });
      else await api.emailOwner({ leadId: t.leadId, personId: t.personId, subject, text: body });
      act((s, now) => markToSendSent(s, t.id, "sent", now));
    } else {
      await api.sendToSend({ id: t.id, ...words });
    }
    onDone(`${t.doc ? "Document" : email ? "Email" : "Text"} to ${first} sent.`);
  });
  const copied = () => run(async () => {
    await navigator.clipboard?.writeText(email ? `${subject}\n\n${body}` : body).catch(() => undefined);
    act((s, now) => markToSendSent(editToSend(s, t.id, { body, ...(email ? { subject } : {}) }), t.id, "copied", now));
    onDone(`Copied. Logged as sent by you on ${p?.name ?? "their record"}.`);
  });
  const rewrite = () => run(async () => {
    if (!t.leadId || !p) return;
    const instruction = `Follow up on my earlier message. Keep it short, in a ${automationSettings(state).tone.toLowerCase()} voice. Start from this draft: ${body}`;
    const d = local
      ? sampleDraftFor(state, { leadId: t.leadId, personId: p.id, senderName: acc?.me?.name ?? state.org.ownerName ?? "", now: new Date().toISOString(), channel: t.channel, instruction })
      : await api.draft({ leadId: t.leadId, personId: p.id, channel: t.channel, instruction });
    setBody(d.body);
    if (d.subject && email) setSubject(d.subject);
  });

  return (
    <div className="card flex flex-col gap-2.5">
      <Head t={t} />
      <Why note={t.note} />
      {t.instead ? <p className="faint text-[12.5px]">An email instead of a text: they haven&apos;t agreed to texts.</p> : null}
      {email ? <input className="input" aria-label="Subject" value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} /> : null}
      <textarea className="textarea" aria-label="Message" rows={email ? 6 : 3} maxLength={email ? 5000 : 480} value={body} onChange={(e) => setBody(e.target.value)} />
      {t.doc ? <p className="faint text-[12.5px]">CoBunk makes the document with their details and puts their private signing link where {"{signing_link}"} is.</p> : null}
      {t.flags?.length ? (
        <div role="alert" className="rounded-[12px] bg-[var(--red-l)] px-3 py-2 text-[13px] text-[#9b1c1c]">
          <b>Fair housing and wording check:</b>
          <ul className="mt-1 list-disc pl-5">{t.flags.map((f) => <li key={f.text}>“{f.text}”: {f.why} {f.fix}</li>)}</ul>
          {edited ? <p className="mt-1">Press Check again after your changes.</p> : null}
        </div>
      ) : null}
      {quiet ? <p className="rounded-[10px] bg-[var(--gold-l)] px-3 py-1.5 text-[13px] text-[var(--gold-ink)]">{quiet}</p> : null}
      {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn sm pri" disabled={busy || !!problem || !!quiet || (edited && !!t.flags?.length)} onClick={send}>{busy ? "Sending…" : `Send ${what}`}</button>
        {!t.doc ? <button className="btn sm" disabled={busy || !!problem} onClick={copied}>Copy, I&apos;ll send it myself</button> : null}
        {t.ai && t.leadId && automationSettings(state).aiDrafts ? <button className="btn sm" disabled={busy} onClick={rewrite}>Rewrite with AI</button> : null}
        {edited ? <button className="btn sm" disabled={busy} onClick={keep}>{t.flags?.length ? "Check again" : "Save changes"}</button> : null}
        <button className="btn sm ghost" disabled={busy} onClick={() => act((s, now) => skipToSend(s, t.id, now))}>Skip</button>
        {t.leadId ? <Link className="btn sm ghost" href={`/leads?sel=${t.leadId}`}>Open the lead</Link> : <Link className="btn sm ghost" href={`/people/${t.personId}`}>Open their record</Link>}
        {t.doc ? <Link className="btn sm ghost" href="/documents">Documents</Link> : null}
        {problem && !t.flags?.length ? <span className="faint text-[12.5px]">{problem}</span> : null}
      </div>
    </div>
  );
}
