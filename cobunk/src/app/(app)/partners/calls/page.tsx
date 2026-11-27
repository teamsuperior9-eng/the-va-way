"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { AGENCY_CALL_LABEL, logAgencyCall } from "@/lib/ops-fill";
import type { AgencyCall } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { Empty, money, Stat, useToast } from "@/components/ui";

const ORDER: AgencyCall[] = ["call_back", "not_called", "voicemail", "talked"];
type Outcome = Exclude<AgencyCall, "not_called">;
const OUTCOMES: { v: Outcome; t: string; after: string }[] = [
  { v: "partner", t: "They'll refer people", after: "Task: send the one-page sheet and portal invite today" },
  { v: "meeting", t: "Meeting booked", after: "Task: meeting in 3 days, on the calendar" },
  { v: "talked", t: "Talked, send info", after: "Task: send the one-page sheet today" },
  { v: "call_back", t: "Call back", after: "Task: call again tomorrow" },
  { v: "voicemail", t: "Left voicemail", after: "Task: call again in 2 days" },
  { v: "not_now", t: "Not now", after: "Moves out of the queue" },
];

export default function AgencyCalls() {
  const { state, act } = useStore();
  const toast = useToast();
  const queue = state.agencies.filter((a) => ORDER.includes(a.call)).sort((a, b) => ORDER.indexOf(a.call) - ORDER.indexOf(b.call));
  const [id, setId] = useState<string | null>(null);
  const [part, setPart] = useState(0);
  const [q, setQ] = useState(0);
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

  function log() {
    if (!cur || !out) return;
    act((s, now) => logAgencyCall(s, cur.id, out, note, now));
    toast.show(`Logged: ${AGENCY_CALL_LABEL[out]}. ${OUTCOMES.find((o) => o.v === out)!.after}.`);
    setOut(""); setNote(""); setPart(0); setQ(0);
    const next = queue.find((a) => a.id !== cur.id);
    setId(next?.id ?? null);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Calls today" value={calls.length} sub={`${queue.length} in the queue`} />
        <Stat label="Talked to someone" value={talked} sub={calls.length ? `${Math.round((talked / calls.length) * 100)}% of calls` : "No calls yet today"} tone="g" />
        <Stat label="Meetings booked" value={meetings} sub="On the calendar" tone="y" />
      </div>

      {!cur ? <Empty title="The queue is empty">Every agency is a partner, booked or marked not now. <Link className="underline" href="/partners">Add agencies</Link></Empty> : (
        <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
          <section className="card flex flex-col gap-2 !p-4">
            <h3 className="px-1">Call queue</h3>
            <p className="faint px-1 text-[12.5px]">VA teams, rapid rehousing, shelters, re-entry, hospitals, churches and job centers near your houses.</p>
            <ul className="flex flex-col gap-1">
              {queue.map((a) => (
                <li key={a.id}>
                  <button className={`flex w-full items-center gap-3 rounded-[12px] border p-2 text-left ${a.id === cur.id ? "border-[var(--acc)] bg-[#f2fbf7]" : "border-transparent hover:bg-[#f4f8f6]"}`} onClick={() => { setId(a.id); setOut(""); setNote(""); setPart(0); }} aria-current={a.id === cur.id ? "true" : undefined}>
                    <span className="flex h-8 w-8 flex-none items-center justify-center rounded-[10px] bg-[var(--mint)] text-[11px] font-extrabold text-[var(--acc-ink)]">{a.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[13.5px]">{a.name}</b>
                      <span className="faint block truncate text-[12px]">{a.contactRole}</span>
                    </span>
                    <span className={`chip !text-[10.5px] ${a.call === "call_back" ? "y" : ""}`}>{a.call === "not_called" ? "Next" : AGENCY_CALL_LABEL[a.call]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="card flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-[22px]">{cur.name}</h2>
                <div className="muted text-[13.5px]">{cur.contactRole}{cur.area ? ` · ${cur.area}` : ""}</div>
              </div>
              {cur.phone ? <a className="btn pri" href={`tel:${cur.phone.replace(/[^\d+]/g, "")}`}><Icon name="phone" size={16} /> Call {cur.phone}</a> : <span className="chip y">No phone saved</span>}
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Call script">
                {SCRIPT.map(([t], i) => <button key={t} role="tab" aria-selected={part === i} className={`btn sm ${part === i ? "pri" : ""}`} onClick={() => setPart(i)}>{i + 1} · {t}</button>)}
              </div>
              <div className="rounded-[14px] bg-[#f4f8f6] p-4 text-[15px] leading-relaxed" role="tabpanel"><b className="block text-[12px] uppercase tracking-[.08em] text-[#7a888c]">You say</b>{SCRIPT[part][1]}</div>
            </div>

            <div className="flex flex-col gap-2">
              <b className="text-[14px]">If the caseworker asks…</b>
              <div className="flex flex-wrap gap-2">
                {QA.map(([question], i) => <button key={question} className={`btn sm ${q === i ? "gold" : "ghost"}`} aria-pressed={q === i} onClick={() => setQ(i)}>{question}</button>)}
              </div>
              <p className="rounded-[14px] border border-[var(--line)] p-3 text-[14px]">{QA[q][1]}</p>
            </div>

            <div className="flex flex-col gap-3">
              <b className="text-[14px]">How did it go?</b>
              <div className="grid gap-2 sm:grid-cols-3">
                {OUTCOMES.map((o) => <button key={o.v} className={`btn sm ${out === o.v ? "pri" : ""}`} aria-pressed={out === o.v} onClick={() => setOut(o.v)}>{o.t}</button>)}
              </div>
              <textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Who you spoke with, how many people they serve, budgets, what they need…" aria-label="Call notes" />
              {out ? <p className="faint text-[13px]">After this call: {OUTCOMES.find((o) => o.v === out)!.after}.</p> : null}
              <button className="btn pri self-start" disabled={!out} onClick={log}>Log call &amp; next <Icon name="arrow" size={15} strokeWidth={2.2} /></button>
            </div>
          </section>
        </div>
      )}
      {toast.node}
    </div>
  );
}
