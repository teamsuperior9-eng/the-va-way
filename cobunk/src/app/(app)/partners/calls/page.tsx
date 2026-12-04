"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { AGENCY_CALL_LABEL, logAgencyCall } from "@/lib/ops-fill";
import { PHONE_SCRIPTS, fillReferral, scriptById } from "@/lib/referral-scripts";
import { caseworkerFor, referralContext } from "@/lib/referral-context";
import type { AgencyCall } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/ui";
import { AgencyMark, KIND } from "@/components/partners/kit";
import { AgencyPlaybook } from "@/components/partners/AgencyPlaybook";

const ORDER: AgencyCall[] = ["call_back", "not_called", "voicemail", "talked"];
const noSubscribe = () => () => {};
type Outcome = Exclude<AgencyCall, "not_called">;
const OUTCOMES: { v: Outcome; t: string; after: string; c: string }[] = [
  { v: "partner", t: "They'll refer people", after: "Task: send the one-page sheet and portal invite today", c: "#119a6c" },
  { v: "meeting", t: "Meeting booked", after: "Task: meeting in 3 days, on the calendar", c: "#3b6fe0" },
  { v: "talked", t: "Talked, send info", after: "Task: send the one-page sheet today", c: "#0f8fa8" },
  { v: "call_back", t: "Call back", after: "Task: call again tomorrow", c: "#d99a12" },
  { v: "voicemail", t: "Left voicemail", after: "Task: call again in 2 days", c: "#8a5cf0" },
  { v: "not_now", t: "Not now", after: "Moves out of the queue", c: "#8a979b" },
];

