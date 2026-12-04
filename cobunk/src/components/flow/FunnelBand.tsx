"use client";

// The members funnel: one band that narrows and widens with how many people are at each stage, from the
// first inquiry to moving out. Members › Flow and Today both draw it from lifecycle.ts stageCounts().
// On a phone it turns into stacked bars.

import { FLOW, STAGE, type StageKey } from "@/lib/stages";
import type { StageCount } from "@/lib/lifecycle";

/** One colour per stage: greens on the way in, the lit-window gold while they live here, greys after. */
export const STAGE_COLOR: Record<StageKey, string> = {
  interested: "#9fdcc4",
  applied: "#6fcaa6",
  documents: "#43b78b",
  decision: "#1fa476",
  ready: "#119a6c",
  moving_in: "#0b7a55",
  living: "#f5b533",
  leaving: "#e9b949",
  moved_out: "#b9c4c1",
  declined: "#f04438",
  withdrew: "#b9c4c1",
};

const W = 900;
const H = 150;
const MID = H / 2;

export function FunnelBand({ counts, on, onPick, small }: { counts: StageCount[]; on?: StageKey | null; onPick?: (k: StageKey) => void; small?: boolean }) {
  const flow = FLOW.map((k) => counts.find((c) => c.key === k) ?? { key: k, count: 0, stuck: 0 });
  const max = Math.max(1, ...flow.map((c) => c.count));
  const col = W / flow.length;
  // Half-height at each column's centre, on a square-root scale so a few applicants still show beside a full
  // house. Never thinner than a thread, so an empty stage still shows.
  const half = flow.map((c) => 8 + Math.sqrt(c.count / max) * (MID - 12));
  const xs = flow.map((_, i) => col * i + col / 2);
  // The top edge left to right, then the bottom edge right to left, closes the band.
  let top = "";
  xs.forEach((x, i) => {
    const y = MID - half[i];
    if (i === 0) top += `M 0 ${y} L ${x} ${y}`;
    else top += ` C ${xs[i - 1] + col / 2} ${MID - half[i - 1]}, ${x - col / 2} ${y}, ${x} ${y}`;
  });
  top += ` L ${W} ${MID - half[half.length - 1]}`;
  const back = reverseEdge(xs, half, col);

  return (
    <div className="flex flex-col gap-2">
      {/* Wide screens: the band */}
      <div className={small ? "hidden" : "hidden md:block"}>
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Members by stage: ${flow.map((c) => `${STAGE[c.key].label} ${c.count}`).join(", ")}`}>
          <defs>
            <linearGradient id="funnel-g" x1="0" x2="1" y1="0" y2="0">
              {flow.map((c, i) => <stop key={c.key} offset={`${((i + 0.5) / flow.length) * 100}%`} stopColor={STAGE_COLOR[c.key]} />)}
            </linearGradient>
          </defs>
          <path d={`${top} ${back} Z`} fill="url(#funnel-g)" opacity={0.92} />
          {flow.map((c, i) => (
            <g key={c.key}>
              {i > 0 ? <line x1={col * i} x2={col * i} y1={6} y2={H - 6} stroke="#fff" strokeOpacity={0.6} strokeWidth={1.5} /> : null}
              {on === c.key ? <rect x={col * i + 3} y={2} width={col - 6} height={H - 4} rx={14} fill="none" stroke="#0e2a30" strokeWidth={2.5} /> : null}
              {/* White on the darker greens when the band is thick enough to hold it; ink otherwise. */}
              <text x={xs[i]} y={MID + 9} textAnchor="middle" fontSize={26} fontWeight={800} fill={i >= 2 && i <= 5 && half[i] > 22 ? "#fff" : "#0e2a30"} stroke={half[i] > 22 ? "none" : "#fff"} strokeWidth={half[i] > 22 ? 0 : 5} paintOrder="stroke">{c.count}</text>
            </g>
          ))}
        </svg>
      </div>
      <ol className={`grid gap-1 ${small ? "grid-cols-3 sm:grid-cols-9" : "grid-cols-3 md:grid-cols-9"}`}>
        {flow.map((c) => {
          const picked = on === c.key;
          const inner = (
            <>
              <span className={`${small ? "" : "md:hidden"} flex items-center gap-2`}>
                <span className="h-[10px] flex-none rounded-full" style={{ width: `${Math.max(10, (c.count / max) * 90)}px`, background: STAGE_COLOR[c.key] }} aria-hidden />
                <b className="text-[18px]">{c.count}</b>
              </span>
              <span className="block text-[12.5px] font-bold leading-tight">{STAGE[c.key].label}</span>
              {c.stuck ? <span className="chip r mt-1 !px-[7px] !py-[1px] text-[11px]">{c.stuck} stuck</span> : null}
            </>
          );
          return (
            <li key={c.key}>
              {onPick ? (
                <button type="button" onClick={() => onPick(c.key)} aria-pressed={picked} className={`flex w-full flex-col items-start rounded-[12px] px-2 py-2 text-left md:items-center md:text-center ${picked ? "bg-[var(--mint)]" : "hover:bg-[#f4f8f6]"}`}>{inner}</button>
              ) : (
                <div className="flex flex-col items-start px-2 py-1 md:items-center md:text-center">{inner}</div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function reverseEdge(xs: number[], half: number[], col: number) {
  const n = xs.length;
  let d = ` L ${W} ${MID + half[n - 1]} L ${xs[n - 1]} ${MID + half[n - 1]}`;
  for (let i = n - 2; i >= 0; i--) {
    const nx = xs[i + 1];
    const ny = MID + half[i + 1];
    const y = MID + half[i];
    d += ` C ${nx - col / 2} ${ny}, ${xs[i] + col / 2} ${y}, ${xs[i]} ${y}`;
  }
  return d + ` L 0 ${MID + half[0]}`;
}
