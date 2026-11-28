"use client";

import { useSyncExternalStore } from "react";
import { useStore } from "@/lib/store";
import { outreachToday } from "@/lib/leads";
import { outreachFunnel, outreachStreak, FUNNEL_DAYS } from "@/lib/scoreboard";
import { dueFollowUps, followTarget } from "@/lib/follow-ups";
import { fmtDate } from "@/components/ui";

/** The time to the minute, so the count rolls over at midnight. */
const minuteNow = () => new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
function everyMinute(cb: () => void) {
  const t = setInterval(cb, 60_000);
  return () => clearInterval(t);
}

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "");

/**
 * "20 on 20": owners you've reached out to today, out of 20. Counted from calls, texts, emails
 * and Facebook messages logged on owner leads today (see outreachToday in leads.ts). With the
 * streak, the nudges due, and the last 30 days by city (scoreboard.ts).
 */
export function OutreachTracker({ onOpen }: { onOpen?: (key: string) => void }) {
  const { state } = useStore();
  // The day comes from the clock, so it only shows in the browser (the server has no time zone).
  const now = useSyncExternalStore(everyMinute, minuteNow, () => null);
  if (!now) return null;
  const { count, goal } = outreachToday(state, now);
  const streak = outreachStreak(state, now, goal);
  const funnel = outreachFunnel(state, now);
  const due = dueFollowUps(state, now);
  const width = Math.min(100, Math.round((count / goal) * 100));
  const done = count >= goal;
  const t = funnel.total;

  return (
    <section className="card flex flex-col gap-2 !py-3" aria-label="Owners contacted today">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[15px]">20 on 20</h3>
        <span className="text-[14px]"><b>{count}</b> of {goal} owners contacted today</span>
        <span className={`chip ${done ? "g" : count ? "y" : ""}`}>{done ? "Done for today" : `${goal - count} to go`}</span>
        <span className={`chip ${streak.days ? "g" : ""}`} title={streak.best > streak.days ? `Best: ${streak.best} days` : undefined}>
          {streak.days ? `${streak.days}-day streak${streak.hitToday ? "" : ", keep it going today"}` : "No streak yet"}
        </span>
        <span className="faint ml-auto text-[12.5px]">Message 20 owners in 20 minutes. Expect about 9 in 10 to say no.</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[#eef2f0]" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={count} aria-label="Owners contacted today">
        <div className="h-full rounded-full bg-[var(--acc)] transition-[width]" style={{ width: `${width}%` }} />
      </div>

      {due.length ? (
        <div className="flex flex-col gap-1 pt-1" aria-label="Nudges due">
          <b className="text-[13px]">{due.length} {due.length === 1 ? "nudge" : "nudges"} due</b>
          <ul className="flex flex-col gap-1">
            {due.slice(0, 5).map((x) => {
              const who = followTarget(state, x.followUp!);
              const key = who.lead?.id ?? who.post?.id;
              return (
                <li key={x.id} className="flex flex-wrap items-center gap-x-2 text-[13px]">
                  {key && onOpen ? <button type="button" className="text-left font-semibold underline" onClick={() => onOpen(key)}>{who.name}</button> : <span className="font-semibold">{who.name}</span>}
                  <span className="muted">{who.house?.address ?? who.post?.title ?? ""} · nudge {x.followUp!.n} of 2 · due {fmtDate(x.due!)}</span>
                </li>
              );
            })}
          </ul>
          {due.length > 5 ? <span className="faint text-[12px]">And {due.length - 5} more on Today.</span> : null}
        </div>
      ) : null}

      <details className="pt-1">
        <summary className="cursor-pointer text-[13px] font-semibold">
          Last {FUNNEL_DAYS} days: {t.contacted} contacted · {t.replied} replied · {t.saw} saw the house · {t.signed} signed
        </summary>
        {funnel.rows.length ? (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[300px] text-[13px]">
              <caption className="sr-only">Owners contacted since {fmtDate(funnel.from)}, by city</caption>
              <thead>
                <tr className="text-left text-[12px] text-[#5c6b70]">
                  <th scope="col" className="py-1 pr-2 font-semibold">City</th>
                  <th scope="col" className="py-1 pr-2 text-right font-semibold">Contacted</th>
                  <th scope="col" className="py-1 pr-2 text-right font-semibold">Replied</th>
                  <th scope="col" className="py-1 pr-2 text-right font-semibold">Saw it</th>
                  <th scope="col" className="py-1 text-right font-semibold">Signed</th>
                </tr>
              </thead>
              <tbody>
                {[...funnel.rows, ...(funnel.rows.length > 1 ? [t] : [])].map((r) => (
                  <tr key={r.area} className={`border-t border-[#f0f2f1] ${r === t ? "font-bold" : ""}`}>
                    <th scope="row" className="max-w-[110px] truncate py-1 pr-2 text-left font-semibold">{r === t ? "All cities" : r.area}</th>
                    <td className="py-1 pr-2 text-right">{r.contacted}</td>
                    <td className="py-1 pr-2 text-right">{r.replied}<span className="faint text-[11px]"> {pct(r.replied, r.contacted)}</span></td>
                    <td className="py-1 pr-2 text-right">{r.saw}</td>
                    <td className="py-1 text-right">{r.signed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="faint mt-1 text-[12px]">Owners first contacted since {fmtDate(funnel.from)}. Replied: they answered (a message back, or any answer). Saw it: you toured the house in the deal. Signed: the lease is signed.</p>
          </div>
        ) : <p className="faint mt-1 text-[12.5px]">No owners contacted in the last {FUNNEL_DAYS} days yet.</p>}
      </details>
    </section>
  );
}
