"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { AGENCY_CALL_LABEL, logAgencyCall } from "@/lib/ops-fill";
import type { AgencyCall } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { money, useToast } from "@/components/ui";
import { AgencyMark, KIND } from "@/components/partners/kit";

const ORDER: AgencyCall[] = ["call_back", "not_called", "voicemail", "talked"];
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
  const queue = state.agencies.filter((a) => ORDER.includes(a.call)).sort((a, b) => ORDER.indexOf(a.call) - ORDER.indexOf(b.call));
  const [id, setId] = useState<string | null>(null);
  const [part, setPart] = useState(0);
  const [q, setQ] = useState<number | null>(null);
  const [out, setOut] = useState<Outcome | "">("");
  const [note, setNote] = useState("");
  const cur = queue.find((a) => a.id === id) ?? queue[0];
  const today = dayString(new Date());
  const calls = state.activities.filter((a) => a.kind === "call" && a.agencyId && dayString(new Date(a.at)) === today);
  const talked = calls.filter((a) => /Talked|Meeting|Partner/.test(a.text)).length;
  const meetings = calls.filter((a) => a.text.includes("Meeting booked")).length;
  const beds = state.houses.flatMap((h) => h.rooms.flatMap((r) => r.beds));
  const prices = beds.map((b) => b.price).filter(Boolean);
  const lo = prices.length ? Math.min(...prices) : 0;
  const hi = prices.length ? Math.max(...prices) : 0;

  const SCRIPT = [
    ["Opener", `Hi, this is ${state.org.ownerName} with ${state.org.name}. I run furnished shared homes here in ${state.org.city}. Do you have two minutes? I'd like to see if we could be a housing option for the people you serve.`],
    ["What we offer", "We rent furnished private and shared rooms in clean, managed homes. Utilities and Wi-Fi are included, move-in can be quick, and every house has clear rules and a house manager."],
    ["Their need", "What kind of housing are your clients looking for right now? What budgets or benefits do they usually have, and how fast do they need to move?"],
    ["Next step", "Could I email you a one-page sheet and invite you to our caseworker portal? You'll see open beds and can refer someone in two minutes."],
  ];
  const QA = [
    ["What does it cost?", `Rooms are ${money(lo)} to ${money(hi)} a month with utilities and Wi-Fi. VA benefits, SSI, vouchers and program payments count the same as a paycheck.`],
    ["How fast can someone move in?", "Once their documents are in and screening is done, often within a week."],
    ["What are the house rules?", "The same written rules for everyone: quiet hours, guests, chores, and no drugs, threats or weapons. A house manager checks in every week."],
    ["Do you take people with a record?", "We review backgrounds case by case, and the person can explain. The rules are written down and the same for everyone."],
  ];

  function pick(next: string) { setId(next); setOut(""); setNote(""); setPart(0); setQ(null); }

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
              <AgencyMark a={cur} size={60} />
              <div>
                <p className="pp-eyebrow dark"><i className="pp-kdot" />{KIND[cur.kind].label}{cur.area ? ` · ${cur.area}` : ""}</p>
                <h2>{cur.name}</h2>
                <p className="pp-dv-sub">{cur.contactRole}</p>
              </div>
              {cur.phone ? <a className="btn pri pc-call" href={`tel:${cur.phone.replace(/[^\d+]/g, "")}`}><Icon name="phone" size={16} /> Call {cur.phone}</a> : <span className="chip y">No phone saved</span>}
            </header>

            <div className="pc-script">
              <div className="pc-steps" role="tablist" aria-label="Call script">
                {SCRIPT.map(([t], i) => (
                  <button key={t} role="tab" aria-selected={part === i} className={i < part ? "done" : i === part ? "on" : ""} onClick={() => setPart(i)}>
                    <span>{i + 1}</span>{t}
                  </button>
                ))}
              </div>
              <blockquote role="tabpanel" className="pc-say">
                <span className="pc-say-l">You say</span>
                {SCRIPT[part][1]}
              </blockquote>
              {part < SCRIPT.length - 1 ? <button className="btn sm ghost pc-next" onClick={() => setPart(part + 1)}>Next: {SCRIPT[part + 1][0]} <Icon name="arrow" size={14} strokeWidth={2.2} /></button> : null}
            </div>

            <div className="pc-qa">
              <h4>If the caseworker asks…</h4>
              <div className="pc-asks">
                {QA.map(([question], i) => <button key={question} className={q === i ? "on" : ""} aria-pressed={q === i} onClick={() => setQ(q === i ? null : i)}>{question}</button>)}
              </div>
              {q !== null ? <p className="pp-bubble pc-answer">{QA[q][1]}</p> : null}
            </div>

            <div className="pc-out">
              <h4>How did it go?</h4>
              <div className="pc-outs" role="radiogroup" aria-label="How did it go?">
                {OUTCOMES.map((o) => (
                  <button key={o.v} role="radio" aria-checked={out === o.v} className={out === o.v ? "on" : ""} style={{ "--o": o.c } as React.CSSProperties} onClick={() => setOut(o.v)}>
                    <i aria-hidden="true" />{o.t}
                  </button>
                ))}
              </div>
              <textarea className="pp-line-in pc-notes" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Who you spoke with, how many people they serve, budgets, what they need…" aria-label="Call notes" rows={3} />
              {out ? <p className="pp-dv-note">After this call: {OUTCOMES.find((o) => o.v === out)!.after}.</p> : null}
              <button className="btn pri" disabled={!out} onClick={log}>Log call &amp; next <Icon name="arrow" size={15} strokeWidth={2.2} /></button>
            </div>
          </section>
        </div>
      )}
      {toast.node}
    </div>
  );
}
