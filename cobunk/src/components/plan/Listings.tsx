"use client";

// Listings per platform for one house, filled from its real rooms, prices, move-in dates and rules,
// with the fair housing check. The templates are the company's (settings.listingTemplates); Post on
// Facebook starts its Marketplace and group drafts from the saved ones.

import { useState } from "react";
import Link from "next/link";
import type { House } from "@/lib/types";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { housePhotos, openRooms } from "@/lib/fb-posting";
import {
  DEFAULT_TEMPLATES, LISTING_FIELDS, PLATFORMS, listingFlags, listingFor, saveTemplate, savedTemplate, templateOf, unknownFields,
  type ListingPlatform, type ListingTemplate,
} from "@/lib/listing-templates";
import { useToast } from "@/components/ui";

export function Listings({ h }: { h: House }) {
  const { state, act } = useStore();
  const toast = useToast();
  const [p, setP] = useState<ListingPlatform>("marketplace");
  const [variant, setVariant] = useState(0);
  const [editing, setEditing] = useState<ListingTemplate | null>(null);
  const today = dayString(new Date());
  const open = openRooms(state, today).find((r) => r.houseId === h.id);
  const d = listingFor(state, h, p, today, open?.beds, variant);
  const flags = listingFlags(state, d, p);
  const plat = PLATFORMS.find((x) => x.key === p)!;
  const saved = savedTemplate(state, p);
  const photos = housePhotos(state, h.id).length;
  const fb = p === "marketplace" || p === "fb_group";

  const copy = (text: string, what: string) => { navigator.clipboard?.writeText(text); toast.show(`${what} copied.`); };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Platform">
        {PLATFORMS.map((x) => (
          <button key={x.key} role="tab" aria-selected={p === x.key} className={`chip ${p === x.key ? "dark" : ""}`} onClick={() => { setP(x.key); setEditing(null); setVariant(0); }}>{x.label}</button>
        ))}
      </div>
      <p className="muted text-[13px]">
        {plat.site}. {open ? `${open.beds.length} open ${open.beds.length === 1 ? "bed" : "beds"} from this house's rooms.` : "No bed open in the next two weeks: filled from every priced bed."}
        {" "}{photos ? `${photos} listing ${photos === 1 ? "photo" : "photos"}.` : "No listing photos yet."} <Link className="font-semibold text-[var(--acc-ink)]" href={h.launchId ? `/launch/listing?launch=${h.launchId}` : "/launch/listing"}>Photos &amp; listing shots</Link>
      </p>

      {editing ? (
        <div className="flex flex-col gap-2 rounded-[14px] border border-[var(--line)] p-3">
          <b className="text-[14px]">{plat.label} template, for every house</b>
          <label className="field">Title<input className="input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></label>
          <label className="field">First lines to choose from, one per line<textarea className="input !min-h-[72px]" rows={3} value={editing.heads} onChange={(e) => setEditing({ ...editing, heads: e.target.value })} /></label>
          <label className="field">The rest<textarea className="input !min-h-[180px]" rows={9} value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} /></label>
          <p className="faint text-[12.5px]">Fields: {Object.entries(LISTING_FIELDS).map(([k, v]) => <span key={k} title={v} className="mr-2 whitespace-nowrap font-mono">{`{${k}}`}</span>)}. A line whose field has no value for a house is left out.</p>
          {unknownFields(editing).length ? <p role="alert" className="text-[12.5px] font-semibold text-[#b42318]">Not a field: {unknownFields(editing).map((k) => `{${k}}`).join(", ")}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button className="btn pri" disabled={!editing.body.trim() || unknownFields(editing).length > 0} onClick={() => { act((s) => saveTemplate(s, p, editing)); setEditing(null); toast.show(`${plat.label} template saved.`); }}>Save template</button>
            <button className="btn" onClick={() => setEditing(null)}>Cancel</button>
            {saved ? <button className="btn" onClick={() => { act((s) => saveTemplate(s, p, null)); setEditing(null); toast.show("Back to the starting template."); }}>Use the starting template</button> : null}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 rounded-[14px] border border-[var(--line)] bg-white p-3">
          {d.title ? <b className="text-[14.5px]">{d.title}</b> : null}
          {d.price && p === "marketplace" ? <span className="faint text-[12.5px]">Price field: ${d.price.toLocaleString("en-US")} a month</span> : null}
          <p className="whitespace-pre-wrap text-[13.5px]">{d.text}</p>
        </div>
      )}

      {!editing && flags.length ? (
        <ul className="flex flex-col gap-1 rounded-[12px] bg-[var(--red-l)] p-3 text-[13px]">
          {flags.map((f) => <li key={f.text}><b>&ldquo;{f.text}&rdquo;</b>: {f.why} {f.fix}</li>)}
        </ul>
      ) : null}
      {!editing && d.missing.length ? (
        <p className="faint text-[12.5px]">Left out, nothing to fill in yet: {d.missing.map((k) => LISTING_FIELDS[k]?.toLowerCase() ?? k).join("; ")}.</p>
      ) : null}

      {!editing ? (
        <div className="flex flex-wrap items-center gap-2">
          {d.title ? <button className="btn sm" disabled={flags.length > 0} onClick={() => copy(d.title, "Title")}>Copy title</button> : null}
          <button className="btn sm pri" disabled={flags.length > 0} onClick={() => copy(d.text, "Listing")}>Copy listing</button>
          {p === "fb_group" || templateOf(state, p).heads.split("\n").filter(Boolean).length > 1 ? <button className="btn sm" onClick={() => setVariant((v) => v + 1)}>Another first line</button> : null}
          {fb ? <Link className="btn sm" href="/members/listings">Post on Facebook</Link> : plat.post ? <a className="btn sm" href={plat.post} target="_blank" rel="noreferrer">Open {plat.label.split(" ")[0]}</a> : null}
          <button className="btn sm" onClick={() => setEditing({ ...(saved ?? DEFAULT_TEMPLATES[p]) })}>Edit the template</button>
          <span className="faint text-[12.5px]">{saved ? "Your saved template." : "The starting template."}{fb ? (saved ? " Post on Facebook starts from it." : " Save it to have Post on Facebook start from it.") : ""}</span>
        </div>
      ) : null}
      {toast.node}
    </div>
  );
}
