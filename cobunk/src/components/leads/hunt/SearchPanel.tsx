"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { COURSE_FILTERS, addSearchArea, areaName, areaProblem, isCourse, removeSearchArea, setSiteFilters, siteLinks, siteSearchOf, updateSearchArea } from "@/lib/site-search";
import type { SearchArea, SiteFilters } from "@/lib/types";

type Draft = Omit<SearchArea, "id">;
// The book's table (Chapter 2.2), word for word.
const RINGS = [
  { cls: "A", age: "1 to 4 years old", see: "Brand-new construction, cranes downtown, the highest prices" },
  { cls: "B", age: "5 to 10 years old", see: "The houses that went up about 7 years ago, in the ring right outside the core downtown" },
  { cls: "C", age: "Owned 11 to 20 years ago", see: "Section 8 rentals, a lot of leasing, a lot of \"for lease\" signs" },
];

const blank = (): Draft => ({ city: "", state: "", zip: "", craigslist: "", facebook: "" });
const n = (v: string) => Number(String(v).replace(/[$,\s]/g, "")) || 0;
const RENT_MIN = 500, RENT_MAX = 6000;

/** Find leads › Your search: the filters every site opens with, and the areas, all changed in place. */
export function SearchPanel() {
  const { state, act } = useStore();
  const { filters, areas } = siteSearchOf(state);
  const [saved, setSaved] = useState(false);
  const flash = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save = (patch: Partial<SiteFilters>) => {
    act((s) => setSiteFilters(s, patch));
    setSaved(true);
    if (flash.current) clearTimeout(flash.current);
    flash.current = setTimeout(() => setSaved(false), 1500);
  };

  // The rent moves with the slider and saves when it stops.
  const [rent, setRent] = useState(() => n(filters.maxRent) || RENT_MAX);
  const [rentWas, setRentWas] = useState(filters.maxRent);
  if (filters.maxRent !== rentWas) { setRentWas(filters.maxRent); setRent(n(filters.maxRent) || RENT_MAX); }
  const rentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moveRent = (v: number) => {
    setRent(v);
    if (rentTimer.current) clearTimeout(rentTimer.current);
    rentTimer.current = setTimeout(() => save({ maxRent: v >= RENT_MAX ? "" : String(v) }), 450);
  };
  useEffect(() => () => { if (rentTimer.current) clearTimeout(rentTimer.current); if (flash.current) clearTimeout(flash.current); }, []);

  const beds = n(filters.minBeds);
  const sqft = n(filters.minSqft);
  const course = isCourse(filters);

  const [draft, setDraft] = useState<Draft>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const problem = areaProblem(draft);
  const typed = !!(draft.city || draft.zip || draft.state);
  function saveArea(e: React.FormEvent) {
    e.preventDefault();
    if (problem) return;
    act((s) => (editing ? updateSearchArea(s, editing, draft) : addSearchArea(s, draft)));
    setDraft(blank());
    setEditing(null);
  }

  return (
    <section className="hn-sec" aria-labelledby="hn-search">
      <div className="hn-sec-h">
        <div>
          <p className="hn-eyebrow">Your search</p>
          <h2 id="hn-search">What to look for</h2>
          <p>Change anything here. Zillow and Facebook open already set to it, and the helper uses it to flag listings that miss it.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`hn-saved ${saved ? "show" : ""}`} role="status">{saved ? "✓ Saved" : ""}</span>
          <button type="button" className="hn-book" aria-pressed={course} onClick={() => { setRent(n(COURSE_FILTERS.maxRent)); save(COURSE_FILTERS); }}>The book&apos;s search</button>
        </div>
      </div>

      <div className="hn-crit">
        <div className="hn-c">
          <span className="hn-label" id="hn-beds">Bedrooms</span>
          <div className="hn-step" role="group" aria-labelledby="hn-beds">
            <button type="button" aria-label="Fewer bedrooms" disabled={!beds} onClick={() => save({ minBeds: beds > 1 ? String(beds - 1) : "" })}>−</button>
            <b className="hn-num" aria-live="polite">{beds ? `${beds}+` : "Any"}</b>
            <button type="button" aria-label="More bedrooms" disabled={beds >= 8} onClick={() => save({ minBeds: String(Math.max(1, beds + 1)) })}>+</button>
          </div>
          <span className="hn-c-h">at least</span>
        </div>
        <div className="hn-c">
          <span className="hn-label" id="hn-sqft">Size</span>
          <div className="hn-step" role="group" aria-labelledby="hn-sqft">
            <button type="button" aria-label="Smaller" disabled={!sqft} onClick={() => save({ minSqft: sqft > 100 ? String(Math.ceil(sqft / 100) * 100 - 100) : "" })}>−</button>
            <b className="hn-num" aria-live="polite">{sqft ? `${sqft.toLocaleString("en-US")}+` : "Any"}</b>
            <button type="button" aria-label="Bigger" disabled={sqft >= 4000} onClick={() => save({ minSqft: String(Math.floor(sqft / 100) * 100 + 100) })}>+</button>
          </div>
          <span className="hn-c-h">sq ft, at least</span>
        </div>
        <div className="hn-c">
          <label className="hn-label" htmlFor="hn-rent">Rent</label>
          <b className="hn-num left">{rent >= RENT_MAX ? "Any rent" : `$${rent.toLocaleString("en-US")}`}</b>
          <input id="hn-rent" type="range" className="hn-range" min={RENT_MIN} max={RENT_MAX} step={50} value={rent} onChange={(e) => moveRent(Number(e.target.value))}
            style={{ ["--p" as string]: `${((rent - RENT_MIN) / (RENT_MAX - RENT_MIN)) * 100}%` }} aria-valuetext={rent >= RENT_MAX ? "Any rent" : `$${rent} a month`} />
          <span className="hn-c-h">a month, at most</span>
        </div>
        <div className="hn-c">
          <span className="hn-label" id="hn-type">Home type</span>
          <div className="hn-radio" role="radiogroup" aria-labelledby="hn-type">
            <button type="button" role="radio" aria-checked={filters.housesOnly} onClick={() => save({ housesOnly: true })}>Houses</button>
            <button type="button" role="radio" aria-checked={!filters.housesOnly} onClick={() => save({ housesOnly: false })}>Any home</button>
          </div>
        </div>
        <div className="hn-c">
          <span className="hn-label" id="hn-who">Listed by</span>
          <div className="hn-radio" role="radiogroup" aria-labelledby="hn-who">
            <button type="button" role="radio" aria-checked={filters.ownersOnly} onClick={() => save({ ownersOnly: true })}>Private owners</button>
            <button type="button" role="radio" aria-checked={!filters.ownersOnly} onClick={() => save({ ownersOnly: false })}>Anyone</button>
          </div>
        </div>
      </div>

      <div className="hn-areas">
        <span className="hn-label">Where</span>
        <ul>
          {areas.map((a) => (
            <li key={a.id} className="hn-arow">
              <span className="hn-dot" aria-hidden="true" />
              <div className="hn-an">
                <b>{areaName(a)}</b>
                <span>{!a.city.trim() ? "Add this ZIP's city and state (Edit) so Zillow finds it" : a.facebook ? `Facebook: ${a.facebook}` : "Facebook uses your Marketplace location"}</span>
              </div>
              <div className="hn-alinks">
                {siteLinks(a, filters).filter((l) => l.site !== "craigslist").map((l) => l.url
                  ? <a key={l.site} href={l.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${l.label} for ${areaName(a)} (new tab)`}>{l.site === "facebook" ? "Facebook" : l.label} ↗</a>
                  : <span key={l.site} title={l.notes.join(" ")}>{l.label}</span>)}
              </div>
              <div className="hn-acts">
                <button type="button" className="hn-txt" onClick={() => { setEditing(a.id); setDraft({ city: a.city, state: a.state, zip: a.zip, craigslist: a.craigslist ?? "", facebook: a.facebook ?? "" }); }}>Edit</button>
                <button type="button" className="hn-txt mute" aria-label={`Remove ${areaName(a)}`} onClick={() => act((s) => removeSearchArea(s, a.id))}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
        <form className="hn-addrow" onSubmit={saveArea} aria-label={editing ? "Edit the area" : "Add an area"}>
          <label className="hn-field">City<input value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} placeholder="Riverside" /></label>
          <label className="hn-field">State<input value={draft.state} maxLength={2} onChange={(e) => setDraft({ ...draft, state: e.target.value })} placeholder="CA" /></label>
          <label className="hn-field">ZIP<input value={draft.zip} maxLength={5} inputMode="numeric" onChange={(e) => setDraft({ ...draft, zip: e.target.value })} placeholder="92501" /></label>
          <label className="hn-field">Facebook place <i>optional</i><input value={draft.facebook ?? ""} onChange={(e) => setDraft({ ...draft, facebook: e.target.value })} placeholder="riverside" /></label>
          <div className="flex gap-2">
            {editing ? <button type="button" className="btn ghost" onClick={() => { setEditing(null); setDraft(blank()); }}>Cancel</button> : null}
            <button type="submit" className="btn pri" disabled={!!problem}>{editing ? "Save area" : "+ Add area"}</button>
          </div>
        </form>
        <p className="hn-hint">
          {problem && typed ? problem : "Add the ZIP codes of your class B area: Zillow searches the ZIP. Facebook place: set the area in Marketplace once, then paste the link or the word after /marketplace/."}
        </p>
        <details className="hn-rings">
          <summary>Which ZIP codes? The book&apos;s three classes of real estate (Chapter 2.2)</summary>
          <p>Picture your city as rings around downtown. You search class B.</p>
          <ul>
            {RINGS.map((r) => (
              <li key={r.cls} className={r.cls === "B" ? "on" : ""}>
                <b>Class {r.cls}</b><span>{r.age}</span><span>{r.see}</span>
              </li>
            ))}
          </ul>
          <p>When the helper saves a Zillow house, Leads shows the year it was built and the class that points to, like &ldquo;Built 2018 · class B&rdquo;.</p>
        </details>
      </div>
    </section>
  );
}

/** Find leads: the search in one line, with the way to change it. */
export function SearchSummary() {
  const { state } = useStore();
  const { filters: f, areas } = siteSearchOf(state);
  const bits = [f.housesOnly ? "Houses" : "Any home", n(f.minBeds) ? `${n(f.minBeds)}+ bedrooms` : "", n(f.minSqft) ? `${n(f.minSqft).toLocaleString("en-US")}+ sq ft` : "", n(f.maxRent) ? `up to $${n(f.maxRent).toLocaleString("en-US")}` : "", f.ownersOnly ? "private owners" : ""].filter(Boolean).join(" · ");
  return (
    <p className="hn-strip">
      <span className="hn-label">Looking for</span>
      <b>{bits}</b>
      <span>in {areas.length ? <b>{areas.map(areaName).join(", ")}</b> : "no area yet"}</span>
      <Link className="hn-link" href="/leads/search">Change what to look for →</Link>
    </p>
  );
}
