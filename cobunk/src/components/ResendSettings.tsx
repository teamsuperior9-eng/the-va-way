"use client";

// Settings → Integrations → Email (Resend): the company sends from its own domain through its own
// Resend account. The simple setup is one form: the domain, the address, and a Full access key.
// CoBunk then does the rest (mail-account.ts, autoSetup) and shows only the DNS records left to
// add, with where to add them and a Check again button. Once ready, it shows what's connected
// (sending, replies, the webhook) and every sending address, with a way to add another.
// The by-hand controls (the checklist, domains, receiving routes) stay under Advanced.
// CoBunk never changes DNS and never makes API keys in the company's account.

import { useState } from "react";
import { useResend } from "@/lib/resend-store";
import { useStore } from "@/lib/store";
import { profileOf } from "@/lib/company-profile";
import {
  checklist, cleanDomain, inboundAddress, isRootDomain, okLocalPart, ownDomains, receivingRecords, registrableDomain, sendingRecords, setupRecords, setupStage, verified,
  type DnsRecord, type MailboxDoc, type MailDomain, type MailStatusDoc, type SetupRecord,
} from "../../functions/src/mail-model";

const DOCS = {
  apiKeys: "https://resend.com/api-keys",
  signup: "https://resend.com/signup",
  keys: "https://resend.com/docs/dashboard/api-keys/introduction",
  domains: "https://resend.com/docs/dashboard/domains/introduction",
  receiving: "https://resend.com/docs/dashboard/receiving/custom-domains",
  resendApp: "https://resend.com/docs/dashboard/receiving/introduction",
};

export function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="btn sm" onClick={() => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }, () => undefined)}>{done ? "Copied" : label}</button>;
}

export const ZILLOW_HOW = "In Zillow, save your search and turn on instant email alerts. Use this address for your Zillow login, or forward Zillow emails here with a Gmail filter.";

/** Where Zillow alerts go: the company address that already receives, with Copy and the how-to. */
function AlertsAddress({ address }: { address: string | null }) {
  if (!address) return <p className="rounded-[12px] border border-[#f1d9a8] bg-[#fffaf0] p-2.5 text-[13px]"><b>Zillow alerts:</b> nothing receives email here yet. Once your DNS records are in, or you turn on receiving under Advanced, the address to use shows here.</p>;
  return (
    <div className="flex flex-col gap-1.5 rounded-[12px] border border-[#bfe3d2] bg-[#f6fcf9] p-2.5 text-[13px]">
      <b>Send Zillow alerts to</b>
      <span className="flex items-center gap-1.5"><code className="min-w-0 flex-1 font-bold [overflow-wrap:anywhere]">{address}</code><Copy text={address} /></span>
      <span className="muted text-[12.5px]">{ZILLOW_HOW} Each new listing lands in Leads as a New find.</span>
    </div>
  );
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

/** Personal mailbox providers: a company domain is never one of these. */
const PERSONAL = /^(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|msn|icloud|me|mac|aol|proton|protonmail|gmx|zoho|yandex|mail)\.[a-z.]+$/;

export function ResendSettings() {
  const r = useResend();
  const owner = r.local || r.role === "owner";
  const st = r.status;
  const stage = setupStage(st);
  const chip = st === undefined ? { label: "Checking…", tone: "" } : stage === "ready" ? { label: r.local ? "Sample: ready" : "Ready", tone: r.local ? "y" : "g" } : st?.connected ? { label: "Almost there", tone: "y" } : { label: "Not set up", tone: "" };
  return (
    <section className="card flex flex-col gap-3" aria-labelledby="resend-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="resend-title">Email from your own domain</h3>
        <span className={`chip ${chip.tone}`}>{chip.label}</span>
      </div>
      {r.local ? <p className="chip y self-start !h-auto !whitespace-normal">Sample mode: nothing is connected, looked up, received or sent</p> : null}
      {st === undefined ? <p className="muted text-[13.5px]">Checking…</p> : <EmailSetup key={st?.setup?.at ?? (st?.connected ? "on" : "off")} r={r} owner={owner} st={st} />}
      {st?.connected ? <AlertsAddress address={inboundAddress(st, r.boxes)} /> : null}
      <details className="rounded-[12px] border border-[var(--line)] p-3">
        <summary className="cursor-pointer text-[14px] font-semibold">Advanced: domains, receiving, webhook and mailboxes</summary>
        <div className="mt-3"><AdvancedEmail r={r} owner={owner} /></div>
      </details>
    </section>
  );
}

type R = ReturnType<typeof useResend>;

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-[12px] border border-[var(--line)] p-3">
      <span aria-hidden className="mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[#14252e] text-[12px] font-bold text-white">{n}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2"><b className="text-[14.5px]">{title}</b>{children}</div>
    </div>
  );
}

