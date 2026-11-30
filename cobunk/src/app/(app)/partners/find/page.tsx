"use client";

// Referral network › Find partners: the places near you that send people who need a room, from public
// directories (lib/partner-finder.ts, server/partner-sources.ts). Add one to your partners and the book's
// agency call script takes over; pick a few and plan a day of drop-in visits.

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import {
  FINDER_CATEGORIES, FINDER_ORDER, RADII, SOURCE_LABEL, US_STATES, addFoundPartner, directionsUrl, findProblem, nextVisitDay, partnerFor, planVisits, visitOrder,
  type FinderCategory, type FinderResult, type FoundPlace,
} from "@/lib/partner-finder";
import { Icon } from "@/components/Icon";
import { ContactLookup } from "@/components/partners/ContactLookup";
import { MAPS_KEY, PartnerMap } from "@/components/partners/PartnerMap";
import { fmtDate, useToast } from "@/components/ui";

const CAT: Record<FinderCategory, { color: string; soft: string }> = {
  va: { color: "#3b6fe0", soft: "#e4ebfc" },
  hospital: { color: "#e0566a", soft: "#fde4e7" },
  treatment: { color: "#c2477f", soft: "#fbe3ee" },
  veterans: { color: "#2f8fb3", soft: "#dff1f8" },
  shelter: { color: "#119a6c", soft: "#ddf1e8" },
  reentry: { color: "#6b7f2a", soft: "#eef3dc" },
  services: { color: "#0f7d8c", soft: "#dcf1f3" },
  jobs: { color: "#d99a12", soft: "#fff1cc" },
  faith: { color: "#8a5cf0", soft: "#eee6fe" },
};
const COLORS: Record<string, string> = Object.fromEntries(Object.entries(CAT).map(([k, v]) => [k, v.color]));

