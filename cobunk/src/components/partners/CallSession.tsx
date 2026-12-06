"use client";

// The agency call workspace: one agency, three steps, one screen.
//
//   1 The call      who to reach, the words in order, and how it went
//   2 The follow-up the email or text that fits the outcome, already filled in
//   3 The next touch the task, the meeting or the cadence that keeps them warm
//
// The queue on the left is the list of relationships. Picking one loads the same three steps for
// that agency, and logging the call carries its outcome into the follow-up, so nothing has to be
// looked up twice or re-explained.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/ui";
import { AgencyMark, KIND } from "@/components/partners/kit";
import { useStore } from "@/lib/store";
import { callStats, doneLine } from "@/lib/call-stats";
import { AGENCY_CALL_LABEL, logAgencyCall } from "@/lib/ops-fill";
import {
  CATEGORY_LABEL, EMAIL_SCRIPTS, PHONE_SCRIPTS, REFERRAL_SEQUENCES, SEQUENCE_CHANNEL_LABEL, TEXT_SCRIPTS, fillReferral, scriptById, suggestedForAgency,
  type ReferralSequence, type ReferralScript,
} from "@/lib/referral-scripts";
import { caseworkerFor, messageHref, referralContext } from "@/lib/referral-context";
import { scheduleFollowUp, scheduleMeeting } from "@/lib/referral-actions";
import { startReferralPlan } from "@/lib/ops-automations";
import { builtInId, referralBuiltInKey, runId } from "@/lib/workflows";
import { nextAgency, sessionAgency, sessionQueue } from "@/lib/call-queue";
import type { Agency, AgencyCall } from "@/lib/types";

type Stage = "call" | "followup" | "plan";
type Channel = "email" | "text";
type Outcome = Exclude<AgencyCall, "not_called">;
const DEFAULT_DAYS = "3";
const PROVIDER: Record<Agency["providerList"], string> = { approved: "On the approved list", applied: "Applied", not_asked: "Not asked yet" };
const STEPS: { id: Stage; n: number; title: string; sub: string }[] = [
  { id: "call", n: 1, title: "The call", sub: "Who to reach, what to say" },
  { id: "followup", n: 2, title: "The follow-up", sub: "The words that go out" },
  { id: "plan", n: 3, title: "The next touch", sub: "A task, a meeting, a cadence" },
];

/** Each outcome carries the next move it should open, so logging a call always lands somewhere useful. */
const OUTCOMES: { v: Outcome; t: string; after: string; c: string; next?: { channel: Channel; script: string } }[] = [
  { v: "partner", t: "They’ll refer people", after: "Send the intro and the portal invite today.", c: "#119a6c", next: { channel: "email", script: "intro" } },
  { v: "meeting", t: "Meeting booked", after: "Send the home intro, then keep the time.", c: "#3b6fe0", next: { channel: "email", script: "home-intro" } },
  { v: "talked", t: "Talked, send info", after: "Send the short follow-up today.", c: "#0f8fa8", next: { channel: "email", script: "follow-up" } },
  { v: "call_back", t: "Call back", after: "Send a note now, then call again tomorrow.", c: "#d99a12", next: { channel: "email", script: "follow-up" } },
  { v: "voicemail", t: "Left voicemail", after: "Follow up by email, then call again in two days.", c: "#8a5cf0", next: { channel: "email", script: "follow-up" } },
  { v: "not_now", t: "Not now", after: "Park them for a quieter month and move to the next agency.", c: "#8a979b" },
];

type Entry = { agency?: string; script?: ReferralScript };

/**
 * The link we arrived with, read once. The address bar is rewritten as the session moves, so
 * reading it on every render would feed our own writes back into what the session shows.
 */
function readEntry(): Entry {
  if (typeof window === "undefined") return {};
  const asked = new URLSearchParams(window.location.search);
  return { agency: asked.get("agency") ?? undefined, script: scriptById(asked.get("script") ?? "") };
}

const short = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "Not yet");
const filled = (script: ReferralScript | undefined, ctx: ReturnType<typeof referralContext>) => ({
  subject: script?.subject ? fillReferral(script.subject, ctx) : undefined,
  body: script?.body ? fillReferral(script.body, ctx) : "",
});

