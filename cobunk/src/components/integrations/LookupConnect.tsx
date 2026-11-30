"use client";

// Settings › Integrations › Contact lookup: an owner connects the company's own Hunter, Apollo or Clay
// account. The key is checked with the service, then kept on CoBunk's server (functions/src/contact-lookup.ts);
// this panel only shows its last 4. Lookups run from Find partners, one press at a time.

import Link from "next/link";
import { useState } from "react";
import { useAccount } from "@/lib/cloud/auth";
import { SAMPLE_NOTE, useContactLookup } from "@/lib/contact-lookup";
import { LOOKUP_DAY_LIMIT, PROVIDER_INFO, type LookupProvider } from "../../../functions/src/contact-lookup-model";

export const LOOKUP_LOGO: Record<LookupProvider, { text: string; bg: string; fg: string }> = {
  hunter: { text: "H", bg: "#ff5722", fg: "#fff" },
  apollo: { text: "A", bg: "#f9d34a", fg: "#1c1c1c" },
  clay: { text: "C", bg: "#f4efe6", fg: "#1c1c1c" },
};

const DOES: Record<LookupProvider, string> = {
  hunter: "Finds the people at a place's website, with their work email and how sure Hunter is of it.",
  apollo: "Finds who works at a place by job title, free. Press Get email for the ones you want to reach.",
  clay: "Sends a place to your Clay table as a new row. Clay's own enrichment finds the people there.",
};

export function LookupConnect({ only }: { only?: LookupProvider }) {
  const lk = useContactLookup();
  const acc = useAccount();
  const owner = lk.local || (acc?.role ?? "owner") === "owner";
  const list: LookupProvider[] = only ? [only] : ["hunter", "apollo", "clay"];

  return (
    <div className="flex flex-col gap-4">
      <p className="muted max-w-[75ch] text-[13.5px]">
        Find the discharge planner, social worker or caseworker at a partner, with their email. Each service connects to your own account and uses its credits. A lookup runs only when someone presses the button on a place in <Link className="underline" href="/partners/find">Find partners</Link>, up to {LOOKUP_DAY_LIMIT} a day.
        Only the place&apos;s public name, website and address and the job titles are sent. Keys stay on CoBunk&apos;s server and never reach this browser.
      </p>
      {lk.local ? <p role="status" className="rounded-[12px] border border-[#c9dcf3] bg-[var(--blue-l)] px-3 py-2 text-[13px] font-semibold text-[var(--blue-ink)]">{SAMPLE_NOTE}</p> : null}
      {!owner ? <p className="muted text-[13px]">An owner connects these. Ask an owner on your team.</p> : null}
      <div className="grid gap-4 lg:grid-cols-3">
        {list.map((p) => <ProviderBox key={p} p={p} owner={owner} />)}
      </div>
    </div>
  );
}

function ProviderBox({ p, owner }: { p: LookupProvider; owner: boolean }) {
  const lk = useContactLookup();
  const info = PROVIDER_INFO[p];
  const conn = lk.status?.[p];
  const [key, setKey] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setNote(null);
    try { await fn(); setNote({ text: ok }); setKey(""); setToken(""); } catch (e) { setNote({ text: (e as Error).message, bad: true }); } finally { setBusy(false); }
  };

  return (
    <section className="flex flex-col gap-3 rounded-[20px] border border-[var(--line)] bg-[#f9fbfa] p-4" aria-labelledby={`lk-${p}`}>
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--line)] text-[15px] font-black" style={{ background: LOOKUP_LOGO[p].bg, color: LOOKUP_LOGO[p].fg }} aria-hidden>{LOOKUP_LOGO[p].text}</span>
        <h3 id={`lk-${p}`} className="flex-1 text-[15px] font-black">{info.name}</h3>
        {conn?.connected ? <span className="chip g !text-[10px] !font-black uppercase tracking-wider">Connected</span> : null}
      </div>
      <p className="muted text-[12.5px]">{DOES[p]}</p>
      <p className="faint text-[12px]">{info.cost}</p>
      {lk.status === undefined ? <p className="muted text-[13px]">Checking…</p> : conn?.connected ? (
        <div className="flex flex-col gap-2 rounded-[14px] border border-[#bfe6d4] bg-[var(--mint)] p-3 text-[12.5px]">
          <span><b>{p === "clay" ? "Table webhook" : "Key"} {conn.keyEnd}</b>{conn.test ? " · test connection (emulator)" : ""}</span>
          {conn.connectedBy ? <span className="muted">Connected by {conn.connectedBy}</span> : null}
          {conn.plan || conn.left != null ? <span className="muted">{[conn.plan, conn.left != null ? `${conn.left} credits left when connected` : ""].filter(Boolean).join(" · ")}</span> : null}
          {owner ? <button className="btn sm ghost self-start" disabled={busy} onClick={() => run(() => lk.disconnect(p), `${info.name} is disconnected and its key deleted.`)}>Disconnect</button> : null}
        </div>
      ) : owner ? (
        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => lk.connect(p, key, p === "clay" ? token : undefined), `${info.name} is connected. Look people up from Find partners.`); }}>
          <label className="field">{p === "clay" ? "Clay table's webhook address" : `${info.name} API key`}
            <input className="input" value={key} autoComplete="off" spellCheck={false} type={p === "clay" ? "url" : "password"} onChange={(e) => setKey(e.target.value)} disabled={lk.local} />
          </label>
          {p === "clay" ? (
            <label className="field">Auth token (if you set one on the webhook)
              <input className="input" value={token} autoComplete="off" spellCheck={false} type="password" onChange={(e) => setToken(e.target.value)} disabled={lk.local} />
            </label>
          ) : null}
          <p className="faint text-[12px]">{info.keyHelp} <a className="underline" href={info.where} target="_blank" rel="noreferrer">Open {info.name}</a></p>
          <button className="btn sm pri self-start" type="submit" disabled={busy || lk.local || !key.trim()}>{busy ? "Checking…" : `Connect ${info.name}`}</button>
        </form>
      ) : <p className="muted text-[12.5px]">Not connected.</p>}
      {note ? <p role={note.bad ? "alert" : "status"} className={`rounded-[10px] px-3 py-2 text-[12.5px] font-semibold ${note.bad ? "bg-[#fde4e7] text-[#9b1c1c]" : "bg-[var(--mint)] text-[var(--acc-ink)]"}`}>{note.text}</p> : null}
    </section>
  );
}
