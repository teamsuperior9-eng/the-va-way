"use client";

// Find partners › a place's card › Who works here: the company's own Hunter or Apollo account names the
// people to talk to there, with their emails.
// Each press is one lookup on the company's own credits (functions/src/contact-lookup.ts).

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { useContactLookup } from "@/lib/contact-lookup";
import { LOOKUP_TITLES, lookupPlace, partnerFor, saveFoundContact, type FoundPlace } from "@/lib/partner-finder";
import { PROVIDER_INFO, type LookupContact } from "../../../functions/src/contact-lookup-model";
import { Icon } from "@/components/Icon";

type Searchable = "hunter" | "apollo";
/** "Discharge planner" → "discharge planner", but "HUD-VASH social worker" stays as it is. */
const lower = (t: string) => (/^[A-Z]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));

export function ContactLookup({ place, onSaved, startOpen = false }: { place: FoundPlace; onSaved: (text: string) => void; startOpen?: boolean }) {
  const { state, act } = useStore();
  const lk = useContactLookup();
  const can: Searchable[] = (["hunter", "apollo"] as const).filter((p) => lk.on(p));
  const [open, setOpen] = useState(startOpen);
  const [via, setVia] = useState<Searchable | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [found, setFound] = useState<LookupContact[] | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const pick = via && can.includes(via) ? via : can[0] ?? null;
  const titles = LOOKUP_TITLES[place.category];
  const saved = partnerFor(state, place)?.contacts ?? [];
  const isSaved = (c: LookupContact) => saved.some((x) => (c.email && x.email?.toLowerCase() === c.email.toLowerCase()) || (x.name.toLowerCase() === c.name.toLowerCase() && (!!x.email || !c.email)));

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setNote(null);
    try { await fn(); } catch (e) { setNote({ text: (e as Error).message, bad: true }); } finally { setBusy(null); }
  };

  const search = (p: Searchable) => run("look", async () => {
    const r = await lk.lookup(p, lookupPlace(place), titles);
    setFound(r.contacts);
    setNote(r.note ? { text: r.note } : r.contacts.length ? null : { text: `No one listed at ${place.name}.` });
  });
  const reveal = (c: LookupContact) => run(c.id, async () => {
    const got = await lk.reveal(c.id);
    if (!got) { setNote({ text: `Apollo couldn't match ${c.name}.`, bad: true }); return; }
    setFound((l) => (l ?? []).map((x) => (x.id === c.id ? { ...x, ...got, canReveal: false } : x)));
    if (!got.email) setNote({ text: `Apollo has no email for ${got.name}.` });
  });
  const save = (c: LookupContact) => {
    act((s, now) => saveFoundContact(s, place, c, now).state);
    onSaved(`${c.name} is saved on ${place.name} in your partners.`);
  };

  if (!open) {
    return (
      <button type="button" className="pf-act" style={{ minHeight: 38, flexDirection: "row" }} onClick={() => setOpen(true)} aria-expanded={false}>
        <Icon name="search" size={15} /> Who works here?{saved.length ? ` · ${saved.length} saved` : ""}
      </button>
    );
  }

  return (
    <section className="pf-who-box" aria-label={`Who works at ${place.name}`}>
      <div className="flex items-center justify-between gap-2">
        <b className="text-[13.5px]">Who works here</b>
        <button type="button" className="btn sm ghost" onClick={() => setOpen(false)} aria-expanded>Close</button>
      </div>
      {!can.length ? (
        <div className="flex flex-col gap-2">
          {place.contact ? (
            <ul className="pf-people">
              <li>
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-bold">{place.contact.name}{place.contact.title ? <span className="font-semibold text-[var(--muted)]"> · {place.contact.title}</span> : null}</div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12.5px]">
                    {place.contact.phone ? <a className="underline" href={`tel:${place.contact.phone.replace(/[^\d+]/g, "")}`}>{place.contact.phone}</a> : null}
                    <span className="text-[var(--muted)]">NPI Registry · authorized official</span>
                  </div>
                </div>
              </li>
            </ul>
          ) : null}
          {place.phone ? (
            <p className="text-[13px] text-[var(--muted)]">
              Main line <a className="underline" href={`tel:${place.phone.replace(/[^\d+]/g, "")}`}>{place.phone}</a> · ask for the {lower(titles[0])}.
            </p>
          ) : null}
          <p className="text-[13px] text-[var(--muted)]">
            {lk.status === undefined ? "Checking…" : <>For a named person and work email, use your own Hunter or Apollo account. <Link className="underline" href="/settings/integrations?section=lookup">Connect one in Integrations</Link>.</>}
          </p>
        </div>
      ) : (
        <>
          <p className="pf-meta">Looking for: {titles.slice(0, 4).join(", ")}{titles.length > 4 ? ` and ${titles.length - 4} more titles` : ""}.</p>
          <div className="flex flex-wrap items-center gap-2">
            {can.length > 1 ? (
              <div className="flex gap-1" role="group" aria-label="Look up with">
                {can.map((p) => <button key={p} type="button" className="pf-tab" aria-pressed={pick === p} onClick={() => setVia(p)}>{PROVIDER_INFO[p].name}</button>)}
              </div>
            ) : null}
            {pick ? <button type="button" className="btn sm pri" disabled={!!busy} onClick={() => search(pick)}>{busy === "look" ? "Looking…" : found ? `Look again with ${PROVIDER_INFO[pick].name}` : `Look up with ${PROVIDER_INFO[pick].name}`}</button> : null}          </div>
          {pick ? <p className="pf-meta">{PROVIDER_INFO[pick].cost}</p> : null}
        </>
      )}
      {found?.length ? (
        <ul className="pf-people">
          {found.map((c) => (
            <li key={c.id}>
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-bold">{c.name}{c.title ? <span className="font-semibold text-[var(--muted)]"> · {c.title}</span> : null}</div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12.5px]">
                  {c.email ? <a className="underline" href={`mailto:${c.email}`}>{c.email}</a> : null}
                  {c.email && (c.emailStatus || c.confidence != null) ? <span className="text-[var(--muted)]">{c.emailStatus ? c.emailStatus.replace(/_/g, " ") : ""}{c.emailStatus && c.confidence != null ? " · " : ""}{c.confidence != null ? `${c.confidence}% sure` : ""}</span> : null}
                  {c.phone ? <a className="underline" href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}>{c.phone}</a> : null}
                  {c.linkedin ? <a className="underline" href={c.linkedin} target="_blank" rel="noreferrer">LinkedIn</a> : null}
                </div>
              </div>
              <div className="flex flex-none gap-1.5">
                {c.canReveal && !c.email ? <button type="button" className="btn sm" disabled={!!busy} onClick={() => reveal(c)}>{busy === c.id ? "Getting…" : "Get email"}</button> : null}
                {isSaved(c) ? <span className="chip g !text-[11px]">Saved</span> : <button type="button" className="btn sm" onClick={() => save(c)}>Save</button>}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {note ? <p role={note.bad ? "alert" : "status"} className={`rounded-[10px] px-3 py-2 text-[12.5px] font-semibold ${note.bad ? "bg-[#fde4e7] text-[#9b1c1c]" : "bg-[#f0f4f2] text-[#33474b]"}`}>{note.text}</p> : null}
    </section>
  );
}
