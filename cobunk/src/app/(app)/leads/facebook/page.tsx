"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { addLead } from "@/lib/ops";
import { NumberField, TextField, useToast } from "@/components/ui";

const HOW = [
  ["Searches for you", "Looks through Facebook groups and Marketplace in your area for owners posting houses for rent, and flags the ones that fit rent-by-the-room."],
  ["Adds them to your contacts", "Each owner it finds becomes a person and a house record, with the post linked, so nobody copies details by hand."],
  ["Drafts the first message", "Writes a short, friendly reply you can edit. You read it and press send yourself."],
  ["Waits for your click", "Nothing is posted, sent, joined or commented without you pressing the button. Ever."],
];

export default function FacebookPage() {
  const { state, act } = useStore();
  const router = useRouter();
  const toast = useToast();
  const [f, setF] = useState({ url: "", ownerName: "", address: "", bedrooms: 4, askingRent: 0, phone: "", email: "" });

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f.address.trim() || !f.ownerName.trim()) return toast.show("Add the address (or street) and the owner's name from the post.");
    if (!f.phone.trim() && !f.email.trim() && !f.url.trim()) return toast.show("Add the post link, a phone or an email so you can reach them.");
    act((s, now) => addLead(s, { address: f.address, city: state.org.city, bedrooms: f.bedrooms, askingRent: f.askingRent || undefined, source: "facebook", listingUrl: f.url, ownerName: f.ownerName, phone: f.phone, email: f.email, textOk: false }, now).state);
    toast.show("Saved to House hunt as a Facebook lead.");
    setTimeout(() => router.push("/leads"), 900);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
      <section className="card dusk flex flex-col gap-4 !border-0">
        <span className="chip y self-start">Coming in Stage 4</span>
        <h2 className="text-white">The Facebook finder</h2>
        <p className="max-w-[60ch] text-[15px] leading-relaxed text-[#bcd2cf]">
          An AI helper that finds homeowners renting out houses on Facebook, adds them to your contacts, and gets the first message ready, so your VA spends the day talking to owners, not scrolling.
        </p>
        <ol className="grid gap-3 sm:grid-cols-2">
          {HOW.map(([t, d], i) => (
            <li key={t} className="rounded-[16px] border border-white/10 bg-white/[.04] p-4">
              <div className="flex items-center gap-2">
                <span className="win lit" style={{ width: 12 }} aria-hidden="true" />
                <b className="text-white">{i + 1}. {t}</b>
              </div>
              <p className="mt-2 text-[13.5px] leading-relaxed text-[#a9c1be]">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <form className="card flex flex-col gap-4" onSubmit={save}>
        <div>
          <h2>Found a post yourself?</h2>
          <p className="muted mt-1 text-sm">Save it now. It goes into House hunt with Facebook as the source, ready to call.</p>
        </div>
        <TextField label="Link to the post" value={f.url} onChange={(v) => setF({ ...f, url: v })} placeholder="https://facebook.com/…" />
        <TextField label="Owner name" required value={f.ownerName} onChange={(v) => setF({ ...f, ownerName: v })} />
        <TextField label="Address or street" required value={f.address} onChange={(v) => setF({ ...f, address: v })} />
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Bedrooms" value={f.bedrooms} onChange={(n) => setF({ ...f, bedrooms: n })} />
          <NumberField label="Asking rent" prefix="$" step={50} value={f.askingRent} onChange={(n) => setF({ ...f, askingRent: n })} />
          <TextField label="Phone" type="tel" value={f.phone} onChange={(v) => setF({ ...f, phone: v })} />
          <TextField label="Email" type="email" value={f.email} onChange={(v) => setF({ ...f, email: v })} />
        </div>
        <button className="btn pri" type="submit">Save to House hunt</button>
      </form>
      {toast.node}
    </div>
  );
}
