"use client";

// Settings → Integrations → Email (Resend): the company connects its own Resend account and works
// down the checklist: API key → domain → DNS records → sending → receiving → webhook → mailboxes.
// CoBunk never changes DNS and never makes API keys in the company's account; it shows what
// Resend says to add, and the owner adds it at their DNS provider.

import { useState } from "react";
import { useResend } from "@/lib/resend-store";
import {
  checklist, isRootDomain, receivingRecords, sendingRecords, verified, type DnsRecord, type MailboxDoc, type MailDomain,
} from "../../functions/src/mail-model";

const DOCS = {
  keys: "https://resend.com/docs/dashboard/api-keys/introduction",
  domains: "https://resend.com/docs/dashboard/domains/introduction",
  receiving: "https://resend.com/docs/dashboard/receiving/custom-domains",
  resendApp: "https://resend.com/docs/dashboard/receiving/introduction",
};

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="btn sm" onClick={() => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }, () => undefined)}>{done ? "Copied" : "Copy"}</button>;
}

function Records({ list }: { list: DnsRecord[] }) {
  if (!list.length) return null;
  return (
    <>
    {/* Phones: one record per block, so nothing scrolls sideways. */}
    <ul className="flex flex-col gap-1.5 sm:hidden">
      {list.map((r, i) => (
        <li key={`${r.type}-${r.name}-${i}`} className="rounded-[8px] border border-[var(--line)] p-2 text-[12.5px]">
          <div className="flex flex-wrap items-center gap-1.5"><b>{r.type}</b><code className="[overflow-wrap:anywhere]">{r.name}</code>{r.priority !== undefined ? <span className="muted">priority {r.priority}</span> : null}<span className={`chip ml-auto ${verified(r.status) ? "g" : ""}`}>{r.status ?? "—"}</span></div>
          <div className="mt-1 flex items-start gap-1.5"><code className="min-w-0 flex-1 [overflow-wrap:anywhere]">{r.value.length > 90 ? `${r.value.slice(0, 90)}…` : r.value}</code><Copy text={r.value} /></div>
        </li>
      ))}
    </ul>
    <div className="hidden overflow-x-auto sm:block">
      <table className="tbl text-[12.5px]">
        <thead><tr><th>Type</th><th>Name</th><th>Value</th><th>Priority</th><th>Status</th></tr></thead>
        <tbody>
          {list.map((r, i) => (
            <tr key={`${r.type}-${r.name}-${i}`}>
              <td className="font-semibold">{r.type}</td>
              <td><code className="[overflow-wrap:anywhere]">{r.name}</code></td>
              <td className="min-w-[180px]"><span className="flex items-start gap-1.5"><code className="min-w-0 flex-1 [overflow-wrap:anywhere]">{r.value.length > 90 ? `${r.value.slice(0, 90)}…` : r.value}</code><Copy text={r.value} /></span></td>
              <td>{r.priority ?? ""}</td>
              <td><span className={`chip ${verified(r.status) ? "g" : ""}`}>{r.status ?? "—"}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

export function ResendSettings() {
  const r = useResend();
  const owner = r.local || r.role === "owner";
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [sub, setSub] = useState<Record<string, string>>({});
  const [ident, setIdent] = useState({ address: "", name: "" });
  const [route, setRoute] = useState("");

  const run = async (id: string, fn: () => Promise<string | void>) => {
    setBusy(id);
    setNote(null);
    try {
      const msg = await fn();
      if (msg) setNote({ text: msg });
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(null);
    }
  };

  const st = r.status;
  const connected = !!st?.connected;
  const steps = checklist(st ?? null, r.boxes);
  const chip = st === undefined ? { label: "Checking…", tone: "" } : connected ? { label: r.local ? "Sample connection" : "Connected", tone: r.local ? "y" : "g" } : { label: "Not connected", tone: "" };

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="resend-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="resend-title">Email (Resend)</h3>
        <span className={`chip ${chip.tone}`}>{chip.label}</span>
      </div>
      <p className="max-w-[75ch] text-[14px]">Connect your company&apos;s own Resend account. Emails to your receiving address (owners&apos; replies forwarded from Zillow and the like, and anything else) land in Inbox → Email, and a reply from a lead counts on that lead. Your team replies from your own address; a person presses Send for every email, nothing goes out on its own.</p>
      {r.local ? <p className="chip y self-start !h-auto !whitespace-normal">Sample mode: nothing is connected, received or sent</p> : null}

      <ol className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4" aria-label="Setup steps">
        {steps.map((s, i) => (
          <li key={s.id} className={`flex items-start gap-2 rounded-[10px] border p-2 text-[13px] ${s.done ? "border-[#bfe3d2] bg-[#f1faf5]" : "border-[var(--line)]"}`}>
            <span aria-hidden className={`mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full text-[11px] font-bold ${s.done ? "bg-[#0b7a55] text-white" : "bg-[#e9efed] text-[#4b5d63]"}`}>{s.done ? "✓" : i + 1}</span>
            <span className="min-w-0"><b>{s.label}</b><span className="sr-only">{s.done ? " (done)" : " (to do)"}</span><span className="muted block [overflow-wrap:anywhere]">{s.detail}</span></span>
          </li>
        ))}
      </ol>

      {note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0b7a55]"}`}>{note.text}</p> : null}

      {/* 1. API key */}
      <div className="flex flex-col gap-2 rounded-[12px] border border-[var(--line)] p-3">
        <b className="text-[14px]">1. API key</b>
        {connected ? (
          <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
            <span>Key ending <code>…{st?.keyEnd}</code>{st?.connectedBy ? ` · connected by ${st.connectedBy}` : ""}</span>
            {owner ? <button type="button" className="btn sm ghost" disabled={!!busy} onClick={() => run("off", async () => { await r.disconnect(); return "Disconnected. CoBunk forgot the key and the webhook's secret. Remove CoBunk's webhook in Resend → Webhooks if you won't reconnect."; })}>Disconnect</button> : null}
          </div>
        ) : owner ? (
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); run("key", async () => { const out = await r.connect(key); setKey(""); return out.problem ?? "Connected. CoBunk checked the key and stored it encrypted."; }); }}>
            <label className="field">Resend API key (Full access)
              <input className="input" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="re_…" />
              <span className="faint text-[12px] font-normal">In Resend → <a className="underline" href={DOCS.keys} target="_blank" rel="noreferrer">API Keys</a>, create a key with <b>Full access</b> (CoBunk lists your domains and adds its webhook). Paste it only here, never in chat or email. CoBunk stores it encrypted on the server and never shows it again.</span>
            </label>
            <button className="btn pri self-start" disabled={!!busy || !key.trim()}>{busy === "key" ? "Checking with Resend…" : "Check and connect"}</button>
          </form>
        ) : <p className="muted text-[13.5px]">An owner on your team connects Resend.</p>}
      </div>

      {connected ? (
        <>
          {/* 2-5. Domains, DNS, sending, receiving */}
          <div className="flex flex-col gap-3 rounded-[12px] border border-[var(--line)] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <b className="mr-auto text-[14px]">2–5. Domains, DNS records, sending and receiving</b>
              {owner ? <button type="button" className="btn sm" disabled={!!busy} onClick={() => run("refresh", async () => { await r.setup({ action: "refresh" }); return "Checked with Resend."; })}>{busy === "refresh" ? "Checking…" : "Refresh"}</button> : null}
            </div>
            <p className="muted text-[13px]">Add your domain in Resend → <a className="underline" href={DOCS.domains} target="_blank" rel="noreferrer">Domains</a>, then add the records below at your DNS provider. CoBunk never changes your DNS.</p>
            {!st?.domains.length ? <p className="faint text-[13px]">No domains in this Resend account yet.</p> : null}
            {st?.domains.map((d) => <DomainBox key={d.id} d={d} owner={owner} busy={busy} sub={sub[d.id] ?? ""} setSub={(v) => setSub({ ...sub, [d.id]: v })} run={run} setup={r.setup} />)}
            <div className="rounded-[10px] bg-[#f6f8f7] p-2.5 text-[13px]">
              <b>No new domain needed:</b> your Resend account already receives at <code>anything@&lt;id&gt;.resend.app</code>. Find it in Resend → Emails → Receiving → ⋯ → Receiving address (<a className="underline" href={DOCS.resendApp} target="_blank" rel="noreferrer">how</a>), then add it under Mailboxes as a receiving address. If your plan is at its domain limit, use this.
            </div>
          </div>

          {/* 6. Webhook */}
          <div className="flex flex-col gap-2 rounded-[12px] border border-[var(--line)] p-3">
            <b className="text-[14px]">6. Webhook</b>
            <p className="text-[13.5px]">{st?.webhook?.state === "on" ? "On. Resend tells CoBunk about each email received, and whether each reply was delivered." : st?.webhook?.state === "off" ? "CoBunk's webhook is in Resend but turned off or missing events." : "Not set up yet."}</p>
            {st?.webhook?.endpoint ? <code className="rounded-[8px] border border-[var(--line)] bg-white px-2 py-1 text-[12px] [overflow-wrap:anywhere]">{st.webhook.endpoint}</code> : null}
            {owner && st?.webhook?.state !== "on" ? <button type="button" className="btn pri self-start" disabled={!!busy} onClick={() => run("webhook", async () => { await r.setup({ action: "webhook" }); return "Done: CoBunk's webhook is in your Resend account."; })}>{busy === "webhook" ? "Setting it up…" : "Set it up for me"}</button> : null}
          </div>

          {/* 7. Mailboxes */}
          <div className="flex flex-col gap-3 rounded-[12px] border border-[var(--line)] p-3">
            <b className="text-[14px]">7. Mailboxes</b>
            <p className="muted text-[13px]">Sending addresses are what your team replies from. A receiving address is where email reaches CoBunk; a test email with its code proves it. When a sending address doesn&apos;t receive itself, replies carry your receiving address as Reply-To, so the answer comes back to the same conversation.</p>
            <ul className="flex flex-col gap-1.5">
              {r.boxes.map((b) => <MailboxRow key={b.id} b={b} owner={owner} busy={busy} run={run} save={r.saveMailbox} />)}
              {!r.boxes.length ? <li className="faint text-[13px]">No mailboxes yet.</li> : null}
            </ul>
            {owner ? (
              <div className="grid gap-3 md:grid-cols-2">
                <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); run("ident", async () => { const out = await r.saveMailbox({ action: "add", kind: "identity", address: ident.address, name: ident.name }); setIdent({ address: "", name: "" }); return out.warning ?? "Sending address added."; }); }}>
                  <b className="text-[13px]">Add a sending address</b>
                  <input className="input" aria-label="Sending address" placeholder={`team@${st?.domains.find((d) => d.sending === "enabled")?.name ?? "yourdomain.com"}`} value={ident.address} onChange={(e) => setIdent({ ...ident, address: e.target.value })} />
                  <input className="input" aria-label="Name people see" placeholder="Name people see, e.g. Sunrise Homes" value={ident.name} onChange={(e) => setIdent({ ...ident, name: e.target.value })} />
                  <button className="btn sm self-start" disabled={!!busy || !ident.address.trim() || !ident.name.trim()}>Add</button>
                </form>
                <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); run("route", async () => { await r.saveMailbox({ action: "add", kind: "receiving", address: route }); setRoute(""); return "Receiving address added. Send it a test email to verify it."; }); }}>
                  <b className="text-[13px]">Add a receiving address</b>
                  <input className="input" aria-label="Receiving address" placeholder="replies@<id>.resend.app or an address on a receiving domain" value={route} onChange={(e) => setRoute(e.target.value)} />
                  <span className="faint text-[12px]">Forward owners&apos; replies from your own email (a Gmail filter on zillow.com, for example) to this address.</span>
                  <button className="btn sm self-start" disabled={!!busy || !route.trim()}>Add</button>
                </form>
              </div>
            ) : null}
          </div>

          {r.local ? (
            <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-dashed border-[var(--line)] p-3 text-[13px]">
              <span className="mr-auto">Try it: a Sample email arrives in Inbox → Email.</span>
              <button type="button" className="btn sm" onClick={() => setNote(r.receiveSample("reply") ? { text: "A Sample owner's reply arrived. It's in Inbox → Email and on the lead's thread." } : { text: "Add a lead with a house first.", bad: true })}>Receive a Sample reply</button>
              <button type="button" className="btn sm" onClick={() => setNote(r.receiveSample("alert") ? { text: "A Sample Zillow alert arrived. It's in Inbox → Email → Other, and its listings are New finds." } : { text: "The Sample alert couldn't be made.", bad: true })}>Receive a Sample Zillow alert</button>
            </div>
          ) : null}
        </>
      ) : null}

      <details className="text-[13px]">
        <summary className="cursor-pointer font-semibold">How replies are matched to leads</summary>
        <ul className="mt-1.5 ml-4 flex list-disc flex-col gap-1">
          <li>The conversation was linked to a lead (Inbox → Email → Link to a lead).</li>
          <li>The sender&apos;s address is on a person&apos;s record (not for a relay address, or a sender that failed DMARC).</li>
          <li>An earlier email from the same address is already on someone&apos;s thread (relays reuse one address per conversation).</li>
          <li>A listing site&apos;s relay (Zillow and the like) hides the owner&apos;s email, so: the house address and the owner&apos;s name in the email. One house and one name that agree, or only one of them pointing at exactly one person.</li>
          <li>Otherwise it stays in Inbox → Email, where you can link it.</li>
          <li>Zillow saved-search alerts aren&apos;t replies: each listing becomes a New find in Leads → Find leads.</li>
          <li>Spam (DMARC failing, or SPF and DKIM both failing) is never added to a lead.</li>
        </ul>
      </details>
    </section>
  );
}

