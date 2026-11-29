"use client";

// Run homes: this month's rhythm for one house (lib/book-checks.ts RHYTHM). Tick what's done;
// skipping an item asks why, and anything left past its date shows on Today.

import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { RHYTHM, rhythmDue, rhythmState, runsRhythm, ymOf } from "@/lib/book-checks";
import { markRhythm, skipRhythm } from "@/lib/step-tracker";
import type { House } from "@/lib/types";
import { fmtDate } from "@/components/ui";
import { useSkipAsk } from "./SkipDialog";

export function MonthRhythm({ house }: { house: House }) {
  const { act } = useStore();
  const skip = useSkipAsk();
  if (!runsRhythm(house)) return null;
  const today = dayString(new Date());
  const ym = ymOf(today);
  const month = new Date(`${ym}-15T12:00:00`).toLocaleDateString("en-US", { month: "long" });

  return (
    <section id="this-month" className="card flex flex-col gap-3 scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3>This month at the house · {month}</h3>
        <span className="faint text-[13px]">Every month, at every running house</span>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {RHYTHM.map((item) => {
          const st = rhythmState(house, ym, item, today);
          const due = rhythmDue(house, ym, item);
          const why = house.rhythm?.[ym]?.skipped?.[item.key]?.reason;
          return (
            <li key={item.key} className={`rounded-[14px] border p-3 ${st === "done" ? "border-[#bfe5d3] bg-[#f1faf5]" : st === "overdue" ? "border-[#f3c2bb] bg-[#fff4f2]" : "border-[var(--line)] bg-white"}`}>
              <label className="check">
                <input type="checkbox" checked={st === "done"} onChange={(e) => act((s, now) => markRhythm(s, house.id, ym, item.key, e.target.checked, now))} />
                <span>
                  {item.label}
                  <span className="faint block text-[12.5px]">
                    By {fmtDate(due)} · Chapter {item.ch}
                    {st === "overdue" ? " · overdue" : ""}
                    {st === "skipped" ? ` · skipped: ${why}` : ""}
                  </span>
                </span>
              </label>
              {st === "overdue" || st === "open" ? (
                <button
                  type="button"
                  className="btn sm ghost mt-1"
                  onClick={async () => {
                    const reason = await skip.ask({ steps: [{ title: item.label, missing: [item.label] }] });
                    if (reason) act((s, now) => skipRhythm(s, house.id, ym, item.key, reason, now));
                  }}
                >
                  Skip this month
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {skip.node}
    </section>
  );
}
