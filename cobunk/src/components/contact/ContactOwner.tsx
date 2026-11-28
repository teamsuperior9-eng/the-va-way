"use client";

// Reaching the owner from a lead: Text, Email, Call and Message to paste. The AI writes a draft
// when asked; the person edits it and presses Send. One message to one person per press. Nothing
// is sent automatically, in bulk or on a schedule, and no AI voice ever calls anyone.

import { useId, useState } from "react";
import { useAccount } from "@/lib/cloud/auth";
import { sampleCallSummary, useMyPhone, useOutreach, useTwilio } from "@/lib/contact";
import {
  ANSWER_LABEL, STAGE_FOR, callBlock, emailBlock, logListingMessage, recipients, sampleCall, sampleDraftFor, sampleEmail, sampleText, saveCallSummary, sentToday,
  suggestedFollowUp, textAsSent, textBlock, type CallSummary, type DraftChannel, type DraftResult, type Reach,
} from "@/lib/ops-contact";
import { logCall, OUTCOME_LABEL } from "@/lib/ops";
import { useStore } from "@/lib/store";
import type { House, Lead, LeadStatus, Person } from "@/lib/types";
import { TEXT_MAX, prettyPhone, toE164 } from "../../../functions/src/sms";
import { TEXT_DRAFT_MAX } from "../../../functions/src/ai";
import { Icon } from "@/components/Icon";

type Mode = "text" | "email" | "call" | "paste";
type Outcome = Exclude<LeadStatus, "new" | "deal">;
const STAGE_CHOICES: Outcome[] = ["interested", "call_back", "voicemail", "no_answer", "not_interested"];
const yourZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };

/** Who to reach on this lead, how, and the composer for each way. */
export function ContactOwner({ lead, house, onDone }: { lead: Lead; house?: House; onDone: (m: string) => void }) {
  const { state, mode } = useStore();
  const tw = useTwilio();
  const me = useMyPhone();
  const people = recipients(state, lead.id);
  const [pid, setPid] = useState(lead.personId);
  const person = people.find((p) => p.id === pid) ?? people[0];
  const [open, setOpen] = useState<Mode | null>(null);
  const now = new Date().toISOString();
  if (!person) return null;

  const local = mode === "local";
  const counts = local ? sentToday(state, now) : { texts: tw.counts.texts ?? 0, calls: tw.counts.calls ?? 0 };
  const reach: Reach = { connected: !!tw.status?.connected, textsToday: counts.texts, callsToday: counts.calls, myPhone: me.phone, mailingAddress: state.settings.outreach.mailingAddress, yourZone: yourZone() };
  const noText = textBlock(person, house, reach, now);
  const noEmail = emailBlock(person, reach);
  const noPhone = toE164(person.phone) ? null : "There's no phone number on their record.";
  const unknown = /^Owner of |^Unknown number/.test(person.name);

  const btn = (m: Mode, label: string, icon: "phone" | "inbox" | "arrow" | "documents", off: string | null) => (
    <button type="button" className={`btn sm ${open === m ? "pri" : ""} ${off && open !== m ? "opacity-60" : ""}`} aria-pressed={open === m} title={off ?? undefined}
      onClick={() => setOpen(open === m ? null : m)}>
      <Icon name={icon} size={15} /> {label}
    </button>
  );

  return (
    <section className="flex flex-col gap-3 rounded-[14px] border border-[var(--line)] p-3" aria-label="Contact the owner">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <b className="text-[15px]">{unknown ? "Owner not known yet" : person.name}</b>
          <div className="muted text-[13px] [overflow-wrap:anywhere]">
            {person.phone ? person.phone : "No phone"} · {person.email ? person.email : "No email"}
            {person.textOptOut ? " · opted out of texts" : ""}{person.unsubscribed ? " · unsubscribed" : ""}
          </div>
        </div>
        {people.length > 1 ? (
          <label className="field text-[12px]">To
            <select className="select" value={person.id} onChange={(e) => { setPid(e.target.value); setOpen(null); }}>
              {people.map((p) => <option key={p.id} value={p.id}>{p.id === lead.personId ? `${p.name} (lead contact)` : `${p.name} (owner on record)`}</option>)}
            </select>
          </label>
        ) : null}
      </div>
      {local ? <p className="chip y self-start">Sample mode: nothing is sent</p> : null}

      <div className="flex flex-wrap gap-2">
        {btn("text", "Text", "inbox", noText)}
        {btn("email", "Email", "inbox", noEmail)}
        {btn("call", "Call", "phone", noPhone)}
        {btn("paste", "Message to paste", "documents", null)}
      </div>

      {open === "text" ? <Composer key={`t-${person.id}`} channel="text" lead={lead} house={house} person={person} off={noText} onDone={(m) => { setOpen(null); onDone(m); }} /> : null}
      {open === "email" ? <Composer key={`e-${person.id}`} channel="email" lead={lead} house={house} person={person} off={noEmail} onDone={(m) => { setOpen(null); onDone(m); }} /> : null}
      {open === "paste" ? <Composer key={`p-${person.id}`} channel="listing-message" lead={lead} house={house} person={person} off={null} onDone={(m) => { setOpen(null); onDone(m); }} /> : null}
      {open === "call" ? <CallPanel key={`c-${person.id}`} lead={lead} house={house} person={person} reach={reach} me={me} onDone={onDone} /> : null}
    </section>
  );
}

