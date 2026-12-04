"use client";

// Leads › What to look for: five steps in order, from the part of town to every site opened already set.
//   1 Find your ring       the book's three classes (Chapter 2.2), and a year-built check     ticked by hand
//   2 Pin your ZIP codes   the areas Zillow and Facebook search                                done with one area
//   3 Shape the house      bedrooms, size, rent, home type, who lists it                       ticked by hand
//   4 Turn on your helpers the CoBunk helper in Chrome, Zillow and Facebook                    done when it's on, or ticked
//   5 Open the hunt        each area's searches, one click each                                done on the first open
// The ticks are saved with the search (settings.siteSearch.done), so they follow the company.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { useZillowHelper } from "@/lib/zillow-bridge";
import { useHelperOffice } from "@/lib/helper-office";
import { areaName, isCourse, markLookStep, setSiteFilters, siteSearchOf, type LookStep } from "@/lib/site-search";
import type { SiteFilters } from "@/lib/types";
import { HelperRows, HELPERS_LEDE } from "../hunt/HelperRows";
import { HelperFlow, Icon } from "./art";
import { HouseStep, HuntStep, PinStep, RingStep, num, rentText } from "./steps";
import "../hunt/hunt.css";
import "./look.css";

type Key = "ring" | "pins" | "house" | "helpers" | "hunt";
const STEPS: { key: Key; icon: "ring" | "pin" | "house" | "plug" | "rocket"; title: string; sub: string; lede: string }[] = [
  { key: "ring", icon: "ring", title: "Find your ring", sub: "Which part of town", lede: "Which ZIP codes? Start with the part of town the book searches." },
  { key: "pins", icon: "pin", title: "Pin your ZIP codes", sub: "Where to search", lede: "Each ZIP you pin gets its own Zillow and Facebook search." },
  { key: "house", icon: "house", title: "Shape the house", sub: "Beds, size, rent, owner", lede: "Change anything here. Zillow and Facebook open already set to it, and the helper uses it to flag listings that miss it." },
  { key: "helpers", icon: "plug", title: "Turn on your helpers", sub: "Save in one click", lede: HELPERS_LEDE },
  { key: "hunt", icon: "rocket", title: "Open the hunt", sub: "Every site, already set", lede: "One click opens each site with your search filled in. Save the houses you like with the CoBunk helper." },
];

