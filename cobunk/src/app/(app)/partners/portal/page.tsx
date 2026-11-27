"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { addApplicant, bedChoices } from "@/lib/ops-fill";
import { placementLabel } from "@/lib/placement-steps";
import { fmtDate, money, TextField, useToast } from "@/components/ui";

const INCOME = ["VA benefits", "SSI / SSDI", "Job", "Voucher or program", "Other"];

/** What a caseworker sees. Until caseworkers can sign in, you can preview it as any of them and send referrals for them. */
export default function PortalPreview() {
  const { state, act } = useStore();
  const toast = useToast();
  const caseworkers = state.people.filter((p) => p.roles.includes("caseworker"));
  const [cwId, setCwId] = useState(caseworkers[0]?.id ?? "");
  const cw = state.people.find((p) => p.id === cwId);
  const blank = { first: "", last: "", phone: "", by: "", income: "", amount: "", note: "" };
  const [f, setF] = useState(blank);

  // One card per house and opening date, soonest first, so "Open now" never counts beds that aren't.
  const byHouse = new Map<string, { address: string; city: string; price: number; when: string; count: number }>();
  for (const c of bedChoices(state)) {
    const k = `${c.house.id}|${c.when}`;
    const cur = byHouse.get(k);
    if (cur) cur.count += 1;
    else byHouse.set(k, { address: c.house.address, city: c.house.city, price: c.bed.price, when: c.when, count: 1 });
  }
  const cards = Array.from(byHouse.values());
  const mine = state.placements.filter((p) => p.caseworkerId === cwId);
  const ok = f.first.trim() && f.last.trim() && f.phone.trim();

  function send() {
    act((s, now) => addApplicant(s, { name: `${f.first.trim()} ${f.last.trim().slice(0, 1).toUpperCase()}.`, phone: f.phone, textOk: false, source: "referral", caseworkerId: cwId, wantsBy: f.by, note: [f.note.trim(), f.income ? `Income: ${f.income}${f.amount ? ` · $${f.amount}/mo` : ""}` : ""].filter(Boolean).join(" · ") }, now).state);
    setF(blank);
    toast.show("Referral sent. It's on your waitlist as a new placement.");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-[16px] border border-dashed border-[#cfdad5] bg-white/70 p-3 text-[13.5px]">
        <span className="chip y">Preview</span>
        <span className="flex-1">This is what caseworkers see. They get their own sign-in when accounts arrive; until then you can send referrals for them here.</span>
        <label className="field !flex-row items-center gap-2">
          Preview as
          <select className="select !w-auto" value={cwId} onChange={(e) => setCwId(e.target.value)}>
            {caseworkers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company ? ` · ${c.company}` : ""}</option>)}
          </select>
        </label>
      </div>

      <div className="overflow-hidden rounded-[22px] border border-[var(--line)] bg-[#fbfaf6]">
        <header className="flex flex-wrap items-center gap-3 bg-[#14252e] px-6 py-4 text-white">
          <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-[var(--gold)] font-extrabold text-[#4a3300]">{state.org.name[0]}</span>
          <div className="flex-1"><b className="h block text-[16px] text-white">{state.org.name}</b><span className="text-[12px] text-[#8fb3b0]">Partner portal</span></div>
          <span className="text-[12.5px] text-[#cfe3df]">Signed in as {cw?.name}{cw?.company ? ` · ${cw.company}` : ""}</span>
        </header>

        <div className="grid gap-6 p-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <section className="flex flex-col gap-4">
            <div>
              <h2 className="text-[22px]">Open beds</h2>
              <p className="muted text-[14px]">Furnished shared rooms. Utilities, Wi-Fi and monthly deep cleaning included.</p>
            </div>
            <ul className="grid gap-3 md:grid-cols-2">
              {cards.map((c) => (
                <li key={`${c.address}|${c.when}`}className="flex flex-col gap-2 rounded-[16px] border border-[var(--line)] bg-white p-4">
                  <div className="flex items-center justify-between gap-2"><b>{c.city}</b><span className={`chip ${c.when === "Open now" ? "g" : "y"}`}>{c.when}</span></div>
                  <div className="muted text-[13.5px]">{c.count} {c.count === 1 ? "bed" : "beds"} · near {c.address.replace(/^\d+\s*/, "")}</div>
                  <div className="h text-[20px]">{money(c.price)} <span className="muted text-[13px] font-normal">/ month</span></div>
                </li>
              ))}
              {!cards.length ? <li className="muted text-sm">No open beds right now.</li> : null}
            </ul>

            <div className="flex flex-col gap-2">
              <h3>Your referrals</h3>
              <ul className="flex flex-col gap-2">
                {mine.map((p) => {
                  const who = state.people.find((x) => x.id === p.personId);
                  const lab = placementLabel(p);
                  return (
                    <li key={p.id} className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] bg-white p-3 text-[14px]">
                      <b className="flex-1">{who?.name}</b>
                      <span className="faint text-[12.5px]">Sent {fmtDate(p.createdAt.slice(0, 10))}</span>
                      <span className={`chip ${p.status === "moved_in" ? "g" : lab.tone}`}>{p.status === "moved_in" ? "Housed" : lab.text}</span>
                    </li>
                  );
                })}
                {!mine.length ? <li className="muted text-sm">No referrals yet.</li> : null}
              </ul>
              <p className="faint text-[12.5px]">Caseworkers hear from you when things change: open the application and press “Email them an update”.</p>
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-[18px] border border-[var(--line)] bg-white p-5">
            <h3>Refer a client</h3>
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Client first name" value={f.first} onChange={(v) => setF({ ...f, first: v })} required />
              <TextField label="Last initial" value={f.last} onChange={(v) => setF({ ...f, last: v.slice(0, 1) })} required />
            </div>
            <TextField label="Client phone" type="tel" value={f.phone} onChange={(v) => setF({ ...f, phone: v })} required />
            <TextField label="Needs a bed by" type="date" value={f.by} onChange={(v) => setF({ ...f, by: v })} />
            <div className="grid grid-cols-2 gap-3">
              <label className="field">Monthly income source<select className="select" value={f.income} onChange={(e) => setF({ ...f, income: e.target.value })}><option value="">Choose…</option>{INCOME.map((x) => <option key={x}>{x}</option>)}</select></label>
              <TextField label="Monthly income" value={f.amount} onChange={(v) => setF({ ...f, amount: v.replace(/[^\d]/g, "") })} />
            </div>
            <label className="field">Anything we should know<textarea className="textarea" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Prefers ground floor. Can move in any weekday." /></label>
            <p className="faint text-[12.5px]">Please don&apos;t include diagnoses or medical details. We only need what helps us find the right bed.</p>
            <button className="btn pri" disabled={!ok || !cw} onClick={send}>Send referral</button>
          </section>
        </div>
        <div className="faint px-6 pb-4 text-[12px]">Powered by CoBunk</div>
      </div>
      {toast.node}
    </div>
  );
}
