"use client";

// The member app's chore chart (portal.cleaning, from lib/cleaning.ts): your chores this week on
// a wheel, the whole chart, the house lead, the cleaning supply fee and this month's cleaning list.

import Link from "next/link";
import { useMember } from "@/lib/member";
import { fmtDate, money } from "@/components/ui";
import { ChoreWheel } from "./art";
import { MIcon } from "./kit";

/** Home: your chores this week. `full` (Your house): the whole chart, the house lead, the fee and the monthly list. */
export function Chores({ full = false }: { full?: boolean }) {
  const { portal } = useMember();
  const c = portal.cleaning;
  if (!c) return null;
  const week = fmtDate(c.week, { month: "short", day: "numeric" });
  const monthDone = c.monthly ? c.monthly.items.filter((x) => x.done).length : 0;
  return (
    <section className="mp-card pad mp-rise flex flex-col gap-4" aria-label="Chores" id="chores" style={{ ["--i" as string]: 2 }}>
      <div className="flex items-center gap-3">
        <span className="mp-ico g h-10 w-10"><MIcon name="broom" size={18} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[16px]">{full ? "Chore chart" : "Your chores this week"}</h3>
          <p className="text-[12.5px] text-[var(--faint)]">Week of {week}</p>
        </div>
      </div>
      {c.chart.length ? (
        <div className="flex items-center gap-4">
          <ChoreWheel rows={c.chart} size={full ? 132 : 104} />
          <div className="min-w-0 flex-1">
            {c.mine.length ? (
              <>
                <p className="mp-section">Yours</p>
                <ul className="mt-1 flex flex-col gap-1.5">
                  {c.mine.map((t, i) => (
                    <li key={t} className="mp-pop flex items-center gap-2 text-[15px] font-extrabold" style={{ ["--i" as string]: i + 2 }}>
                      <span className="h-3 w-3 flex-none rounded-[4px] bg-[radial-gradient(circle_at_50%_35%,#fff2c4,#ffd45e_55%,#f5b533)] shadow-[0_0_8px_rgba(255,205,80,.8)]" aria-hidden="true" />
                      {t}
                    </li>
                  ))}
                </ul>
              </>
            ) : <p className="text-[14px] font-semibold">No chore for you this week. Enjoy the week off.</p>}
            {!full ? <p className="mt-2 text-[12.5px] text-[var(--faint)]">Each week the tasks move to the next person.</p> : null}
          </div>
        </div>
      ) : <p className="text-[14px] text-[var(--muted)]">No chores on the chart yet.</p>}

      {full && c.chart.length ? (
        <ul className="flex flex-col divide-y divide-[var(--line)] overflow-hidden rounded-[16px] border border-[var(--line)]">
          {c.chart.map((r, i) => (
            <li key={i} className={`mp-slide flex items-center gap-3 px-3 py-2.5 text-[14px] ${r.mine ? "bg-[#fff8dc]" : ""}`} style={{ ["--i" as string]: i }}>
              <span className="min-w-0 flex-1">{r.t}</span>
              <span className={r.mine ? "font-extrabold" : "text-[var(--muted)]"}>{r.mine ? "You" : r.who ?? "No one yet"}</span>
              {r.done ? <span className="chip g"><MIcon name="check" size={12} stroke={3} /> Done</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {full ? <p className="text-[12.5px] text-[var(--faint)]">Each week the tasks move to the next person.</p> : null}
      {full && c.selfChecklist ? <p className="rounded-[14px] bg-[#f3f7f5] px-3 py-2 text-[13.5px]">“{c.selfChecklist}”</p> : null}

      {c.lead ? (
        <div className="flex items-center gap-3 rounded-[16px] bg-[#f3f7f5] px-3 py-2.5 text-[13.5px]">
          <span className="mp-ico y h-8 w-8 !rounded-full"><MIcon name="sparkle" size={15} /></span>
          <span className="min-w-0 flex-1">
            House lead: <b>{c.lead.you ? "you" : c.lead.name}</b>
            {c.lead.you ? <span className="block text-[12.5px] text-[var(--faint)]">You check that the chores get done and the shared spaces stay in order.</span> : null}
          </span>
          {!c.lead.you && c.lead.phone ? <a className="btn sm mp-tap" href={`tel:${c.lead.phone.replace(/[^\d+]/g, "")}`}><MIcon name="phone" size={14} /> {c.lead.phone}</a> : null}
        </div>
      ) : null}

      {full && c.fee ? <p className="text-[13.5px]">Cleaning supply fee: <b>{money(c.fee)} a month</b>, spent on the house&apos;s cleaning supplies.</p> : null}

      {full && c.monthly ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <b className="flex-1 text-[14px]">Monthly cleaning · by {fmtDate(c.monthly.due, { weekday: "short", month: "short", day: "numeric" })}</b>
            <span className="mp-num text-[12.5px] font-bold text-[var(--muted)]">{monthDone} of {c.monthly.items.length}</span>
          </div>
          <span className="h-2 overflow-hidden rounded-full bg-[#e8eeeb]"><span className="mp-fill block h-full rounded-full bg-[linear-gradient(90deg,#119a6c,#4fd1a1)]" style={{ width: `${(monthDone / Math.max(1, c.monthly.items.length)) * 100}%` }} /></span>
          <ul className="flex flex-col gap-1.5">
            {c.monthly.items.map((x, i) => (
              <li key={i} className="flex items-center gap-2.5 text-[13.5px]">
                <span className={`flex h-5 w-5 flex-none items-center justify-center rounded-full ${x.done ? "bg-[var(--acc)] text-white" : "border-2 border-[#cfd9d5]"}`} aria-hidden="true">{x.done ? <MIcon name="check" size={12} stroke={3} /> : null}</span>
                <span className={x.done ? "text-[var(--muted)] line-through" : ""}>{x.t}<span className="sr-only">{x.done ? " (done)" : ""}</span></span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {!full ? <Link className="mp-link self-start" href="/my/house#chores">The whole chart <MIcon name="right" size={15} /></Link> : null}
    </section>
  );
}
