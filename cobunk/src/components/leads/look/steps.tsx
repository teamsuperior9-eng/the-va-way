"use client";

// The five steps of Leads › What to look for. Each one changes the real search (settings.siteSearch):
// the same filters and areas Zillow, Facebook and the CoBunk helper use.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { areaClass } from "@/lib/area-class";
import { COURSE_FILTERS, addSearchArea, areaName, areaProblem, isCourse, markLookStep, removeSearchArea, siteLinks, siteSearchOf, updateSearchArea } from "@/lib/site-search";
import type { SearchArea, SiteFilters } from "@/lib/types";
import { useMinute } from "../hunt/parts";
import { HouseScene, Icon, PinMap, RingCity, type Ring } from "./art";

// The book's table (Chapter 2.2), word for word.
export const RINGS: { cls: Ring; age: string; see: string }[] = [
  { cls: "A", age: "1 to 4 years old", see: "Brand-new construction, cranes downtown, the highest prices" },
  { cls: "B", age: "5 to 10 years old", see: "The houses that went up about 7 years ago, in the ring right outside the core downtown" },
  { cls: "C", age: "Owned 11 to 20 years ago", see: "Section 8 rentals, a lot of leasing, a lot of \"for lease\" signs" },
];

export const num = (v: string) => Number(String(v).replace(/[$,\s]/g, "")) || 0;
export const RENT_MIN = 500, RENT_MAX = 6000;
export const rentText = (f: SiteFilters) => (num(f.maxRent) ? `$${num(f.maxRent).toLocaleString("en-US")}` : "Any rent");

/** The search as short chips: Houses, 3+ bedrooms, 1,100+ sq ft, up to $2,000, private owners. */
export function searchBits(f: SiteFilters): string[] {
  return [f.housesOnly ? "Houses" : "Any home", num(f.minBeds) ? `${num(f.minBeds)}+ bedrooms` : "", num(f.minSqft) ? `${num(f.minSqft).toLocaleString("en-US")}+ sq ft` : "", num(f.maxRent) ? `up to $${num(f.maxRent).toLocaleString("en-US")}` : "", f.ownersOnly ? "private owners" : ""].filter(Boolean);
}

/* ---------------- 1 · Find your ring ---------------- */

export function RingStep() {
  const [sel, setSel] = useState<Ring>("B");
  const [year, setYear] = useState("");
  const now = useMinute();
  const hit = now && /^\d{4}$/.test(year.trim()) ? areaClass(year.trim(), now) : null;
  const row = RINGS.find((r) => r.cls === sel)!;
  const pick = (r: Ring) => setSel(r);
  return (
    <div className="lk-two">
      <div className="lk-art">
        <RingCity sel={sel} onPick={pick} hit={hit?.cls ?? null} />
      </div>
      <div className="lk-side">
        <p className="lk-kicker">The book&apos;s three classes of real estate (Chapter 2.2)</p>
        <p className="lk-big">Picture your city as rings around downtown. You search class B.</p>
        <div className="lk-seg" role="tablist" aria-label="Class of real estate">
          {RINGS.map((r) => (
            <button key={r.cls} type="button" role="tab" aria-selected={sel === r.cls} className={r.cls === "B" ? "b" : ""} onClick={() => pick(r.cls)}>Class {r.cls}</button>
          ))}
        </div>
        <div className={`lk-classcard c${sel}`} role="tabpanel" aria-label={`Class ${sel}`}>
          <span className="lk-classcard-l">{sel}</span>
          <div>
            <b>{row.age}</b>
            <p>{row.see}</p>
            {sel === "B" ? <span className="lk-you"><Icon name="check" size={14} /> You search here</span> : <span className="lk-skip">Not your ring</span>}
          </div>
        </div>
        <div className="lk-year">
          <label htmlFor="lk-year">Check a house by the year it was built</label>
          <div className="lk-year-row">
            <input id="lk-year" inputMode="numeric" maxLength={4} value={year} placeholder="2018" onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setYear(v); const c = now && v.length === 4 ? areaClass(v, now)?.cls : undefined; if (c) setSel(c); }} />
            <output htmlFor="lk-year" className={`lk-year-out ${hit ? `c${hit.cls}` : ""}`} aria-live="polite">{hit ? hit.tag : "Type a year"}</output>
          </div>
          <p className="lk-fine">When the helper saves a Zillow house, Leads shows the year it was built and the class that points to, like &ldquo;Built 2018 · class B&rdquo;.</p>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 2 · Pin your ZIP codes ---------------- */

