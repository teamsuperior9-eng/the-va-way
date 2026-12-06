"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { postCheck } from "@/lib/grow";
import { addPastedListing } from "@/lib/ops-grow";
import { useReadListing, type AiRead } from "@/lib/read-listing";
import { siteSearchOf } from "@/lib/site-search";
import { SITE_LABEL, missingKeys, readListingText, siteOf, type ListingRead } from "../../../functions/src/listing-read";
import { TextField, money } from "@/components/ui";

const WHO_LABEL: Record<ListingRead["who"], string> = { owner: "Private owner", agent: "Agent or management", not_house: "A single room, not a house" };

/** Ways a listing misses the course's search (houses, beds, size, rent), from the company's filters. */
function courseMisses(r: ListingRead, f: ReturnType<typeof siteSearchOf>["filters"]) {
  const num = (v: string) => Number(v.replace(/[$,\s]/g, "")) || 0;
  const out: string[] = [];
  if (f.housesOnly && r.propertyType && r.propertyType !== "House") out.push(`${r.propertyType}, not a house`);
  if (r.bedrooms && num(f.minBeds) && r.bedrooms < num(f.minBeds)) out.push(`${r.bedrooms} bedrooms (under ${num(f.minBeds)})`);
  if (r.bedrooms && num(f.minBeds) && f.exactBeds && r.bedrooms > num(f.minBeds)) out.push(`${r.bedrooms} bedrooms (over ${num(f.minBeds)})`);
  if (r.sqft && num(f.minSqft) && r.sqft < num(f.minSqft)) out.push(`${r.sqft.toLocaleString("en-US")} sq ft (under ${num(f.minSqft).toLocaleString("en-US")})`);
  if (r.rent && num(f.maxRent) && r.rent > num(f.maxRent) * 1.1) out.push(`${money(r.rent)} rent (over ${money(num(f.maxRent))})`);
  return out;
}

/**
 * Add a listing from any site: Zillow, Craigslist, Facebook (Marketplace or a group), HotPads or
 * anywhere. CoBunk reads the copied text, checks the deal and drafts your first message. The id
 * passed to onAdded is the new find, or the lead you already have for this house.
 */