const initialsOf = (name: string) => name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !/^(of|the|and|for|inc|llc)$/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "•";
const mapsUrl = (p: FoundPlace) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name}, ${p.address}, ${p.city}, ${p.state} ${p.zip}`)}`;
const lookUp = (p: FoundPlace) => `https://www.google.com/search?q=${encodeURIComponent(`${p.name} ${p.city} ${p.state}`)}`;
const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "").slice(0, 11)}`;

/** The state the company works in, from its first house's address ("…, Bronx, NY 10461"). */
function homeState(addresses: string[]): string {
  for (const a of addresses) {
    const m = a.match(/\b([A-Z]{2})\s+\d{5}\b/) ?? a.match(/,\s*([A-Z]{2})\s*$/);
    if (m && (US_STATES as readonly string[]).includes(m[1])) return m[1];
  }
  return "";
}

export default function FindPartnersPage() {
  const { state, act } = useStore();
  const toast = useToast();
  const [where, setWhere] = useState(() => state.houses[0]?.city || state.org.city || "");
  const [st, setSt] = useState(() => homeState(state.houses.map((h) => h.address)));
  const [radius, setRadius] = useState<number>(10);
  // Nothing picked at first: you search for exactly the kinds you turn on.
  const [cats, setCats] = useState<FinderCategory[]>([]);
  const [searched, setSearched] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<FinderResult | null>(null);
  const [show, setShow] = useState<FinderCategory | "all">("all");
  const [visit, setVisit] = useState<string[]>([]);
  const [day, setDay] = useState(() => nextVisitDay(dayString(new Date())));
  const [focus, setFocus] = useState<string | null>(null);
  const cards = useRef<Record<string, HTMLElement | null>>({});

  const search = async () => {
    const q = { where: where.trim(), state: st, radius, categories: cats };
    const p = findProblem(q);
    if (p) { setError(p); return; }
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/partners/find", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...q, today: dayString(new Date()) }) });
      const j = await r.json();
      if (!r.ok || j.error) { setError(j.error ?? "The search didn't finish. Try again in a minute."); return; }
      setResult(j as FinderResult);
      setSearched(radius);
      setShow("all");
      setVisit([]);
    } catch {
      setError("The search didn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const places = useMemo(() => result?.places ?? [], [result]);
  const counts = useMemo(() => {
    const c = new Map<FinderCategory, number>();
    for (const p of places) c.set(p.category, (c.get(p.category) ?? 0) + 1);
    return c;
  }, [places]);
  const shown = show === "all" ? places : places.filter((p) => p.category === show);
  const inside = places.filter((p) => !p.beyond).length;
  const added = places.filter((p) => partnerFor(state, p)).length;
  const stops = useMemo(() => (result ? visitOrder(result.center, places.filter((p) => visit.includes(p.id))) : []), [result, places, visit]);

  const add = (p: FoundPlace) => {
    act((s, now) => addFoundPartner(s, p, now).state);
    toast.show(`${p.name} is in your partners. Ask for the ${FINDER_CATEGORIES[p.category].ask.toLowerCase()}.`);
  };
  const toggleVisit = (id: string) => setVisit((v) => (v.includes(id) ? v.filter((x) => x !== id) : v.length >= 8 ? v : [...v, id]));
  const pick = (id: string) => {
    setFocus(id);
    const p = places.find((x) => x.id === id);
    if (p && show !== "all" && p.category !== show) setShow("all");
    setTimeout(() => cards.current[id]?.scrollIntoView({ behavior: "smooth", block: "center" }), 30);
  };
  const plan = () => {
    if (!stops.length) return;
    act((s, now) => planVisits(s, stops, day, now));
    toast.show(`Visit day on ${fmtDate(day, { weekday: "short", month: "short", day: "numeric" })}: ${stops.length} ${stops.length === 1 ? "stop" : "stops"} on Today and the calendar.`);
    setVisit([]);
  };

  return (
    <div className="pp">
      <section className="pp-hero">
        <form className="pf-form" onSubmit={(e) => { e.preventDefault(); void search(); }} noValidate>
          <p className="pp-eyebrow">Find partners</p>
          <h2>Who near you sends people who need a room?</h2>
          <p className="pp-hero-sub">Hospitals, VA medical centers, treatment programs, veteran groups, shelters and reentry programs near you, from public directories. Add the ones you want and start calling.</p>
          <div className="pf-row">
            <label className="pf-field">City or ZIP code<input value={where} onChange={(e) => setWhere(e.target.value)} placeholder="Like: Bronx or 10451" maxLength={80} /></label>
            <label className="pf-field">State
              <select value={st} onChange={(e) => setSt(e.target.value)}>
                <option value="">—</option>
                {US_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>
          <div className="pf-field" role="group" aria-label="How far to look">How far
            <div className="pf-chips">
              {RADII.map((r) => <button key={r} type="button" className="pf-chip" aria-pressed={radius === r} onClick={() => setRadius(r)}>{r} mi</button>)}
            </div>
          </div>
          <div className="pf-field" role="group" aria-label="Kinds of places">What to look for <span className="pf-hint">Turn on each kind you want. Only those are searched.</span>
            <div className="pf-chips">
              {FINDER_ORDER.map((c) => (
                <button key={c} type="button" className="pf-chip" aria-pressed={cats.includes(c)} style={{ "--k": CAT[c].color } as React.CSSProperties}
                  onClick={() => setCats((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))}>
                  <i aria-hidden="true" />{FINDER_CATEGORIES[c].label}
                </button>
              ))}
            </div>
          </div>
          {error ? <p role="alert" className="rounded-[12px] bg-[#fde4e7] px-3 py-2 text-[13.5px] font-semibold text-[#9b1c1c]">{error}</p> : null}
          <button className="btn gold pf-go" type="submit" disabled={busy || !cats.length}><Icon name="search" size={16} /> {busy ? "Searching…" : !cats.length ? "Pick what to look for" : cats.length === 1 ? `Find ${FINDER_CATEGORIES[cats[0]].label}` : `Find ${cats.length} kinds of places`}</button>
          <p className="pf-legal">Directory details are collected from public sources and can change. Call to confirm services, who they serve and how they refer. The first search in a state can take up to a minute.</p>
        </form>
        {MAPS_KEY ? (
          <PartnerMap center={result?.center ?? null} radius={searched} places={shown} colors={COLORS} focus={focus} visit={visit} onPick={pick}
            caption={result ? `${result.center.label}: tap a dot to see the place.` : busy ? "Looking…" : "Your search area. Places show up here as dots."} />
        ) : (
          <Radar result={result ? { ...result, places: shown } : null} busy={busy} radius={radius} focus={focus} visit={visit} onPick={pick} />
        )}
      </section>

      {busy && !result ? (
        <div className="pf-list" aria-hidden="true">{[0, 1, 2].map((i) => <div key={i} className="pf-skel" />)}</div>
      ) : result ? (
        <div className="pf-main">
          <section aria-labelledby="pf-results-h">
            <div className="pp-sec-h">
              <h3 id="pf-results-h">{inside} {inside === 1 ? "place" : "places"} within {searched} miles of {result.center.label}{places.length > inside ? ` · ${places.length - inside} nearest past that` : ""}</h3>
              <p>Nearest first. {added ? `${added} already in your partners. ` : ""}Pick up to 8 for a visit day.</p>
            </div>
            <div className="pf-tabs" role="group" aria-label="Show one kind of place">
              <button type="button" className="pf-tab" aria-pressed={show === "all"} onClick={() => setShow("all")}>All <b>{places.length}</b></button>
              {FINDER_ORDER.filter((c) => counts.get(c)).map((c) => (
                <button key={c} type="button" className="pf-tab" aria-pressed={show === c} style={{ "--k": CAT[c].color } as React.CSSProperties} onClick={() => setShow(c)}>
                  <i aria-hidden="true" />{FINDER_CATEGORIES[c].label} <b>{counts.get(c)}</b>
                </button>
              ))}
            </div>
            {result.notes.length ? <ul className="mt-3 flex flex-col gap-1">{result.notes.map((n) => <li key={n} className="pf-meta">{n}</li>)}</ul> : null}
            <ul className="pf-list">
              {shown.map((p) => {
                const partner = partnerFor(state, p);
                const c = FINDER_CATEGORIES[p.category];
                const picked = visit.includes(p.id);
                return (
                  <li key={p.id} ref={(el) => { cards.current[p.id] = el; }} className={`pf-card${focus === p.id ? " on" : ""}`} style={{ "--k": CAT[p.category].color, "--ks": CAT[p.category].soft } as React.CSSProperties}>
                    <span className="pf-badge" aria-hidden="true">{initialsOf(p.name)}</span>
                    <div className="pf-head">
                      <h4>{p.name}</h4>
                      {p.miles != null ? <span className="pf-miles">{p.milesApprox ? "about " : ""}{p.miles} mi</span> : null}
                      {p.beyond ? <span className="pf-far">Nearest one, past {searched} mi</span> : null}
                    </div>
                    <p className="pf-type">{c.label.replace(/s$/, "")} · {p.type}</p>
                    <div className="pf-body">
                      <p className="pf-line"><Pin />{[p.address, p.city, `${p.state} ${p.zip}`].filter(Boolean).join(", ")}</p>
                      {p.phone ? <p className="pf-line"><Icon name="phone" size={14} />{p.phone}</p> : null}
                      {p.about ? <p className="pf-line text-[var(--muted)]">{p.about}</p> : null}
                      {p.tags.length ? <div className="pf-tags">{p.tags.map((t) => <span key={t}>{t}</span>)}</div> : null}
                      <p className="pf-ask">Ask for: <b>{c.ask}</b>{p.contact ? <> · Listed contact: <b>{p.contact.name}</b>{p.contact.title ? `, ${p.contact.title}` : ""}{p.contact.phone && p.contact.phone !== p.phone ? `, ${p.contact.phone}` : ""}</> : null}</p>
                      <p className="pf-meta">Last checked {fmtDate(p.checkedOn, { month: "short", day: "numeric", year: "numeric" })} · {SOURCE_LABEL[p.source]}</p>
                      <div className="pf-acts">
                        {p.phone ? <a className="pf-act" href={tel(p.phone)}><Icon name="phone" size={16} />Call</a> : <a className="pf-act" href={lookUp(p)} target="_blank" rel="noreferrer"><Icon name="search" size={16} />Look it up</a>}
                        {p.website ? <a className="pf-act" href={p.website} target="_blank" rel="noreferrer"><Globe />Website</a> : <a className="pf-act" href={lookUp(p)} target="_blank" rel="noreferrer"><Globe />Find site</a>}
                        <a className="pf-act" href={mapsUrl(p)} target="_blank" rel="noreferrer"><Pin size={16} />Directions</a>
                        {partner ? (
                          <Link className="pf-act done" href="/partners"><Icon name="check" size={16} />In partners</Link>
                        ) : (
                          <button type="button" className="pf-act" onClick={() => add(p)}><Icon name="plus" size={16} />Add</button>
                        )}
                      </div>
                      <button type="button" className="pf-act visit" aria-pressed={picked} onClick={() => toggleVisit(p.id)} disabled={!picked && visit.length >= 8} style={{ minHeight: 38, flexDirection: "row" }}>
                        {picked ? <><Icon name="check" size={15} /> On the visit day</> : "Add to a visit day"}
                      </button>
                      <ContactLookup place={p} onSaved={(t) => toast.show(t)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <aside className="pf-side">
            <section className="pf-panel" aria-labelledby="pf-visit-h">
              <h3 id="pf-visit-h">Visit day{stops.length ? ` · ${stops.length} ${stops.length === 1 ? "stop" : "stops"}` : ""}</h3>
              {stops.length ? (
                <>
                  <ol className="pf-stops">
                    {stops.map((p) => <li key={p.id}><span><b>{p.name}</b><small>{p.address}{p.miles != null ? ` · ${p.miles} mi from ${result.center.label}` : ""}</small></span></li>)}
                  </ol>
                  <label className="field">Day<input className="input" type="date" value={day} min={dayString(new Date())} onChange={(e) => setDay(e.target.value)} /></label>
                  <button type="button" className="btn" onClick={plan}>Put it on Today and the calendar</button>
                  <a className="btn ghost" href={directionsUrl(stops)} target="_blank" rel="noreferrer">Open the route in Google Maps</a>
                  <p className="pf-meta">Each stop is added to your partners, with a task to drop in, ask for the right person and leave a flyer.</p>
                </>
              ) : (
                <p className="text-[13.5px] text-[var(--muted)]">Pick places with &ldquo;Add to a visit day&rdquo;. They&apos;re put in driving order, nearest first.</p>
              )}
            </section>
            <section className="pf-panel pf-who-panel" aria-labelledby="pf-who-h">
              <h3 id="pf-who-h">Who to ask for</h3>
              <ul className="pf-who">
                {FINDER_ORDER.filter((c) => counts.get(c)).map((c) => (
                  <li key={c} style={{ "--k": CAT[c].color } as React.CSSProperties}><i aria-hidden="true" /><span><b>{FINDER_CATEGORIES[c].label}:</b> {FINDER_CATEGORIES[c].ask}. {FINDER_CATEGORIES[c].why}</span></li>
                ))}
              </ul>
              <p className="pf-meta">Once a place is in your partners, find its discharge planners and caseworkers on LinkedIn from its card on <Link className="underline" href="/partners">Partners</Link>.</p>
            </section>
          </aside>
        </div>
      ) : null}
      {toast.node}
    </div>
  );
}

/** The places around you, by direction and distance. A dot per place; yours is the gold one in the middle. */
function Radar({ result, busy, radius, focus, visit, onPick }: { result: FinderResult | null; busy: boolean; radius: number; focus: string | null; visit: string[]; onPick: (id: string) => void }) {
  const R = 190;
  const C = 220;
  const reach = result ? Math.max(1, ...result.places.map((p) => p.miles ?? 0)) : radius;
  const scale = R / Math.max(reach, 1);
  const pos = (p: FoundPlace) => {
    if (!result || p.lat == null || p.lng == null) return null;
    const dy = (p.lat - result.center.lat) * 69;
    const dx = (p.lng - result.center.lng) * 69 * Math.cos((result.center.lat * Math.PI) / 180);
    const d = Math.hypot(dx, dy);
    const k = d > reach ? reach / d : 1;
    return { x: C + dx * k * scale, y: C - dy * k * scale };
  };
  const rings = [1 / 3, 2 / 3, 1];
  return (
    <figure className="pf-radar" aria-label={result ? `Map of ${result.places.length} places around ${result.center.label}` : "Map of places around you"}>
      <svg viewBox="0 0 440 440" role="img">
        <defs>
          <radialGradient id="pf-glow"><stop offset="0%" stopColor="rgba(79,209,161,.35)" /><stop offset="100%" stopColor="rgba(79,209,161,0)" /></radialGradient>
          <linearGradient id="pf-sw" x1="0" x2="1"><stop offset="0%" stopColor="rgba(255,212,94,0)" /><stop offset="100%" stopColor="rgba(255,212,94,.28)" /></linearGradient>
        </defs>
        <circle cx={C} cy={C} r={R} fill="url(#pf-glow)" />
        {rings.map((f) => <circle key={f} className="ring" cx={C} cy={C} r={R * f} />)}
        {rings.map((f) => <text key={`l${f}`} className="ring-l" x={C + 4} y={C - R * f - 4}>{Math.round(reach * f * 10) / 10} mi</text>)}
        {busy ? <path className="sweep" d={`M${C} ${C} L${C + R} ${C} A${R} ${R} 0 0 0 ${C + R * Math.cos(Math.PI / 5)} ${C - R * Math.sin(Math.PI / 5)} Z`} fill="url(#pf-sw)" /> : null}
        {result?.places.map((p) => {
          const at = pos(p);
          if (!at) return null;
          const on = focus === p.id || visit.includes(p.id);
          return (
            <circle key={p.id} className={`dot${on ? " on" : ""}`} cx={at.x} cy={at.y} r={on ? 7 : 5} fill={CAT[p.category].color} onClick={() => onPick(p.id)}>
              <title>{`${p.name}${p.miles != null ? ` · ${p.miles} mi` : ""}`}</title>
            </circle>
          );
        })}
        <circle className="you" cx={C} cy={C} r={8} />
        <circle cx={C} cy={C} r={14} fill="none" stroke="rgba(255,212,94,.5)" strokeWidth={2} />
      </svg>
      <figcaption>{result ? `${result.center.label}: tap a dot to see the place.` : busy ? "Looking…" : "Your search area. Places show up here as dots."}</figcaption>
    </figure>
  );
}

function Pin({ size = 14 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>;
}
function Globe() {
  return <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" /></svg>;
}
