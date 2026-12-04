"use client";

// The beds under the members funnel, column for column (bed-flow.ts): open beds under the stages on the way
// in, held under Ready, filling under Moving in, lit under Living here, opening under Leaving, turning over
// under Moved out, and back round to open. One picture of people coming in and beds going round.

import Link from "next/link";
import type { BedRow, BedState } from "@/lib/bed-flow";
import { fmtDate } from "@/components/ui";

const CELLS: { state: BedState; label: (n: number) => string; win: string; span: string }[] = [
  { state: "open", label: (n) => (n === 1 ? "bed open for who's next" : "beds open for who's next"), win: "open", span: "md:col-span-4" },
  { state: "held", label: () => "held", win: "setup", span: "" },
  { state: "moving_in", label: () => "moving in", win: "lit", span: "" },
  { state: "filled", label: () => "filled", win: "lit", span: "" },
  { state: "leaving", label: () => "opening", win: "lit", span: "" },
  { state: "turnover", label: () => "turning over", win: "turn", span: "" },
];
const MAX = 48;

export function BedBand({ beds }: { beds: BedRow[] }) {
  const live = beds.filter((b) => b.state !== "setup");
  const soonest = (s: BedState) => live.filter((b) => b.state === s && b.on).map((b) => b.on!).sort()[0];
  return (
    <div className="flex flex-col gap-1" aria-label="Beds">
      <ol className="grid grid-cols-2 items-start gap-1 md:grid-cols-9">
        {CELLS.map((c) => {
          const mine = live.filter((b) => b.state === c.state);
          const next = c.state === "leaving" || c.state === "turnover" || c.state === "held" ? soonest(c.state) : undefined;
          return (
            <li key={c.state} className={`${c.span} ${c.state === "open" ? "col-span-2" : ""}`}>
              <Link href="/members/beds" className={`flex flex-col gap-2 rounded-[12px] px-2 py-2 no-underline hover:bg-[#f4f8f6] md:items-center md:text-center ${c.state === "open" ? "bg-[rgba(79,209,161,.10)]" : ""}`}>
                <span className="flex flex-wrap gap-[3px] md:justify-center" aria-hidden>
                  {mine.slice(0, MAX).map((b) => <span key={b.bed.id} className={`win ${c.win} ${b.late ? "late" : ""}`} style={{ width: 11 }} />)}
                  {!mine.length ? <span className="win lightbg" style={{ width: 11, opacity: 0.6 }} /> : null}
                </span>
                <span className="text-[12.5px] leading-tight">
                  <b className="text-[15px]">{mine.length}</b> <span className="muted">{c.label(mine.length)}</span>
                  {mine.length > MAX ? <span className="faint"> ({mine.length - MAX} more not drawn)</span> : null}
                  {next ? <span className="faint block text-[11.5px]">next {fmtDate(next)}</span> : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {/* The loop: a bed that's turned over opens again for who's next. */}
      <div className="hidden items-center gap-2 px-2 md:flex" aria-hidden>
        <span className="text-[12px] font-bold text-[#0b8a5c]">←</span>
        <span className="h-0 flex-1 border-t-2 border-dashed border-[#4fd1a1]" />
        <span className="faint text-[11.5px] font-semibold">turned over, open again</span>
        <span className="h-0 w-[8%] border-t-2 border-dashed border-[#4fd1a1]" />
      </div>
    </div>
  );
}
