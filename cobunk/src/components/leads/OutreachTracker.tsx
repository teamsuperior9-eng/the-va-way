"use client";

import { useSyncExternalStore } from "react";
import { useStore } from "@/lib/store";
import { outreachToday } from "@/lib/leads";

/** The time to the minute, so the count rolls over at midnight. */
const minuteNow = () => new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
function everyMinute(cb: () => void) {
  const t = setInterval(cb, 60_000);
  return () => clearInterval(t);
}

/**
 * "20 on 20": owners you've reached out to today, out of 20. Counted from calls, texts, emails
 * and Facebook messages logged on owner leads today (see outreachToday in leads.ts).
 */
export function OutreachTracker() {
  const { state } = useStore();
  // The day comes from the clock, so it only shows in the browser (the server has no time zone).
  const now = useSyncExternalStore(everyMinute, minuteNow, () => null);
  if (!now) return null;
  const { count, goal } = outreachToday(state, now);
  const pct = Math.min(100, Math.round((count / goal) * 100));
  const done = count >= goal;

  return (
    <section className="card flex flex-col gap-2 !py-3" aria-label="Owners contacted today">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[15px]">20 on 20</h3>
        <span className="text-[14px]"><b>{count}</b> of {goal} owners contacted today</span>
        <span className={`chip ${done ? "g" : count ? "y" : ""}`}>{done ? "Done for today" : `${goal - count} to go`}</span>
        <span className="faint ml-auto text-[12.5px]">Message 20 owners in 20 minutes. Expect about 9 in 10 to say no.</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[#eef2f0]" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={count} aria-label="Owners contacted today">
        <div className="h-full rounded-full bg-[var(--acc)] transition-[width]" style={{ width: `${pct}%` }} />
      </div>
    </section>
  );
}