/** A progress ring with a number in the middle. */
function Ring({ value, of, color, children }: { value: number; of: number; color: string; children: React.ReactNode }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const frac = of > 0 ? Math.min(value / of, 1) : 0;
  return (
    <span className="pc-ring">
      <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r={r} fill="none" stroke="#e4ebe7" strokeWidth="6" />
        {frac > 0 ? <circle cx="32" cy="32" r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${c * frac} ${c}`} transform="rotate(-90 32 32)" /> : null}
      </svg>
      <b>{children}</b>
    </span>
  );
}

export default function AgencyCalls() {
  const { state, act } = useStore();
  const toast = useToast();
  const [id, setId] = useState<string | null>(null);
  const asked = useSyncExternalStore(noSubscribe, () => new URLSearchParams(window.location.search).get("agency"), () => null);
  const requested = asked ? state.agencies.find((a) => a.id === asked) : undefined;
  const inQueue = state.agencies.filter((a) => ORDER.includes(a.call)).sort((a, b) => ORDER.indexOf(a.call) - ORDER.indexOf(b.call));
  // Opening a specific agency from its record starts a session with it even if it has already moved past the call queue.
  const queue = requested && !inQueue.some((a) => a.id === requested.id) ? [requested, ...inQueue] : inQueue;
  const [out, setOut] = useState<Outcome | "">("");
  const [note, setNote] = useState("");
  const askedScript = useSyncExternalStore(noSubscribe, () => new URLSearchParams(window.location.search).get("script"), () => null);
  const [scriptId, setScriptId] = useState("");
  const cur = queue.find((a) => a.id === (id ?? asked)) ?? queue[0];
  const jumpedToOutcome = useRef(false);
  // The session renders from the browser store, so wait until the outcome form exists before honoring the anchor.
  useEffect(() => {
    if (jumpedToOutcome.current || window.location.hash !== "#call-outcome") return;
    const el = document.getElementById("call-outcome");
    if (!el) return;
    jumpedToOutcome.current = true;
    el.scrollIntoView({ block: "start" });
  }, [cur?.id]);
  const today = dayString(new Date());
  const calls = state.activities.filter((a) => a.kind === "call" && a.agencyId && dayString(new Date(a.at)) === today);
  const talked = calls.filter((a) => /Talked|Meeting|Partner/.test(a.text)).length;
  const meetings = calls.filter((a) => a.text.includes("Meeting booked")).length;
  const pickedScript = scriptById(scriptId || askedScript || "key-person");
  const script = pickedScript?.channel === "phone" ? pickedScript : PHONE_SCRIPTS[0];
  const ctx = referralContext(state, cur, cur ? caseworkerFor(state, cur) : undefined);
  const SCRIPT = (script.steps ?? []).map((x) => [x.label, fillReferral(x.say, ctx)] as const);
  const QA = (script.qa ?? []).map((x) => [x.q, fillReferral(x.a, ctx)] as const);
  const switchScript = (next: string) => {
    setScriptId(next);
    const u = new URLSearchParams(window.location.search);
    u.set("script", next);
    if (cur) u.set("agency", cur.id);
    window.history.replaceState(null, "", `/partners/calls?${u.toString()}`);
  };

  function pick(next: string) { setId(next); setOut(""); setNote(""); }

  function log() {
    if (!cur || !out) return;
    act((s, now) => logAgencyCall(s, cur.id, out, note, now));
    toast.show(`Logged: ${AGENCY_CALL_LABEL[out]}. ${OUTCOMES.find((o) => o.v === out)!.after}.`);
    const next = queue.find((a) => a.id !== cur.id);
    pick(next?.id ?? "");
  }

  return (
    <div className="pp">
      <section className="pc-today" aria-label="Today's calls">
        <div className="pc-meter">
          <Ring value={calls.length} of={calls.length + queue.length} color="#119a6c">{calls.length}</Ring>
          <span><b>Calls today</b><span>{queue.length} in the queue</span></span>
        </div>
        <div className="pc-meter">
          <Ring value={talked} of={calls.length} color="#3b6fe0">{calls.length ? `${Math.round((talked / calls.length) * 100)}%` : "0"}</Ring>
          <span><b>Talked to someone</b><span>{calls.length ? `${talked} of ${calls.length} calls` : "No calls yet today"}</span></span>
        </div>
        <div className="pc-meter">
          <Ring value={meetings} of={Math.max(meetings, 3)} color="#d99a12">{meetings}</Ring>
          <span><b>Meetings booked</b><span>On the calendar</span></span>
        </div>
      </section>

      {!cur ? (
        <div className="pp-empty">
          <svg viewBox="0 0 120 80" width="120" height="80" aria-hidden="true">
            <circle cx="60" cy="40" r="26" fill="#ddf1e8" />
            <path d="M48 41l8 8 16-17" fill="none" stroke="#119a6c" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <b>The queue is empty</b>
          <p>Every agency is a partner, booked or marked not now.</p>
          <Link className="btn sm pri" href="/partners">Add agencies</Link>
        </div>
      ) : (
        <div className="pc-grid">
          <nav className="pc-queue" aria-label="Call queue">
            <h3>Call queue <span>{queue.length}</span></h3>
            <p className="pp-dv-note">VA teams, rapid rehousing, shelters, re-entry, hospitals, churches and job centers near your houses.</p>
            <ol>
              {queue.map((a) => (
                <li key={a.id}>
                  <button className={a.id === cur.id ? "on" : ""} style={{ "--k": KIND[a.kind].color } as React.CSSProperties} onClick={() => pick(a.id)} aria-current={a.id === cur.id ? "true" : undefined}>
                    <i className="pc-q-dot" aria-hidden="true" />
                    <span className="pc-q-main"><b>{a.name}</b><span>{a.contactRole}</span></span>
                    <span className={`pc-q-tag ${a.call === "call_back" ? "y" : ""}`}>{a.call === "not_called" ? "New" : AGENCY_CALL_LABEL[a.call]}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          <section className="pc-sheet" aria-label={`Call with ${cur.name}`} style={{ "--k": KIND[cur.kind].color, "--ks": KIND[cur.kind].soft } as React.CSSProperties}>
            <header className="pc-who">
              <AgencyMark a={cur} size={46} />
              <div>
                <p className="pp-eyebrow dark"><i className="pp-kdot" />{KIND[cur.kind].label}{cur.area ? ` · ${cur.area}` : ""}</p>
                <h2>{cur.name}</h2>
                <p className="pp-dv-sub">{cur.contactRole}</p>
              </div>
              {cur.phone ? <a className="btn pri pc-call" href={`tel:${cur.phone.replace(/[^\d+]/g, "")}`}><Icon name="phone" size={16} /> Call {cur.phone}</a> : <span className="chip y">No phone saved</span>}
            </header>

            <div className="pc-one">
              <div className="pc-read">
                <div className="pc-pick">
                  <label>Full call script
                    <select className="select" value={script.id} onChange={(e) => switchScript(e.target.value)}>
                      {PHONE_SCRIPTS.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                    </select>
                  </label>
                  <span className="pc-full-badge">{SCRIPT.length} steps · all on this screen</span>
                  <a className="pc-pick-link" href="#agency-playbook">Email, text &amp; sequences <Icon name="arrow" size={12} /></a>
                </div>

                <div className="pc-full" aria-label={`${script.title}, full script`}>
                  {SCRIPT.map(([label, say], i) => (
                    <section key={`${label}-${i}`} className="pc-block">
                      <span className="pc-block-n">{String(i + 1).padStart(2, "0")}</span>
                      <div>
                        <h5>{label}</h5>
                        <p>{say}</p>
                      </div>
                    </section>
                  ))}
                  {script.checklist?.length ? (
                    <div className="pc-check">
                      <h4>Before you hang up</h4>
                      <ul>{script.checklist.map((x) => <li key={x}>{x}</li>)}</ul>
                    </div>
                  ) : null}
                </div>
              </div>

              <aside className="pc-rail" aria-label="Answers and call outcome">
                {QA.length ? (
                  <details className="pc-qa">
                    <summary>If the caseworker asks… <span>{QA.length}</span></summary>
                    <dl>
                      {QA.map(([question, answer]) => <div key={question}><dt>{question}</dt><dd>{answer}</dd></div>)}
                    </dl>
                  </details>
                ) : null}

                <div className="pc-out" id="call-outcome">
                  <h4>How did it go?</h4>
                  <div className="pc-outs" role="radiogroup" aria-label="How did it go?">
                    {OUTCOMES.map((o) => (
                      <button key={o.v} role="radio" aria-checked={out === o.v} className={out === o.v ? "on" : ""} style={{ "--o": o.c } as React.CSSProperties} onClick={() => setOut(o.v)}>
                        <i aria-hidden="true" />{o.t}
                      </button>
                    ))}
                  </div>
                  <textarea className="pp-line-in pc-notes" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Who you spoke with, how many people they serve, budgets, what they need…" aria-label="Call notes" rows={2} />
                  {out ? <p className="pp-dv-note">After this call: {OUTCOMES.find((o) => o.v === out)!.after}.</p> : null}
                  <button className="btn pri" disabled={!out} onClick={log}>Log call &amp; next <Icon name="arrow" size={15} strokeWidth={2.2} /></button>
                </div>
              </aside>
            </div>
          </section>
        </div>
      )}
      <AgencyPlaybook agencyId={cur?.id} contactId={cur ? caseworkerFor(state, cur)?.id : undefined} initialScriptId={askedScript ?? ""} />
      {toast.node}
    </div>
  );
}
