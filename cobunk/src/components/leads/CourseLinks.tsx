"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { COURSE_FILTERS, addSearchArea, areaName, areaProblem, isCourse, removeSearchArea, setSiteFilters, siteLinks, siteSearchOf, updateSearchArea } from "@/lib/site-search";
import type { SearchArea, SiteFilters } from "@/lib/types";
import { Icon } from "@/components/Icon";

type Draft = Omit<SearchArea, "id">;
const blank = (city = ""): Draft => ({ city, state: "", zip: "", craigslist: "", facebook: "" });

/**
 * One-click rental searches on Zillow, Facebook Marketplace and Craigslist for each of the
 * company's areas, set to the course's filters. The person browses each site themselves.
 */
export function CourseLinks() {
  const { state, act } = useStore();
  const { filters, areas } = siteSearchOf(state);
  const [draft, setDraft] = useState<Draft>(() => blank(state.org.city));
  const [editing, setEditing] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const problem = areaProblem(draft);
  const setF = (patch: Partial<SiteFilters>) => act((s) => setSiteFilters(s, patch));
  const course = isCourse(filters);

  function saveArea() {
    if (problem) return;
    act((s) => (editing ? updateSearchArea(s, editing, draft) : addSearchArea(s, draft)));
    setDraft(blank());
    setEditing(null);
  }

  const summary = [filters.housesOnly ? "Houses only" : "Any home type", filters.minBeds ? `${filters.minBeds}+ bedrooms` : "", filters.minSqft ? `${Number(filters.minSqft).toLocaleString("en-US")}+ sq ft` : "", filters.maxRent ? `rent up to $${Number(filters.maxRent.replace(/[$,]/g, "")).toLocaleString("en-US")}` : "", filters.ownersOnly ? "private owners" : ""].filter(Boolean).join(" · ");

  return (
    <section className="card flex flex-col gap-4" aria-label="Course search links">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto min-w-0 flex-1 basis-[260px]">
          <h2>Search the rental sites</h2>
          <p className="muted text-[14px]">One click opens each site already set to your search. You browse it yourself, then paste each owner&apos;s listing below with <b>Add a listing</b>.</p>
        </div>
        <button type="button" className={`btn ${course ? "pri" : "gold"}`} aria-pressed={course} onClick={() => setF(COURSE_FILTERS)}>
          <Icon name="check" size={15} strokeWidth={2.4} /> Course preset
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
        <span className="chip !whitespace-normal">{summary}</span>
        <button type="button" className="btn sm ghost" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{showFilters ? "Done" : "Change filters"}</button>
      </div>
      {showFilters ? (
        <div className="grid grid-cols-2 gap-3 rounded-[14px] border border-[var(--line)] p-3 md:grid-cols-5 md:items-end">
          <NumField label="Bedrooms, at least" value={filters.minBeds} onSave={(v) => setF({ minBeds: v })} />
          <NumField label="Sq ft, at least" value={filters.minSqft} onSave={(v) => setF({ minSqft: v })} />
          <NumField label="Rent, at most" value={filters.maxRent} onSave={(v) => setF({ maxRent: v })} />
          <label className="check self-center"><input type="checkbox" checked={filters.housesOnly} onChange={(e) => setF({ housesOnly: e.target.checked })} /><span>Houses only</span></label>
          <label className="check self-center"><input type="checkbox" checked={filters.ownersOnly} onChange={(e) => setF({ ownersOnly: e.target.checked })} /><span>Private owners only</span></label>
        </div>
      ) : null}

      {areas.length ? (
        <ul className="grid gap-3 lg:grid-cols-2">
          {areas.map((a) => (
            <li key={a.id} className="flex min-w-0 flex-col gap-2.5 rounded-[16px] border border-[var(--line)] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <b className="mr-auto text-[15px]">{areaName(a)}</b>
                <button type="button" className="btn sm ghost" onClick={() => { setEditing(a.id); setDraft({ city: a.city, state: a.state, zip: a.zip, craigslist: a.craigslist ?? "", facebook: a.facebook ?? "" }); }}>Edit</button>
                <button type="button" className="btn sm ghost" aria-label={`Remove ${areaName(a)}`} onClick={() => act((s) => removeSearchArea(s, a.id))}>Remove</button>
              </div>
              <ul className="flex flex-col gap-2">
                {siteLinks(a, filters).map((l) => (
                  <li key={l.site} className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-3">
                    {l.url ? (
                      <a className="btn sm self-start sm:w-[132px] sm:shrink-0" href={l.url} target="_blank" rel="noopener" aria-label={`Open ${l.label} for ${areaName(a)} (new tab)`}>
                        <Icon name="search" size={14} /> {l.site === "facebook" ? "Facebook" : l.label} <span aria-hidden="true">↗</span>
                      </a>
                    ) : <span className="btn sm self-start opacity-50 sm:w-[132px] sm:shrink-0" aria-disabled="true">{l.label}</span>}
                    {l.notes.length ? <span className="faint min-w-0 text-[12.5px] sm:pt-1.5">{l.notes.join(" ")}</span> : null}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : <p className="muted text-[14px]">Add the cities or ZIP codes you lease in. Each gets its own links. A city with a ZIP also gets a Craigslist link.</p>}

      <div className="flex flex-col gap-3 border-t border-[var(--line)] pt-3">
        <h4 className="font-bold">{editing ? `Edit ${areaName(areas.find((a) => a.id === editing) ?? draft)}` : "Add an area"}</h4>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-[minmax(0,1fr)_90px_120px]">
          <label className="field col-span-2 md:col-span-1">City<input className="input" value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} placeholder="Riverside" /></label>
          <label className="field">State<input className="input" value={draft.state} maxLength={2} onChange={(e) => setDraft({ ...draft, state: e.target.value })} placeholder="CA" /></label>
          <label className="field">ZIP<input className="input" value={draft.zip} maxLength={5} inputMode="numeric" onChange={(e) => setDraft({ ...draft, zip: e.target.value })} placeholder="92501" /></label>
        </div>
        <details className="text-[13.5px]">
          <summary className="cursor-pointer font-semibold">Craigslist site and Facebook place (optional)</summary>
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            <label className="field">Craigslist site<input className="input" value={draft.craigslist ?? ""} onChange={(e) => setDraft({ ...draft, craigslist: e.target.value })} placeholder="inlandempire" />
              <span className="text-[12px] font-medium text-[#7a888c]">The word before .craigslist.org for this area (find it on craigslist.org/about/sites). Searches the whole Craigslist area.</span>
            </label>
            <label className="field">Facebook place<input className="input" value={draft.facebook ?? ""} onChange={(e) => setDraft({ ...draft, facebook: e.target.value })} placeholder="sanantonio" />
              <span className="text-[12px] font-medium text-[#7a888c]">Set the area in Marketplace once, then paste the link (or the word after /marketplace/). Without it, Facebook uses your Marketplace location.</span>
            </label>
          </div>
        </details>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn pri" disabled={!!problem} onClick={saveArea}>{editing ? "Save area" : "Add area"}</button>
          {editing ? <button type="button" className="btn ghost" onClick={() => { setEditing(null); setDraft(blank()); }}>Cancel</button> : null}
          {problem && (draft.city || draft.zip || draft.state) ? <span className="faint text-[12.5px]">{problem}</span> : null}
        </div>
      </div>
    </section>
  );
}

/** A number box that saves when you leave it, not on every key. */
function NumField({ label, value, onSave }: { label: string; value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  const [was, setWas] = useState(value);
  if (value !== was) {
    setWas(value);
    setV(value);
  }
  return <label className="field">{label}<input className="input" value={v} inputMode="numeric" placeholder="Any" onChange={(e) => setV(e.target.value)} onBlur={() => { if (v.trim() !== value) onSave(v.trim()); }} /></label>;
}