export function LookFor() {
  const { state, act } = useStore();
  const search = siteSearchOf(state);
  const { filters, areas } = search;
  const ticked = search.done ?? [];
  const office = useHelperOffice();
  const { helper } = useZillowHelper();
  const helperOn = helper.ready || office.paired;

  const done: Record<Key, boolean> = {
    ring: ticked.includes("ring"),
    pins: areas.length > 0,
    house: ticked.includes("house"),
    helpers: helperOn || ticked.includes("helpers"),
    hunt: ticked.includes("hunt"),
  };
  const count = STEPS.filter((s) => done[s.key]).length;
  // The rail's line runs through the steps done in order, from step 1.
  const lead = STEPS.findIndex((s) => !done[s.key]) === -1 ? STEPS.length - 1 : STEPS.findIndex((s) => !done[s.key]) - 1;
  const firstOpen = STEPS.find((s) => !done[s.key])?.key ?? "hunt";
  const [picked, setPicked] = useState<Key | null>(null);
  const active = picked ?? firstOpen;
  const idx = STEPS.findIndex((s) => s.key === active);
  const step = STEPS[idx];
  const next = STEPS[idx + 1];
  const prev = STEPS[idx - 1];

  const stageRef = useRef<HTMLDivElement>(null);
  // On a phone the rail scrolls sideways: keep the open step in view.
  const railRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const rail = railRef.current, li = rail?.querySelector<HTMLElement>("li.now");
    if (rail && li && rail.scrollWidth > rail.clientWidth) rail.scrollTo({ left: li.offsetLeft - 20, behavior: "smooth" });
  }, [active]);
  const go = (k: Key) => {
    setPicked(k);
    requestAnimationFrame(() => {
      const el = stageRef.current;
      if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };
  // A tick keeps you on the step (the rail would otherwise follow the first open one).
  const tick = (k: Key, on: boolean) => {
    if (k === "pins") return;
    setPicked(active);
    act((s) => markLookStep(s, k as LookStep, on));
  };
  const finish = () => {
    if (!done[active] && active !== "pins") tick(active, true);
    if (next) go(next.key);
  };

  // The filters save as they change, with a short "Saved".
  const [saved, setSaved] = useState(false);
  const flash = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save = (patch: Partial<SiteFilters>) => {
    act((s) => setSiteFilters(s, patch));
    setSaved(true);
    if (flash.current) clearTimeout(flash.current);
    flash.current = setTimeout(() => setSaved(false), 1500);
  };
  useEffect(() => () => { if (flash.current) clearTimeout(flash.current); }, []);

  const R = 30, C = 2 * Math.PI * R;
  const all = count === STEPS.length;

  return (
    <div className="lk">
      <header className="lk-hero">
        <div className="lk-hero-t">
          <p className="lk-eyebrow">Your search</p>
          <h2>{all ? "Your search is ready" : "What to look for"}</h2>
          <p>{all ? "Every step is done. Open the hunt from step 5 any time, or change a step and every site follows." : "Five steps, in order: the part of town, the ZIP codes, the house, your helpers, then every site opens already set. Each step saves as you go."}</p>
        </div>
        <div className="lk-meter" role="img" aria-label={`${count} of ${STEPS.length} steps done`}>
          <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
            <circle cx="42" cy="42" r={R} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="8" />
            <circle cx="42" cy="42" r={R} fill="none" stroke="url(#lk-g)" strokeWidth="8" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - count / STEPS.length)} transform="rotate(-90 42 42)" className="lk-meter-arc" />
            <defs><linearGradient id="lk-g" x1="0" x2="1"><stop offset="0" stopColor="#4fd1a1" /><stop offset="1" stopColor="#ffd45e" /></linearGradient></defs>
          </svg>
          <span><b>{count}</b>/{STEPS.length}</span>
        </div>
        <ol className="lk-rail" ref={railRef} style={{ ["--fill" as string]: `${(Math.max(0, lead) / (STEPS.length - 1)) * 100}%` }}>
          {STEPS.map((s, i) => (
            <li key={s.key} className={`${done[s.key] ? "done" : ""} ${active === s.key ? "now" : ""}`}>
              <button type="button" aria-current={active === s.key ? "step" : undefined} onClick={() => go(s.key)}>
                <span className="lk-node">{done[s.key] ? <Icon name="check" size={18} /> : i + 1}</span>
                <span className="lk-rail-t"><b>{s.title}</b><small>{done[s.key] ? "Done" : s.sub}</small></span>
              </button>
            </li>
          ))}
        </ol>
      </header>

      <div className="lk-body">
        <section className="lk-stage" ref={stageRef} aria-labelledby="lk-step-h" key={active}>
          <div className="lk-stage-h">
            <span className="lk-bignum" aria-hidden="true">{String(idx + 1).padStart(2, "0")}</span>
            <div className="lk-stage-t">
              <p className="lk-eyebrow dark"><Icon name={step.icon} size={15} /> Step {idx + 1} of {STEPS.length}</p>
              <h3 id="lk-step-h">{step.title}</h3>
              <p>{step.lede}</p>
            </div>
            <StepCheck k={active} done={done[active]} auto={active === "pins" || (active === "helpers" && helperOn)} areas={areas.length} onTick={(on) => tick(active, on)} />
          </div>

          <div className="lk-stage-b">
            {active === "ring" ? <RingStep /> : null}
            {active === "pins" ? <PinStep /> : null}
            {active === "house" ? <HouseStep save={save} saved={saved} /> : null}
            {active === "helpers" ? (<><HelperFlow on={helperOn} /><HelperRows office={office} helper={helper} bare /></>) : null}
            {active === "hunt" ? <HuntStep toPins={() => go("pins")} /> : null}
          </div>

          <div className="lk-stage-f">
            {prev ? <button type="button" className="btn ghost" onClick={() => go(prev.key)}>← {prev.title}</button> : <span />}
            {next ? (
              <button type="button" className="btn pri" onClick={finish}>
                {done[active] || active === "pins" ? `Next: ${next.title}` : active === "helpers" ? `Done for now, next: ${next.title}` : `Done, next: ${next.title}`} →
              </button>
            ) : <Link className="btn pri" href="/leads/find">Go to Find leads →</Link>}
          </div>
        </section>

        <Ticket filters={filters} areas={areas.map(areaName)} saved={saved} count={count} onStep={go} />
      </div>
    </div>
  );
}

