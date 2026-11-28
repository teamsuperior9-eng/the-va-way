"use client";

// To send: what workflows drafted. A person reads each one, edits it if needed, and presses send.
// Nothing here is sent by itself.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { useOutreach } from "@/lib/contact";
import { quietFor, sampleDraftFor } from "@/lib/ops-contact";
import { quietMessage } from "../../../functions/src/sms";
import type { ToSend } from "@/lib/workflow-types";
import { editToSend, markToSendSent, sendProblem, sendToSendSample, skipToSend } from "@/lib/ops-automations";
import { automationSettings } from "@/lib/workflows";
import { ago, useToast } from "@/components/ui";

export function ToSendView() {
  const { state } = useStore();
  const toast = useToast();
  const [show, setShow] = useState<"waiting" | "done">("waiting");
  const waiting = state.toSend.filter((t) => t.status === "waiting");
  const done = state.toSend.filter((t) => t.status !== "waiting").slice(0, 30);
  const list = show === "waiting" ? waiting : done;
  return (
    <>
      <div>
        <h2>To send</h2>
        <p className="muted mt-0.5 max-w-[70ch] text-[13.5px]">Drafts your workflows wrote. Read each one, change anything you like, and press send. Nothing goes out until you do.</p>
      </div>
      <div className="flex gap-2">
        <button className={`btn sm ${show === "waiting" ? "pri" : ""}`} onClick={() => setShow("waiting")}>Waiting for you · {waiting.length}</button>
        <button className={`btn sm ${show === "done" ? "pri" : ""}`} onClick={() => setShow("done")}>Sent and skipped</button>
      </div>
      {!list.length ? <div className="card muted text-[14px]">{show === "waiting" ? "Nothing waiting. Drafts from your workflows show up here." : "Nothing sent or skipped yet."}</div> : null}
      {list.map((t) => <Draft key={t.id} t={t} onDone={toast.show} />)}
      {toast.node}
    </>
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
  const wf = state.workflows.find((w) => w.id === t.workflowId);
  const local = mode === "local";
  const edited = body !== t.body || subject !== (t.subject ?? "");
  const problem = sendProblem(state, { ...t, body });
  const quiet = t.channel === "text" && p ? quietMessage(quietFor(p, house, new Date())) : null;
  const first = p?.name.split(" ")[0] ?? "them";
  const canServer = !!t.leadId && !local;

  const keep = () => act((s) => editToSend(s, t.id, { body, ...(t.channel === "email" ? { subject } : {}) }));
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const send = () => run(async () => {
    if (edited) keep();
    if (local) {
      act((s, now) => sendToSendSample(editToSend(s, t.id, { body, ...(t.channel === "email" ? { subject } : {}) }), t.id, now));
      onDone(`Sample mode: the ${t.channel} to ${first} is recorded, but nothing was sent.`);
      return;
    }
    if (t.channel === "text") await api.sendText({ leadId: t.leadId!, personId: t.personId, body });
    else await api.emailOwner({ leadId: t.leadId!, personId: t.personId, subject, text: body });
    act((s, now) => markToSendSent(s, t.id, "sent", now));
    onDone(`${t.channel === "text" ? "Text" : "Email"} to ${first} sent.`);
  });
  const copied = () => run(async () => {
    await navigator.clipboard?.writeText(t.channel === "email" ? `${subject}\n\n${body}` : body).catch(() => undefined);
    act((s, now) => markToSendSent(editToSend(s, t.id, { body, ...(t.channel === "email" ? { subject } : {}) }), t.id, "copied", now));
    onDone(`Copied. Logged as sent by you on ${p?.name ?? "their record"}.`);
  });
  const rewrite = () => run(async () => {
    if (!t.leadId || !p) return;
    const instruction = `Follow up on my earlier message. Keep it short, in a ${automationSettings(state).tone.toLowerCase()} voice. Start from this draft: ${body}`;
    const d = local
      ? sampleDraftFor(state, { leadId: t.leadId, personId: p.id, senderName: acc?.me?.name ?? state.org.ownerName ?? "", now: new Date().toISOString(), channel: t.channel, instruction })
      : await api.draft({ leadId: t.leadId, personId: p.id, channel: t.channel, instruction });
    setBody(d.body);
    if (d.subject && t.channel === "email") setSubject(d.subject);
  });

  if (t.status !== "waiting") {
    return (
      <div className="card flex flex-wrap items-center gap-2">
        <span className={`chip ${t.status === "sent" ? "g" : ""}`}>{t.status === "sent" ? "Sent" : "Skipped"}</span>
        <span className="font-semibold">{p?.name ?? "Someone"}</span>
        <span className="muted text-[13px]">{t.channel === "text" ? "Text" : "Email"}{house ? ` · ${house.address}` : ""}{wf ? ` · ${wf.name}` : ""}</span>
        <span className="faint ml-auto text-[12.5px]">{ago(t.doneAt)}</span>
      </div>
    );
  }

  return (
    <div className="card flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="chip b">{t.channel === "text" ? "Text" : "Email"}</span>
        <b>{p?.name ?? "Someone"}</b>
        {house ? <span className="muted text-[13px]">{house.address}</span> : null}
        {t.ai ? <span className="chip">AI can rewrite</span> : null}
        <span className="faint ml-auto text-[12.5px]">{wf ? `${wf.name} · ` : ""}{ago(t.createdAt)}</span>
      </div>
      {t.instead ? <p className="faint text-[12.5px]">An email instead of a text: they haven&apos;t agreed to texts.</p> : null}
      {t.channel === "email" ? <input className="input" aria-label="Subject" value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} /> : null}
      <textarea className="textarea" aria-label="Message" rows={t.channel === "text" ? 3 : 6} maxLength={t.channel === "text" ? 480 : 5000} value={body} onChange={(e) => setBody(e.target.value)} />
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
        {canServer || local ? <button className="btn sm pri" disabled={busy || !!problem || !!quiet} onClick={send}>{busy ? "Sending…" : `Send ${t.channel === "text" ? "text" : "email"}`}</button> : null}
        <button className="btn sm" disabled={busy || !!problem} onClick={copied}>Copy, I&apos;ll send it myself</button>
        {t.ai && t.leadId && automationSettings(state).aiDrafts ? <button className="btn sm" disabled={busy} onClick={rewrite}>Rewrite with AI</button> : null}
        {edited ? <button className="btn sm" disabled={busy} onClick={keep}>{t.flags?.length ? "Check again" : "Save changes"}</button> : null}
        <button className="btn sm ghost" disabled={busy} onClick={() => act((s, now) => skipToSend(s, t.id, now))}>Skip</button>
        {t.leadId ? <Link className="btn sm ghost" href={`/leads?sel=${t.leadId}`}>Open the lead</Link> : null}
        {problem && !t.flags?.length ? <span className="faint text-[12.5px]">{problem}</span> : null}
      </div>
    </div>
  );
}
