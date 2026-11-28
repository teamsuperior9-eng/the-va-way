"use client";

import { useState } from "react";
import { BLANK_REFERRAL, INCOME, referralProblem, type PartnerPage, type ReferralInput } from "@/lib/partner";
import { fmtDate, money, TextField } from "./ui";

export type Pending = { id: string; name: string; sentOn: string };

/**
 * What a caseworker sees: open beds, their referrals and the referral form. Used by the partner
 * portal itself (/partner) and by the team's preview (Referral partners → Caseworker portal).
 */
export function PartnerPortal({ page, onSend, pending = [], top }: { page: PartnerPage; onSend: (f: ReferralInput) => Promise<void>; pending?: Pending[]; top?: React.ReactNode }) {
  const [f, setF] = useState<ReferralInput>(BLANK_REFERRAL);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const problem = referralProblem(f);

  const send = async () => {
    if (problem) return setNote({ text: problem, bad: true });
    setBusy(true);
    setNote(null);
    try {
      await onSend(f);
      setF(BLANK_REFERRAL);
      setNote({ text: `Referral sent for ${f.first.trim()}. You'll see where it stands under Your referrals.` });
    } catch (e) {
      setNote({ text: (e as Error).message || "That didn't send. Try again.", bad: true });
    } finally {
      setBusy(false);
    }
  };

  const shown = new Set(page.referrals.map((r) => r.id.replace(/^pl-/, "")));
  const waiting = pending.filter((p) => !shown.has(p.id));

  return (
    <div className="overflow-hidden rounded-[22px] border border-[var(--line)] bg-[#fbfaf6]">
      <header className="flex flex-wrap items-center gap-3 bg-[#14252e] px-4 py-4 text-white sm:px-6">
        <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-[var(--gold)] font-extrabold text-[#4a3300]">{page.orgName[0]}</span>
        <div className="flex-1"><b className="h block text-[16px] text-white">{page.orgName}</b><span className="text-[12px] text-[#8fb3b0]">Partner portal</span></div>
        <span className="text-[12.5px] text-[#cfe3df]">{page.name}{page.company ? ` · ${page.company}` : ""}</span>
        {top}
      </header>

      <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="text-[22px]">Open beds</h2>
            <p className="muted text-[14px]">Furnished shared rooms. Utilities, Wi-Fi and monthly deep cleaning included.</p>
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {page.beds.map((c) => (
              <li key={c.key} className="flex flex-col gap-2 rounded-[16px] border border-[var(--line)] bg-white p-4">
                <div className="flex items-center justify-between gap-2"><b>{c.city}</b><span className={`chip ${c.when === "Open now" ? "g" : "y"}`}>{c.when}</span></div>
                <div className="muted text-[13.5px]">{c.count} {c.count === 1 ? "bed" : "beds"} · near {c.near}</div>
                <div className="h text-[20px]">{money(c.price)} <span className="muted text-[13px] font-normal">/ month</span></div>
              </li>
            ))}
            {!page.beds.length ? <li className="muted text-sm">No open beds right now. You can still refer a client: they&apos;ll go on the waitlist.</li> : null}
          </ul>

          <div className="flex flex-col gap-2">
            <h3>Your referrals</h3>
            <ul className="flex flex-col gap-2">
              {waiting.map((p) => (
                <li key={p.id} className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] bg-white p-3 text-[14px]">
                  <b className="flex-1">{p.name}</b>
                  <span className="faint text-[12.5px]">Sent {fmtDate(p.sentOn)}</span>
                  <span className="chip">Sent</span>
                </li>
              ))}
              {page.referrals.map((r) => (
                <li key={r.id} className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] bg-white p-3 text-[14px]">
                  <b className="flex-1">{r.name}</b>
                  <span className="faint text-[12.5px]">Sent {fmtDate(r.sentOn)}</span>
                  <span className={`chip ${r.tone}`}>{r.status}</span>
                </li>
              ))}
              {!page.referrals.length && !waiting.length ? <li className="muted text-sm">No referrals yet.</li> : null}
            </ul>
            <p className="faint text-[12.5px]">{page.orgName} emails you when things change.</p>
          </div>
        </section>

        <section className="flex flex-col gap-3 rounded-[18px] border border-[var(--line)] bg-white p-4 sm:p-5">
          <h3>Refer a client</h3>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Client first name" value={f.first} onChange={(v) => setF({ ...f, first: v })} required />
            <TextField label="Last initial" value={f.last} onChange={(v) => setF({ ...f, last: v.replace(/[^A-Za-z]/g, "").slice(0, 1) })} required />
          </div>
          <TextField label="Client phone" type="tel" value={f.phone} onChange={(v) => setF({ ...f, phone: v })} required />
          <TextField label="Needs a bed by" type="date" value={f.by} onChange={(v) => setF({ ...f, by: v })} />
          <div className="grid grid-cols-2 gap-3">
            <label className="field">Monthly income source<select className="select" value={f.income} onChange={(e) => setF({ ...f, income: e.target.value })}><option value="">Choose…</option>{INCOME.map((x) => <option key={x}>{x}</option>)}</select></label>
            <TextField label="Monthly income" value={f.amount} onChange={(v) => setF({ ...f, amount: v.replace(/[^\d]/g, "").slice(0, 6) })} />
          </div>
          <label className="field">Anything we should know<textarea className="textarea" maxLength={1000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Prefers ground floor. Can move in any weekday." /></label>
          <p className="faint text-[12.5px]">Please don&apos;t include diagnoses or medical details. We only need what helps us find the right bed.</p>
          {note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0f6b4f]"}`}>{note.text}</p> : null}
          <button className="btn pri" disabled={busy || !!problem} onClick={send}>{busy ? "Sending…" : "Send referral"}</button>
        </section>
      </div>
      <div className="faint px-4 pb-4 text-[12px] sm:px-6">Powered by CoBunk</div>
    </div>
  );
}