type Draft = Omit<SearchArea, "id">;
const blank = (): Draft => ({ city: "", state: "", zip: "", craigslist: "", facebook: "" });

export function PinStep() {
  const { state, act } = useStore();
  const { areas } = siteSearchOf(state);
  const [draft, setDraft] = useState<Draft>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const problem = areaProblem(draft);
  const typed = !!(draft.city || draft.zip || draft.state);
  const cityRef = useRef<HTMLInputElement>(null);
  function saveArea(e: React.FormEvent) {
    e.preventDefault();
    if (problem) return;
    act((s) => (editing ? updateSearchArea(s, editing, draft) : addSearchArea(s, draft)));
    setDraft(blank());
    setEditing(null);
  }
  return (
    <div className="lk-two pins">
      <div className="lk-art">
        <PinMap pins={areas.map((a) => ({ id: a.id, label: a.zip || a.city }))} />
      </div>
      <div className="lk-side">
        <p className="lk-big">Add the ZIP codes of your class B area: Zillow searches the ZIP.</p>
        {areas.length ? (
          <ol className="lk-areas">
            {areas.map((a, i) => (
              <li key={a.id} className={editing === a.id ? "editing" : ""}>
                <span className="lk-areas-n">{i + 1}</span>
                <div className="min-w-0">
                  <b>{areaName(a)}</b>
                  <span className={!a.city.trim() ? "warn" : ""}>{!a.city.trim() ? "Add this ZIP's city and state (Edit) so Zillow finds it" : a.facebook ? `Facebook: ${a.facebook}` : "Facebook uses your Marketplace location"}</span>
                </div>
                <button type="button" className="hn-txt" onClick={() => { setEditing(a.id); setDraft({ city: a.city, state: a.state, zip: a.zip, craigslist: a.craigslist ?? "", facebook: a.facebook ?? "" }); cityRef.current?.focus(); }}>Edit</button>
                <button type="button" className="hn-txt mute" aria-label={`Remove ${areaName(a)}`} onClick={() => act((s) => removeSearchArea(s, a.id))}>Remove</button>
              </li>
            ))}
          </ol>
        ) : <p className="lk-empty"><Icon name="pin" size={18} /> No ZIP pinned yet. Add your first one below.</p>}
      </div>
      <form className="lk-addarea" onSubmit={saveArea} aria-label={editing ? "Edit the area" : "Add an area"}>
        <label className="hn-field">City<input ref={cityRef} value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} placeholder="Riverside" /></label>
        <label className="hn-field">State<input value={draft.state} maxLength={2} onChange={(e) => setDraft({ ...draft, state: e.target.value })} placeholder="CA" /></label>
        <label className="hn-field">ZIP<input value={draft.zip} maxLength={5} inputMode="numeric" onChange={(e) => setDraft({ ...draft, zip: e.target.value })} placeholder="92501" /></label>
        <label className="hn-field">Facebook place <i>optional</i><input value={draft.facebook ?? ""} onChange={(e) => setDraft({ ...draft, facebook: e.target.value })} placeholder="riverside" /></label>
        <div className="lk-addarea-b">
          {editing ? <button type="button" className="btn ghost" onClick={() => { setEditing(null); setDraft(blank()); }}>Cancel</button> : null}
          <button type="submit" className="btn pri" disabled={!!problem}><Icon name="pin" size={16} /> {editing ? "Save area" : "Pin this area"}</button>
        </div>
        <p className={`lk-fine full ${problem && typed ? "err" : ""}`} role={problem && typed ? "alert" : undefined}>
          {problem && typed ? problem : "Facebook place: set the area in Marketplace once, then paste the link or the word after /marketplace/."}
        </p>
      </form>
    </div>
  );
}

