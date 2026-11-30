"use client";

// Find leads › Your helpers: one open row per site with an on/off switch, today's numbers and, opened,
// the site's work (open the search, the script, the owners to message). The switches are real:
//   Zillow              stop / resume Zillow in the helper in this Chrome (zillow-bridge.ts)
//   Facebook            stop / resume the paired helpers for the whole company (helper-office.ts)

import Link from "next/link";
import { useCallback, useState } from "react";
import { useStore } from "@/lib/store";
import { useZillowHelper, type ZillowHelperState, type ZillowResult } from "@/lib/zillow-bridge";
import { useHelperOffice } from "@/lib/helper-office";
import { mayDo } from "@/lib/helper-core";
import { LANDLORD_SCRIPT, isZillowUrl, markSentByHand, zillowQueue } from "@/lib/zillow-helper";
import { helperNewer } from "@/lib/craigslist-helper";
import { areaName, facebookUrl, siteSearchOf, zillowUrl } from "@/lib/site-search";
import { Spark, savedByDay, useMinute } from "./parts";

const DAY_CAP = 25;
export const HELPERS_LEDE = "The helpers save listings and fill in your scripts. You read every message and press Send yourself. Any warning from a site stops that helper until you turn it back on.";
const ZILLOW_NEEDS = "1.1.0";
const jobId = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const ping = () => window.postMessage({ source: "cobunk", type: "ping" }, window.location.origin);

type Site = "zillow";
function siteState(helper: ZillowHelperState, site: Site) {
  const s = helper[site];
  const installed = helper.ready;
  const current = installed && !!s && helperNewer(helper.version, ZILLOW_NEEDS);
  const halted = s?.halted ?? null;
  return { installed, current, halted, on: current && !halted, left: s?.messagesLeft, busy: !!s?.busy };
}

