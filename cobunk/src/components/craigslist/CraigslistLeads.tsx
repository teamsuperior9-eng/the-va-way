"use client";

import { useCallback, useState } from "react";
import { useStore } from "@/lib/store";
import { useZillowHelper, type ZillowResult } from "@/lib/zillow-bridge";
import { OUTSIDE_SCRIPT, craigslistQueue, craigslistSearches, helperNewer, markCraigslistSent } from "@/lib/craigslist-helper";
import { outreachToday } from "@/lib/leads";

const NEEDS = "1.2.0";
const jobId = () => `cj-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const SAFETY = [
  ["You press Send", "Craigslist has no message box, so the helper writes the script into the email Craigslist opens. You read it and press Send in your own email."],
  ["Only when you press a button", "Here, or on the CoBunk panel in the corner of a Craigslist listing. It never browses Craigslist by itself."],
  ["Slow, with a daily cap", "At least 45 seconds between replies and 25 a day."],
  ["Stops on any Craigslist check", "A block, flag or \"are you human\" page stops it until you press Resume here."],
  ["Stays out of your accounts", "It never opens your Craigslist account or your email login, and never sees a password."],
];

/**
 * Leads › Find leads › Craigslist. The Open Door, Chapter 3.2: owners outside Zillow get Brandi's outreach script
 * (word for word). The CoBunk helper saves the listing to Leads and writes the script into the reply email.
 */
export function CraigslistLeads() {
  const { state, act } = useStore();
  const [status, setStatus] = useState<{ text: string; err?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const onResult = useCallback((r: ZillowResult) => {
    setStatus({ text: r.detail || r.outcome, err: ["refused", "failed", "blocked"].includes(r.outcome) });
  }, []);
  const { helper, job, resume } = useZillowHelper(onResult, "cj-", "craigslist");

  const now = new Date().toISOString();
  const { toMessage, messagedToday } = craigslistQueue(state, now);
  const { count, goal } = outreachToday(state, now);
  const searches = craigslistSearches(state);

  const installed = helper.ready;
  const current = installed && !!helper.craigslist && helperNewer(helper.version, NEEDS);
  const halted = helper.craigslist?.halted ?? null;
  const usable = current && !halted && !helper.craigslist?.busy;
  const chip = !installed ? ["Helper not installed", "chip"] : !current ? ["Helper needs a reload", "chip y"] : halted ? ["Helper stopped", "chip r"] : ["Helper ready", "chip g"];

  const open = (url: string, what: string) => {
    if (!usable) return;
    setStatus({ text: `Opening ${what} in the helper's window…` });
    job({ id: jobId(), kind: "cl-open", url });
  };
  const sent = (leadId: string, address: string) => {
    act((s, at) => markCraigslistSent(s, leadId, at));
    setStatus({ text: `Logged your email to ${address}. It counts in your 20 on 20.` });
  };
  const copy = () => {
    navigator.clipboard?.writeText(OUTSIDE_SCRIPT.body).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <section className="card zh" aria-label="Craigslist helper">
      <div className="zh-head">
        <h2>Craigslist: save listings and email the owner</h2>
        <span className={chip[1]} role="status">{chip[0]}</span>
      </div>
      <p className="muted zh-p">
        The book&apos;s Chapter 3.2, for owners outside Zillow. On a Craigslist listing, the CoBunk panel saves it to Leads with its rent, beds, area and who posted it, then opens the reply and writes Brandi&apos;s script into the email. You read it and press Send in your email. Houses already in Leads are skipped.
      </p>

      {!installed ? (
        <div className="zh-box"><b>Add the CoBunk helper to Chrome</b> (the steps are on the Zillow card above). Until then, copy the script and reply from Craigslist yourself.</div>
      ) : !current ? (
        <div className="zh-box"><b>The helper needs a reload for Craigslist.</b> Open <code>chrome://extensions</code>, press Reload on CoBunk helper, then reload this page.</div>
      ) : halted ? (
        <div className="zh-box zh-stop" role="alert">
          <span>Stopped: {halted}. Check Craigslist in your browser. When it looks normal again, press Resume.</span>
          <button type="button" className="btn sm" onClick={() => { resume(); setStatus({ text: "Resumed. Go slowly." }); }}>Resume</button>
        </div>
      ) : null}

      <div className="zh-row">
        <b className="zh-label">1. Open your search</b>
        {searches.length ? searches.map((x) => usable
          ? <button key={x.url} type="button" className="btn sm" onClick={() => open(x.url, "Craigslist")}>Craigslist: {x.label}</button>
          : <a key={x.url} className="btn sm" href={x.url} target="_blank" rel="noopener noreferrer">Craigslist: {x.label}</a>,
        ) : <span className="faint zh-small">Add your area (with its Craigslist site, like houston) under Search the rental sites below.</span>}
      </div>

      <div className="zh-row zh-col">
        <b className="zh-label">2. The outreach script (subject: {OUTSIDE_SCRIPT.subject})</b>
        <blockquote className="zh-script cl-script">{OUTSIDE_SCRIPT.body}</blockquote>
        <div><button type="button" className="btn sm ghost" onClick={copy}>{copied ? "Copied" : "Copy the script"}</button></div>
        <p className="faint zh-small">The helper fills in the owner&apos;s name, your name, your company and the area. Add your contact details and the groups you serve before you send.</p>
      </div>

      <div className="zh-row zh-col">
        <div className="zh-head">
          <b className="zh-label">3. Owners to email</b>
          <span className="chip b">{count} of {goal} owners today</span>
          {helper.craigslist?.messagesLeft != null && current ? <span className="faint zh-small">The helper can fill in {helper.craigslist.messagesLeft} more today.</span> : null}
        </div>
        {toMessage.length ? (
          <ul className="zh-list">
            {toMessage.slice(0, 20).map((r) => (
              <li key={r.leadId}>
                <span className="zh-addr"><b>{r.address}</b><span className="faint">{r.sub}</span></span>
                {usable
                  ? <button type="button" className="btn sm pri" onClick={() => open(r.url, "the listing")}>Open on Craigslist</button>
                  : <a className="btn sm pri" href={r.url} target="_blank" rel="noopener noreferrer" onClick={copy}>Copy and open</a>}
                <button type="button" className="btn sm ghost" onClick={() => sent(r.leadId, r.address)}>I sent it</button>
              </li>
            ))}
          </ul>
        ) : <p className="faint zh-small">No Craigslist houses waiting for the script. Save some from your search first.</p>}
        {messagedToday.length ? <p className="faint zh-small">Emailed today: {messagedToday.map((r) => r.address).join(", ")}.</p> : null}
      </div>

      {status ? <p className={status.err ? "zh-msg zh-err" : "zh-msg"} role="status" aria-live="polite">{status.text}</p> : null}

      <details className="zh-safe">
        <summary>How the helper keeps your Craigslist account safe</summary>
        <ul>{SAFETY.map(([t, d]) => <li key={t}><b>{t}.</b> {d}</li>)}</ul>
      </details>
    </section>
  );
}