/** The simple setup: connect, add the DNS records, ready. */
function EmailSetup({ r, owner, st }: { r: R; owner: boolean; st: MailStatusDoc | null }) {
  const { state } = useStore();
  const profile = profileOf(state);
  const guess = [profile.email, profile.website].map((x) => cleanDomain(x)).find((d) => d && !PERSONAL.test(d)) ?? "";
  const profileLocal = profile.email && guess && cleanDomain(profile.email) === guess ? profile.email.split("@")[0].toLowerCase() : "";
  const s: MailStatusDoc = st ?? { connected: false, domains: [] };
  const stage = setupStage(s);
  const [form, setForm] = useState({
    domain: s.setup?.domain ?? guess,
    local: s.setup?.address.split("@")[0] ?? (okLocalPart(profileLocal) ? profileLocal : "team"),
    name: s.setup?.name ?? profile.displayName,
    key: "",
  });
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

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

  const domain = cleanDomain(form.domain);
  const formProblem = !form.domain.trim() ? "Type your company's domain."
    : !domain ? "That isn't a domain. Type it like yourcompany.com."
    : PERSONAL.test(domain) ? `${domain} is a personal email provider. Use your company's own domain.`
    : !okLocalPart(form.local) ? "The part before @ can have letters, numbers, dots and dashes."
    : !form.name.trim() ? "Type the name people see."
    : null;
  const auto = { domain: form.domain, local: form.local.trim(), name: form.name.trim() };
  const doneMsg = (out: { ready?: boolean; problem?: string | null }) => out.problem ?? (out.ready ? "Done. Email is ready." : "Done. Now add the DNS records below.");

  const fields = (
    <div className="grid gap-2 md:grid-cols-2">
      <label className="field">Your company&apos;s domain
        <input className="input" inputMode="url" autoComplete="off" spellCheck={false} placeholder="yourcompany.com" value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} />
      </label>
      <label className="field">Send from
        <span className="flex items-center gap-1">
          <input className="input min-w-0 flex-1" autoComplete="off" spellCheck={false} value={form.local} onChange={(e) => setForm({ ...form, local: e.target.value })} />
          <span className="muted text-[13.5px] font-normal [overflow-wrap:anywhere]">@{domain ?? "yourcompany.com"}</span>
        </span>
      </label>
      <label className="field md:col-span-2">Name people see
        <input className="input" placeholder="Your company's name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </label>
    </div>
  );
  const problemEl = formProblem && form.domain ? <p className="text-[13px] text-[#9a5b00]">{formProblem}</p> : null;
  const noteEl = note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0b7a55]"}`}>{note.text}</p> : null;

  if (!owner && stage !== "ready") return <p className="muted text-[13.5px]">{stage === "connect" ? "An owner on your team sets up email." : "An owner on your team is finishing the email setup."}</p>;

  if (stage === "connect") {
    return (
      <div className="flex flex-col gap-3">
        <p className="max-w-[75ch] text-[14px]">Your team sends from your company&apos;s own address, like <b>team@{domain ?? "yourcompany.com"}</b>, and replies come into Inbox → Email. It takes about five minutes, then a short wait while your DNS updates. Emails to new owners are sent by a person. Your automations email applicants, members and partners already working with you from this address.</p>
        <Step n={1} title="Get a key from Resend">
          <ol className="ml-4 flex list-decimal flex-col gap-0.5 text-[13.5px]">
            <li>Sign in to Resend, or <a className="underline" href={DOCS.signup} target="_blank" rel="noreferrer">make a free account</a>.</li>
            <li>Open <b>API Keys</b> and press <b>Create API key</b>.</li>
            <li>Choose <b>Full access</b>, create it, and copy it.</li>
          </ol>
          <a className="btn sm self-start" href={DOCS.apiKeys} target="_blank" rel="noreferrer">Open Resend API Keys</a>
        </Step>
        <Step n={2} title="Tell CoBunk your domain and paste the key">
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); run("connect", async () => { const out = await r.connect(form.key, auto); setForm((f) => ({ ...f, key: "" })); return doneMsg(out); }); }}>
            {fields}
            <label className="field">Resend key
              <input className="input" type="password" autoComplete="off" spellCheck={false} value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} placeholder="re_…" />
              <span className="faint text-[12px] font-normal">Paste it only here, never in chat or email. CoBunk stores it encrypted on the server and never shows it again.</span>
            </label>
            {problemEl}
            <button className="btn pri self-start" disabled={!!busy || !!formProblem || !form.key.trim()}>{busy === "connect" ? "Setting it up…" : "Connect and set up"}</button>
          </form>
        </Step>
        <Step n={3} title="Add the DNS records CoBunk shows you">
          <p className="muted text-[13.5px]">CoBunk adds your domain in Resend, keeps your current email working, and lists the few records to copy into your DNS settings.</p>
        </Step>
        {noteEl}
      </div>
    );
  }

  if (stage === "choose" || changing) {
    return (
      <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); run("auto", async () => { const out = await r.setup({ action: "auto", ...auto }); setChanging(false); return doneMsg(out); }); }}>
        <p className="text-[14px]">{stage === "choose" ? "Resend is connected. Which domain does your team send from?" : "Change the domain or address your team sends from."}</p>
        {fields}
        {problemEl}
        <div className="flex flex-wrap gap-2">
          <button className="btn pri" disabled={!!busy || !!formProblem}>{busy === "auto" ? "Setting it up…" : "Set up"}</button>
          {changing ? <button type="button" className="btn ghost" onClick={() => setChanging(false)}>Cancel</button> : null}
        </div>
        {noteEl}
      </form>
    );
  }

  const setup = s.setup!;
  const recs = setupRecords(s);
  const left = recs.filter((x) => !verified(x.status));
  const host = setup.dnsHost;
  const receivingLine = setup.receiving === "same"
    ? <>Replies come back to <b>{setup.address}</b> and land in Inbox → Email.</>
    : setup.receiving === "subdomain"
      ? <>{setup.domain} already has email, and it keeps working. Replies to your team&apos;s emails come in at <b>replies@{setup.receivingDomain}</b> and land in Inbox → Email.</>
      : <>Replies go to {setup.address}&apos;s usual inbox. To get them in Inbox → Email, your Resend plan needs room for one more domain; then change the setup and press Set up again.</>;

  return (
    <div className="flex flex-col gap-3">
      {stage === "ready" ? (
        <div className="flex flex-col gap-1 rounded-[12px] border border-[#bfe3d2] bg-[#f1faf5] p-3 text-[14px]">
          <b className="text-[#0b7a55]">Email is ready.</b>
          <span>Your team sends as <b>{setup.name} &lt;{setup.address}&gt;</b>.</span>
          <span>{receivingLine}</span>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-[14px]"><b>Last step: add {left.length === 1 ? "1 record" : `these ${left.length} records`} {host ? <>at {host.name}</> : <>where your domain&apos;s DNS is managed</>}.</b> Copy each one into a new DNS record for <b>{registrableDomain(setup.domain)}</b>, then press Check again. It usually takes a few minutes, sometimes a few hours.</p>
          <div className="flex flex-wrap gap-2">
            {host?.url ? <a className="btn sm" href={host.url} target="_blank" rel="noreferrer">Open {host.name}</a> : null}
            {owner ? <button type="button" className="btn pri sm" disabled={!!busy} onClick={() => run("check", async () => { const out = await r.setup({ action: "check" }); return out.ready ? "All found. Email is ready." : "Not all found yet. DNS can take a while; check again later."; })}>{busy === "check" ? "Checking…" : "Check again"}</button> : null}
          </div>
          <p className="muted text-[13px]">{receivingLine}</p>
        </div>
      )}
      {stage === "ready" ? <Connected r={r} owner={owner} st={s} home={setup.domain} /> : null}
      {s.problem && stage !== "ready" ? <p className="text-[13px] text-[#9a5b00]">{s.problem}</p> : null}
      {noteEl}
      {recs.length ? (
        stage === "ready"
          ? <details className="text-[13px]"><summary className="cursor-pointer font-semibold">The DNS records ({recs.length}, all found)</summary><div className="mt-2"><SetupRecords list={recs} /></div></details>
          : <SetupRecords list={recs} />
      ) : null}
      {owner ? <button type="button" className="btn sm ghost self-start" onClick={() => { setForm((f) => ({ ...f, domain: setup.domain, local: setup.address.split("@")[0], name: setup.name })); setChanging(true); }}>Change domain or address</button> : null}
    </div>
  );
}

