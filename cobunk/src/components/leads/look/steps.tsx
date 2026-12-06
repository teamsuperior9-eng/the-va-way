"use client";

// The four steps of Leads › What to look for. Each one changes the real search (settings.siteSearch):
// the same filters and areas Zillow, Facebook and the CoBunk helper use.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { areaClass } from "@/lib/area-class";
import { COURSE_FILTERS, MAX_AREAS, addSearchArea, areaName, bedsText, areaProblem, isCourse, markLookStep, removeSearchArea, siteLinks, siteSearchOf, updateSearchArea } from "@/lib/site-search";
import type { SearchArea, SiteFilters } from "@/lib/types";
import { useMinute } from "../hunt/parts";
import { preTicked, ringBands, scoreZips, zipLine, type RingZip } from "@/lib/ring-zips";
import { useCityNames, useRingFinder } from "@/lib/ring-finder";
import { HouseScene, Icon, RingCity, type Ring, type RingDot } from "./art";
import { RingMap } from "./RingMap";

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
  return [f.housesOnly ? "Houses" : "Any home", bedsText(f), num(f.minSqft) ? `${num(f.minSqft).toLocaleString("en-US")}+ sq ft` : "", num(f.maxRent) ? `up to $${num(f.maxRent).toLocaleString("en-US")}` : "", f.ownersOnly ? "private owners" : ""].filter(Boolean);
}

/* ---------------- 1 · Find your ring: a city, its class B ZIP codes, pinned ---------------- */

const CLASS_NAME: Record<Ring, string> = { B: "Class B · the ring you search", A: "Class A · the core downtown", C: "Class C · older, farther out" };
const AGES_NOTE = {
  ok: (y?: number) => `From the Census (${y ? `ACS ${y}` : "ACS"} 5-year). Each ZIP's class goes by how new its homes are first, then by how far it is from downtown.`,
  "no-key": () => "The Census housing numbers aren't switched on yet (they need a free Census key on the server), so these ZIPs go by distance from downtown only.",
  unavailable: () => "The Census housing numbers didn't load this time, so these ZIPs go by distance from downtown only. Try again later.",
} as const;

