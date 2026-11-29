"use client";

// Cleaning at one house (Chapter 6.3): the chore chart with rotating weekly tasks, the house lead,
// the monthly cleaning supply fee and the monthly cleaning list with its history (lib/cleaning.ts).
// Messages to members come from the message library: Send this week's chores opens the house
// message with the "This week's chores" template, so the hand-send guard applies.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { addDays, dayString } from "@/lib/ops";
import {
  FEE_RANGE, SELF_CHECKLIST, addChore, addMonthlyItem, choreChart, houseLead, markFeePaid, membersOf, monthlyDue, monthlyHistory, monthlyState,
  removeChore, removeMonthlyItem, renameChore, renameMonthlyItem, startCleaning, tickChore, tickMonthly, updateCleaning,
} from "@/lib/cleaning";
import type { House } from "@/lib/types";
import { HouseMessage } from "@/components/HouseMessage";
import { fmtDate, money, NumberField, useToast } from "@/components/ui";

const monthName = (ym: string) => new Date(`${ym}-15T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });

export function HouseCleaning({ h }: { h: House }) {
  const { state, act } = useStore();
  const toast = useToast();
  const today = dayString(new Date());
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState(false);
  const [writing, setWriting] = useState(false);
  const [newChore, setNewChore] = useState("");
  const [newItem, setNewItem] = useState("");
  const [by, setBy] = useState("");
  const c = h.cleaning;
  const members = membersOf(state, h);

  if (!c) {
    return (
      <section className="card flex flex-col gap-2" aria-label="Cleaning">
        <h3>Cleaning</h3>
        <p className="muted text-[14px]">A chore chart with rotating weekly tasks, a small monthly supply fee, one member as house lead, and the whole house stripped once a month (Chapter 6.3). Set it up before the first member moves in.</p>
        <div><button className="btn pri" onClick={() => act((s, now) => startCleaning(s, h.id, now))}>Set up cleaning</button></div>
        <p className="faint text-[12.5px]">It starts with the weekly tasks and the monthly list from the book. Change them to fit this house.</p>
      </section>
    );
  }

  const day = addDays(today, offset * 7);
  const chart = choreChart(state, h, day);
  const lead = houseLead(state, h);
  const manager = state.people.find((p) => p.id === h.managerId);
  const ym = today.slice(0, 7);
  const mstate = monthlyState(h, ym, today);
  const mdone = c.months?.[ym]?.done ?? {};
  const history = monthlyHistory(h, today);
  const whoOptions = [
    ...(lead ? [`${lead.name} (house lead)`] : []),
    `${manager?.name ?? "House manager"}${manager ? " (house manager)" : ""}`,
  ];
  const who = by && whoOptions.includes(by) ? by : whoOptions[0];
  const paid = c.feePaid?.[ym] ?? {};

  return (
    <section className="card flex flex-col gap-5" aria-label="Cleaning">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto">Cleaning</h3>
        {members.length && c.chores.length ? <button className="btn" onClick={() => setWriting((v) => !v)} aria-expanded={writing}>Send this week&apos;s chores</button> : null}
        <button className="btn" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>{editing ? "Done" : "Edit lists"}</button>
      </div>

      {writing ? <HouseMessage h={h} start="chores-week" onDone={(m) => { setWriting(false); if (m) toast.show(m); }} /> : null}

      {/* ---------- chore chart ---------- */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <b className="mr-auto text-[15px]">Chore chart · week of {fmtDate(chart.week, { weekday: "short", month: "short", day: "numeric" })}{offset === 0 ? " (this week)" : ""}</b>
          <button className="btn sm ghost" onClick={() => setOffset(offset - 1)} aria-label="Week before">←</button>
          {offset ? <button className="btn sm ghost" onClick={() => setOffset(0)}>This week</button> : null}
          <button className="btn sm ghost" onClick={() => setOffset(offset + 1)} aria-label="Next week">→</button>
        </div>
        {!members.length ? <p className="faint text-sm">The chart fills in once members are in their beds.</p> : null}
        {c.chores.length ? (
          <ul className="flex flex-col divide-y divide-[var(--line)] rounded-[14px] border border-[var(--line)] bg-white">
            {chart.rows.map((r) => (
              <li key={r.chore.id} className="flex items-center gap-3 px-3 py-2 text-[14px]">
                {editing ? (
                  <>
                    <input className="input flex-1" value={r.chore.t} aria-label="Chore" onChange={(e) => act((s) => renameChore(s, h.id, r.chore.id, e.target.value))} />
                    <button className="btn sm ghost" onClick={() => act((s) => removeChore(s, h.id, r.chore.id))}>Remove</button>
                  </>
                ) : (
                  <>
                    <span className="min-w-0 flex-1"><b>{r.chore.t}</b></span>
                    <span className="w-[38%] truncate">{r.person ? r.person.name : <span className="faint">No one yet</span>}</span>
                    <label className="check text-[12.5px]" title="Checked by the house lead">
                      <input type="checkbox" aria-label={`Done: ${r.chore.t}`} checked={!!r.done} disabled={!r.person} onChange={() => act((s, now) => tickChore(s, h.id, chart.week, r.chore.id, now))} />
                      <span>Done</span>
                    </label>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="faint text-sm">No chores on the chart yet. Add the weekly tasks for this house.</p>}
        {editing ? (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); act((s) => addChore(s, h.id, newChore)); setNewChore(""); }}>
            <input className="input" value={newChore} onChange={(e) => setNewChore(e.target.value)} placeholder="Add a weekly task" aria-label="New chore" />
            <button className="btn" disabled={!newChore.trim()}>Add</button>
          </form>
        ) : null}
        <p className="faint text-[12.5px]">Each week every task moves to the next member, so everyone takes a turn.{members.length > c.chores.length && c.chores.length ? " With more members than tasks, some have the week off." : ""} The house lead checks them off.</p>
        {SELF_CHECKLIST ? <p className="text-[13px]">Weekly self-checklist for the common area: <b>“{SELF_CHECKLIST}”</b></p> : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* ---------- house lead ---------- */}
        <div className="flex flex-col gap-2">
          <b className="text-[15px]">House lead</b>
          <label className="field">One member who makes sure the shared spaces stay in order
            <select className="select" value={lead?.id ?? ""} onChange={(e) => act((s) => updateCleaning(s, h.id, { leadId: e.target.value || undefined }))}>
              <option value="">No one yet</option>
              {members.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          {lead ? (
            <p className="text-[13.5px]">
              <Link className="font-semibold underline" href={`/people/${lead.id}`}>{lead.name}</Link>
              {lead.phone ? ` · ${lead.phone}` : ""}{lead.email ? ` · ${lead.email}` : ""}
              <span className="faint block text-[12.5px]">Members see the house lead in the member app.{!lead.phone && !lead.email ? " Add a phone number to their record so members can reach them." : ""}</span>
            </p>
          ) : null}
          <NumberField label="Their small discount" prefix="$" suffix="a month" step={5} value={c.leadDiscount ?? 0} onChange={(n) => act((s) => updateCleaning(s, h.id, { leadDiscount: n || undefined }))} hint="Lower their rent plan in Money › Rent plans by this much." />
          {lead ? (
            <div className="flex flex-wrap gap-2">
              <Link className="btn sm" href={`/inbox?p=${lead.id}`}>Write to {lead.name.split(" ")[0]}</Link>
              <Link className="btn sm ghost" href="/inbox/templates">House lead templates</Link>
            </div>
          ) : null}
        </div>

        {/* ---------- supply fee ---------- */}
        <div className="flex flex-col gap-2">
          <b className="text-[15px]">Cleaning supply fee</b>
          <NumberField label="Each member, every month" prefix="$" step={1} value={c.fee ?? 0} onChange={(n) => act((s) => updateCleaning(s, h.id, { fee: n || undefined }))} hint={`The book: ${FEE_RANGE}. 0 means no fee. Spend it on the house's cleaning supplies.`} />
          {c.fee ? (
            <>
              <p className="text-[13.5px]">{monthName(ym)}: {money(c.fee * members.filter((p) => paid[p.id]).length)} paid of {money(c.fee * members.length)}</p>
              <ul className="flex flex-col gap-1">
                {members.map((p) => (
                  <li key={p.id}>
                    <label className="check text-[13px]">
                      <input type="checkbox" checked={!!paid[p.id]} onChange={(e) => act((s) => markFeePaid(s, h.id, ym, p.id, e.target.checked ? today : undefined))} />
                      <span>{p.name}<span className="faint"> · {paid[p.id] ? `paid ${fmtDate(paid[p.id])}` : "not paid yet"}</span></span>
                    </label>
                  </li>
                ))}
              </ul>
              <Link className="text-[13px] font-bold text-[var(--acc-ink)]" href="/money#cleaning-fees">All houses in Money →</Link>
            </>
          ) : null}
        </div>
      </div>

      {/* ---------- monthly list ---------- */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <b className="mr-auto text-[15px]">Monthly cleaning · {monthName(ym)}</b>
          <span className={`chip ${mstate === "done" ? "g" : mstate === "overdue" ? "r" : mstate === "due" ? "y" : ""}`}>
            {mstate === "done" ? "Done" : mstate === "overdue" ? `Was due ${fmtDate(monthlyDue(h, ym))}` : `Due by ${fmtDate(monthlyDue(h, ym))}`}
          </span>
        </div>
        <ul className="flex flex-col gap-1.5">
          {c.monthly.map((x) => (
            <li key={x.id} className="flex items-start gap-2 text-[14px]">
              {editing ? (
                <>
                  <input className="input flex-1" value={x.t} aria-label="Monthly task" onChange={(e) => act((s) => renameMonthlyItem(s, h.id, x.id, e.target.value))} />
                  <button className="btn sm ghost" onClick={() => act((s) => removeMonthlyItem(s, h.id, x.id))}>Remove</button>
                </>
              ) : (
                <label className="check">
                  <input type="checkbox" checked={!!mdone[x.id]} onChange={() => act((s, now) => tickMonthly(s, h.id, ym, x.id, who, now))} />
                  <span>{x.t}{mdone[x.id] ? <span className="faint block text-[12px]">{mdone[x.id].by} · {fmtDate(mdone[x.id].at.slice(0, 10))}</span> : null}</span>
                </label>
              )}
            </li>
          ))}
        </ul>
        {editing ? (
          <>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); act((s) => addMonthlyItem(s, h.id, newItem)); setNewItem(""); }}>
              <input className="input" value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Add a monthly task" aria-label="New monthly task" />
              <button className="btn" disabled={!newItem.trim()}>Add</button>
            </form>
            <label className="field max-w-[260px]">Due by
              <select className="select" value={c.monthlyBy ?? 0} onChange={(e) => act((s) => updateCleaning(s, h.id, { monthlyBy: Number(e.target.value) || undefined }))}>
                <option value={0}>The last day of the month</option>
                {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>The {d}{d === 1 || d === 21 ? "st" : d === 2 || d === 22 ? "nd" : d === 3 || d === 23 ? "rd" : "th"}</option>)}
              </select>
            </label>
          </>
        ) : (
          <label className="field max-w-[320px]">Ticked by
            <select className="select" value={who} onChange={(e) => setBy(e.target.value)}>
              {whoOptions.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </label>
        )}
        <p className="faint text-[12.5px]">Three days before it&apos;s due it shows on Today. When every item is ticked, &quot;Whole house stripped this month&quot; is done too.</p>
        {history.length ? (
          <div className="flex flex-col gap-1">
            <span className="text-[13px] font-bold">Past months</span>
            <ul className="flex flex-wrap gap-2">
              {history.map((m) => (
                <li key={m.ym} className={`chip ${m.finished ? "g" : m.done ? "y" : "r"}`} title={m.finished ? `Finished ${fmtDate(m.finished.slice(0, 10))}` : `${m.done} of ${m.total} done`}>
                  {monthName(m.ym).replace(/ \d{4}$/, "")}: {m.finished ? `done ${fmtDate(m.finished.slice(0, 10))}` : `${m.done} of ${m.total}`}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      {toast.node}
    </section>
  );
}
