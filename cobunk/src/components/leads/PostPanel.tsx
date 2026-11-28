"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { postCheck } from "@/lib/grow";
import { postSite, savePost, updatePost } from "@/lib/ops-grow";
import { listingUrlOf, postMessaged } from "@/lib/follow-ups";
import { CopyOpen } from "./CopyOpen";
import type { FbPost } from "@/lib/types";
import { TextField, fmtDate, money } from "@/components/ui";
import { ListingOwner } from "./ListingOwner";

/** A Facebook post: what it says, the deal check, your first message, and making it a lead. */
export function PostPanel({ p, onDone }: { p: FbPost; onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const ck = postCheck(state, p);
  const [draft, setDraft] = useState(p.draft ?? "");
  const [saving, setSaving] = useState(false);
  const [address, setAddress] = useState(p.address ?? "");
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
        <div className="rounded-[14px] border border-[var(--line)] p-3"><b className="text-[13.5px]">Contact</b><p className="muted mt-1 text-[13px]">{p.phone || p.email ? `${[p.phone, p.email].filter(Boolean).join(" · ")} from the post.` : (p.site && p.site !== "facebook" ? `No phone or email in the listing. Reply on ${postSite(p)} and ask for a number.` : "Facebook message only. Ask for a phone number in your first message.")}</p></div>
        {p.site ? <div className={`rounded-[14px] border p-3 ${p.who === "agent" ? "border-[#f1b5b5] bg-[var(--red-l)]" : "border-[var(--line)]"}`}><b className="text-[13.5px]">Listed by: {p.who === "agent" ? "an agent or management" : p.who === "not_house" ? "someone renting a single room" : p.whoFrom ? "a private owner" : "not stated"}</b><p className="muted mt-1 text-[13px]">{p.whoFrom ? <>The listing says &ldquo;{p.whoFrom}&rdquo;.</> : "The listing didn't say. Ask in your first message."}{p.who === "agent" ? " The course contacts private owners only: skip it unless the owner answers you directly." : ""}</p></div> : null}
        {p.address && p.who !== "not_house" ? <ListingOwner address={[p.address, p.city, p.state, p.zip].filter(Boolean).join(", ")} /> : null}
      </div>

      {p.who !== "not_house" ? (
        <>
          <label className="field">First message (a template: read it and make it yours)
            <textarea className="input min-h-[110px] py-2" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => { if (draft !== p.draft) act((s) => updatePost(s, p.id, { draft })); }} />
          </label>
          <div className="flex flex-wrap items-start gap-2">
            <CopyOpen text={draft} url={listingUrlOf(undefined, p)} where={p.site && p.site !== "facebook" ? "the listing" : "the post"} disabled={!draft.trim()} onCopied={onDone}
              onSent={() => { if (draft !== p.draft) act((s) => updatePost(s, p.id, { draft })); act((s, now) => postMessaged(s, p.id, now)); onDone("Logged. Nudges are set for day 2 and day 5 if they don't answer."); }} />
            {p.status !== "messaged" ? <button className="btn" onClick={() => { act((s, now) => postMessaged(s, p.id, now)); onDone("Marked as messaged. Nudges are set for day 2 and day 5."); }}>I sent it</button> : <span className="chip y self-center">Messaged</span>}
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
        {p.status === "skipped" ? <button className="btn sm ghost" onClick={() => act((s) => updatePost(s, p.id, { status: p.leadId ? "saved" : "new" }))}>Restore</button> : !lead ? <button className="btn sm ghost" onClick={() => { act((s) => updatePost(s, p.id, { status: "skipped" })); onDone("Skipped."); }}>{p.who === "agent" ? "Skip: not a private owner" : "Not a fit"}</button> : null}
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