/** Once email is ready: what's connected (sending, receiving, the webhook) and every address the
 *  team sends from, with a way to add another. The same saveMailbox and setup calls as Advanced. */
function Connected({ r, owner, st, home }: { r: R; owner: boolean; st: MailStatusDoc; home: string }) {
  const own = ownDomains(r.boxes, st.setup);
  const domains = st.domains.filter((d) => own.includes(d.name) && d.sending === "enabled" && verified(d.status)).map((d) => d.name);
  const [add, setAdd] = useState({ open: false, local: "", domain: domains.includes(home) ? home : domains[0] ?? home, name: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const run: Run = async (id, fn) => {
    setBusy(id);
    setNote(null);
    try { const msg = await fn(); if (msg) setNote({ text: msg }); } catch (e) { setNote({ text: (e as Error).message, bad: true }); } finally { setBusy(null); }
  };
  const hook = st.webhook?.state;
  const recv = !!inboundAddress(st, r.boxes);
  const tiles = [
    { label: "Sending", on: domains.length > 0, text: domains.length ? `From ${domains.join(", ")}` : "No verified domain sends yet" },
    { label: "Replies in", on: recv, text: recv ? "Land in Inbox → Email" : "Go to your usual inbox" },
    { label: "Webhook", on: hook === "on", text: hook === "on" ? "Resend tells CoBunk about every email in, and whether each one was delivered" : hook === "off" ? "In Resend, but turned off or missing events" : "Not set up yet" },
  ];
  const ids = r.boxes.filter((b) => b.kind === "identity");
  const local = add.local.trim().toLowerCase();
  const problem = !local ? null : !okLocalPart(local) ? "The part before @ can have letters, numbers, dots and dashes." : ids.some((b) => b.address === `${local}@${add.domain}`) ? "That address is already here." : null;
  return (
    <div className="flex flex-col gap-3">
      <ul className="grid gap-2 sm:grid-cols-3" aria-label="What's connected">
        {tiles.map((t) => (
          <li key={t.label} className={`flex items-start gap-2 rounded-[12px] border p-2.5 text-[13px] ${t.on ? "border-[#bfe3d2] bg-[#f6fcf9]" : "border-[#f1d9a8] bg-[#fffaf0]"}`}>
            <span aria-hidden className={`mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full text-[11px] font-bold text-white ${t.on ? "bg-[#0b7a55]" : "bg-[#b7791f]"}`}>{t.on ? "✓" : "!"}</span>
            <span className="min-w-0"><b>{t.label}</b><span className="sr-only">{t.on ? " (on)" : " (needs a look)"}</span><span className="muted block [overflow-wrap:anywhere]">{t.text}</span></span>
          </li>
        ))}
      </ul>
      {owner && hook !== "on" ? <button type="button" className="btn pri sm self-start" disabled={!!busy} onClick={() => run("webhook", async () => { await r.setup({ action: "webhook" }); return "Done: CoBunk's webhook is in your Resend account."; })}>{busy === "webhook" ? "Setting it up…" : "Set up the webhook for me"}</button> : null}

      <div className="flex flex-col gap-2 rounded-[12px] border border-[var(--line)] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <b className="mr-auto text-[14px]">Addresses your team sends from ({ids.length})</b>
          {owner && domains.length && !add.open ? <button type="button" className="btn sm" onClick={() => setAdd({ ...add, open: true })}>+ Add another address</button> : null}
        </div>
        <ul className="flex flex-col gap-1.5">
          {ids.map((b) => <MailboxRow key={b.id} b={b} owner={owner} busy={busy} run={run} save={r.saveMailbox} />)}
        </ul>
        {add.open ? (
          <form className="flex flex-col gap-2 rounded-[10px] bg-[#f6f8f7] p-2.5" onSubmit={(e) => { e.preventDefault(); run("add", async () => { const out = await r.saveMailbox({ action: "add", kind: "identity", address: `${local}@${add.domain}`, name: add.name.trim() }); setAdd({ ...add, open: false, local: "", name: "" }); return out.warning ?? `Added ${local}@${add.domain}. Anyone on your team can pick it when they send.`; }); }}>
            <div className="grid gap-2 md:grid-cols-2">
              <label className="field">Address
                <span className="flex items-center gap-1">
                  <input className="input min-w-0 flex-1" autoComplete="off" spellCheck={false} placeholder="team" value={add.local} onChange={(e) => setAdd({ ...add, local: e.target.value })} />
                  {domains.length > 1 ? (
                    <select className="input w-auto" aria-label="Domain" value={add.domain} onChange={(e) => setAdd({ ...add, domain: e.target.value })}>{domains.map((d) => <option key={d} value={d}>@{d}</option>)}</select>
                  ) : <span className="muted text-[13.5px] font-normal">@{add.domain}</span>}
                </span>
              </label>
              <label className="field">Name people see
                <input className="input" placeholder="A person's name or your company's" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} />
              </label>
            </div>
            {problem ? <p className="text-[13px] text-[#9a5b00]">{problem}</p> : null}
            <div className="flex flex-wrap gap-2">
              <button className="btn pri sm" disabled={!!busy || !local || !!problem || !add.name.trim()}>{busy === "add" ? "Adding…" : "Add address"}</button>
              <button type="button" className="btn sm ghost" onClick={() => setAdd({ ...add, open: false })}>Cancel</button>
            </div>
          </form>
        ) : null}
      </div>
      {note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0b7a55]"}`}>{note.text}</p> : null}
    </div>
  );
}

/** The records to add, with the host the way a DNS provider asks for it and a Copy button on each. */
function SetupRecords({ list }: { list: SetupRecord[] }) {
  const found = (x: SetupRecord) => verified(x.status);
  return (
    <ul className="flex flex-col gap-1.5" aria-label="DNS records">
      {list.map((x, i) => (
        <li key={`${x.domainId}-${x.type}-${x.name}-${i}`} className={`grid gap-1.5 rounded-[10px] border p-2.5 text-[13px] sm:grid-cols-[70px_minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-center ${found(x) ? "border-[#bfe3d2] bg-[#f6fcf9]" : "border-[var(--line)]"}`}>
          <span><span className="faint text-[11.5px]">Type </span><b>{x.type}</b>{x.priority !== undefined ? <span className="muted block text-[11.5px]">Priority {x.priority}</span> : null}</span>
          <span className="flex min-w-0 items-start gap-1.5"><span className="min-w-0 flex-1"><span className="faint block text-[11.5px]">Name / Host</span><code className="[overflow-wrap:anywhere]">{x.host}</code></span><Copy text={x.host} /></span>
          <span className="flex min-w-0 items-start gap-1.5"><span className="min-w-0 flex-1"><span className="faint block text-[11.5px]">Value</span><code className="[overflow-wrap:anywhere]">{x.value.length > 70 ? `${x.value.slice(0, 70)}…` : x.value}</code></span><Copy text={x.value} /></span>
          <span className={`chip justify-self-start ${found(x) ? "g" : ""}`}>{found(x) ? "Found" : "Waiting"}</span>
        </li>
      ))}
    </ul>
  );
}

/** Everything else, as it was: the checklist, the key, domains, receiving, the webhook and mailboxes. */
function AdvancedEmail({ r, owner }: { r: R; owner: boolean }) {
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

  // Only the company's own domains: a Resend account can hold other businesses' domains too.
  const own = r.status ? ownDomains(r.boxes, r.status.setup) : [];
  const st = r.status && own.length ? { ...r.status, domains: r.status.domains.filter((d) => own.includes(d.name)) } : r.status;
  const others = (r.status?.domains.length ?? 0) - (st?.domains.length ?? 0);
  const connected = !!st?.connected;
  const steps = checklist(st ?? null, r.boxes);

  return (
    <div className="flex flex-col gap-3">
      <p className="max-w-[75ch] text-[13.5px]">The setup above does all of this for you. Use these only to change something by hand. Email that reaches your company address (owners&apos; replies, Zillow alerts, anything you forward) lands in Inbox → Email, a reply from a lead counts on that lead, and each listing in a Zillow alert becomes a New find in Leads.</p>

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
            {others > 0 ? <p className="faint text-[12.5px]">Your Resend account has {others === 1 ? "1 other domain" : `${others} other domains`} too. CoBunk doesn&apos;t show, send from or receive for {others === 1 ? "it" : "them"}.</p> : null}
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
                  <span className="faint text-[12px]">Only needed when your domain doesn&apos;t receive here. Forward owners&apos; replies and Zillow alerts from your own email (a Gmail filter on zillow.com, for example) to this address.</span>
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
    </div>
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
