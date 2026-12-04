"use client";

// Today: every house and person with a skipped or overdue step, what's next, and a link to where
// it's done (lib/step-tracker.ts).

import Link from "next/link";
import { useStore } from "@/lib/store";
import { trackerRows, type TrackRow } from "@/lib/step-tracker";
import { fmtDate } from "@/components/ui";

const SHOW = 3;

/** One line per skipped step (with why) and per overdue item. */
function lines(r: TrackRow) {
  return [
    ...r.skipped.map((k) => (
      <li key={`s-${k.step}`}>
        <span className="font-bold text-[#9b1c1c]">Skipped</span> {k.step}
        <span className="muted"> · Why: {k.reason}</span>
        {k.missing.length ? <span className="faint block">Still not done: {k.missing.join("; ")}</span> : null}
      </li>
    )),
    ...r.overdue.map((o) => (
      <li key={`o-${o.text}-${o.due}`}><span className="font-bold text-[#8a5a00]">Overdue</span> {o.text} <span className="faint">· due {fmtDate(o.due)}</span></li>
    )),
  ];
}

export function StepTracker({ today }: { today: string }) {
  const { state } = useStore();
  const rows = trackerRows(state, today);
  return (
    <section className="card flex flex-col gap-3" aria-labelledby="tracker-h">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 id="tracker-h">Skipped or overdue steps</h3>
        <span className="faint text-[13px]">Deals, launches, placements and this month at each house</span>
      </div>
      {rows.length ? (
        <ul className="flex flex-col">
          {rows.map((r) => (
            <li key={r.key} className="border-b border-[#f0f2f1] last:border-0">
              <Link href={r.href} className="flex flex-wrap items-start gap-3 py-3 no-underline hover:bg-[#f7faf8]">
                <span className="chip flex-none">{r.kind}</span>
                <div className="min-w-0 flex-1">
                  <b className="block truncate">{r.title}</b>
                  <span className="faint block text-[12.5px]">{r.sub}</span>
                  <ul className="mt-1 flex flex-col gap-0.5 text-[13px]">
                    {lines(r).slice(0, SHOW)}
                    {lines(r).length > SHOW ? <li className="faint">and {lines(r).length - SHOW} more</li> : null}
                  </ul>
                </div>
                <span className="flex-none text-right text-[13px] font-bold text-[var(--acc-ink)]">Next: {r.next} →</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="faint text-sm">Nothing skipped and nothing overdue.</p>
      )}
    </section>
  );
}