/** The step's tick: by hand for most, by itself once there's an area (2) or the helper is on (4). */
function StepCheck({ k, done, auto, areas, onTick }: { k: Key; done: boolean; auto: boolean; areas: number; onTick: (on: boolean) => void }) {
  if (auto && done) return <span className="lk-check on auto"><Icon name="check" size={16} />{k === "pins" ? `${areas} ${areas === 1 ? "area" : "areas"} pinned` : "Helper is on"}</span>;
  if (k === "pins") return <span className="lk-check">Done when you pin one ZIP</span>;
  return (
    <button type="button" role="checkbox" aria-checked={done} className={`lk-check ${done ? "on" : ""}`} onClick={() => onTick(!done)}>
      <span className="lk-box" aria-hidden="true">{done ? <Icon name="check" size={14} /> : null}</span>
      {k === "ring" ? "I know my class B area" : k === "house" ? "This is my house" : k === "helpers" ? "Done for now" : "I opened my search"}
    </button>
  );
}

/** The search as it stands, beside every step. */
function Ticket({ filters: f, areas, saved, count, onStep }: { filters: SiteFilters; areas: string[]; saved: boolean; count: number; onStep: (k: Key) => void }) {
  const rows: { icon: "house" | "building" | "bed" | "ruler" | "dollar" | "key" | "search"; l: string; v: string }[] = [
    { icon: f.housesOnly ? "house" : "building", l: "Home", v: f.housesOnly ? "Houses" : "Any home" },
    { icon: "bed", l: "Bedrooms", v: num(f.minBeds) ? `${num(f.minBeds)}+` : "Any" },
    { icon: "ruler", l: "Size", v: num(f.minSqft) ? `${num(f.minSqft).toLocaleString("en-US")}+ sq ft` : "Any" },
    { icon: "dollar", l: "Rent", v: num(f.maxRent) ? `up to ${rentText(f)}` : "Any rent" },
    { icon: f.ownersOnly ? "key" : "search", l: "Listed by", v: f.ownersOnly ? "Private owners" : "Anyone" },
  ];
  return (
    <aside className="lk-ticket" aria-label="Your search">
      <div className="lk-ticket-h">
        <span>Your search</span>
        <span className={`hn-saved ${saved ? "show" : ""}`} role="status">{saved ? "✓ Saved" : ""}</span>
      </div>
      {isCourse(f) ? <span className="lk-stamp">The book&apos;s search</span> : null}
      <button type="button" className="lk-ticket-rows" onClick={() => onStep("house")} aria-label="Change the house (step 3)">
        {rows.map((r) => (
          <span key={r.l} className="lk-trow"><span className="lk-trow-i"><Icon name={r.icon} size={16} /></span><span className="lk-trow-l">{r.l}</span><b>{r.v}</b></span>
        ))}
      </button>
      <div className="lk-perf" aria-hidden="true" />
      <div className="lk-ticket-where">
        <span className="hn-label">Where</span>
        {areas.length ? <ul>{areas.map((a) => <li key={a}><Icon name="pin" size={13} />{a}</li>)}</ul> : <button type="button" className="hn-link" onClick={() => onStep("pins")}>Pin your first ZIP →</button>}
      </div>
      <div className="lk-ticket-f">
        <span className="lk-dots" aria-hidden="true">{STEPS.map((s, i) => <i key={s.key} className={i < count ? "on" : ""} />)}</span>
        <span>{count === STEPS.length ? "All five steps done" : `${count} of ${STEPS.length} steps done`}</span>
      </div>
    </aside>
  );
}
