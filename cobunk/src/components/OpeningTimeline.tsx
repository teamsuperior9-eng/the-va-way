"use client";

// One house's opening timeline (lib/opening-timeline.ts): lease start, deposits due, the first
// landlord rent, arrival day and the grand opening. Change a planned date here and the calendar
// follows; dates that come from another record (the lease, a move-in) are changed there.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { behind, openingTimeline, setPlannedDate, setTimelineCheck } from "@/lib/opening-timeline";
import type { House } from "@/lib/types";
import { fmtDate } from "@/components/ui";

export function OpeningTimeline({ house, open: startOpen }: { house: House; open?: boolean }) {
  const { state, act } = useStore();
  const today = dayString(new Date());
  const t = openingTimeline(state, house, today);
  const launching = t?.launch?.status === "active";
  const [open, setOpen] = useState(startOpen ?? launching);
  if (!t) return null;
  const late = behind(t, today);
  const launchId = t.launch?.id;
  const next = t.items.find((m) => !m.done && m.date && m.date >= today);

  return (
    <section id="opening" className="card flex flex-col gap-3 scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3>Opening timeline</h3>
        <span className="faint text-[13px]">
          {late.length ? <span className="font-semibold text-[var(--bad,#b42318)]">{late.length} behind · </span> : null}
          {next ? `Next: ${fmtDate(next.date)}` : t.items.every((m) => m.done) ? "All done" : "Set the dates below"} · Chapter 5.1
        </span>
        <button className="btn sm ghost" onClick={() => setOpen((v) => !v)} aria-expanded={open}>{open ? "Hide" : "Show"}</button>
      </div>
      {open ? (
        <>
          {!t.start ? <p className="chip y self-start">No lease start date yet. Add it on the deal, and every date here follows from it.</p> : null}
          <ol className="flex flex-col gap-2">
            {t.items.map((m) => {
              const isLate = !m.done && !!m.date && m.date < today;
              return (
                <li key={m.key} className={`grid items-start gap-3 rounded-[14px] border p-3 sm:grid-cols-[120px_minmax(0,1fr)_auto] ${m.done ? "border-[#bfe5d3] bg-[#f1faf5]" : isLate ? "border-[#f3c2bb] bg-[#fff4f2]" : "border-[var(--line)] bg-white"}`}>
                  <span className="text-[13.5px] font-semibold">{m.date ? `${m.by ? "By " : ""}${fmtDate(m.date, { weekday: "short", month: "short", day: "numeric" })}` : "No date yet"}</span>
                  <span className="min-w-0 text-[13.5px]">
                    {m.check && launchId ? (
                      <label className="check">
                        <input type="checkbox" checked={m.done} onChange={(e) => act((s, now) => setTimelineCheck(s, launchId, m.check!, e.target.checked, now))} />
                        <span>{m.label}</span>
                      </label>
                    ) : (
                      <span>{m.done ? "✓ " : ""}{m.label}</span>
                    )}
                    <span className="faint block text-[12.5px]">
                      {m.detail ? `${m.detail} · ` : ""}Chapter {m.ch}{isLate ? " · behind" : ""}
                      {m.href ? <> · <Link className="underline" href={m.href}>Open</Link></> : null}
                    </span>
                  </span>
                  {m.field && launchId ? (
                    <input
                      className="input !min-h-[34px] text-[13px]"
                      type="date"
                      aria-label={`Date: ${m.label}`}
                      value={m.date ?? ""}
                      onChange={(e) => act((s, now) => setPlannedDate(s, launchId, m.field!, e.target.value, now))}
                    />
                  ) : <span />}
                </li>
              );
            })}
          </ol>
          <p className="faint text-[12.5px]">Every date is on the <Link className="underline" href="/calendar">calendar</Link>. Clear a date to go back to the book&apos;s plan: deposits on lease start, members 5 days later.</p>
        </>
      ) : null}
    </section>
  );
}