type Run = (id: string, fn: () => Promise<string | void>) => Promise<void>;

function DomainBox({ d, owner, busy, sub, setSub, run, setup }: { d: MailDomain; owner: boolean; busy: string | null; sub: string; setSub: (v: string) => void; run: Run; setup: ReturnType<typeof useResend>["setup"] }) {
  const recv = receivingRecords(d);
  const root = isRootDomain(d.name);
  return (
    <div className="flex flex-col gap-2 rounded-[10px] border border-[var(--line)] p-2.5">
      <div className="flex flex-wrap items-center gap-1.5 text-[13.5px]">
        <b className="mr-auto [overflow-wrap:anywhere]">{d.name}</b>
        <span className={`chip ${verified(d.status) ? "g" : ""}`}>{d.status.replace(/_/g, " ")}</span>
        <span className={`chip ${d.sending === "enabled" ? "g" : ""}`}>Sending {d.sending === "enabled" ? "on" : "off"}</span>
        <span className={`chip ${d.receiving === "enabled" ? "g" : ""}`}>Receiving {d.receiving === "enabled" ? "on" : "off"}</span>
      </div>
      {sendingRecords(d).length ? <><span className="muted text-[12.5px]">Records for sending (SPF and DKIM):</span><Records list={sendingRecords(d)} /></> : null}
      {d.receiving === "enabled" ? (
        <>
          <span className="muted text-[12.5px]">Receiving: add this MX record. It must be the lowest priority number on {d.name}.</span>
          <Records list={recv} />
          {root ? <p className="text-[12.5px] font-semibold text-[#9a5b00]">This is a root domain: its MX record moves all email for {d.name} to Resend, including mail your current email provider gets now. Use a subdomain unless that&apos;s what you want.</p> : null}
        </>
      ) : owner ? (
        <div className="flex flex-col gap-2 text-[13px]">
          {root ? <p className="text-[12.5px] font-semibold text-[#9a5b00]">Turning on receiving for {d.name} means an MX record on {d.name}, which moves all its email to Resend. A receiving subdomain is safer.</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn sm" disabled={!!busy} onClick={() => run(`recv-${d.id}`, async () => { await setup({ action: "receive", domainId: d.id }); return `Receiving is on for ${d.name}. Add the MX record it shows.`; })}>Turn on receiving for {d.name}</button>
          </div>
          {root ? (
            <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); run(`sub-${d.id}`, async () => { await setup({ action: "receivingDomain", domainId: d.id, sub }); return "Receiving subdomain added. Add its MX record at your DNS provider."; }); }}>
              <label className="sr-only" htmlFor={`sub-${d.id}`}>Receiving subdomain</label>
              <input id={`sub-${d.id}`} className="input w-[140px]" placeholder="mail" value={sub} onChange={(e) => setSub(e.target.value)} />
              <span className="muted">.{d.name}</span>
              <button className="btn sm" disabled={!!busy || !sub.trim()}>Add a receiving subdomain</button>
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function MailboxRow({ b, owner, busy, run, save }: { b: MailboxDoc; owner: boolean; busy: string | null; run: Run; save: ReturnType<typeof useResend>["saveMailbox"] }) {
  return (
    <li className="flex flex-wrap items-center gap-1.5 rounded-[10px] bg-[#f6f8f7] p-2 text-[13px]">
      <span className="mr-auto min-w-0 [overflow-wrap:anywhere]">
        <b>{b.kind === "identity" ? `${b.name} <${b.address}>` : b.address}</b>
        <span className="muted"> · {b.kind === "identity" ? "sends" : "receives"}</span>
        {b.isDefault ? <span className="chip g ml-1">Default</span> : null}
        {b.kind === "receiving" ? (b.verifiedAt ? <span className="chip g ml-1">Verified</span> : <span className="chip ml-1 !whitespace-normal">Not verified yet · code {b.verifyToken}</span>) : null}
        {b.receivesAt ? <span className="chip g ml-1">Receives too</span> : null}
        {b.sample ? <span className="chip y ml-1">Sample</span> : null}
      </span>
      {owner && b.kind === "identity" && !b.isDefault ? <button type="button" className="btn sm" disabled={!!busy} onClick={() => run(`def-${b.id}`, async () => { await save({ action: "default", id: b.id }); return `Replies go out from ${b.address} unless someone picks another.`; })}>Make default</button> : null}
      {owner && b.kind === "receiving" && !b.verifiedAt ? <button type="button" className="btn sm" disabled={!!busy} onClick={() => run(`test-${b.id}`, async () => { const out = await save({ action: "test", id: b.id }); return `Test email sent to ${out.sentTo ?? b.address}. It shows as verified when it arrives.`; })}>Send a test email</button> : null}
      {owner ? <button type="button" className="btn sm ghost" disabled={!!busy} onClick={() => { if (window.confirm(`Remove ${b.address}?`)) run(`rm-${b.id}`, async () => { await save({ action: "remove", id: b.id }); return "Removed."; }); }}>Remove</button> : null}
    </li>
  );
}
