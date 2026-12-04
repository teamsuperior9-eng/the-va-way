"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useStore } from "@/lib/store";
import { useZillowHelper, type ZillowResult } from "@/lib/zillow-bridge";
import { helperNewer } from "@/lib/craigslist-helper";
import { EMAIL_1, EMAIL_1_KEY, linkedInContacts, liQueries } from "@/lib/linkedin-helper";
import type { Agency } from "@/lib/types";

const NEEDS = "1.3.0";
const jobId = () => `lj-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Referral network › an agency › Find them on LinkedIn. The Open Door, Chapter 4.4: the book's four searches for
 * this place, opened in the CoBunk helper's window. You press "Save to CoBunk" on the people you want there, and
 * they show up here as caseworkers at this place. LinkedIn is only for finding them: Email 1 (Chapter 4.6) goes to
 * each one by email or text from Message center, or you call.
 */
export function LinkedInFinder({ a }: { a: Agency }) {
  const { state } = useStore();
  const [status, setStatus] = useState<{ text: string; err?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const onResult = useCallback((r: ZillowResult) => {
    setStatus({ text: r.detail || r.outcome, err: ["refused", "failed", "blocked"].includes(r.outcome) });
  }, []);
  const { helper, job, resume } = useZillowHelper(onResult, "lj-", "linkedin");

  const queries = liQueries(a);
  const saved = linkedInContacts(state, a.id);
  const installed = helper.ready;
  const current = installed && !!helper.linkedin && helperNewer(helper.version, NEEDS);
  const halted = helper.linkedin?.halted ?? null;
  const usable = current && !halted;

  const open = (url: string, query: string) => {
    if (!usable) return;
    setStatus({ text: `Opening "${query}" on LinkedIn in the helper's window…` });
    job({ id: jobId(), kind: "li-search", url, agencyId: a.id, agencyName: a.name });
  };
  const copy = () => {
    navigator.clipboard?.writeText(`${EMAIL_1.subject}\n\n${EMAIL_1.body}`).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="pp-dv-sec li-find">
      <h4>Find them on LinkedIn {saved.length ? <span>{saved.length}</span> : null}</h4>
      <p className="pp-dv-note">
        Chapter 4.4: before you call, find who you&apos;ll ask for by name. Open a search, press &quot;Save to CoBunk&quot; on each person who works here, and they show up in Caseworkers with their title and profile.
      </p>
      {!installed ? (
        <p className="pp-dv-note">The CoBunk helper isn&apos;t in this Chrome, so these open in a new tab. Write down the names you find, and add them under Caseworkers.</p>
      ) : !current ? (
        <p className="pp-dv-note li-warn">The helper needs a reload for LinkedIn: open <code>chrome://extensions</code>, press Reload on CoBunk helper, then reload this page.</p>
      ) : halted ? (
        <div className="li-stop" role="alert">
          <span>Stopped: {halted}. Check LinkedIn in your browser. When it looks normal again, press Resume.</span>
          <button type="button" className="btn sm" onClick={() => { resume(); setStatus({ text: "Resumed. Go slowly." }); }}>Resume</button>
        </div>
      ) : null}
      <div className="li-qs">
        {queries.map((q) => usable
          ? <button key={q.title} type="button" className="btn sm" disabled={!!helper.linkedin?.busy} onClick={() => open(q.url, q.query)}>{q.title[0].toUpperCase() + q.title.slice(1)}</button>
          : <a key={q.title} className="btn sm" href={q.url} target="_blank" rel="noopener noreferrer">{q.title[0].toUpperCase() + q.title.slice(1)}</a>)}
      </div>
      {saved.length ? (
        <ul className="li-saved">
          {saved.map((p) => (
            <li key={p.id}>
              <b>{p.name}</b>{p.title ? <span> · {p.title}</span> : null}
              <a href={p.linkedin} target="_blank" rel="noopener noreferrer">Profile</a>
              {p.email || p.phone
                ? <Link className="btn sm" href={`/inbox?p=${p.id}&t=${EMAIL_1_KEY}`}>Reach out with Email 1 ›</Link>
                : <Link className="btn sm ghost" href={`/people/${p.id}`}>Add their email or phone ›</Link>}
            </li>
          ))}
        </ul>
      ) : null}
      <details className="li-email">
        <summary>Email 1, the intro message (Chapter 4.6)</summary>
        <p className="pp-dv-note">Send it by email or text, or call, never on LinkedIn. Press &quot;Reach out with Email 1&quot; next to a caseworker: Message center opens with it filled in from their record, ready to send from your own address. LinkedIn rarely shows an email or phone, so find theirs on the agency&apos;s website or ask the front desk, and add it to their record first.</p>
        <p className="li-subj">Subject: {EMAIL_1.subject}</p>
        <blockquote className="zh-script cl-script">{EMAIL_1.body}</blockquote>
        <button type="button" className="btn sm ghost" onClick={copy}>{copied ? "Copied" : "Copy Email 1"}</button>
      </details>
      {status ? <p className={status.err ? "zh-msg zh-err" : "zh-msg"} role="status" aria-live="polite">{status.text}</p> : null}
    </div>
  );
}
