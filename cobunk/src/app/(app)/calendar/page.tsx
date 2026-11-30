"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString, toggleTask } from "@/lib/ops";
import { addEvent, removeEvent } from "@/lib/ops-launch";
import { CAL_KIND, calendarItems, monthGrid, type CalItem } from "@/lib/calendar";
import type { CalKind, TaskOwner } from "@/lib/types";
import { fmtDate, TextField } from "@/components/ui";

const KINDS = Object.keys(CAL_KIND) as CalKind[];
const OWNERS: ("Everyone" | TaskOwner)[] = ["Everyone", "Owner", "VA", "House manager", "Bookkeeper"];
const TONE_BG: Record<CalKind, string> = { money: "#F8EECB", tour: "#E4E9FB", move: "#DDF1E8", safe: "#FBE4E1", care: "#EEF0F3" };
const TONE_FG: Record<CalKind, string> = { money: "#6B4E08", tour: "#2B45A8", move: "#0B5D43", safe: "#9B2C1F", care: "#3B4350" };
const FROM_LABEL: Record<CalItem["from"], string> = { task: "Task", event: "Event", launch: "Launch", "move-in": "Member", "move-out": "Member", lease: "Lease", rent: "Rent", bill: "Bill" };

export default function CalendarPage() {
  const { state, act } = useStore();
  const today = dayString(new Date());
  const [ym, setYm] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const [view, setView] = useState<"month" | "list">("month");
  const [day, setDay] = useState(today);
  const [on, setOn] = useState<Record<CalKind, boolean>>({ money: true, tour: true, move: true, safe: true, care: true });
  const [who, setWho] = useState<(typeof OWNERS)[number]>("Everyone");
  const [adding, setAdding] = useState(false);

  const days = monthGrid(ym.y, ym.m);
  const items = calendarItems(state, days[0], days[days.length - 1]).filter((i) => on[i.kind] && (who === "Everyone" || !i.owner || i.owner === who));
  const byDay = new Map<string, CalItem[]>();
  for (const i of items) byDay.set(i.date, [...(byDay.get(i.date) ?? []), i]);
  const monthKey = `${ym.y}-${String(ym.m + 1).padStart(2, "0")}`;
  const title = new Date(ym.y, ym.m, 1, 12).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const shift = (d: number) => setYm(({ y, m }) => ({ y: m + d < 0 ? y - 1 : m + d > 11 ? y + 1 : y, m: (m + d + 12) % 12 }));
  const dayItems = calendarItems(state, day, day).filter((i) => on[i.kind] && (who === "Everyone" || !i.owner || i.owner === who));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1" role="group" aria-label="View">
          <button className={`btn sm ${view === "month" ? "pri" : ""}`} aria-pressed={view === "month"} onClick={() => setView("month")}>Month</button>
          <button className={`btn sm ${view === "list" ? "pri" : ""}`} aria-pressed={view === "list"} onClick={() => setView("list")}>List</button>
        </div>
        <button className="btn sm !px-3" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
        <h2 className="min-w-[150px] text-center text-[18px] sm:min-w-[170px] sm:text-[20px]">{title}</h2>
        <button className="btn sm !px-3" onClick={() => shift(1)} aria-label="Next month">›</button>
        <button className="btn sm" onClick={() => { setYm({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }); setDay(today); }}>Today</button>
        <button className="btn sm pri ml-auto" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>{adding ? "Close" : "+ Add event"}</button>
      </div>

      {adding ? <AddEvent date={day} onDone={() => setAdding(false)} /> : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        {view === "month" ? (
          <section className="card !p-3">
            <div className="grid grid-cols-7 gap-1 text-center text-[11.5px] font-bold uppercase tracking-[.08em] text-[#7a888c]">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="py-1">{d}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {days.map((d) => {
                const list = byDay.get(d) ?? [];
                const inMonth = d.startsWith(monthKey);
                return (
                  <button key={d} onClick={() => setDay(d)} aria-pressed={day === d} aria-label={`${fmtDate(d, { weekday: "long", month: "long", day: "numeric" })}, ${list.length} items`}
                    className={`flex min-h-[58px] flex-col gap-1 rounded-[10px] border p-1 text-left align-top sm:min-h-[104px] sm:rounded-[12px] sm:p-1.5 ${day === d ? "border-[var(--acc)] ring-2 ring-[rgba(79,209,161,.35)]" : "border-[#eef2f0]"} ${inMonth ? "bg-white" : "bg-[#fafbfc]"}`}>
                    <span className={`text-[12px] font-bold ${d === today ? "flex h-6 w-6 items-center justify-center rounded-full bg-[var(--acc)] text-white" : inMonth ? "text-[#111827]" : "text-[#9aa1ac]"}`}>{Number(d.slice(8))}</span>
                    {list.slice(0, 3).map((i) => (
                      <span key={i.id} className={`hidden truncate rounded-[6px] px-1.5 py-0.5 text-[11px] font-semibold sm:block ${i.done ? "line-through opacity-60" : ""}`} style={{ background: TONE_BG[i.kind], color: TONE_FG[i.kind] }}>{i.title}</span>
                    ))}
                    {list.length > 3 ? <span className="faint hidden px-1 text-[11px] font-bold sm:block">+{list.length - 3} more</span> : null}
                    {/* Phones: a dot per item; the day's list shows below when you tap the day. */}
                    {list.length ? <span className="flex flex-wrap gap-[3px] px-0.5 sm:hidden" aria-hidden="true">{list.slice(0, 6).map((i) => <span key={i.id} className="h-1.5 w-1.5 rounded-full" style={{ background: TONE_FG[i.kind] }} />)}</span> : null}
                  </button>
                );
              })}
            </div>
          </section>
        ) : (
          <section className="card flex flex-col gap-1">
            {days.filter((d) => d.startsWith(monthKey) && byDay.get(d)?.length).map((d) => (
              <div key={d} className="border-b border-[#f0f2f1] py-3 last:border-0">
                <button className="text-[13px] font-bold text-[#7a888c]" onClick={() => setDay(d)}>{fmtDate(d, { weekday: "short", month: "short", day: "numeric" })}{d === today ? " · Today" : ""}</button>
                <ItemList items={byDay.get(d)!} />
              </div>
            ))}
            {!items.some((i) => i.date.startsWith(monthKey)) ? <p className="muted text-sm">Nothing this month for these filters.</p> : null}
          </section>
        )}

        <aside className="flex flex-col gap-4">
          <section className="card flex flex-col gap-2">
            <h3>{day === today ? "Today" : fmtDate(day, { weekday: "long" })} · {fmtDate(day, { month: "short", day: "numeric" })}</h3>
            {dayItems.length ? <ItemList items={dayItems} onToggle={(id) => act((s) => toggleTask(s, id))} onRemove={(id) => act((s) => removeEvent(s, id))} /> : <p className="muted text-sm">Nothing on this day.</p>}
          </section>
          <section className="card flex flex-col gap-2">
            <h3>Show</h3>
            {KINDS.map((k) => (
              <label key={k} className="check text-[13.5px]">
                <input type="checkbox" checked={on[k]} onChange={(e) => setOn({ ...on, [k]: e.target.checked })} />
                <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-[4px]" style={{ background: TONE_BG[k], outline: `1px solid ${TONE_FG[k]}33` }} aria-hidden="true" />{CAL_KIND[k].label}</span>
              </label>
            ))}
            <label className="field mt-2">
              Tasks for
              <select className="select" value={who} onChange={(e) => setWho(e.target.value as (typeof OWNERS)[number])}>{OWNERS.map((o) => <option key={o}>{o}</option>)}</select>
            </label>
          </section>
          <section className="card flex flex-col gap-2 text-[13.5px]">
            <h3>Where these come from</h3>
            <p className="muted">Tasks from every guided step, launch open days, approved move-ins, every member&apos;s rent due dates and the bills you pay show up here on their own. Add anything else as an event.</p>
            <p className="faint text-[12.5px]">Two-way Google Calendar sync and a tour booking link arrive with cloud accounts.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function ItemList({ items, onToggle, onRemove }: { items: CalItem[]; onToggle?: (id: string) => void; onRemove?: (id: string) => void }) {
  return (
    <ul className="mt-1 flex flex-col gap-2">
      {items.map((i) => (
        <li key={i.id} className="flex items-start gap-2 text-[13.5px]">
          {i.from === "task" && onToggle ? (
            <input type="checkbox" className="mt-1 h-4 w-4 flex-none accent-[var(--acc)]" checked={!!i.done} onChange={() => onToggle(i.id)} aria-label={`Done: ${i.title}`} />
          ) : (
            <span className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full" style={{ background: TONE_FG[i.kind] }} aria-hidden="true" />
          )}
          <span className="min-w-0 flex-1">
            {i.time ? <b className="mr-1">{i.time}</b> : null}
            {i.href ? <Link className={`underline decoration-[#cfe0d8] underline-offset-4 ${i.done ? "faint line-through" : ""}`} href={i.href}>{i.title}</Link> : <span className={i.done ? "faint line-through" : ""}>{i.title}</span>}
            <span className="faint block text-[12px]">{FROM_LABEL[i.from]}{i.owner ? ` · ${i.owner}` : ""}</span>
          </span>
          {i.from === "event" && onRemove ? <button className="btn sm ghost !min-h-[26px] !px-2 text-[12px]" onClick={() => onRemove(i.id)} aria-label={`Remove ${i.title}`}>Remove</button> : null}
        </li>
      ))}
    </ul>
  );
}

function AddEvent({ date, onDone }: { date: string; onDone: () => void }) {
  const { state, act } = useStore();
  const [v, setV] = useState({ date, time: "", title: "", kind: "tour" as CalKind, houseId: "" });
  return (
    <section className="card grid gap-4 md:grid-cols-5">
      <TextField label="What" value={v.title} onChange={(x) => setV({ ...v, title: x })} placeholder="House meeting" required />
      <TextField label="Date" type="date" value={v.date} onChange={(x) => setV({ ...v, date: x })} />
      <TextField label="Time (optional)" type="time" value={v.time} onChange={(x) => setV({ ...v, time: x })} />
      <label className="field">Kind<select className="select" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as CalKind })}>{KINDS.map((k) => <option key={k} value={k}>{CAL_KIND[k].label}</option>)}</select></label>
      <label className="field">House<select className="select" value={v.houseId} onChange={(e) => setV({ ...v, houseId: e.target.value })}><option value="">All houses</option>{state.houses.filter((h) => h.status !== "lead").map((h) => <option key={h.id} value={h.id}>{h.address}</option>)}</select></label>
      <button className="btn pri self-end md:col-span-5 md:justify-self-start" disabled={!v.title.trim() || !v.date} onClick={() => { act((s) => addEvent(s, { date: v.date, time: v.time || undefined, title: v.title.trim(), kind: v.kind, houseId: v.houseId || undefined })); onDone(); }}>Save event</button>
    </section>
  );
}