/** Drafts with the AI (or in sample mode, a canned draft), and the refinements. */
function useDraft(lead: Lead, person: Person, channel: DraftChannel) {
  const { state, mode } = useStore();
  const acc = useAccount();
  const api = useOutreach();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const write = async (instruction?: string, previous?: string): Promise<DraftResult | null> => {
    setBusy(true);
    setError(null);
    try {
      if (mode === "local") return sampleDraftFor(state, { leadId: lead.id, personId: person.id, senderName: acc?.me?.name ?? state.org.ownerName ?? "", now: new Date().toISOString(), channel, instruction });
      return await api.draft({ leadId: lead.id, personId: person.id, channel, instruction, previous });
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { write, busy, error };
}

function Refine({ busy, onAsk }: { busy: boolean; onAsk: (instruction: string) => void }) {
  const [mention, setMention] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn sm" disabled={busy} onClick={() => onAsk("Shorter")}>Shorter</button>
      <button type="button" className="btn sm" disabled={busy} onClick={() => onAsk("Friendlier")}>Friendlier</button>
      {mention === null ? (
        <button type="button" className="btn sm" disabled={busy} onClick={() => setMention("")}>Mention…</button>
      ) : (
        <form className="flex min-w-0 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); if (mention.trim()) { onAsk(`Mention ${mention.trim()}`); setMention(null); } }}>
          <input className="input min-w-0 flex-1" autoFocus maxLength={150} value={mention} onChange={(e) => setMention(e.target.value)} placeholder="e.g. we handle repairs" aria-label="What to mention" />
          <button className="btn sm" disabled={busy || !mention.trim()}>Add</button>
        </form>
      )}
    </div>
  );
}

/** Text, email or a message to paste: write it (with the AI if you like), edit it, then send it yourself. */
function Composer({ channel, lead, house, person, off, onDone }: { channel: "text" | "email" | "listing-message"; lead: Lead; house?: House; person: Person; off: string | null; onDone: (m: string) => void }) {
  const { state, act, mode } = useStore();
  const api = useOutreach();
  const ai = useDraft(lead, person, channel);
  const [subject, setSubject] = useState(channel === "email" ? `Your house at ${house?.address ?? "your address"}` : "");
  const [body, setBody] = useState("");
  const [sample, setSample] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offId = useId();
  const local = mode === "local";
  const first = person.name.split(" ")[0];

  const ask = async (instruction?: string) => {
    const d = await ai.write(instruction, body || undefined);
    if (!d) return;
    setBody(d.body);
    if (d.subject) setSubject(d.subject);
    setSample(!!d.sample);
  };

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      if (channel === "listing-message") {
        await navigator.clipboard?.writeText(body).catch(() => undefined);
        act((s, now) => logListingMessage(s, { personId: person.id, houseId: house?.id, body }, now));
        onDone("Copied. Paste it into the listing site's message box and send it there. It's logged on the lead.");
      } else if (channel === "text") {
        if (local) {
          act((s, now) => sampleText(s, { personId: person.id, houseId: house?.id, body }, now));
          onDone(`Sample mode: the text to ${first} is recorded, but nothing was sent.`);
        } else {
          const r = await api.sendText({ leadId: lead.id, personId: person.id, body });
          onDone(r.test ? `Twilio test mode: the text to ${first} is recorded, but not delivered.` : `Text sent to ${first}. ${r.sentToday} of ${r.limit} today.`);
        }
      } else {
        if (local) {
          act((s, now) => sampleEmail(s, { personId: person.id, houseId: house?.id, subject, text: body, mailingAddress: state.settings.outreach.mailingAddress }, now));
          onDone(`Sample mode: the email to ${first} is recorded, but nothing was sent.`);
        } else {
          await api.emailOwner({ leadId: lead.id, personId: person.id, subject, text: body });
          onDone(`Sending the email to ${first}…`);
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const limit = channel === "text" ? TEXT_MAX : channel === "listing-message" ? 1000 : 5000;
  const preview = channel === "text" && body.trim() ? textAsSent(state, person, body) : null;
  const title = channel === "text" ? `Text ${first}` : channel === "email" ? `Email ${first}` : "Message to paste into the listing";
  return (
    <div className="flex flex-col gap-2.5 rounded-[12px] bg-[#f6f8f7] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="text-[14px]">{title}</b>
        <button type="button" className="btn sm" disabled={ai.busy} onClick={() => ask()}>{ai.busy ? "Writing…" : body ? "Write it again with AI" : "Write it with AI"}</button>
      </div>
      {channel === "listing-message" ? <p className="muted text-[12.5px]">For the message box on Zillow, Facebook Marketplace, Craigslist or wherever the house is listed. CoBunk copies it; you paste and send it there.</p> : null}
      {body ? <Refine busy={ai.busy} onAsk={ask} /> : null}
      {sample ? <p className="faint text-[12px]">Sample draft. In your own account the AI writes it from the lead&apos;s details.</p> : null}
      {channel === "email" ? (
        <label className="field">Subject<input className="input" value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} /></label>
      ) : null}
      <label className="field">{channel === "email" ? "Email" : "Message"}
        <textarea className="textarea" rows={channel === "text" ? 4 : 7} value={body} maxLength={limit} onChange={(e) => setBody(e.target.value)} placeholder={channel === "text" ? "Write a short text, or let the AI start one." : "Write it, or let the AI start one."} />
      </label>
      {channel === "text" ? (
        <p className={`text-[12px] ${body.length > TEXT_DRAFT_MAX ? "font-semibold text-[#8a5a00]" : "faint"}`}>{body.length} characters{body.length > TEXT_DRAFT_MAX ? `. Under ${TEXT_DRAFT_MAX} reads better as a first text.` : "."}</p>
      ) : null}
      {preview && preview !== body.trim() ? (
        <div className="rounded-[10px] border border-[var(--line)] bg-white p-2.5 text-[13px]">
          <b className="text-[12px]">What {first} gets (first text to this number):</b>
          <p className="mt-1 whitespace-pre-wrap">{preview}</p>
        </div>
      ) : null}
      {channel === "email" ? <p className="faint text-[12px]">CoBunk adds your company&apos;s mailing address and an unsubscribe line at the bottom.</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn pri" disabled={!!off || sending || !body.trim() || (channel === "email" && !subject.trim())} aria-describedby={off ? offId : undefined} onClick={send}>
          {sending ? "Sending…" : channel === "listing-message" ? "Copy and log it" : channel === "text" ? `Send to ${first}` : `Send to ${first}`}
        </button>
        {channel === "text" ? <span className="faint text-[12px]">One text, to {first} only, when you press Send.</span> : null}
      </div>
      {off ? <p id={offId} className="text-[13px] font-semibold text-[#8a5a00]">{off}</p> : null}
      {ai.error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{ai.error}</p> : null}
      {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
    </div>
  );
}

/** Call: the AI's call notes beside the call button, then your notes, a summary, and saving it to the lead. */
function CallPanel({ lead, house, person, reach, me, onDone }: { lead: Lead; house?: House; person: Person; reach: Reach; me: ReturnType<typeof useMyPhone>; onDone: (m: string) => void }) {
  const { state, act, mode } = useStore();
  const acc = useAccount();
  const myName = (acc?.me?.name || state.org.ownerName || "me").split(" ")[0];
  const api = useOutreach();
  const ai = useDraft(lead, person, "call");
  const [script, setScript] = useState<DraftResult | null>(null);
  const [placed, setPlaced] = useState<"cobunk" | "own" | null>(null);
  const [calling, setCalling] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [myPhone, setMyPhone] = useState("");
  const now = new Date().toISOString();
  const local = mode === "local";
  const off = callBlock(person, house, reach, now);
  const tel = toE164(person.phone);
  // Calls follow the same hours as texts. Calling from your own phone is your call, but CoBunk says so.
  const quiet = off && /8am to 9pm/.test(off) ? off : null;
  const first = person.name.split(" ")[0];
  const offId = useId();

  const viaCoBunk = async () => {
    setCalling(true);
    setError(null);
    try {
      if (local) {
        act((s, at) => sampleCall(s, { leadId: lead.id, personId: person.id, houseId: house?.id }, at));
        setStatus("Sample mode: no call placed. In your own account, CoBunk rings your phone first; answer and press 1 to connect.");
      } else {
        const r = await api.startCall({ leadId: lead.id, personId: person.id });
        setStatus(r.test ? "Twilio test mode: no call placed." : `Ringing your phone (${r.ringing}). Answer and press 1 to connect to ${first}. ${first} sees your company's number.`);
      }
      setPlaced("cobunk");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCalling(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-[12px] bg-[#f6f8f7] p-3">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,220px)]">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b className="text-[14px]">What to say</b>
            <button type="button" className="btn sm" disabled={ai.busy} onClick={async () => { const d = await ai.write(); if (d) setScript(d); }}>{ai.busy ? "Writing…" : script ? "Write it again with AI" : "Write call notes with AI"}</button>
          </div>
          {script?.script ? <Script d={script} /> : (
            <p className="text-[13.5px] leading-relaxed">&ldquo;Hi{person.name && !/^Owner of |^Unknown number/.test(person.name) ? ` ${first}` : ""}, this is {myName} with {state.org.name}. We&apos;re an organization that leases whole houses long term, and your house looks right for our needs. Would you be open to an organization holding the lease?&rdquo;</p>
          )}
          {ai.error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{ai.error}</p> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <button type="button" className="btn pri" disabled={!!off || calling} aria-describedby={off ? offId : undefined} onClick={viaCoBunk}>
            <Icon name="phone" size={16} /> {calling ? "Calling…" : "Call through CoBunk"}
          </button>
          {tel && !quiet && !person.unsubscribed ? (
            <a className="btn sm" href={`tel:${tel}`} onClick={() => setPlaced("own")}>Call from your phone</a>
          ) : null}
          <p className="faint text-[12px]">CoBunk rings your phone first, then connects {first} and shows your company&apos;s number. Not recorded.</p>
          {!toE164(me.phone) ? (
            <form className="flex flex-col gap-1.5" onSubmit={async (e) => { e.preventDefault(); try { await me.save(myPhone); } catch (err) { setError((err as Error).message); } }}>
              <label className="field text-[12px]">Your phone<input className="input" type="tel" value={myPhone} onChange={(e) => setMyPhone(e.target.value)} placeholder="(555) 555-0100" /></label>
              <button className="btn sm" disabled={!toE164(myPhone)}>Save my phone</button>
            </form>
          ) : <p className="faint text-[12px]">Rings {prettyPhone(toE164(me.phone)!)}. <button type="button" className="underline" onClick={() => me.save("")}>Change</button></p>}
        </div>
      </div>
      {off ? <p id={offId} className="text-[13px] font-semibold text-[#8a5a00]">{off}</p> : null}
      {status ? <p role="status" className="text-[13px] font-semibold text-[#0b7a55]">{status}</p> : null}
      {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
      <CallNotes lead={lead} person={person} placed={placed} onDone={onDone} />
    </div>
  );
}

function Script({ d }: { d: DraftResult }) {
  const s = d.script!;
  return (
    <div className="flex flex-col gap-2 text-[13.5px] leading-relaxed">
      {d.sample ? <p className="faint text-[12px]">Sample call notes.</p> : null}
      <p><b>Open:</b> {s.opener}</p>
      <ul className="ml-4 list-disc">{s.points.map((p, i) => <li key={i}>{p}</li>)}</ul>
      {s.objections.length ? (
        <details>
          <summary className="cursor-pointer font-semibold">If they ask…</summary>
          <dl className="mt-1 flex flex-col gap-1.5">{s.objections.map((o, i) => <div key={i}><dt className="font-semibold">&ldquo;{o.question}&rdquo;</dt><dd className="muted">{o.answer}</dd></div>)}</dl>
        </details>
      ) : null}
      <p><b>Close:</b> {s.close}</p>
    </div>
  );
}

/** After the call: notes, a summary, and saving it to the lead (stage, follow-up task). */
function CallNotes({ lead, person, placed, onDone }: { lead: Lead; person: Person; placed: "cobunk" | "own" | null; onDone: (m: string) => void }) {
  const { act, mode } = useStore();
  const api = useOutreach();
  const [notes, setNotes] = useState("");
  const [sum, setSum] = useState<CallSummary | null>(null);
  const [stage, setStage] = useState<Outcome | "">("");
  const [follow, setFollow] = useState(true);
  const [task, setTask] = useState({ title: "", due: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = person.name.split(" ")[0];

  const summarize = async () => {
    setBusy(true);
    setError(null);
    try {
      const s = mode === "local" ? sampleCallSummary(notes, new Date().toISOString()) : await api.summarize({ leadId: lead.id, personId: person.id, notes });
      setSum(s);
      setStage(STAGE_FOR[s.answer]);
      setTask(suggestedFollowUp(s, person.name, new Date().toISOString()));
      setFollow(s.answer !== "no");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!sum) return;
    act((s, now) => saveCallSummary(s, { leadId: lead.id, summary: sum, stage: stage || null, followUp: follow ? task : null, placed: placed === "cobunk" ? "cobunk" : "own" }, now));
    onDone(`Call summary saved on ${first}'s lead.${follow && task.title.trim() ? " Follow-up task added." : ""}`);
    setNotes("");
    setSum(null);
  };

  const quick = (o: Outcome) => {
    act((s, now) => logCall(s, lead.id, o, notes, now));
    onDone(`Call logged: ${OUTCOME_LABEL[o]}.`);
    setNotes("");
  };

  return (
    <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-bold">No luck?</span>
        <button type="button" className="btn sm" onClick={() => quick("no_answer")}>No answer</button>
        <button type="button" className="btn sm" onClick={() => quick("voicemail")}>Left voicemail</button>
      </div>
      <label className="field">Call notes
        <textarea className="textarea" value={notes} maxLength={4000} onChange={(e) => setNotes(e.target.value)} placeholder="Type as you talk: what they said, if they're open to it, when to call back, any other house they have coming free…" />
      </label>
      <button type="button" className="btn self-start" disabled={busy || notes.trim().length < 3} onClick={summarize}>{busy ? "Summarizing…" : "Summarize"}</button>
      {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
      {sum ? (
        <div className="flex flex-col gap-2 rounded-[10px] border border-[var(--line)] bg-white p-3 text-[13.5px]">
          {sum.sample ? <p className="faint text-[12px]">Sample summary, made from keywords in your notes.</p> : null}
          <label className="field">Summary<textarea className="textarea" value={sum.summary} onChange={(e) => setSum({ ...sum, summary: e.target.value })} /></label>
          <div className="flex flex-wrap gap-1.5">
            <span className={`chip ${sum.answer === "yes" ? "g" : sum.answer === "no" ? "r" : "y"}`}>Answer: {ANSWER_LABEL[sum.answer]}</span>
            {sum.nextStep ? <span className="chip">Next: {sum.nextStep}{sum.nextDate ? `, ${sum.nextDate}` : ""}</span> : null}
            {sum.anotherHouse ? <span className="chip b">Another house coming</span> : null}
          </div>
          {sum.anotherHouse ? <p className="muted text-[12.5px]">{sum.anotherHouseNote ? `${sum.anotherHouseNote} ` : ""}Add it on standby so you call about it before it&apos;s free.</p> : null}
          <label className="field">Move the lead to
            <select className="select" value={stage} onChange={(e) => setStage(e.target.value as Outcome | "")}>
              <option value="">Keep it where it is</option>
              {STAGE_CHOICES.map((o) => <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-[13px] font-semibold"><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Add a follow-up task</label>
          {follow ? (
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px]">
              <label className="field">Task<input className="input" value={task.title} maxLength={140} onChange={(e) => setTask({ ...task, title: e.target.value })} /></label>
              <label className="field">Due<input className="input" type="date" value={task.due} onChange={(e) => setTask({ ...task, due: e.target.value })} /></label>
            </div>
          ) : null}
          <button type="button" className="btn pri self-start" onClick={save}>Save to the lead</button>
        </div>
      ) : null}
    </div>
  );
}