export function RingStep() {
  const { state, act } = useStore();
  const { areas } = siteSearchOf(state);
  const { ready, find, go } = useRingFinder();
  const [city, setCity] = useState("");
  const [st, setSt] = useState("");
  const [suggest, setSuggest] = useState(false);
  const names = useCityNames(suggest ? city : "", st);
  const result = find.status === "done" ? find.result : null;

  // The ZIPs as scored from downtown: the city's center, or a ZIP the person says is downtown.
  const [downtown, setDowntown] = useState<string | null>(null);
  const zips = useMemo(() => {
    if (!result) return [];
    const d = downtown ? result.zips.find((z) => z.zip === downtown) : undefined;
    return d ? scoreZips(result.zips, d, result.center.cityMiles) : result.zips;
  }, [result, downtown]);
  const pinnedZips = new Set(areas.map((a) => a.zip.trim()).filter(Boolean));
  const room = Math.max(0, MAX_AREAS - areas.length);
  const fresh = (list: RingZip[]) => new Set(preTicked(list.filter((z) => !pinnedZips.has(z.zip)), Math.min(10, room)));

  // Class B comes ticked: when a new city comes back, and again when downtown moves.
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [seen, setSeen] = useState<typeof result>(null);
  if (result !== seen) { setSeen(result); setDowntown(null); setTicked(result ? fresh(result.zips) : new Set()); }
  const recenter = (zip: string | null) => {
    if (!result) return;
    setDowntown(zip);
    const d = zip ? result.zips.find((z) => z.zip === zip) : undefined;
    setTicked(fresh(d ? scoreZips(result.zips, d, result.center.cityMiles) : result.zips));
  };

  const [sel, setSel] = useState<Ring>("B");
  const [hot, setHot] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<Ring, boolean>>({ A: false, B: true, C: false });
  const toPin = zips.filter((z) => ticked.has(z.zip) && !pinnedZips.has(z.zip));
  const full = toPin.length >= room;
  const toggle = (zip: string) => {
    if (pinnedZips.has(zip)) return;
    setTicked((t) => {
      const n = new Set(t);
      if (n.has(zip)) n.delete(zip); else if (n.size < room) n.add(zip);
      return n;
    });
  };
  const [pinned, setPinned] = useState<number | null>(null);
  const pinAll = () => {
    if (!result || !toPin.length) return;
    const { center } = result;
    act((s) => toPin.reduce((acc, z) => addSearchArea(acc, { city: z.city ?? center.city, state: z.state ?? center.state, zip: z.zip, craigslist: "", facebook: "" }), s));
    setPinned(toPin.length);
    setTicked(new Set());
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSuggest(false);
    setPinned(null);
    if (city.trim().length >= 2 && /^[A-Za-z]{2}$/.test(st.trim())) go(city, st);
  };
  const busy = find.status === "busy";
  const counts = { A: 0, B: 0, C: 0 } as Record<Ring, number>;
  zips.forEach((z) => { counts[z.cls]++; });
  const dots: RingDot[] = zips.map((z) => ({ zip: z.zip, cls: z.cls, miles: z.miles, bearing: z.bearing, on: ticked.has(z.zip), pinned: pinnedZips.has(z.zip) }));
  const center = result?.center;
  const dtZip = downtown ? zips.find((z) => z.zip === downtown) : undefined;
  const drawnLabel = center ? `${center.city}, ${center.state}: ${counts.A} class A, ${counts.B} class B and ${counts.C} class C ZIP codes.` : undefined;
  // The drawn rings: before a city is found, while it's being found, and in place of the map when Google Maps can't load.
  const drawing = (
    <RingCity sel={sel} onPick={setSel} dots={dots} bands={center ? ringBands(center.cityMiles) : undefined} far={result?.radius}
      onDot={toggle} hot={hot} onHot={setHot} scanning={busy} label={drawnLabel} />
  );

  return (
    <div className="lk-rf">
      <form className="lk-find" onSubmit={submit} aria-label="Find a city's ZIP codes">
        <span className="lk-sn" aria-hidden="true">1</span>
        <div className="lk-find-city">
          <label className="hn-field">Your city
            <input value={city} autoComplete="off" placeholder="Riverside" disabled={!ready} role="combobox" aria-controls="lk-cities" aria-autocomplete="list" aria-expanded={suggest && names.length > 0}
              onChange={(e) => { setCity(e.target.value); setSuggest(true); }} onBlur={() => setTimeout(() => setSuggest(false), 150)} />
          </label>
          {suggest && names.length ? (
            <ul id="lk-cities" className="lk-suggest" role="listbox" aria-label="Cities">
              {names.map((n) => (
                <li key={`${n.city}-${n.state}`} role="option" aria-selected={false}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setCity(n.city); setSt(n.state); setSuggest(false); setPinned(null); go(n.city, n.state); }}>
                    <Icon name="pin" size={14} /> {n.city}, <b>{n.state}</b>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <label className="hn-field lk-find-st">State<input value={st} maxLength={2} placeholder="CA" disabled={!ready} onChange={(e) => setSt(e.target.value.replace(/[^a-z]/gi, "").toUpperCase())} /></label>
        <button type="submit" className="btn pri" disabled={!ready || busy || city.trim().length < 2 || !/^[A-Za-z]{2}$/.test(st.trim())}>
          <Icon name="search" size={16} /> {busy ? "Finding…" : "Find its ZIP codes"}
        </button>
        {!ready ? <p className="lk-fine full">The ZIP finder works once you&apos;re signed in to your company. You can still pin ZIP codes by hand below.</p> : null}
        {find.status === "error" ? <p className="lk-fine full err" role="alert">{find.error}</p> : null}
      </form>

      <div className="lk-two rf">
        <div className="lk-art">
          {result && center ? (
            <RingMap zips={zips} shapes={result.shapes} downtown={dtZip ?? center} ticked={ticked} pinned={pinnedZips} hot={hot} sel={sel}
              onToggle={toggle} onHot={setHot} fallback={drawing} label={drawnLabel ?? ""} />
          ) : drawing}
          {result && center ? (
            <div className="lk-legend" role="group" aria-label="The book's three classes of real estate (Chapter 2.2)">
              {(["B", "A", "C"] as Ring[]).map((r) => {
                const row = RINGS.find((x) => x.cls === r)!;
                return (
                  <button key={r} type="button" className={`lk-leg c${r} ${sel === r ? "on" : ""}`} aria-pressed={sel === r} onClick={() => { setSel(r); setOpen((o) => ({ ...o, [r]: true })); }}>
                    <i aria-hidden="true">{r}</i>
                    <span className="lk-leg-t"><b>Class {r} · {row.age}</b><small>{row.see}</small></span>
                    <em>{counts[r]} {counts[r] === 1 ? "ZIP" : "ZIPs"}</em>
                  </button>
                );
              })}
              <span className="lk-dt-l">
                <i aria-hidden="true" /> Downtown: {dtZip ? `ZIP ${dtZip.zip}` : `${center.city}'s center`}
                {downtown ? <button type="button" className="hn-txt" onClick={() => recenter(null)}>Back to the city center</button> : null}
              </span>
            </div>
          ) : busy ? <p className="lk-fine center">Reading the Census for {find.city}, {find.state.toUpperCase()}…</p> : null}
        </div>

        <div className="lk-side">
          {result && center ? (
            <>
              <h4 className="lk-sub"><span className="lk-sn" aria-hidden="true">2</span> Tick the ZIP codes to search</h4>
              <p className={`lk-fine ${result.ages === "ok" ? "" : "warn"}`}>{AGES_NOTE[result.ages](result.acsYear)}</p>
              {zips.length ? (["B", "A", "C"] as Ring[]).map((r) => {
                const list = zips.filter((z) => z.cls === r);
                if (!list.length) return null;
                return (
                  <section key={r} className={`lk-zgroup c${r}`} aria-label={CLASS_NAME[r]}>
                    <button type="button" className="lk-zgroup-h" aria-expanded={open[r]} onClick={() => setOpen((o) => ({ ...o, [r]: !o[r] }))}>
                      <span className={`lk-zl c${r}`}>{r}</span>{CLASS_NAME[r]}<small>{list.length} {list.length === 1 ? "ZIP" : "ZIPs"}</small><span className="lk-chev" aria-hidden="true">{open[r] ? "−" : "+"}</span>
                    </button>
                    {open[r] ? (
                      <ul className="lk-zcards">
                        {list.map((z) => {
                          const isPinned = pinnedZips.has(z.zip), on = ticked.has(z.zip);
                          return (
                            <li key={z.zip} className={`lk-zc c${z.cls} ${on ? "on" : ""} ${isPinned ? "pinned" : ""} ${hot === z.zip ? "hot" : ""}`} onMouseEnter={() => setHot(z.zip)} onMouseLeave={() => setHot(null)}>
                              <button type="button" role="checkbox" aria-checked={on || isPinned} disabled={isPinned || (!on && full)} className="lk-zc-t" onClick={() => toggle(z.zip)} onFocus={() => setHot(z.zip)}>
                                <span className="lk-box" aria-hidden="true">{on || isPinned ? <Icon name="check" size={14} /> : null}</span>
                                <span className="lk-zc-b">
                                  <b>{z.zip}<small>{isPinned ? "Pinned" : z.city && z.city !== center.city ? `${z.city}, ${z.state}` : ""}</small></b>
                                  <span>{zipLine(z).split(" · ").slice(1).join(" · ")}</span>
                                  {z.since2010 != null ? <i className="lk-zc-bar" aria-hidden="true" style={{ ["--p" as string]: `${Math.min(100, Math.round(z.since2010 * 200))}%` }} /> : null}
                                </span>
                              </button>
                              <button type="button" className={`lk-zc-dt ${downtown === z.zip ? "on" : ""}`} aria-pressed={downtown === z.zip} onClick={() => recenter(downtown === z.zip ? null : z.zip)} title="Score every ZIP from here instead">
                                {downtown === z.zip ? "Downtown" : "This is downtown"}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </section>
                );
              }) : <p className="lk-empty"><Icon name="pin" size={18} /> The Census has no ZIP codes around there. Pin them by hand below.</p>}
              <div className="lk-pinbar">
                <span className="lk-sn" aria-hidden="true">3</span>
                <button type="button" className="btn pri" disabled={!toPin.length} onClick={pinAll}><Icon name="pin" size={16} /> {toPin.length ? `Pin these ${toPin.length} ZIP${toPin.length === 1 ? "" : "s"}` : "Tick a ZIP to pin it"}</button>
                <span className="lk-fine" role="status">{pinned ? `✓ Pinned ${pinned}. Each one gets its own Zillow and Facebook search.` : !room ? `You've pinned ${MAX_AREAS}, the most there's room for. Remove one below to add another.` : full ? `That's all there's room for (${MAX_AREAS} areas in all).` : ""}</span>
              </div>
            </>
          ) : <BookRings sel={sel} setSel={setSel} />}
        </div>
      </div>

      {result ? <BookRings sel={sel} setSel={setSel} band /> : null}
      <PinnedAreas />
    </div>
  );
}

/** The book's table (Chapter 2.2) and the year-built check: what A, B and C mean. */
function BookRings({ sel, setSel, band }: { sel: Ring; setSel: (r: Ring) => void; band?: boolean }) {
  const [year, setYear] = useState("");
  const now = useMinute();
  const hit = now && /^\d{4}$/.test(year.trim()) ? areaClass(year.trim(), now) : null;
  const row = RINGS.find((r) => r.cls === sel)!;
  return (
    <div className={`lk-book ${band ? "band" : ""}`}>
      {band ? null : <div className="lk-book-t">
        <p className="lk-kicker">The book&apos;s three classes of real estate (Chapter 2.2)</p>
        <p className="lk-big">Picture your city as rings around downtown. You search class B. Type your city above to see its real ZIP codes on a map.</p>
        <div className="lk-seg" role="tablist" aria-label="Class of real estate">
          {RINGS.map((r) => (
            <button key={r.cls} type="button" role="tab" aria-selected={sel === r.cls} className={r.cls === "B" ? "b" : ""} onClick={() => setSel(r.cls)}>Class {r.cls}</button>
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
      </div>}
      <div className="lk-year">
        <label htmlFor="lk-year">Check a house by the year it was built</label>
        <div className="lk-year-row">
          <input id="lk-year" inputMode="numeric" maxLength={4} value={year} placeholder="2018" onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setYear(v); const c = now && v.length === 4 ? areaClass(v, now)?.cls : undefined; if (c) setSel(c); }} />
          <output htmlFor="lk-year" className={`lk-year-out ${hit ? `c${hit.cls}` : ""}`} aria-live="polite">{hit ? hit.tag : "Type a year"}</output>
        </div>
        <p className="lk-fine">When the helper saves a Zillow house, Leads shows the year it was built and the class that points to, like &ldquo;Built 2018 · class B&rdquo;.</p>
      </div>
    </div>
  );
}

/** The areas pinned so far, and adding, changing or removing one by hand (for any ZIP the finder misses). */
type Draft = Omit<SearchArea, "id">;
const blank = (): Draft => ({ city: "", state: "", zip: "", craigslist: "", facebook: "" });

function PinnedAreas() {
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
    <div className="lk-pinned">
      <h4 className="lk-sub"><Icon name="pin" size={16} /> Pinned {areas.length ? <small>{areas.length} {areas.length === 1 ? "area" : "areas"}</small> : null}</h4>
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
      ) : <p className="lk-empty"><Icon name="pin" size={18} /> No ZIP pinned yet. Find your city above, or add one by hand.</p>}
      <form className="lk-addarea" onSubmit={saveArea} aria-label={editing ? "Edit the area" : "Add an area by hand"}>
        <p className="lk-addarea-h full">{editing ? "Change this area" : "Add a ZIP by hand, for any the finder missed"}</p>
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

/* ---------------- 2 · Shape the house ---------------- */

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
        <div className={`lk-knob ${book("minBeds") && !filters.exactBeds ? "book" : ""}`}>
          <span className="lk-knob-i"><Icon name="bed" /></span>
          <span className="hn-label" id="lk-beds">Bedrooms</span>
          <div className="hn-step" role="group" aria-labelledby="lk-beds">
            <button type="button" aria-label="Fewer bedrooms" disabled={!beds} onClick={() => save(beds > 1 ? { minBeds: String(beds - 1) } : { minBeds: "", exactBeds: false })}>−</button>
            <b className="hn-num" aria-live="polite">{beds ? `${beds}${filters.exactBeds ? "" : "+"}` : "Any"}</b>
            <button type="button" aria-label="More bedrooms" disabled={beds >= 8} onClick={() => save({ minBeds: String(Math.max(1, beds + 1)) })}>+</button>
          </div>
          <div className="lk-seg" role="radiogroup" aria-label="How many bedrooms">
            <button type="button" role="radio" aria-checked={!filters.exactBeds} onClick={() => save({ exactBeds: false })}>at least</button>
            <button type="button" role="radio" aria-checked={!!filters.exactBeds} disabled={!beds} onClick={() => save({ exactBeds: true })}>exactly</button>
          </div>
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

/* ---------------- 4 · Open the hunt ---------------- */

export function HuntStep({ toPins }: { toPins: () => void }) {
  const { state, act } = useStore();
  const { filters, areas, done } = siteSearchOf(state);
  const bits = searchBits(filters);
  const opened = () => { if (!done?.includes("hunt")) act((s) => markLookStep(s, "hunt")); };
  if (!areas.length) {
    return (
      <div className="lk-launch-empty">
        <Icon name="pin" size={28} />
        <p>Pin a ZIP code in step 1, and its Zillow and Marketplace searches show here.</p>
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