/** bare: no heading of its own (What to look for's step 4 gives it one). office and helper come from the page, which reads them too. */
export function HelperRows({ office, helper, bare = false }: { office: ReturnType<typeof useHelperOffice>; helper: ZillowHelperState; bare?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (k: string) => setOpen((o) => (o === k ? null : k));
  const team = mayDo(office.role, "stop");
  const [pausing, setPausing] = useState(false);

  const pauseAll = async () => {
    setPausing(true);
    for (const site of ["zillow", "craigslist", "linkedin"]) window.postMessage({ source: "cobunk", type: "stop", site }, window.location.origin);
    if (office.cloud && office.paired && team && !office.state.halt) await office.office("stop").catch(() => undefined);
    setTimeout(ping, 500);
    setPausing(false);
  };
  const anyOn = siteState(helper, "zillow").on || (office.paired && !office.state.halt);

  const names = office.helpers.map((h) => h.name);
  const machine = office.paired
    ? { title: `CoBunk helper on ${names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(" and ")}`, sub: `Chrome${helper.version ? ` · version ${helper.version} in this browser` : ""}`, dot: office.dot }
    : helper.ready
      ? { title: "The CoBunk helper is in this Chrome", sub: `Version ${helper.version ?? "?"}. Zillow works now. Pair this computer for Facebook.`, dot: { tone: "green", text: "In this Chrome" } }
      : { title: "Add the CoBunk helper to Chrome", sub: "A small extension: it saves listings in one click and fills in your scripts. You always press Send.", dot: { tone: "grey", text: "Not installed" } };

  return (
    <section className={bare ? "hn-bare" : "hn-sec"} aria-labelledby="hn-helpers">
      <div className="hn-sec-h">
        {bare ? <h3 id="hn-helpers" className="sr-only">Your helpers</h3> : (
          <div>
            <p className="hn-eyebrow">Your helpers</p>
            <h2 id="hn-helpers">Turn on where CoBunk helps you look</h2>
            <p>{HELPERS_LEDE}</p>
          </div>
        )}
        <button type="button" className="btn" disabled={!anyOn || pausing} onClick={pauseAll}>Pause every helper</button>
      </div>

      <div className="hn-machine">
        <span className="hn-pc" aria-hidden="true"><svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg></span>
        <div className="hn-machine-t"><b>{machine.title}</b><p>{machine.sub}</p></div>
        <span className={`hn-live ${machine.dot.tone}`}><i aria-hidden="true" />{machine.dot.text}</span>
        {helper.ready || office.paired
          ? <Link className="btn sm" href="/settings/helper">{office.paired ? "Computers" : "Pair a computer"}</Link>
          : <a className="btn sm pri" href="/downloads/cobunk-helper.zip" download>Download the helper</a>}
      </div>
      {!helper.ready ? (
        <p className="hn-note" style={{ padding: "12px 0" }}>Unzip it, open <code>chrome://extensions</code>, turn on Developer mode, press <b>Load unpacked</b> and pick the <code>cobunk-helper</code> folder. Then reload this page. <Link className="hn-link" href="/settings/helper">More in Settings › CoBunk helper</Link></p>
      ) : null}

      <ZillowRow helper={helper} open={open === "zillow"} onOpen={() => toggle("zillow")} />
      <FacebookRow office={office} team={team} open={open === "facebook"} onOpen={() => toggle("facebook")} />
    </section>
  );
}

/** The row's shell: logo, name, what it does, its state, two numbers, the switch, and the opener. */
function Row({ id, logo, color, name, what, state, tone, stats, on, disabled, onSwitch, open, onOpen, children }: {
  id: string; logo: string; color: string; name: string; what: string; state: string; tone: "" | "warn" | "stop";
  stats: React.ReactNode; on: boolean; disabled: boolean; onSwitch: () => void; open: boolean; onOpen: () => void; children: React.ReactNode;
}) {
  return (
    <div className={`hn-src ${on ? "" : "off"}`}>
      <div className="hn-src-row">
        <span className="hn-logo" style={{ background: color }} aria-hidden="true">{logo}</span>
        <div className="min-w-0">
          <h3>{name}</h3>
          <p className="hn-what">{what}</p>
          <p className={`hn-state ${tone}`} role="status">{state}</p>
        </div>
        {stats}
        <button type="button" className="hn-chev" aria-expanded={open} aria-controls={`hn-d-${id}`} aria-label={`${open ? "Close" : "Open"} ${name}`} onClick={onOpen}>
          <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M4 7l5 5 5-5" /></svg>
        </button>
        <button type="button" role="switch" className="hn-sw" aria-checked={on} aria-label={`${name} helper`} disabled={disabled} onClick={onSwitch} />
      </div>
      {open ? <div className="hn-drawer" id={`hn-d-${id}`}>{children}</div> : null}
    </div>
  );
}

function Stats({ week, today, todayLabel, left }: { week: number[]; today: number; todayLabel: string; left?: number }) {
  const total = week.reduce((a, b) => a + b, 0);
  const used = left != null ? Math.max(today, DAY_CAP - left) : today;
  return (
    <>
      <div className="hn-stat"><b>{total}</b>saved this week<Spark data={week} /></div>
      <div className="hn-stat"><b>{today} <small>/ {DAY_CAP}</small></b>{todayLabel}<div className="hn-meter"><i style={{ width: `${Math.min(100, (used / DAY_CAP) * 100)}%` }} /></div></div>
    </>
  );
}

/** The switch tells the helper in this Chrome to stop or go on with that site. */
function useSiteSwitch(site: Site, helper: ZillowHelperState) {
  const st = siteState(helper, site);
  const [want, setWant] = useState<boolean | null>(null);
  const [haltWas, setHaltWas] = useState(st.halted);
  if (haltWas !== st.halted) { setHaltWas(st.halted); setWant(null); }
  const on = want ?? st.on;
  const flip = () => {
    if (!st.current) return;
    setWant(!on);
    window.postMessage({ source: "cobunk", type: on ? "stop" : "resume", site }, window.location.origin);
    setTimeout(ping, 400);
  };
  // Zillow's Press & Hold: the helper waits for you to do it on Zillow, then carries on by itself (extension/zrules.js HUMAN_NOTE).
  const hold = !!st.halted && /^Zillow wants you to press & hold/.test(st.halted);
  const state = !st.installed ? "Not in this Chrome yet. Add the helper above." : !st.current ? "Needs a reload: press Reload on CoBunk helper in chrome://extensions." : hold && want === null ? st.halted! : !on ? (st.halted && st.halted !== "Stopped in CoBunk" ? `Stopped: ${st.halted}. Check the site, then turn it back on.` : "Off. Turn it on to save listings and fill in the script.") : "On. It works when you press a button, here or on the listing.";
  const tone: "" | "warn" | "stop" = !st.installed ? "warn" : !st.current ? "warn" : hold && want === null ? "warn" : !on ? "stop" : "";
  return { ...st, on, flip, state, tone };
}

function ZillowRow({ helper, open, onOpen }: { helper: ZillowHelperState; open: boolean; onOpen: () => void }) {
  const { state, act } = useStore();
  const now = useMinute() ?? new Date().toISOString();
  const [status, setStatus] = useState<{ text: string; err?: boolean } | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const onResult = useCallback((r: ZillowResult) => {
    const err = ["refused", "failed", "blocked"].includes(r.outcome);
    if (err || r.stage === "watch" || r.detail === "Opened on Zillow") setWorking(null);
    setStatus({ text: r.outcome === "sent" ? "Sent. The lead is marked messaged and counts in today's owners." : r.outcome === "closed" ? "The message box closed. If you sent it, press I sent it." : r.detail || r.outcome, err });
  }, []);
  const { job } = useZillowHelper(onResult, "zj-", "zillow");
  const sw = useSiteSwitch("zillow", helper);
  const { toMessage, messagedToday } = zillowQueue(state, now);
  const search = siteSearchOf(state);
  const usable = sw.on && sw.current;
  const copy = () => { navigator.clipboard?.writeText(LANDLORD_SCRIPT).catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 2500); };

  return (
    <Row id="zillow" logo="Z" color="#006aff" name="Zillow" what="Saves listings from your search, then fills in Brandi's landlord script on the listing. You press Send."
      state={sw.state} tone={sw.tone} on={sw.on} disabled={!sw.current} onSwitch={sw.flip} open={open} onOpen={onOpen}
      stats={<Stats week={savedByDay(state, now, (u) => isZillowUrl(u))} today={messagedToday.length} todayLabel="messages today" left={sw.left} />}>
      <div>
        <h4>Open your search</h4>
        <div className="hn-btns">
          {search.areas.length ? search.areas.map((a) => {
            const url = zillowUrl(a, search.filters);
            return usable
              ? <button key={a.id} type="button" className="btn sm" disabled={!!working} onClick={() => { setStatus({ text: "Opening Zillow in the helper's window…" }); job({ id: jobId("zj-"), kind: "zillow-open", url }); }}>Zillow: {areaName(a)}</button>
              : <a key={a.id} className="btn sm" href={url} target="_blank" rel="noopener noreferrer">Zillow: {areaName(a)} ↗</a>;
          }) : <span className="hn-note">Add an area under Your search, and its Zillow search shows here.</span>}
        </div>
      </div>
      <div>
        <h4>Owners to message · {toMessage.length}</h4>
        {toMessage.length ? (
          <ul className="hn-queue">
            {toMessage.slice(0, 20).map((r) => (
              <li key={r.leadId}>
                <span className="hn-q-a"><b>{r.address}</b><span className={r.who === "manager" ? "warn" : ""}>{r.sub}</span></span>
                {usable
                  ? <button type="button" className="btn sm pri" disabled={!!working} onClick={() => { setWorking(r.leadId); setStatus({ text: "Opening the listing and filling in the landlord script…" }); job({ id: jobId("zj-"), kind: "zillow-message", url: r.url, text: LANDLORD_SCRIPT, leadId: r.leadId }); }}>{working === r.leadId ? "Filling in…" : "Fill in on Zillow"}</button>
                  : <a className="btn sm pri" href={r.url} target="_blank" rel="noopener noreferrer" onClick={copy}>Copy and open</a>}
                <button type="button" className="btn sm ghost" onClick={() => { act((s, at) => markSentByHand(s, r.leadId, at)); setStatus({ text: `Marked ${r.address} messaged. It counts in today's owners.` }); }}>I sent it</button>
              </li>
            ))}
          </ul>
        ) : <p className="hn-note">No Zillow homes waiting for the script. Open your search and save some with the CoBunk panel on each listing.</p>}
        {messagedToday.length ? <p className="hn-note">Messaged today: {messagedToday.map((r) => r.address).join(", ")}.</p> : null}
      </div>
      <div>
        <h4>The landlord script</h4>
        <blockquote className="hn-script">{LANDLORD_SCRIPT}</blockquote>
        <button type="button" className="btn sm ghost mt-2" onClick={copy}>{copied ? "Copied" : "Copy the script"}</button>
      </div>
      {status ? <p className={`hn-note ${status.err ? "err" : ""}`} role="status" aria-live="polite">{status.text}</p> : null}
      <details className="hn-safe">
        <summary>How the helper keeps your Zillow account safe</summary>
        <ul>
          <li>It only works when you press a button, here or on the CoBunk panel on a listing. It never browses Zillow by itself.</li>
          <li>At least 45 seconds between messages, and {DAY_CAP} a day.</li>
          <li>A &quot;Press &amp; Hold&quot; or block page stops it until you turn it back on.</li>
          <li>It never opens your Zillow messages or account pages, and never sees your password.</li>
        </ul>
      </details>
    </Row>
  );
}