/* ---------------- 3 · Shape the house ---------------- */

export function HouseStep({ save, saved }: { save: (p: Partial<SiteFilters>) => void; saved: boolean }) {
  const { state } = useStore();
  const { filters } = siteSearchOf(state);
  // The rent moves with the slider and saves when it stops.
  const [rent, setRent] = useState(() => num(filters.maxRent) || RENT_MAX);
  const [rentWas, setRentWas] = useState(filters.maxRent);
  if (filters.maxRent !== rentWas) { setRentWas(filters.maxRent); setRent(num(filters.maxRent) || RENT_MAX); }
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moveRent = (v: number) => {
    setRent(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save({ maxRent: v >= RENT_MAX ? "" : String(v) }), 450);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const beds = num(filters.minBeds);
  const sqft = num(filters.minSqft);
  const course = isCourse(filters);
  const rentShown = rent >= RENT_MAX ? "Any rent" : `$${rent.toLocaleString("en-US")}`;
  const book = (k: keyof SiteFilters) => filters[k] === COURSE_FILTERS[k];

  return (
    <div className="lk-house">
      <div className="lk-house-art">
        <HouseScene beds={beds} sqft={sqft} rent={rentShown} housesOnly={filters.housesOnly} ownersOnly={filters.ownersOnly} />
        <div className="lk-house-bar">
          <button type="button" className="hn-book" aria-pressed={course} onClick={() => { setRent(num(COURSE_FILTERS.maxRent)); save(COURSE_FILTERS); }}>The book&apos;s search</button>
          <span className={`hn-saved ${saved ? "show" : ""}`} role="status">{saved ? "✓ Saved" : ""}</span>
        </div>
      </div>
      <div className="lk-knobs">
        <div className={`lk-knob ${book("minBeds") ? "book" : ""}`}>
          <span className="lk-knob-i"><Icon name="bed" /></span>
          <span className="hn-label" id="lk-beds">Bedrooms</span>
          <div className="hn-step" role="group" aria-labelledby="lk-beds">
            <button type="button" aria-label="Fewer bedrooms" disabled={!beds} onClick={() => save({ minBeds: beds > 1 ? String(beds - 1) : "" })}>−</button>
            <b className="hn-num" aria-live="polite">{beds ? `${beds}+` : "Any"}</b>
            <button type="button" aria-label="More bedrooms" disabled={beds >= 8} onClick={() => save({ minBeds: String(Math.max(1, beds + 1)) })}>+</button>
          </div>
          <span className="hn-c-h">at least</span>
        </div>
        <div className={`lk-knob ${book("minSqft") ? "book" : ""}`}>
          <span className="lk-knob-i"><Icon name="ruler" /></span>
          <span className="hn-label" id="lk-sqft">Size</span>
          <div className="hn-step" role="group" aria-labelledby="lk-sqft">
            <button type="button" aria-label="Smaller" disabled={!sqft} onClick={() => save({ minSqft: sqft > 100 ? String(Math.ceil(sqft / 100) * 100 - 100) : "" })}>−</button>
            <b className="hn-num" aria-live="polite">{sqft ? `${sqft.toLocaleString("en-US")}+` : "Any"}</b>
            <button type="button" aria-label="Bigger" disabled={sqft >= 4000} onClick={() => save({ minSqft: String(Math.floor(sqft / 100) * 100 + 100) })}>+</button>
          </div>
          <span className="hn-c-h">sq ft, at least</span>
        </div>
        <div className={`lk-knob wide ${book("maxRent") ? "book" : ""}`}>
          <span className="lk-knob-i"><Icon name="dollar" /></span>
          <label className="hn-label" htmlFor="lk-rent">Rent</label>
          <b className="hn-num left">{rentShown}</b>
          <input id="lk-rent" type="range" className="hn-range" min={RENT_MIN} max={RENT_MAX} step={50} value={rent} onChange={(e) => moveRent(Number(e.target.value))}
            style={{ ["--p" as string]: `${((rent - RENT_MIN) / (RENT_MAX - RENT_MIN)) * 100}%` }} aria-valuetext={rent >= RENT_MAX ? "Any rent" : `$${rent} a month`} />
          <span className="hn-c-h">a month, at most</span>
        </div>
        <div className={`lk-knob ${book("housesOnly") ? "book" : ""}`}>
          <span className="lk-knob-i"><Icon name={filters.housesOnly ? "house" : "building"} /></span>
          <span className="hn-label" id="lk-type">Home type</span>
          <div className="lk-pick" role="radiogroup" aria-labelledby="lk-type">
            <button type="button" role="radio" aria-checked={filters.housesOnly} onClick={() => save({ housesOnly: true })}><Icon name="house" size={18} />Houses</button>
            <button type="button" role="radio" aria-checked={!filters.housesOnly} onClick={() => save({ housesOnly: false })}><Icon name="building" size={18} />Any home</button>
          </div>
        </div>
        <div className={`lk-knob ${book("ownersOnly") ? "book" : ""}`}>
          <span className="lk-knob-i"><Icon name="key" /></span>
          <span className="hn-label" id="lk-who">Listed by</span>
          <div className="lk-pick" role="radiogroup" aria-labelledby="lk-who">
            <button type="button" role="radio" aria-checked={filters.ownersOnly} onClick={() => save({ ownersOnly: true })}><Icon name="key" size={18} />Private owners</button>
            <button type="button" role="radio" aria-checked={!filters.ownersOnly} onClick={() => save({ ownersOnly: false })}><Icon name="search" size={18} />Anyone</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 5 · Open the hunt ---------------- */

export function HuntStep({ toPins }: { toPins: () => void }) {
  const { state, act } = useStore();
  const { filters, areas, done } = siteSearchOf(state);
  const bits = searchBits(filters);
  const opened = () => { if (!done?.includes("hunt")) act((s) => markLookStep(s, "hunt")); };
  if (!areas.length) {
    return (
      <div className="lk-launch-empty">
        <Icon name="pin" size={28} />
        <p>Pin a ZIP code in step 2, and its Zillow and Marketplace searches show here.</p>
        <button type="button" className="btn pri" onClick={toPins}>Pin a ZIP code</button>
      </div>
    );
  }
  return (
    <div className="lk-launch">
      <ul className="lk-launch-chips" aria-label="Your search">{bits.map((b) => <li key={b}>{b}</li>)}</ul>
      {areas.map((a) => (
        <div key={a.id} className="lk-pad">
          <div className="lk-pad-h"><Icon name="pin" size={18} /><b>{areaName(a)}</b></div>
          <div className="lk-pad-row">
            {siteLinks(a, filters).filter((l) => l.site !== "craigslist").map((l) => l.url ? (
              <a key={l.site} className={`lk-site ${l.site}`} href={l.url} target="_blank" rel="noopener noreferrer" onClick={opened} aria-label={`Open ${l.label} for ${areaName(a)} (new tab)`}>
                <span className="lk-site-logo" aria-hidden="true">{l.site === "zillow" ? "Z" : "f"}</span>
                <span className="lk-site-t">
                  <b>{l.site === "facebook" ? "Facebook" : l.label}</b>
                  {l.notes.length ? l.notes.map((n) => <small key={n}>{n}</small>) : <small>Opens already set to your search.</small>}
                </span>
                <span className="lk-site-go" aria-hidden="true">↗</span>
              </a>
            ) : (
              <span key={l.site} className="lk-site off" title={l.notes.join(" ")}><span className="lk-site-logo" aria-hidden="true">?</span><span className="lk-site-t"><b>{l.label}</b><small>{l.notes.join(" ")}</small></span></span>
            ))}
          </div>
        </div>
      ))}
      <Link href="/leads/find" className="lk-finish">
        <span className="lk-finish-i"><Icon name="inbox" size={22} /></span>
        <span><b>Then go to Find leads</b><small>Everything you save shows there first, under Fresh finds.</small></span>
        <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
