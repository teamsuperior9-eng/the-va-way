"use client";

// Post on Facebook › Marketplace form: the book's "Property for rent" form (Chapter 4.1), field by field. The
// helper fills these in. The fixed ones are the book's; the address for each city and the coming-soon listing
// (price, people, wording) are yours.

import { Fragment, useState } from "react";
import { useStore } from "@/lib/store";
import {
  BOOK_FORM, DEFAULT_TEMPLATES, MIN_PRICE, addPublicAddress, comingSoonListing, formOf, publicAddressProblem, removePublicAddress,
  saveTemplate, savedTemplate, setSoon, soonPeopleOf, soonPriceOf, unknownFields, type ListingTemplate,
} from "@/lib/listing-templates";

const FIXED: [string, string][] = [
  ["Home for sale or rent", BOOK_FORM.saleOrRent],
  ["Rental type", BOOK_FORM.rentalType],
  ["Private room in a shared property", "On"],
  ["Is the room furnished", "Yes"],
  ["Keep rental address private", "On"],
];

export function MarketplaceForm({ onToast }: { onToast: (m: string) => void }) {
  const { state, act } = useStore();
  const f = formOf(state);
  const [addr, setAddr] = useState({ city: "", address: "" });
  const problem = publicAddressProblem(addr);
  const typed = !!(addr.city || addr.address);
  const [price, setPrice] = useState(String(soonPriceOf(state)));
  const [editing, setEditing] = useState<ListingTemplate | null>(null);
  const saved = savedTemplate(state, "coming_soon");
  const soon = comingSoonListing(state);

  const savePrice = () => {
    const n = Number(price.replace(/[$,\s]/g, ""));
    act((s) => setSoon(s, { price: n }));
    setPrice(String(Math.max(MIN_PRICE, Math.round(n) || 1100)));
    if (n && n < MIN_PRICE) onToast("The book: never under $1,000. Set to $1,000.");
  };

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="fb-mform">
      <h3 id="fb-mform">Marketplace form</h3>
      <p className="muted text-[13px]">What the helper puts in Facebook&apos;s &ldquo;Property for rent&rdquo; form, field by field, as the book lists them (Chapter 4.1). You still press Publish.</p>

      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-[13px]">
        {FIXED.map(([k, v]) => <Fragment key={k}><dt className="muted">{k}</dt><dd className="text-right font-semibold">{v}</dd></Fragment>)}
        <dt className="muted">How many people live here</dt><dd className="text-right font-semibold">The members living there</dd>
        <dt className="muted">Price per month</dt><dd className="text-right font-semibold">The room&apos;s price</dd>
      </dl>

      <div className="flex flex-col gap-2 border-t border-[#eef2f0] pt-3">
        <b className="text-[13.5px]">Rental address</b>
        <p className="faint text-[12.5px]">Never your house. The book: put the nearest post office or the nearest Kroger. Facebook keeps it private.</p>
        {f.addresses.length ? (
          <ul className="flex flex-col gap-1">
            {f.addresses.map((a) => (
              <li key={a.id} className="flex items-center gap-2 text-[13px]">
                <span className="min-w-0 flex-1"><b>{a.city}</b> · {a.address}</span>
                <button className="btn sm ghost" aria-label={`Remove the address for ${a.city}`} onClick={() => act((s) => removePublicAddress(s, a.id))}>Remove</button>
              </li>
            ))}
          </ul>
        ) : <p className="text-[12.5px] font-semibold text-[var(--gold-ink)]">No address yet: the helper leaves the address for you.</p>}
        <form className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (problem) return; act((s) => addPublicAddress(s, addr)); onToast(`Address saved for ${addr.city.trim()}.`); setAddr({ city: "", address: "" }); }}>
          <label className="field">City<input className="input" value={addr.city} onChange={(e) => setAddr({ ...addr, city: e.target.value })} placeholder="Charlotte" /></label>
          <label className="field">Nearest post office or Kroger<input className="input" value={addr.address} onChange={(e) => setAddr({ ...addr, address: e.target.value })} placeholder="Street, city, state" /></label>
          <button className="btn sm pri" type="submit" disabled={!!problem}>Save</button>
        </form>
        {problem && typed ? <p className="faint text-[12.5px]" role="status">{problem}</p> : null}
      </div>

      <div className="flex flex-col gap-2 border-t border-[#eef2f0] pt-3">
        <b className="text-[13.5px]">The coming-soon listing</b>
        <p className="faint text-[12.5px]">The listing you post before you have the house, to build your waitlist. It shows on today&apos;s list until a house is open or opening.</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="field w-[140px]">Price a month
            <input className="input" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} onBlur={savePrice} aria-describedby="fb-soon-price" />
          </label>
          <label className="field w-[150px]">People living here
            <input className="input" type="number" min={1} max={20} value={soonPeopleOf(state)} onChange={(e) => act((s) => setSoon(s, { people: Number(e.target.value) }))} />
          </label>
        </div>
        <p id="fb-soon-price" className="faint text-[12px]">The book: $1,100 (some put $1,000 or $1,200), never under $1,000. Her example puts 1 person.</p>

        {editing ? (
          <div className="flex flex-col gap-2">
            <label className="field">Title<input className="input" value={editing.title} maxLength={100} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></label>
            <label className="field">First lines to choose from, one per line<textarea className="input !min-h-[72px]" rows={3} value={editing.heads} onChange={(e) => setEditing({ ...editing, heads: e.target.value })} /></label>
            <label className="field">The rest<textarea className="input !min-h-[140px]" rows={7} value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} /></label>
            {unknownFields(editing).length ? <p role="alert" className="text-[12.5px] font-semibold text-[#b42318]">Not a field: {unknownFields(editing).map((k) => `{${k}}`).join(", ")}</p> : null}
            <div className="flex flex-wrap gap-2">
              <button className="btn sm pri" disabled={!editing.body.trim() || unknownFields(editing).length > 0} onClick={() => { act((s) => saveTemplate(s, "coming_soon", editing)); setEditing(null); onToast("Coming-soon listing saved."); }}>Save</button>
              <button className="btn sm" onClick={() => setEditing(null)}>Cancel</button>
              {saved ? <button className="btn sm" onClick={() => { act((s) => saveTemplate(s, "coming_soon", null)); setEditing(null); onToast("Back to the book's wording."); }}>Use the book&apos;s wording</button> : null}
            </div>
          </div>
        ) : (
          <>
            <div className="rounded-[12px] border border-[var(--line)] bg-white p-3">
              <b className="text-[13.5px]">{soon.title}</b>
              <p className="mt-1 whitespace-pre-wrap text-[13px]">{soon.text}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn sm" onClick={() => setEditing({ ...(saved ?? DEFAULT_TEMPLATES.coming_soon) })}>Edit the wording</button>
              <span className="faint text-[12px]">{saved ? "Your wording." : "The book's description, word for word, with the disclaimer last."}</span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
