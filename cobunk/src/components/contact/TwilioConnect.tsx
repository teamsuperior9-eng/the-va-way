"use client";

// Settings → Integrations: an owner connects the company's own Twilio account for texts and calls.

import { useState } from "react";
import { useTwilio, type TwilioNumberChoice } from "@/lib/contact";
import { CALL_DAY_LIMIT, TEXT_DAY_LIMIT, prettyPhone } from "../../../functions/src/sms";

const DOCS = {
  apiKeys: "https://www.twilio.com/docs/iam/api-keys",
  authToken: "https://www.twilio.com/docs/iam/api/authtoken",
  a2p: "https://www.twilio.com/docs/messaging/compliance/a2p-10dlc",
  webhook: "https://www.twilio.com/docs/usage/webhooks/messaging-webhooks",
  security: "https://www.twilio.com/docs/usage/security",
};

const A2P = [
  "Buy a local number in the Twilio Console (Phone Numbers → Buy a number).",
  "Register your business for A2P 10DLC: a Brand (your company's legal name and EIN), then a Campaign for “customer care / account notifications” describing that you text house owners one at a time who you've contacted about leasing their house.",
  "Add the number to that Campaign's Messaging Service. US carriers block or filter texts from unregistered numbers.",
  "Paste the webhook address below into the number's “A message comes in” box (HTTP POST), so replies and STOP reach CoBunk.",
];