/** The heading every step shares: its step label, title, one-line why, and (when it has one) the script picker. */
function PanelHead({ kicker, title, sub, headingRef, pick }: {
  kicker: string;
  title: string;
  sub: React.ReactNode;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  pick?: { label: string; value: string; options: { id: string; title: string }[]; onChange: (id: string) => void };
}) {
  return (
    <div className="cs-panel-h">
      <div>
        <p className="cs-kicker">{kicker}</p>
        <h3 ref={headingRef} tabIndex={-1}>{title}</h3>
        <p className="cs-panel-sub">{sub}</p>
      </div>
      {pick ? (
        <label className="cs-pick">{pick.label}
          <select className="select" value={pick.value} onChange={(e) => pick.onChange(e.target.value)}>
            {pick.options.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </label>
      ) : null}
    </div>
  );
}

/** The two moves at the bottom of a step: back one step, or on to the next. */
function PanelFoot({ back, next }: { back: { label: string; onClick: () => void }; next: { label: string; onClick: () => void } }) {
  return (
    <footer className="cs-panel-foot">
      <button className="btn ghost" onClick={back.onClick}><Icon name="arrow" size={13} className="cs-flip" /> {back.label}</button>
      <button className="btn pri" onClick={next.onClick}>{next.label} <Icon name="arrow" size={14} /></button>
    </footer>
  );
}

export function CallSession() {
  const { state, act } = useStore();
  const toast = useToast();
  // The link we arrived with: /partners/calls?agency=…&script=… (the old scripts page forwards here).
  const [entry] = useState(readEntry);
  const [picked, setPicked] = useState<string | null>(entry.agency ?? null);
  const [stage, setStage] = useState<Stage>(entry.script ? (entry.script.channel === "phone" ? "call" : "followup") : "call");
  const [scriptId, setScriptId] = useState(entry.script?.id ?? "");
  const [channel, setChannel] = useState<Channel>(entry.script?.channel === "text" ? "text" : "email");
  const [outcome, setOutcome] = useState<Outcome | "">("");
  const [saved, setSaved] = useState<Outcome | "">("");
  const [note, setNote] = useState("");
  const [days, setDays] = useState(DEFAULT_DAYS);
  const [finished, setFinished] = useState(false);
  // Next touches this session actually put on Calendar & tasks: the ones a logged outcome creates,
  // plus any planned from step 3. The done panel only points at the calendar when this is above zero.
  const [nextTouches, setNextTouches] = useState(0);
  const stageRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const outcomeRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const doneRef = useRef<HTMLDivElement>(null);

  // A link or a logged call can leave the session's agency outside the queue; it stays at the top of its own.
  const queue = sessionQueue(state.agencies, state.agencies.find((a) => a.id === picked));
  // Once a call is logged the agency can leave the queue, but this session stays on it.
  const agency = sessionAgency(state.agencies, picked, queue);
  const contact = caseworkerFor(state, agency);
  const ctx = referralContext(state, agency, contact);
  const suggested = agency ? suggestedForAgency(agency) : undefined;

  const stats = callStats(state.activities, new Date());

  const list = stage === "call" ? PHONE_SCRIPTS : channel === "email" ? EMAIL_SCRIPTS : TEXT_SCRIPTS;
  const fallback = stage === "call" ? suggested?.phone : channel === "email" ? suggested?.email : suggested?.text;
  const script = list.find((s) => s.id === scriptId) ?? list.find((s) => s.id === fallback) ?? list[0];
  const merged = filled(script, ctx);
  // A letter or a fax goes out by hand, never from the Message center.
  const sendHref = contact && script && script.channel !== "phone" && !script.delivery && (script.channel === "email" ? contact.email : contact.textOk)
    ? messageHref({ channel: script.channel, ...merged }, contact.id, merged)
    : "";
  const chosen = OUTCOMES.find((o) => o.v === outcome);
  const planScript = agency ? scriptById(script?.channel === "phone" ? suggestedForAgency(agency).email : script.id) ?? EMAIL_SCRIPTS[0] : undefined;
  const steps = script?.steps ?? [];

  const syncUrl = ({ agencyId, nextScript }: { agencyId?: string; nextScript?: string } = {}) => {
    const q = new URLSearchParams();
    if (agencyId) q.set("agency", agencyId);
    if (nextScript) q.set("script", nextScript);
    const qs = q.toString();
    window.history.replaceState(null, "", `/partners/calls${qs ? `?${qs}` : ""}${window.location.hash}`);
  };

  // Old links end in #agency-playbook: bring the workspace into view. A link to a phone script opens
  // the call step with that script; every other one opens the follow-up, as it used to.
  useEffect(() => {
    if (window.location.hash !== "#agency-playbook") return;
    const frame = requestAnimationFrame(() => {
      if (entry.script?.channel !== "phone") setStage("followup");
      stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [entry]);

  const pick = (id: string, at: Stage = stage) => {
    const next = state.agencies.find((a) => a.id === id);
    const s = next ? suggestedForAgency(next) : undefined;
    setPicked(id);
    setOutcome("");
    setSaved("");
    setNote("");
    setDays(DEFAULT_DAYS);
    const keep = at === "call" ? s?.phone : channel === "email" ? s?.email : s?.text;
    setScriptId(keep ?? "");
    syncUrl({ agencyId: id, nextScript: keep });
  };

  // Changing step swaps the panel under the step bar, so focus follows the new content.
  const show = (next: Stage) => {
    setStage(next);
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  const go = (next: Stage) => {
    if (next === "call" && script?.channel !== "phone") {
      setScriptId(suggested?.phone ?? "");
      syncUrl({ agencyId: agency?.id, nextScript: suggested?.phone });
    }
    show(next);
  };

  const chooseOutcome = (v: Outcome) => {
    setOutcome(v);
    if (saved && saved !== v) setSaved("");
  };

  // The outcome is a radio group, so arrow keys, Home and End move the choice (and focus) with it.
  const selectOutcome = (i: number) => {
    const at = (i + OUTCOMES.length) % OUTCOMES.length;
    chooseOutcome(OUTCOMES[at].v);
    outcomeRefs.current[at]?.focus();
  };
  const onOutcomeKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const i = OUTCOMES.findIndex((o) => o.v === outcome);
    const move: Record<string, () => void> = {
      ArrowRight: () => selectOutcome(i + 1), ArrowDown: () => selectOutcome(i + 1),
      ArrowLeft: () => selectOutcome(i - 1), ArrowUp: () => selectOutcome(i - 1),
      Home: () => selectOutcome(0), End: () => selectOutcome(OUTCOMES.length - 1),
    };
    if (!move[e.key]) return;
    e.preventDefault();
    move[e.key]();
  };

  const chooseChannel = (c: Channel) => {
    setChannel(c);
    setScriptId(c === "email" ? suggested?.email ?? "" : suggested?.text ?? "");
    syncUrl({ agencyId: agency?.id, nextScript: c === "email" ? suggested?.email : suggested?.text });
  };

  const chooseScript = (id: string) => {
    setScriptId(id);
    syncUrl({ agencyId: agency?.id, nextScript: id });
  };

  const save = () => {
    if (!agency || !chosen) return;
    // Pin the session to this agency, even if logging the call takes it off the queue.
    setPicked(agency.id);
    if (saved !== chosen.v) {
      act((s, now) => logAgencyCall(s, agency.id, chosen.v, note, now));
      setSaved(chosen.v);
      // Every outcome but "Not now" also adds a task for the next touch.
      if (chosen.v !== "not_now") setNextTouches((n) => n + 1);
      toast.show(`Logged: ${AGENCY_CALL_LABEL[chosen.v]}. ${chosen.after}`);
    }
    if (chosen.next) {
      setChannel(chosen.next.channel);
      setScriptId(chosen.next.script);
      syncUrl({ agencyId: agency.id, nextScript: chosen.next.script });
      show("followup");
    } else {
      syncUrl({ agencyId: agency.id });
      show("plan");
    }
  };

  const finish = () => {
    // Walk down the queue, skipping what was already logged today: logging re-sorts the agency, so
    // the next call can be one the queue now puts above it. Nothing left unlogged ends the session.
    const next = nextAgency(queue, agency?.id ?? null, stats.logged);
    if (next) {
      pick(next.id, "call");
      show("call");
      return;
    }
    // Nothing left to call: end the session instead of falling back to the same agency.
    setPicked(null);
    setSaved("");
    setFinished(true);
    syncUrl();
    requestAnimationFrame(() => doneRef.current?.focus());
  };

  const backToQueue = () => {
    setFinished(false);
    setNextTouches(0);
    setPicked(null);
    syncUrl();
    show("call");
  };

  const followUp = () => {
    if (!planScript || !agency) return;
    const n = parseInt(days, 10) || planScript.followUpDays || 3;
    scheduleFollowUp(act, planScript, agency, contact?.id, n);
    setNextTouches((c) => c + 1);
    toast.show(`Follow-up added for ${agency.name} in ${n} day${n === 1 ? "" : "s"}. It’s on Calendar & tasks.`);
  };

  const meeting = () => {
    if (!planScript || !agency) return;
    scheduleMeeting(act, planScript, agency, contact?.id);
    setNextTouches((c) => c + 1);
    toast.show("Meeting added to Calendar & tasks for three days from now.");
  };

  const startSequence = (seq: ReferralSequence) => {
    if (!agency) return;
    let r: { problems: string[]; already?: boolean } = { problems: [] };
    act((s, now) => { const out = startReferralPlan(s, seq.id, agency.id, s.org.ownerName, now); r = out; return out.state; });
    if (r.problems.length) { toast.show(`Couldn’t start it: ${r.problems[0]}`); return; }
    if (r.already) { toast.show(`${agency.name} is already in “${seq.title}”. It’s in Automations & AI › Plans.`); return; }
    setNextTouches((c) => c + seq.steps.length);
    toast.show(`Started “${seq.title}” for ${agency.name}. Each step comes up on its day, in Automations & AI › Plans.`);
  };

  const copy = () => {
    navigator.clipboard?.writeText(`${merged.subject ? `${merged.subject}\n\n` : ""}${merged.body}`);
    toast.show("Copied. Paste it into the Message center, or edit it there first.");
  };

  return (
    <div className="cs">
      <header className="cs-top">
        <div className="cs-top-copy">
          <p className="cs-eyebrow"><i className="pp-kdot" />Referral network · agency calls</p>
          <h1>The call, the follow-up and the next touch — in one place.</h1>
          <p className="cs-top-sub">Pick an agency. Work the script. Log how it went, and the follow-up opens already written for that outcome.</p>
        </div>
        <dl className="cs-stats" aria-label="Today at a glance">
          <div><dt>Calls today</dt><dd>{stats.calls}</dd></div>
          <div><dt>Talked</dt><dd>{stats.talked}</dd></div>
          <div><dt>Meetings</dt><dd>{stats.meetings}</dd></div>
          <div><dt>In queue</dt><dd>{queue.length}</dd></div>
        </dl>
      </header>

      {finished ? (
        <div className="cs-empty cs-done" ref={doneRef} tabIndex={-1}>
          <h2>That’s the whole queue.</h2>
          <p>
            Every agency in this session has been called and logged. {doneLine(nextTouches)}
          </p>
          <div className="cs-empty-act">
            <button className="btn pri" onClick={backToQueue}>Back to the queue</button>
            <Link className="btn" href="/partners">Open the agency list</Link>
          </div>
        </div>
      ) : !agency ? (
        <div className="cs-empty">
          <b>The queue is empty</b>
          <p>Every agency is a partner, booked, or marked not now. Add agencies to start again.</p>
          <Link className="btn sm pri" href="/partners">Add agencies</Link>
        </div>
      ) : (
        <div className="cs-shell">
          <nav className="cs-queue" aria-label="Call queue">
            <div className="cs-queue-h"><h2>Queue</h2><span>{queue.length}</span></div>
            <p className="cs-queue-note">Call down the list. The agency you pick opens on the right.</p>
            <ol>
              {queue.map((a, i) => (
                <li key={a.id}>
                  <button className={a.id === agency.id ? "on" : ""} style={{ "--k": KIND[a.kind].color } as React.CSSProperties}
                    aria-current={a.id === agency.id ? "true" : undefined} onClick={() => pick(a.id)}>
                    <span className="cs-q-n">{String(i + 1).padStart(2, "0")}</span>
                    <span className="cs-q-main"><b>{a.name}</b><span>{a.contactRole}</span></span>
                    <span className={`cs-q-tag ${a.call === "call_back" ? "y" : ""}`}>{a.call === "not_called" ? "New" : AGENCY_CALL_LABEL[a.call]}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          <section className="cs-stage" ref={stageRef} id="agency-playbook" aria-label={`Call session with ${agency.name}`}>
            <header className="cs-who">
              <AgencyMark a={agency} size={44} />
              <div className="cs-who-main">
                <p className="cs-kicker"><i style={{ background: KIND[agency.kind].color }} />{KIND[agency.kind].label}{agency.area ? ` · ${agency.area}` : ""}</p>
                <h2 aria-live="polite">{agency.name}</h2>
                <p className="cs-who-sub">{agency.contactRole}{contact ? ` · ${contact.name}` : ""}</p>
              </div>
              <div className="cs-who-act">
                {agency.phone
                  ? <a className="btn pri cs-call" href={`tel:${agency.phone.replace(/[^\d+]/g, "")}`}><Icon name="phone" size={15} /> Call {agency.phone}</a>
                  : <span className="chip y">No phone saved</span>}
                {queue.indexOf(agency) >= 0 ? <span className="cs-of">Agency {queue.indexOf(agency) + 1} of {queue.length}</span> : null}
              </div>
            </header>

            <ol className="cs-track" aria-label="The three steps">
              {STEPS.map((s) => {
                const done = s.id === "call" && !!saved;
                return (
                  <li key={s.id}>
                    <button className={`${stage === s.id ? "on" : ""} ${done ? "done" : ""}`} aria-current={stage === s.id ? "step" : undefined} onClick={() => go(s.id)}>
                      <span className="cs-track-n">{done ? <Icon name="check" size={13} strokeWidth={2.6} /> : s.n}</span>
                      <span><b>{s.title}</b><small>{s.sub}</small></span>
                    </button>
                  </li>
                );
              })}
            </ol>

            {stage === "call" && script ? (
              <div className="cs-panel">
                <PanelHead kicker="Step 1 · The phone call" title={script.title} headingRef={headingRef}
                  sub={<>{script.when} <b>Goal:</b> {script.goal}</>}
                  pick={{ label: "Phone script", value: script.id, options: PHONE_SCRIPTS, onChange: chooseScript }} />

                <ol className="cs-steps">
                  {steps.map((step, i) => (
                    <li key={`${step.label}-${i}`}>
                      <span className="cs-step-n">{String(i + 1).padStart(2, "0")}</span>
                      <div><b>{step.label}</b><p>{fillReferral(step.say, ctx)}</p></div>
                    </li>
                  ))}
                </ol>

                {script.checklist?.length || script.qa?.length ? (
                  <div className="cs-call-extra">
                    {script.checklist?.length ? (
                      <section className="cs-note"><h4>{script.checklistTitle ?? "Before you hang up"}</h4><ul>{script.checklist.map((x) => <li key={x}>{x}</li>)}</ul></section>
                    ) : null}
                    {script.qa?.length ? (
                      <details className="cs-qa">
                        <summary>If they ask… <span>{script.qa.length} answers</span></summary>
                        <dl>{script.qa.map((x) => <div key={x.q}><dt>{x.q}</dt><dd>{fillReferral(x.a, ctx)}</dd></div>)}</dl>
                      </details>
                    ) : null}
                  </div>
                ) : null}

                <section className="cs-log">
                  <div className="cs-log-h">
                    <h4>How did it go?</h4>
                    <p>Pick one. CoBunk logs the call, moves the queue and opens the follow-up that fits.</p>
                  </div>
                  <div className="cs-outs" role="radiogroup" aria-label="How did it go?">
                    {OUTCOMES.map((o, i) => (
                      <button key={o.v} role="radio" aria-checked={outcome === o.v} className={outcome === o.v ? "on" : ""} style={{ "--o": o.c } as React.CSSProperties}
                        tabIndex={outcome ? (outcome === o.v ? 0 : -1) : i === 0 ? 0 : -1}
                        ref={(el) => { outcomeRefs.current[i] = el; }}
                        onClick={() => chooseOutcome(o.v)} onKeyDown={onOutcomeKey}>
                        <i aria-hidden="true" />{o.t}
                      </button>
                    ))}
                  </div>
                  <textarea className="pp-line-in cs-notes" value={note} onChange={(e) => setNote(e.target.value)}
                    placeholder="Who you spoke with, how many people they serve, what they need…" aria-label="Call notes" rows={2} />
                  {chosen ? <p className="cs-next-line"><b>Next:</b> {chosen.after}</p> : null}
                  <div className="cs-log-act">
                    <button className="btn pri" disabled={!chosen} onClick={save}>
                      {saved && saved === outcome ? "Open the follow-up" : "Save & open the follow-up"} <Icon name="arrow" size={14} />
                    </button>
                    {saved && saved === outcome ? <span className="cs-saved"><Icon name="check" size={13} strokeWidth={2.6} /> Call logged</span> : null}
                  </div>
                </section>
              </div>
            ) : null}

            {stage === "followup" && script ? (
              <div className="cs-panel">
                <PanelHead kicker={`Step 2 · ${script.delivery === "mail" ? "Letter" : script.delivery === "fax" ? "Fax" : channel === "email" ? "Email" : "Text"} · ${CATEGORY_LABEL[script.category]}`} title={script.title} headingRef={headingRef}
                  sub={saved ? `Because you logged “${AGENCY_CALL_LABEL[saved]}”: ${script.when}` : script.when}
                  pick={{ label: channel === "email" ? "Email, letter or fax" : "Text template", value: script.id, options: channel === "email" ? EMAIL_SCRIPTS : TEXT_SCRIPTS, onChange: chooseScript }} />

                <div className="cs-channels">
                  <div role="group" aria-label="How to send it">
                    <button aria-pressed={channel === "email"} className={channel === "email" ? "on" : ""} onClick={() => chooseChannel("email")}>Email</button>
                    <button aria-pressed={channel === "text"} className={channel === "text" ? "on" : ""} onClick={() => chooseChannel("text")}>Text</button>
                  </div>
                  <span className="cs-goal">Goal · {script.goal}</span>
                </div>

                <article className="cs-message">
                  {merged.subject ? <p className="cs-subject"><span>Subject</span><b>{merged.subject}</b></p> : null}
                  <div className={channel === "email" ? "cs-letter" : "cs-bubble"}>{merged.body}</div>
                </article>

                {script.checklist?.length ? (
                  <section className="cs-note"><h4>{script.checklistTitle ?? "Before you send it"}</h4><ul>{script.checklist.map((x) => <li key={x}>{x}</li>)}</ul></section>
                ) : null}

                <div className="cs-actions">
                  {script.delivery
                    ? <span className="cs-actions-note">{script.delivery === "mail" ? "Write it by hand and mail it. CoBunk doesn’t send letters." : "Print it on one page and fax it. CoBunk doesn’t send faxes."}</span>
                    : sendHref
                    ? <Link className="btn pri" href={sendHref}>Open in Message center</Link>
                    : <span className="btn">{contact ? (channel === "email" ? "Add an email to the caseworker" : "The contact hasn’t agreed to texts") : "Add a caseworker first"}</span>}
                  <button className="btn" onClick={copy}>Copy the words</button>
                  {script.delivery ? null : <span className="cs-actions-note">A person sends every message. The AI can adapt it in the Message center.</span>}
                </div>

                <PanelFoot back={{ label: "Back to the call", onClick: () => go("call") }} next={{ label: "Plan the next touch", onClick: () => show("plan") }} />
              </div>
            ) : null}

            {stage === "plan" ? (
              <div className="cs-panel">
                <PanelHead kicker="Step 3 · The next touch" title="Don’t lose the thread." headingRef={headingRef}
                  sub={<>One follow-up, a meeting, or a cadence that does the remembering. Everything lands on Calendar &amp; tasks, and a person still makes every call.</>} />

                <div className="cs-plan">
                  <section className="cs-plan-card">
                    <h4>Follow up once</h4>
                    <p>Give it a date and CoBunk adds the task.</p>
                    <div className="cs-inline">
                      <label>In <input className="input" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Days until follow-up" /> days</label>
                      <button className="btn sm" onClick={followUp}>+ Follow-up task</button>
                    </div>
                    <button className="btn sm" onClick={meeting}>Book a meeting (3 days)</button>
                  </section>

                  <section className="cs-plan-card">
                    <h4>A cadence for the relationship</h4>
                    <p>Each one runs as a plan. Calls, letters and visits come up on Calendar &amp; tasks on their day; emails wait in Waiting for you, written for this agency. The first one starts by itself when you log a call.</p>
                    <ul className="cs-cads">
                      {REFERRAL_SEQUENCES.map((seq) => (
                        <li key={seq.id}>
                          <div>
                            <b>{seq.title}</b>
                            <span>{seq.when}</span>
                            <ol className="cs-cad-steps">
                              {seq.steps.map((s) => (
                                <li key={`${seq.id}-${s.day}-${s.scriptId}`}>
                                  <span className="cs-when">{s.day === 0 ? "Day 0" : s.day > 0 ? `+${s.day}d` : `${s.day}d`}</span>
                                  <span className={`cs-ch ${s.channel}`}>{SEQUENCE_CHANNEL_LABEL[s.channel]}</span>
                                  <span>{s.title}</span>
                                </li>
                              ))}
                            </ol>
                          </div>
                          {agency && state.workflowRuns.some((r) => r.id === runId(builtInId(referralBuiltInKey(seq.id)), `agency:${agency.id}`) && r.status !== "done" && r.status !== "exited" && r.status !== "failed")
                            ? <Link className="btn sm" href="/automations?s=plans">Running</Link>
                            : <button className="btn sm" onClick={() => startSequence(seq)}>Start</button>}
                        </li>
                      ))}
                    </ul>
                  </section>
                </div>

                <PanelFoot back={{ label: "Back to the follow-up", onClick: () => show("followup") }} next={{ label: "Done · next agency", onClick: finish }} />
              </div>
            ) : null}
          </section>

          <aside className="cs-rail" aria-label="The relationship">
            <section className="cs-card">
              <h3>The relationship</h3>
              <dl className="cs-facts">
                <div><dt>Kind</dt><dd>{KIND[agency.kind].label}{agency.area ? ` · ${agency.area}` : ""}</dd></div>
                <div><dt>Their number</dt><dd>{agency.phone ?? "Not saved"}</dd></div>
                <div><dt>Provider list</dt><dd>{PROVIDER[agency.providerList]}</dd></div>
                <div><dt>Last call</dt><dd>{short(agency.lastCallAt)}</dd></div>
              </dl>
              <Link className="cs-link" href="/partners">Open the agency list <Icon name="arrow" size={12} /></Link>
            </section>

            <section className="cs-card">
              <h3>Your contact</h3>
              {contact ? (
                <>
                  <p className="cs-contact-name">{contact.name}{contact.title ? <span>{contact.title}</span> : null}</p>
                  <ul className="cs-checks">
                    <li className={contact.email ? "ok" : ""}>{contact.email ? `Email · ${contact.email}` : "No email saved"}</li>
                    <li className={contact.textOk ? "ok" : ""}>{contact.textOk ? `Texts · ${contact.phone ?? "consented"}` : "Texts need their consent"}</li>
                  </ul>
                  <Link className="cs-link" href={`/people/${contact.id}`}>Open their record <Icon name="arrow" size={12} /></Link>
                </>
              ) : <p className="cs-muted">No caseworker saved yet. Add one on the agency’s record to send email or text after the call.</p>}
            </section>

            <section className="cs-card cs-card-quiet">
              <h3>What you can offer</h3>
              <p className="cs-beds"><b>{ctx.openBeds}</b> open room{ctx.openBeds === 1 ? "" : "s"}{ctx.property ? ` at ${ctx.property}` : ""}.</p>
              <p className="cs-muted">The scripts fill in the agency, the contact, your city and these rooms for you.</p>
            </section>
          </aside>
        </div>
      )}
      {toast.node}
    </div>
  );
}
