"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { postCheck } from "@/lib/grow";
import { markPostMessaged, savePost, updatePost } from "@/lib/ops-grow";
import type { FbPost } from "@/lib/types";
import { TextField, fmtDate, money } from "@/components/ui";

/** A Facebook post: what it says, the deal check, your first message, and making it a lead. */
export function PostPanel({ p, onDone }: { p: FbPost; onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const ck = postCheck(state, p);
  const [draft, setDraft] = useState(p.draft ?? "");
  const [saving, setSaving] = useState(false);
  const [address, setAddress] = useState("");
  const [owner, setOwner] = useState(p.author);
  const [phone, setPhone] = useState(p.phone ?? "");
  const [email, setEmail] = useState(p.email ?? "");
  const lead = state.leads.find((l) => l.id === p.leadId);
  const house = state.houses.find((h) => h.id === lead?.houseId);
  return (
    <section className="card flex min-w-0 flex-col gap-4" aria-label={p.title}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="mr-auto">
          <h3>{p.title}</h3>
          <p className="muted text-[13.5px]">{[p.bedrooms ? `${p.bedrooms} bd` : "", p.bathrooms ? `${p.bathrooms} ba` : "", p.area, p.where].filter(Boolean).join(" · ")} · by {p.author} · found {fmtDate(p.foundOn)}</p>
        </div>
        <span className="h text-[22px]">{p.rent ? `${money(p.rent)}/mo` : "Rent?"}</span>
      </div>
      <blockquote className="rounded-[14px] bg-[#f6f8f7] p-3 text-[14px] italic">&ldquo;{p.text}&rdquo;</blockquote>
      <div className="grid gap-3">
        <div className="rounded-[14px] border border-[var(--line)] p-3"><span className={`chip ${ck.tone}`}>{ck.label}{ck.profit && ck.profit > 0 ? ` · about ${money(ck.profit)}/mo` : ""}</span><p className="muted mt-1.5 text-[13px]">{ck.why}</p></div>
        <div className="rounded-[14px] border border-[var(--line)] p-3"><b className="text-[13.5px]">Contact</b><p className="muted mt-1 text-[13px]">{p.phone || p.email ? `${[p.phone, p.email].filter(Boolean).join(" · ")} from the post.` : "Facebook message only. Ask for a phone number in your first message."}</p></div>
      </div>

      {p.who !== "not_house" ? (
        <>
          <label className="field">First message (a template: read it and make it yours)
            <textarea className="input min-h-[110px] py-2" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft !== p.draft) act((s) => updatePost(s, p.id, { draft })); }} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="btn" disabled={!draft.trim()} onClick={() => { navigator.clipboard?.writeText(draft); onDone("Copied. Paste it into Facebook Messenger and send it yourself."); }}>Copy for Facebook</button>
            {p.url ? <a className="btn" href={p.url} target="_blank" rel="noreferrer">Open the post</a> : <span className="faint self-center text-[12.5px]">{p.sample ? "Sample post: no link." : "No link saved."}</span>}
            {p.status !== "messaged" ? <button className="btn pri" onClick={() => { act((s, now) => markPostMessaged(s, p.id, now)); onDone("Marked as messaged."); }}>I sent it</button> : <span className="chip y self-center">Messaged</span>}
          </div>
        </>
      ) : <p className="muted text-[14px]">This post rents a single room, not a whole house, so it was skipped.</p>}

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3">
        {lead ? (
          <span className="text-[14px]">In your leads{house ? <> as <b>{house.address}</b></> : null}. Seeing this post again won&apos;t make a copy.</span>
        ) : p.who !== "not_house" ? (
          <button className="btn sm pri" onClick={() => setSaving(!saving)}>Make it a lead</button>
        ) : null}
        <span className="mr-auto" />
        {p.status === "skipped" ? <button className="btn sm ghost" onClick={() => act((s) => updatePost(s, p.id, { status: p.leadId ? "saved" : "new" }))}>Restore</button> : !lead ? <button className="btn sm ghost" onClick={() => { act((s) => updatePost(s, p.id, { status: "skipped" })); onDone("Skipped."); }}>Not a fit</button> : null}
      </div>
      {saving && !lead ? (
        <div className="grid gap-3 rounded-[14px] border border-[var(--acc)] p-3">
          <TextField label="Address or street" value={address} onChange={setAddress} placeholder="Ask them if the post doesn't say" required />
          <TextField label="Owner name" value={owner} onChange={setOwner} />
          <TextField label="Phone" value={phone} onChange={setPhone} />
          <TextField label="Email" value={email} onChange={setEmail} />
          <button className="btn pri self-end" disabled={!address.trim()} onClick={() => { act((s, now) => savePost(s, p.id, { address: address.trim(), ownerName: owner.trim(), phone: phone.trim(), email: email.trim() }, now)); setSaving(false); onDone("Now a lead, ready to call."); }}>Save lead</button>
        </div>
      ) : null}
    </section>
  );
}