export function TwilioConnect() {
  const { status, connect, disconnect, mode, role } = useTwilio();
  const owner = mode === "local" || role === "owner";
  const [form, setForm] = useState({ accountSid: "", keySid: "", keySecret: "", authToken: "" });
  const [numbers, setNumbers] = useState<TwilioNumberChoice[] | null>(null);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const local = mode === "local";

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };

  const check = () => run(async () => {
    const r = await connect(form);
    setNumbers(r.numbers);
    setPick(r.numbers[0]?.phone ?? "");
    setNote({ text: `Twilio accepted those. Pick the number CoBunk texts and calls from.` });
  });
  const save = () => run(async () => {
    await connect({ ...form, phone: pick });
    setForm({ accountSid: "", keySid: "", keySecret: "", authToken: "" });
    setNumbers(null);
    setEditing(false);
    setNote({ text: `Connected. Texts and calls go out from ${prettyPhone(pick)}.` });
  });

  const connected = !!status?.connected;
  const chip = status === undefined ? { label: "Checking…", tone: "" } : connected ? { label: status.test ? "On, test mode" : "Connected", tone: status.test ? "y" : "g" } : { label: "Not connected", tone: "" };
  const showForm = owner && (!connected || editing);
  const field = (k: keyof typeof form, label: string, hint: string, secret = false) => (
    <label className="field">{label}
      <input className="input" value={form[k]} autoComplete="off" spellCheck={false} type={secret ? "password" : "text"} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
      <span className="faint text-[12px] font-normal">{hint}</span>
    </label>
  );

  return (
    <section className="card flex flex-col gap-3 md:col-span-2">
      <div className="flex items-center justify-between gap-2">
        <h3>Twilio: texts and calls</h3>
        <span className={`chip ${chip.tone}`}>{chip.label}</span>
      </div>
      <p className="text-[14px]">Text and call house owners from the lead, from your company&apos;s own Twilio number. Your team writes and sends every text; the AI only drafts. Calls ring your own phone first, then connect the owner.</p>
      {local ? <p className="chip y self-start">Sample mode: nothing is sent</p> : null}

      {connected ? (
        <div className="flex flex-col gap-2 rounded-[12px] bg-[#f6f8f7] p-3 text-[13.5px]">
          <div><b>Number:</b> {status?.phone ? prettyPhone(status.phone) : "—"}{status?.accountEnd ? ` · account …${status.accountEnd}` : ""}{status?.connectedBy ? ` · connected by ${status.connectedBy}` : ""}</div>
          {status?.webhookUrl ? (
            <div className="flex flex-col gap-1">
              <b>Webhook for incoming texts</b>
              <span className="muted text-[12.5px]">In the Twilio Console: Phone Numbers → your number → Messaging → “A message comes in” → Webhook, HTTP POST.</span>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 rounded-[8px] border border-[var(--line)] bg-white px-2 py-1.5 text-[12.5px] [overflow-wrap:anywhere]">{status.webhookUrl}</code>
                <button type="button" className="btn sm" onClick={() => { navigator.clipboard?.writeText(status.webhookUrl!).then(() => setCopied(true), () => undefined); }}>{copied ? "Copied" : "Copy"}</button>
              </div>
            </div>
          ) : null}
          {owner ? (
            <div className="flex flex-wrap gap-2">
              {!editing ? <button type="button" className="btn sm" onClick={() => setEditing(true)}>Change account or number</button> : null}
              <button type="button" className="btn sm ghost" disabled={busy} onClick={() => run(async () => { await disconnect(); setNote({ text: "Disconnected. CoBunk won't text or call from your Twilio number." }); })}>Disconnect</button>
            </div>
          ) : null}
        </div>
      ) : !owner ? <p className="muted text-[13.5px]">An owner on your team connects Twilio.</p> : null}

      {showForm ? (
        <div className="flex flex-col gap-3">
          <p className="muted text-[13px]">
            Use an <a className="underline" href={DOCS.apiKeys} target="_blank" rel="noreferrer">API key</a> rather than your main Auth Token for sending: you can revoke it on its own. Create a Standard key in the Twilio Console (Account → API keys &amp; tokens). CoBunk also needs the <a className="underline" href={DOCS.authToken} target="_blank" rel="noreferrer">Auth Token</a>, only to check that replies really come from Twilio (<a className="underline" href={DOCS.security} target="_blank" rel="noreferrer">how Twilio signs them</a>). CoBunk stores all of it encrypted and never shows it again.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            {field("accountSid", "Account SID", "Starts with AC. On the Twilio Console's home page.")}
            {field("authToken", "Auth Token", "Next to the Account SID. Only used to check replies.", true)}
            {field("keySid", "API key SID", "Starts with SK.")}
            {field("keySecret", "API key secret", "Shown once, when you create the key.", true)}
          </div>
          {numbers ? (
            <fieldset className="flex flex-col gap-1.5 border-0 p-0">
              <legend className="field mb-1">Text and call from</legend>
              {numbers.map((n) => (
                <label key={n.phone} className="flex items-center gap-2 text-[13.5px]">
                  <input type="radio" name="twilio-number" checked={pick === n.phone} onChange={() => setPick(n.phone)} />
                  {prettyPhone(n.phone)} <span className="muted">{n.name}{!n.sms ? " · can't text" : ""}{!n.voice ? " · can't call" : ""}</span>
                </label>
              ))}
            </fieldset>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {!numbers ? (
              <button type="button" className="btn pri" disabled={busy || (!local && Object.values(form).some((v) => !v.trim()))} onClick={check}>{busy ? "Checking with Twilio…" : "Check and list my numbers"}</button>
            ) : (
              <button type="button" className="btn pri" disabled={busy || !pick} onClick={save}>{busy ? "Saving…" : `Use ${pick ? prettyPhone(pick) : "this number"}`}</button>
            )}
            {editing || numbers ? <button type="button" className="btn ghost" onClick={() => { setEditing(false); setNumbers(null); }}>Cancel</button> : null}
          </div>
        </div>
      ) : null}
      {note ? <p role={note.bad ? "alert" : "status"} className={`text-[13.5px] font-semibold ${note.bad ? "text-[#b42318]" : "text-[#0b7a55]"}`}>{note.text}</p> : null}

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-[12px] border border-[var(--line)] p-3 text-[13.5px]">
          <b>Before your first text: A2P 10DLC</b>
          <ol className="mt-1.5 ml-4 flex list-decimal flex-col gap-1">{A2P.map((s) => <li key={s}>{s}</li>)}</ol>
          <a className="mt-1.5 inline-block text-[12.5px] underline" href={DOCS.a2p} target="_blank" rel="noreferrer">Twilio&apos;s A2P 10DLC guide</a>
        </div>
        <div className="rounded-[12px] border border-[var(--line)] p-3 text-[13.5px]">
          <b>The rules CoBunk keeps</b>
          <ul className="mt-1.5 ml-4 flex list-disc flex-col gap-1">
            <li>Texts to house owners are sent by a person, one at a time. Automations text only people already working with you who agreed to texts. No bulk or cold texts.</li>
            <li>The first text to a number names your company and says “Reply STOP to opt out.”</li>
            <li>STOP, STOPALL, UNSUBSCRIBE, CANCEL, END or QUIT stops all texts to that number until they text START.</li>
            <li>Texts and calls only 8am to 9pm where the owner is. If CoBunk can&apos;t tell their time zone, it waits until it&apos;s 8am to 9pm in every US zone.</li>
            <li>Up to {TEXT_DAY_LIMIT} texts and {CALL_DAY_LIMIT} calls a day for the whole company.</li>
            <li>Calls ring your phone first; no AI voice ever talks to an owner. Calls aren&apos;t recorded.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
