"use client";

// Reaching the owner from a lead: Text, Email, Call and Message to paste. The AI writes a draft
// when asked; the person edits it and presses Send. One message to one person per press. Nothing
// is sent automatically, in bulk or on a schedule, and no AI voice ever calls anyone.
//
// What to write follows the lead: the first message; a nudge when one is due (follow-ups.ts);
// the standby question when they said no; the ask for money off the first month when they said
// yes. Sending a first message (or logging one pasted on the listing site) starts the nudges.

import { useEffect, useId, useRef, useState } from "react";
import { useAccount } from "@/lib/cloud/auth";
import { sampleCallSummary, useMyPhone, useOutreach, useTwilio } from "@/lib/contact";
import {
  ANSWER_LABEL, STAGE_FOR, callBlock, emailBlock, logListingMessage, recipients, sampleCall, sampleDraftFor, sampleEmail, sampleText, saveCallSummary, sentToday,
  suggestedFollowUp, textAsSent, textBlock, type CallSummary, type DraftChannel, type DraftResult, type Reach,
} from "@/lib/ops-contact";
import { dayString, logCall, OUTCOME_LABEL } from "@/lib/ops";
import { listingUrlOf, markReplied, nudgeSent, nudgeVia, pendingFollowUps, saveNudgeDraft, startFollowUps } from "@/lib/follow-ups";
import { useStore } from "@/lib/store";
import type { AppState, FollowVia, House, Lead, LeadStatus, Person, Task } from "@/lib/types";
import { TEXT_MAX, prettyPhone, toE164 } from "../../../functions/src/sms";
import { NEGOTIATE_DEFAULT, NEGOTIATE_MAX, TEXT_DRAFT_MAX, type DraftFacts, type DraftVia } from "../../../functions/src/ai";
import { Icon } from "@/components/Icon";
import { CopyOpen } from "@/components/leads/CopyOpen";
import { fmtDate } from "@/components/ui";

type Mode = "text" | "email" | "call" | "paste";
type Outcome = Exclude<LeadStatus, "new" | "deal">;
/** What the message is for: the first message, a nudge, the standby question, or asking for money off. */
type Purpose = "first" | "nudge" | "standby" | "negotiate";
const PURPOSE_LABEL: Record<Purpose, string> = { first: "First message", nudge: "Nudge", standby: "Another house?", negotiate: "Money off" };
const STAGE_CHOICES: Outcome[] = ["interested", "call_back", "voicemail", "no_answer", "not_interested"];
const yourZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };
const modeOf = (v: DraftVia): Mode => (v === "listing-message" ? "paste" : v);
const viaOfMode = (m: Exclude<Mode, "call">): DraftVia => (m === "paste" ? "listing-message" : m);
const VIA_WORD: Record<FollowVia, string> = { text: "text", email: "email", call: "call", "listing-message": "listing message", facebook: "Facebook message" };