function FacebookRow({ office, team, open, onOpen }: { office: ReturnType<typeof useHelperOffice>; team: boolean; open: boolean; onOpen: () => void }) {
  const { state } = useStore();
  const now = useMinute() ?? new Date().toISOString();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; err?: boolean } | null>(null);
  const owner = mayDo(office.role, "pair");
  const halted = !!office.state.halt;
  const on = office.paired && !halted;
  const canFlip = office.cloud && office.paired && (on ? team : owner);
  const search = siteSearchOf(state);
  const week = savedByDay(state, now, (u, site) => site === "facebook" || /^https:\/\/([a-z]+\.)?facebook\.com\//i.test(u ?? ""));
  const flip = async () => {
    if (!canFlip) return;
    setBusy(true);
    try {
      await office.office(on ? "stop" : "resume");
      setNote({ text: on ? "Stopped on every computer within a minute." : "Back on. It keeps its slow pace." });
    } catch (e) {
      setNote({ text: (e as Error).message, err: true });
    } finally {
      setBusy(false);
    }
  };
  const stateText = !office.cloud ? "Facebook work runs through your company's CoBunk account. Sign in to it to pair a computer."
    : !office.paired ? "No computer paired yet. Pair one in Settings › CoBunk helper."
    : halted ? `Stopped: ${office.state.halt?.reason ?? "stopped"}.${owner ? "" : " An owner can turn it back on."}`
    : `${office.dot.text}. Slow and careful: 5 to 10 minutes between actions, never at night.`;

  return (
    <Row id="facebook" logo="f" color="#1877f2" name="Facebook Marketplace & groups" what="On a post in a Facebook group, CoBunk ▾ › Save as lead adds it to Fresh finds. The same helper posts your approved room ads, so this switch pauses all of its Facebook work."
      state={stateText} tone={!office.cloud || !office.paired ? "warn" : halted ? "stop" : ""} on={on} disabled={!canFlip || busy} onSwitch={flip} open={open} onOpen={onOpen}
      stats={<><div className="hn-stat"><b>{week.reduce((a, b) => a + b, 0)}</b>saved this week<Spark data={week} /></div><div className="hn-stat"><b>{office.helpers.length}</b>{office.helpers.length === 1 ? "computer paired" : "computers paired"}</div></>}>
      <div>
        <h4>Open Marketplace rentals</h4>
        <div className="hn-btns">
          {search.areas.length ? search.areas.map((a) => <a key={a.id} className="btn sm" href={facebookUrl(a, search.filters)} target="_blank" rel="noopener noreferrer">Marketplace: {areaName(a)} ↗</a>)
            : <span className="hn-note">Add an area under Your search, and its Marketplace search shows here.</span>}
        </div>
      </div>
      <p className="hn-note">See a house by owner in a group? Press <b>CoBunk ▾</b> on the post and choose <b>Save as lead</b>. On Marketplace, paste the listing into Drop in any listing on Find leads. It shows here under Fresh finds, with the deal check already run. Groups, room ads and the helper&apos;s pace are in <Link className="hn-link" href="/settings/helper">Settings › CoBunk helper</Link>.</p>
      {note ? <p className={`hn-note ${note.err ? "err" : ""}`} role="status">{note.text}</p> : null}
    </Row>
  );
}