export function AddPost({ onAdded }: { onAdded: (id: string, m: string) => void }) {
  const { state, act } = useStore();
  const readAi = useReadListing();
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [author, setAuthor] = useState("");
  const [where, setWhere] = useState("Marketplace");
  const [ai, setAi] = useState<(AiRead & { forText: string; forUrl: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const link = url.trim();
  const okUrl = !link || !!siteOf(link);
  const site = siteOf(link);
  const fresh = ai && ai.forText === text && ai.forUrl === link ? ai : null;
  const r: ListingRead = fresh?.listing ?? readListingText(text, okUrl ? link : undefined);
  const ck = postCheck(state, r);
  const missing = missingKeys(r);
  const misses = courseMisses(r, siteSearchOf(state).filters);
  const isFb = !site || site === "facebook";
  const has = !!text.trim();

  async function readWithAi() {
    setBusy(true);
    setError(null);
    try {
      const x = await readAi(text, okUrl ? link : undefined);
      setAi({ ...x, forText: text, forUrl: link });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function add() {
    let id = "";
    let dup = false;
    let leadId: string | undefined;
    act((s, now) => {
      const x = addPastedListing(s, { text, url: okUrl ? link : undefined, read: r, author: author.trim() || undefined, where: isFb ? where : undefined }, now);
      id = x.postId;
      dup = x.duplicate;
      leadId = x.leadId;
      return x.state;
    });
    clear();
    if (dup && leadId) return onAdded(leadId, "This house is already in your leads.");
    onAdded(id, dup ? "You already have this listing in Leads." : r.who === "not_house" ? "Added and skipped: it's a single room." : r.who === "agent" ? "Added. It's listed by an agent or office, so skip it unless the owner answers you directly." : "Added with a first message ready.");
  }

  function clear() {
    setText("");
    setUrl("");
    setAuthor("");
    setAi(null);
    setError(null);
  }

  const where1 = [r.city, r.state].filter(Boolean).join(", ") + (r.zip ? ` ${r.zip}` : "");
  const facts = [r.bedrooms ? `${r.bedrooms} bd` : "", r.bathrooms ? `${r.bathrooms} ba` : "", r.sqft ? `${r.sqft.toLocaleString("en-US")} sq ft` : "", r.propertyType ?? ""].filter(Boolean).join(" · ");

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-3">
        <TextField label="Link to the listing" value={url} onChange={setUrl} placeholder="https://www.zillow.com/… or craigslist, facebook, hotpads…" hint={okUrl ? (site ? `${SITE_LABEL[site]} listing` : "Any https link. Keeps the listing one click away.") : "Use the https:// link from the address bar"} />
        <label className="field">Paste the listing text
          <textarea className="textarea !min-h-[150px] py-2" value={text} onChange={(e) => { setText(e.target.value); setNote(null); }} placeholder="On the listing, select all (Ctrl+A or ⌘A), copy and paste it here. Or just the description and the “Listed by” part." />
        </label>
        <div className="grid gap-3 md:grid-cols-2">
          <TextField label="Who posted it (optional)" value={author} onChange={setAuthor} placeholder={r.posterName ?? "Read from the listing"} />
          {isFb ? <TextField label="Facebook group or Marketplace" value={where} onChange={setWhere} /> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {r.who === "agent" && has ? (
            <>
              <button type="button" className="btn pri" onClick={() => { clear(); setNote("Skipped: listed by an agent or management. Paste the next one."); }}>Skip it</button>
              <button type="button" className="btn" disabled={!okUrl} onClick={add}>Add anyway</button>
            </>
          ) : (
            <button type="button" className="btn pri" disabled={!has || !okUrl} onClick={add}>Add listing</button>
          )}
          <button type="button" className="btn" disabled={!has || busy} onClick={readWithAi}>{busy ? "Reading…" : "Read it with AI"}</button>
          {fresh?.sample ? <span className="chip y">Sample: read without AI</span> : fresh ? <span className="chip g">Read with AI</span> : null}
        </div>
        {has && missing.length && !fresh ? <p className="faint text-[12.5px]">Couldn&apos;t find the {missing.join(", ")}. Read it with AI, or fix it after you add it.</p> : null}
        {note ? <p className="muted text-[13px]" role="status">{note}</p> : null}
        {error ? <p role="alert" className="font-semibold text-[#b42318]">{error}</p> : null}
      </div>
      <aside className="flex min-w-0 flex-col gap-2 rounded-[16px] bg-[#f6f8f7] p-4 text-[14px]" aria-live="polite">
        <h4 className="font-bold">What CoBunk read</h4>
        <div>Address: <b>{r.address ?? "—"}</b>{where1 ? <span className="muted"> · {where1}</span> : null}</div>
        <div>Rent: <b>{r.rent ? money(r.rent) : "—"}</b></div>
        <div>Home: <b>{facts || "—"}</b></div>
        <div>Contact: <b className="break-words">{[r.posterName, r.phone, r.email].filter(Boolean).join(" · ") || "—"}</b></div>
        <div>
          Listed by: <b>{has ? WHO_LABEL[r.who] : "—"}</b>
          {has ? <div className="muted text-[12.5px]">{r.whoFrom ? <>The listing says &ldquo;{r.whoFrom}&rdquo;.</> : "The listing didn't say. Ask before you send the owner message."}</div> : null}
        </div>
        {has && r.who === "agent" ? <p className="rounded-[10px] bg-[var(--red-l)] p-2 text-[13px] text-[#9b1c1c]"><b>Not a private owner.</b> The course contacts owners only, so skip this one.</p> : null}
        {has && misses.length ? <p className="rounded-[10px] bg-[var(--gold-l)] p-2 text-[13px]">Outside your search: {misses.join("; ")}.</p> : null}
        {has ? <div><span className={`chip ${ck.tone}`}>{ck.label}</span> <span className="muted text-[13px]">{ck.why}</span></div> : null}
        <p className="faint mt-auto text-[12.5px]">Read as you type. Fix anything it got wrong after you add it.</p>
      </aside>
    </div>
  );
}

export { AddPost as AddListing };