/** Who to reach on this lead, how, and the composer for each way. */
export function ContactOwner({ lead, house, onDone }: { lead: Lead; house?: House; onDone: (m: string) => void }) {
  const { state, mode, act } = useStore();
  const tw = useTwilio();
  const me = useMyPhone();
  const people = recipients(state, lead.id);
  const [pid, setPid] = useState(lead.personId);
  const person = people.find((p) => p.id === pid) ?? people[0];
  const now = new Date().toISOString();
  const local = mode === "local";
  const counts = local ? sentToday(state, now) : { texts: tw.counts.texts ?? 0, calls: tw.counts.calls ?? 0 };
  const reach: Reach = { connected: !!tw.status?.connected, textsToday: counts.texts, callsToday: counts.calls, myPhone: me.phone, mailingAddress: state.settings.outreach.mailingAddress, yourZone: yourZone() };
  const noText = person ? textBlock(person, house, reach, now) : null;
  const noEmail = person ? emailBlock(person, reach) : null;

  // What to write next. A due nudge comes first; then the answer they gave.
  const pending = pendingFollowUps(state, { leadId: lead.id });
  const today = dayString(new Date(now));
  const nudge: Task | undefined = pending.find((t) => (t.due ?? "") <= today) ?? pending[0];
  const nudgeDue = !!nudge && (nudge.due ?? "") <= today;
  const said: Purpose | null = lead.status === "not_interested" ? "standby" : lead.status === "interested" || lead.status === "deal" ? "negotiate" : null;
  const purposes: Purpose[] = ["first", ...(nudge ? (["nudge"] as const) : []), ...(said ? [said] : [])];
  const suggested: Purpose = said ?? (nudgeDue ? "nudge" : "first");
  // The way to send it: how the first message went, if CoBunk can send that way now; otherwise a message to paste.
  const preferred = (): Mode => {
    const want = nudge ? nudgeVia(nudge.followUp!.via, person) : "text";
    const ok = (v: DraftVia) => (v === "text" ? !noText : v === "email" ? !noEmail : true);
    return modeOf([want, "text", "email", "listing-message"].find((v) => ok(v as DraftVia)) as DraftVia);
  };
  const [purpose, setPurpose] = useState<Purpose>(suggested);
  const [open, setOpen] = useState<Mode | null>(() => (suggested === "first" ? null : preferred()));
  if (!person) return null;

  const noPhone = toE164(person.phone) ? null : "There's no phone number on their record.";
  const unknown = /^Owner of |^Unknown number/.test(person.name);
  const post = state.posts.find((p) => p.leadId === lead.id);
  const url = listingUrlOf(house, post);
  const first = person.name.split(" ")[0];
  const pick = (p: Purpose) => {
    setPurpose(p);
    if (p === "first") setOpen(null);
    else setOpen((o) => (o && o !== "call" ? o : preferred()));
  };
  const callable = purpose === "first" || purpose === "nudge";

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

      {purposes.length > 1 ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="What to write">
            <span className="text-[12.5px] font-bold">Write</span>
            {purposes.map((p) => (
              <button key={p} type="button" className={`btn sm ${purpose === p ? "pri" : ""}`} aria-pressed={purpose === p} onClick={() => pick(p)}>
                {p === "nudge" && nudge ? `Nudge ${nudge.followUp!.n} of 2` : PURPOSE_LABEL[p]}
              </button>
            ))}
          </div>
          {purpose === "nudge" && nudge ? (
            <div className="flex flex-wrap items-center gap-2 text-[13px]">
              <span className={nudgeDue ? "font-semibold text-[#8a5a00]" : "muted"}>
                {nudgeDue ? "Due now" : `Due ${fmtDate(nudge.due!)}`}: no answer to your {VIA_WORD[nudge.followUp!.via]} from {fmtDate(nudge.followUp!.sentAt.slice(0, 10))}.
              </span>
              <button type="button" className="btn sm ghost" onClick={() => { act((s, at) => markReplied(s, { leadId: lead.id }, "", at)); onDone(`Nudges to ${first} closed: they replied.`); }}>They replied</button>
            </div>
          ) : purpose === "standby" ? (
            <p className="muted text-[13px]">They said no to this house. Ask if they have another house coming free in the next 3 months, then save it under Another house coming.</p>
          ) : purpose === "negotiate" ? (
            <p className="muted text-[13px]">They&apos;re open to it. Ask, politely, for about ${NEGOTIATE_DEFAULT} off the first month for cleaning and painting. They can say no.</p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {btn("text", "Text", "inbox", noText)}
        {btn("email", "Email", "inbox", noEmail)}
        {callable ? btn("call", "Call", "phone", noPhone) : null}
        {btn("paste", "Message to paste", "documents", null)}
      </div>

      {open && open !== "call" ? (
        <Composer key={`${open}-${person.id}-${purpose}`} channel={viaOfMode(open)} purpose={purpose} nudge={purpose === "nudge" ? nudge : undefined} url={url}
          lead={lead} house={house} person={person} off={open === "text" ? noText : open === "email" ? noEmail : null}
          onDone={(m) => { setOpen(null); if (purpose !== "first") setPurpose("first"); onDone(m); }} />
      ) : null}
      {open === "call" && callable ? <CallPanel key={`c-${person.id}`} lead={lead} house={house} person={person} reach={reach} me={me} onDone={onDone} /> : null}
    </section>
  );
}

type FollowOpts = DraftFacts["followUp"];

/** Drafts with the AI (or in sample mode, a canned draft), and the refinements. */
function useDraft(lead: Lead, person: Person, channel: DraftChannel, follow?: FollowOpts) {
  const { state, mode } = useStore();
  const acc = useAccount();
  const api = useOutreach();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const write = async (instruction?: string, previous?: string, over?: Partial<NonNullable<FollowOpts>>): Promise<DraftResult | null> => {
    setBusy(true);
    setError(null);
    const f = follow ? { ...follow, ...over } : undefined;
    try {
      if (mode === "local") return sampleDraftFor(state, { leadId: lead.id, personId: person.id, senderName: acc?.me?.name ?? state.org.ownerName ?? "", now: new Date().toISOString(), channel, instruction, followUp: f });
      return await api.draft({ leadId: lead.id, personId: person.id, channel, instruction, previous, ...(f ?? {}) });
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
function Composer({ channel, purpose = "first", nudge, url, lead, house, person, off, onDone }: {
  channel: DraftVia;
  purpose?: Purpose;
  /** The nudge task this message is for (purpose "nudge"). */
  nudge?: Task;
  /** The listing (or post) to open beside a message to paste. */
  url?: string;
  lead: Lead; house?: House; person: Person; off: string | null; onDone: (m: string) => void;
}) {
  const { state, act, mode } = useStore();
  const api = useOutreach();
  const followUp = purpose !== "first";
  const [amount, setAmount] = useState(NEGOTIATE_DEFAULT);
  const follow: FollowOpts = followUp ? { via: channel, ...(purpose === "nudge" ? { nudge: nudge?.followUp?.n === 2 ? 2 : 1, firstVia: nudge?.followUp?.via } : {}), ...(purpose === "negotiate" ? { amount } : {}) } : undefined;
  const ai = useDraft(lead, person, followUp ? purpose : channel, follow);
  const saved = purpose === "nudge" ? nudge?.followUp : undefined;
  const subjectFor = purpose === "nudge" ? `Following up: your house at ${house?.address ?? "your address"}` : purpose === "first" ? `Your house at ${house?.address ?? "your address"}` : "";
  const [subject, setSubject] = useState(channel === "email" ? saved?.subject ?? subjectFor : "");
  const [body, setBody] = useState(saved?.draft ?? "");
  const [sample, setSample] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offId = useId();
  const local = mode === "local";
  const first = person.name.split(" ")[0];

  const ask = async (instruction?: string, over?: { amount?: number }) => {
    const d = await ai.write(instruction, body || undefined, over);
    if (!d) return;
    setBody(d.body);
    if (d.subject) setSubject(d.subject);
    setSample(!!d.sample);
    // The nudge is saved on its task, ready to copy or send next time.
    if (nudge) act((s) => saveNudgeDraft(s, nudge.id, { body: d.body, subject: d.subject }));
  };

  // A follow-up opens drafted and ready: the nudge saved on its task, or a new draft.
  const drafted = useRef(false);
  useEffect(() => {
    if (!followUp || drafted.current || body) return;
    drafted.current = true;
    void ask();
    // Once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** After it's sent or logged: a first message starts the nudges; a nudge is checked off. */
  const after = (s: AppState, now: string): AppState => {
    if (purpose === "first") return startFollowUps(s, { leadId: lead.id, via: channel }, now);
    if (purpose === "nudge" && nudge) return nudgeSent(s, nudge.id, now);
    return s;
  };
  const started = () => (purpose === "first" && pendingFollowUps(state, { leadId: lead.id }).length === 0 && !["interested", "not_interested", "deal"].includes(lead.status) ? " Nudges are set for day 2 and day 5 if they don't answer." : "");

  const logPasted = () => {
    act((s, now) => after(logListingMessage(s, { personId: person.id, houseId: house?.id, body }, now), now));
    onDone(`Logged on the lead.${started()}`);
  };

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      if (channel === "text") {
        if (local) {
          act((s, now) => after(sampleText(s, { personId: person.id, houseId: house?.id, body }, now), now));
          onDone(`Sample mode: the text to ${first} is recorded, but nothing was sent.${started()}`);
        } else {
          const r = await api.sendText({ leadId: lead.id, personId: person.id, body });
          act(after);
          onDone(`${r.test ? `Twilio test mode: the text to ${first} is recorded, but not delivered.` : `Text sent to ${first}. ${r.sentToday} of ${r.limit} today.`}${started()}`);
        }
      } else {
        if (local) {
          act((s, now) => after(sampleEmail(s, { personId: person.id, houseId: house?.id, subject, text: body, mailingAddress: state.settings.outreach.mailingAddress }, now), now));
          onDone(`Sample mode: the email to ${first} is recorded, but nothing was sent.${started()}`);
        } else {
          await api.emailOwner({ leadId: lead.id, personId: person.id, subject, text: body });
          act(after);
          onDone(`Sending the email to ${first}…${started()}`);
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
  const what = purpose === "nudge" ? `nudge ${nudge?.followUp?.n ?? 1} of 2` : purpose === "standby" ? "the standby question" : purpose === "negotiate" ? "the ask for money off" : "";
  const title = channel === "text" ? `Text ${first}${what ? `: ${what}` : ""}` : channel === "email" ? `Email ${first}${what ? `: ${what}` : ""}` : `Message to paste${what ? `: ${what}` : " into the listing"}`;
  return (
    <div className="flex flex-col gap-2.5 rounded-[12px] bg-[#f6f8f7] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="text-[14px]">{title}</b>
        <button type="button" className="btn sm" disabled={ai.busy} onClick={() => ask()}>{ai.busy ? "Writing…" : body ? "Write it again with AI" : "Write it with AI"}</button>
      </div>
      {channel === "listing-message" ? <p className="muted text-[12.5px]">For the message box on Zillow, Facebook Marketplace, Craigslist or wherever the house is listed. CoBunk copies it; you paste and send it there.</p> : null}
      {purpose === "negotiate" ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void ask(undefined, { amount }); }}>
          <label className="field w-[150px] text-[12.5px]">Off the first month
            <span className="relative"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">$</span>
              <input className="input !pl-6" type="number" inputMode="numeric" min={25} max={NEGOTIATE_MAX} step={25} value={amount} onChange={(e) => setAmount(Math.max(0, Math.min(NEGOTIATE_MAX, Math.round(Number(e.target.value) || 0))))} />
            </span>
          </label>
          <button className="btn sm" disabled={ai.busy || amount < 25}>Write it for ${amount}</button>
          <span className="faint basis-full text-[12px]">For cleaning and painting before anyone moves in. A polite question they can say no to.</span>
        </form>
      ) : null}
      {body ? <Refine busy={ai.busy} onAsk={ask} /> : null}
      {sample ? <p className="faint text-[12px]">Sample draft. In your own account the AI writes it from the lead&apos;s details.</p> : null}
      {channel === "email" ? (
        <label className="field">Subject<input className="input" value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} /></label>
      ) : null}
      <label className="field">{channel === "email" ? "Email" : "Message"}
        <textarea className="textarea" rows={channel === "text" ? 4 : 7} value={body} maxLength={limit} onChange={(e) => setBody(e.target.value)} placeholder={ai.busy ? "Writing…" : channel === "text" ? "Write a short text, or let the AI start one." : "Write it, or let the AI start one."} />
      </label>
      {channel === "text" ? (
        <p className={`text-[12px] ${body.length > TEXT_DRAFT_MAX ? "font-semibold text-[#8a5a00]" : "faint"}`}>{body.length} characters{body.length > TEXT_DRAFT_MAX ? `. Under ${TEXT_DRAFT_MAX} reads better as a text.` : "."}</p>
      ) : null}
      {preview && preview !== body.trim() ? (
        <div className="rounded-[10px] border border-[var(--line)] bg-white p-2.5 text-[13px]">
          <b className="text-[12px]">What {first} gets (first text to this number):</b>
          <p className="mt-1 whitespace-pre-wrap">{preview}</p>
        </div>
      ) : null}
      {channel === "email" ? <p className="faint text-[12px]">CoBunk adds your company&apos;s mailing address and an unsubscribe line at the bottom.</p> : null}
      {channel === "listing-message" ? (
        <CopyOpen text={body} url={url} disabled={!body.trim()} onSent={logPasted} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn pri" disabled={!!off || sending || !body.trim() || (channel === "email" && !subject.trim())} aria-describedby={off ? offId : undefined} onClick={send}>
            {sending ? "Sending…" : `Send to ${first}`}
          </button>
          {channel === "text" ? <span className="faint text-[12px]">One text, to {first} only, when you press Send.</span> : null}
        </div>
      )}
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
    // No answer or a voicemail: the call was the first message, so the nudges start.
    act((s, now) => startFollowUps(logCall(s, lead.id, o, notes, now), { leadId: lead.id, via: "call" }, now));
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
