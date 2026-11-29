"use client";

// The member app: this week's chores on the house's chore chart, the house lead, the cleaning
// supply fee and this month's cleaning list (portal.cleaning, from lib/cleaning.ts).

import Link from "next/link";
import { useMember } from "@/lib/member";
import { fmtDate, money } from "@/components/ui";

/** Home: your chores this week. `full` (Your house): the whole chart, the house lead, the fee and the monthly list. */
export function MemberChores({ full = false }: { full?: boolean }) {
  const { portal } = useMember();
  const c = portal.cleaning;
  if (!c) return null;
  const week = fmtDate(c.week, { month: "short", day: "numeric" });
  return (
    <section className="card flex flex-col gap-2" aria-label="Chores">
      <div className="flex items-center gap-3">
        <h3 className="flex-1 text-[16px]">{full ? "Chore chart" : "Your chores this week"}</h3>
        <span className="faint text-[12.5px]">Week of {week}</span>
      </div>
      {c.chart.length ? (
        c.mine.length ? (
          <ul className="flex flex-col gap-1">
            {c.mine.map((t) => <li key={t} className="text-[15px] font-bold">{t}</li>)}
          </ul>
        ) : <p className="text-[14px]">No chore for you this week.</p>
      ) : <p className="muted text-[14px]">No chores on the chart yet.</p>}
      {full && c.chart.length ? (
        <ul className="mt-1 flex flex-col divide-y divide-[var(--line)] rounded-[14px] border border-[var(--line)]">
          {c.chart.map((r, i) => (
            <li key={i} className={`flex items-center gap-3 px-3 py-2 text-[14px] ${r.mine ? "bg-[var(--mint)]" : ""}`}>
              <span className="min-w-0 flex-1">{r.t}</span>
              <span className={r.mine ? "font-bold" : "muted"}>{r.mine ? "You" : r.who ?? "No one yet"}</span>
              {r.done ? <span className="chip g">Done</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {full ? <p className="faint text-[12.5px]">Each week the tasks move to the next person.</p> : null}
      {full && c.selfChecklist ? <p className="text-[13.5px]">“{c.selfChecklist}”</p> : null}
      {c.lead ? (
        <p className="text-[13.5px]">
          House lead: <b>{c.lead.you ? "you" : c.lead.name}</b>
          {!c.lead.you && c.lead.phone ? <> · <a className="underline" href={`tel:${c.lead.phone.replace(/[^\d+]/g, "")}`}>{c.lead.phone}</a></> : null}
          {c.lead.you ? <span className="faint block text-[12.5px]">You check that the chores get done and the shared spaces stay in order.</span> : null}
        </p>
      ) : null}
      {full && c.fee ? <p className="text-[13.5px]">Cleaning supply fee: <b>{money(c.fee)} a month</b>, spent on the house&apos;s cleaning supplies.</p> : null}
      {full && c.monthly ? (
        <div className="flex flex-col gap-1">
          <b className="text-[14px]">Monthly cleaning · by {fmtDate(c.monthly.due, { weekday: "short", month: "short", day: "numeric" })}</b>
          <ul className="flex flex-col gap-1">
            {c.monthly.items.map((x, i) => (
              <li key={i} className="flex gap-2 text-[13.5px]">
                <span aria-hidden="true">{x.done ? "✓" : "○"}</span>
                <span className={x.done ? "muted line-through" : ""}>{x.t}<span className="sr-only">{x.done ? " (done)" : ""}</span></span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {!full ? <Link className="text-[13px] font-bold text-[var(--acc-ink)]" href="/my/house">The whole chart →</Link> : null}
    </section>
  );
}
