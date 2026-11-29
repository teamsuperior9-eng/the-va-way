"use client";

import { useCallback, useState } from "react";
import { useStore } from "@/lib/store";
import { useZillowHelper, type ZillowResult } from "@/lib/zillow-bridge";
import { LANDLORD_SCRIPT, markSentByHand, zillowQueue } from "@/lib/zillow-helper";
import { outreachToday } from "@/lib/leads";
import { areaName, siteSearchOf, zillowUrl } from "@/lib/site-search";

const NEEDS = "1.1.0";
const newer = (v: string | undefined, want: string) => {
  const a = (v ?? "0").split(".").map(Number);
  const b = want.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
};
const jobId = () => `zj-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const SAFETY = [
  ["You press Send", "The helper fills in Brandi's landlord script. You read it and press Send on Zillow yourself."],
  ["Only when you press a button", "Here, or on the CoBunk panel in the corner of a Zillow listing. It never browses Zillow by itself."],
  ["Slow, with a daily cap", "At least 45 seconds between messages and 25 a day. 20 in 20 is about one a minute."],
  ["Stops on any Zillow check", "A \"Press & Hold\" or block page stops it until you press Resume here."],
  ["Stays out of your account", "It never opens your Zillow messages or account pages, and never sees your password."],
];

/**
 * Leads › Find leads › Zillow helper. The Open Door, Chapter 3.1 (search Zillow the right way) and 3.2 (the landlord
 * script, 20 in 20), with the CoBunk helper in Chrome: save listings to Leads in one click, fill in the script.
 */
export function ZillowHelper() {
  const { state, act } = useStore();
  const [status, setStatus] = useState<{ text: string; err?: boolean } | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const onResult = useCallback((r: ZillowResult) => {
    const err = ["refused", "failed", "blocked"].includes(r.outcome);
    if (err || r.stage === "watch" || r.detail === "Opened on Zillow") setWorking(null);
    const text = r.outcome === "sent" ? "Sent. The lead is marked messaged and counts in your 20 on 20." : r.outcome === "closed" ? "The message box closed. If you sent it, press I sent it." : r.detail || r.outcome;
    setStatus({ text, err });
  }, []);
  const { helper, job, resume } = useZillowHelper(onResult);

  const now = new Date().toISOString();
  const { toMessage, messagedToday } = zillowQueue(state, now);
  const { count, goal } = outreachToday(state, now);
  const search = siteSearchOf(state);
  const areas = search.areas;

  const installed = helper.ready;
  const current = installed && !!helper.zillow && newer(helper.version, NEEDS);
  const halted = helper.zillow?.halted ?? null;
  const usable = current && !halted;
  const canAct = usable && !working;
  const chip = !installed ? ["Helper not installed", "chip"] : !current ? ["Helper needs a reload", "chip y"] : halted ? ["Helper stopped", "chip r"] : ["Helper ready", "chip g"];

  const open = (url: string) => {
    if (!canAct) return;
    setStatus({ text: "Opening Zillow in the helper's window…" });
    job({ id: jobId(), kind: "zillow-open", url });
  };
  const message = (leadId: string, url: string) => {
    if (!canAct) return;
    const id = jobId();
    setWorking(leadId);
    setStatus({ text: "Opening the listing and filling in the landlord script…" });
    job({ id, kind: "zillow-message", url, text: LANDLORD_SCRIPT, leadId });
  };
  const sentByHand = (leadId: string, address: string) => {
    act((s, at) => markSentByHand(s, leadId, at));
    setStatus({ text: `Marked ${address} messaged. It counts in your 20 on 20.` });
  };
  const copy = () => {
    navigator.clipboard?.writeText(LANDLORD_SCRIPT).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <section className="card zh" aria-label="Zillow helper">
      <div className="zh-head">
        <h2>Zillow: save listings and send the landlord script</h2>
        <span className={chip[1]} role="status">{chip[0]}</span>
      </div>
      <p className="muted zh-p">
        The book&apos;s Chapter 3.1 and 3.2. Open your Zillow search, and the CoBunk panel in the corner of each listing saves it to Leads with its rent, beds, baths and who listed it, and fills in the landlord script. You read it and press Send. Homes already in Leads are skipped.
      </p>

      {!installed ? (
        <div className="zh-box">
          <b>Add the CoBunk helper to Chrome</b>
          <ol className="zh-steps">
            <li>Open <code>chrome://extensions</code> and turn on Developer mode.</li>
            <li>Press Load unpacked and pick the <code>extension</code> folder of CoBunk.</li>
            <li>Reload this page. This card says &quot;Helper ready&quot;.</li>
          </ol>
          <p className="faint zh-small">Until then, the buttons below copy the script and open Zillow in a new tab.</p>
        </div>
      ) : !current ? (
        <div className="zh-box">
          <b>The helper needs a reload for Zillow.</b> Open <code>chrome://extensions</code>, press Reload on CoBunk helper, then reload this page.
        </div>
      ) : halted ? (
        <div className="zh-box zh-stop" role="alert">
          <span>Stopped: {halted}. Check Zillow in your browser. When it looks normal again, press Resume.</span>
          <button type="button" className="btn sm" onClick={() => { resume(); setStatus({ text: "Resumed. Go slowly." }); }}>Resume</button>
        </div>
      ) : null}

      <div className="zh-row">
        <b className="zh-label">1. Open your saved search</b>
        {areas.length ? areas.map((a) => {
          const url = zillowUrl(a, search.filters);
          return usable
            ? <button key={a.id} type="button" className="btn sm" disabled={!!working} onClick={() => open(url)}>Zillow: {areaName(a)}</button>
            : <a key={a.id} className="btn sm" href={url} target="_blank" rel="noopener noreferrer">Zillow: {areaName(a)}</a>;
        }) : <span className="faint zh-small">Add your area under Search the rental sites below, and its Zillow search shows here.</span>}
      </div>

      <div className="zh-row zh-col">
        <b className="zh-label">2. The landlord script (Zillow &quot;Ask a question&quot;)</b>
        <blockquote className="zh-script">{LANDLORD_SCRIPT}</blockquote>
        <div><button type="button" className="btn sm ghost" onClick={copy}>{copied ? "Copied" : "Copy the script"}</button></div>
      </div>

      <div className="zh-row zh-col">
        <div className="zh-head">
          <b className="zh-label">3. 20 in 20</b>
          <span className="chip b">{count} of {goal} owners today</span>
          {helper.zillow?.messagesLeft != null && current ? <span className="faint zh-small">The helper can fill in {helper.zillow.messagesLeft} more today.</span> : null}
        </div>
        {toMessage.length ? (
          <ul className="zh-list">
            {toMessage.slice(0, 20).map((r) => (
              <li key={r.leadId}>
                <span className="zh-addr"><b>{r.address}</b><span className={r.who === "manager" ? "zh-warn" : "faint"}>{r.sub}</span></span>
                {usable
                  ? <button type="button" className="btn sm pri" disabled={!!working} onClick={() => message(r.leadId, r.url)}>{working === r.leadId ? "Filling in…" : "Fill in on Zillow"}</button>
                  : <a className="btn sm pri" href={r.url} target="_blank" rel="noopener noreferrer" onClick={copy}>Copy and open</a>}
                <button type="button" className="btn sm ghost" onClick={() => sentByHand(r.leadId, r.address)}>I sent it</button>
              </li>
            ))}
          </ul>
        ) : <p className="faint zh-small">No Zillow homes waiting for the script. Save some from your search first.</p>}
        {messagedToday.length ? <p className="faint zh-small">Messaged today: {messagedToday.map((r) => r.address).join(", ")}.</p> : null}
      </div>

      {status ? <p className={status.err ? "zh-msg zh-err" : "zh-msg"} role="status" aria-live="polite">{status.text}</p> : null}

      <details className="zh-safe">
        <summary>How the helper keeps your Zillow account safe</summary>
        <ul>{SAFETY.map(([t, d]) => <li key={t}><b>{t}.</b> {d}</li>)}</ul>
      </details>
    </section>
  );
}
