"use client";

// Where one person is on the way from inquiry to moving out: the nine stages as a rail, done ones filled,
// the current one marked. A declined or withdrawn person ends the rail where they left.

import { FLOW, STAGE, type StageKey } from "@/lib/stages";
import { STAGE_COLOR } from "./FunnelBand";

/** The last stage on the rail a closed placement reached (declined at the decision, withdrew wherever they were). */
export function StageJourney({ stage, reached, days }: { stage: StageKey; reached?: StageKey; days?: number }) {
  const closed = stage === "declined" || stage === "withdrew";
  const at = closed ? FLOW.indexOf(reached ?? "decision") : FLOW.indexOf(stage);
  return (
    <ol className="grid grid-cols-9 gap-[3px]" aria-label="Their stage">
      {FLOW.map((k, i) => {
        const done = i < at;
        const here = i === at;
        const color = here && closed ? STAGE_COLOR[stage] : STAGE_COLOR[k];
        return (
          <li key={k} className="flex min-w-0 flex-col gap-1" aria-current={here ? "step" : undefined}>
            <span className={`block h-[8px] rounded-full ${here ? "ring-2 ring-[#0e2a30]/70 ring-offset-1" : ""}`} style={{ background: done || here ? color : "#e6ece9" }} aria-hidden />
            <span className={`hidden truncate text-[11.5px] sm:block ${here ? "font-extrabold text-[#0e2a30]" : done ? "font-semibold text-[#5b6b70]" : "text-[#9aa6a8]"}`}>
              {here && closed ? STAGE[stage].label : STAGE[k].label}
            </span>
          </li>
        );
      })}
      <li className="col-span-9 text-[12.5px] font-bold sm:hidden">
        {STAGE[stage].label}{typeof days === "number" ? <span className="faint font-semibold"> · {days === 0 ? "today" : `${days} ${days === 1 ? "day" : "days"}`}</span> : null}
      </li>
    </ol>
  );
}
