"use client";

import { motion, useSpring, useTransform } from "motion/react";
import { useEffect, useState, type CSSProperties } from "react";

// "One price vs. the apartment hunt": what a stay costs here compared with renting an apartment.
// Animation tool: Motion only (bars grow, totals count). All apartment figures are ESTIMATES the visitor can adjust,
// and the result is shown honestly even when an apartment comes out cheaper.

const A = { utilities: 160, wifi: 65, furniture: 1800, fees: 250, setup: 150, breakMonths: 2, leaseMonths: 12 };
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

function Count({ value, className }: { value: number; className?: string }) {
  const spring = useSpring(value, { stiffness: 120, damping: 22 });
  const text = useTransform(spring, (v) => money(v));
  useEffect(() => spring.set(value), [spring, value]);
  return <motion.span className={className}>{text}</motion.span>;
}

type Seg = { label: string; value: number; color: string };

function Bar({ title, segs, total, max, note }: { title: string; segs: Seg[]; total: number; max: number; note: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-display text-xl font-bold tracking-tight">{title}</p>
        <Count value={total} className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl" />
      </div>
      <div className="mt-3 flex h-14 overflow-hidden rounded-2xl bg-paper-2">
        {segs.map((s) => (
          <motion.div
            key={s.label}
            className="h-full border-r-2 border-card last:border-r-0"
            style={{ background: s.color }}
            initial={{ width: 0 }}
            animate={{ width: `${(s.value / max) * 100}%` }}
            transition={{ type: "spring", stiffness: 90, damping: 20 }}
            title={`${s.label}: ${money(s.value)}`}
          />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        {segs.map((s) => (
          <li key={s.label} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} aria-hidden="true" />
            {s.label} <span className="font-mono text-ink">{money(s.value)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-muted">{note}</p>
    </div>
  );
}

export default function CostCompare({ weekly, moveInFee }: { weekly: number; moveInFee: number }) {
  const [weeks, setWeeks] = useState(13);
  const [rent, setRent] = useState(1350);
  const months = weeks / 4.345;

  const breakFee = months < A.leaseMonths ? rent * A.breakMonths : 0;
  const apt: Seg[] = [
    { label: "Rent", value: rent * months, color: "#17251d" },
    { label: "Utilities", value: A.utilities * months, color: "#5d6a60" },
    { label: "Wi-Fi", value: A.wifi * months, color: "#7fa284" },
    { label: "Furniture", value: A.furniture, color: "#c9984b" },
    { label: "Fees & setup", value: A.fees + A.setup, color: "#efd2bf" },
    ...(breakFee ? [{ label: "Lease break", value: breakFee, color: "#a8432e" }] : []),
  ];
  const ours: Seg[] = [
    { label: "Weekly rent (bills included)", value: weekly * weeks, color: "#c2553b" },
    { label: "Move-in fee", value: moveInFee, color: "#f2b33d" },
  ];
  const aptTotal = apt.reduce((s, x) => s + x.value, 0);
  const ourTotal = ours.reduce((s, x) => s + x.value, 0);
  const max = Math.max(aptTotal, ourTotal);
  const diff = aptTotal - ourTotal;

  const range = (v: number, lo: number, hi: number) => ({ "--fill": `${((v - lo) / (hi - lo)) * 100}%` }) as CSSProperties;

  return (
    <div className="grid gap-10 lg:grid-cols-[0.75fr_1.25fr]">
      <div className="space-y-8">
        <div>
          <label htmlFor="cc-weeks" className="flex items-baseline justify-between gap-4">
            <span className="font-mono text-xs uppercase tracking-[0.16em] text-muted">How long you&rsquo;ll stay</span>
            <span className="font-display text-3xl font-extrabold tracking-tight">
              {weeks} <span className="text-base font-medium text-muted">weeks</span>
            </span>
          </label>
          <input id="cc-weeks" type="range" min={4} max={52} value={weeks} onChange={(e) => setWeeks(+e.target.value)} className="brass mt-3 w-full" style={range(weeks, 4, 52)} />
          <div className="mt-3 flex flex-wrap gap-2">
            {[
              ["A 13-week contract", 13],
              ["Six months", 26],
              ["A year", 52],
            ].map(([l, w]) => (
              <button
                key={l}
                type="button"
                onClick={() => setWeeks(w as number)}
                aria-pressed={weeks === w}
                className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition ${weeks === w ? "bg-ink text-paper ring-ink" : "ring-line hover:ring-ink"}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="cc-rent" className="flex items-baseline justify-between gap-4">
            <span className="font-mono text-xs uppercase tracking-[0.16em] text-muted">Apartment rent you&rsquo;ve seen</span>
            <span className="font-display text-3xl font-extrabold tracking-tight">
              {money(rent)} <span className="text-base font-medium text-muted">/ mo</span>
            </span>
          </label>
          <input id="cc-rent" type="range" min={800} max={2200} step={25} value={rent} onChange={(e) => setRent(+e.target.value)} className="brass mt-3 w-full" style={range(rent, 800, 2200)} />
        </div>
        <div className="rounded-[24px] bg-forest p-6 text-paper" aria-live="polite">
          {diff > 0 ? (
            <>
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-paper/70">Over {weeks} weeks you&rsquo;d keep about</p>
              <Count value={diff} className="mt-1 block font-display text-6xl font-extrabold tracking-tight text-sun" />
              <p className="mt-2 text-paper/80">and skip the furniture, the utility accounts and the 12-month lease.</p>
            </>
          ) : (
            <>
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-paper/70">Honest answer</p>
              <p className="mt-1 font-display text-3xl font-bold tracking-tight">For this stay, an apartment may cost less.</p>
              <p className="mt-2 text-paper/80">
                You&rsquo;d still be buying furniture and signing a long lease. If that works for you, it may be the better fit.
              </p>
            </>
          )}
        </div>
      </div>

      <div className="space-y-10 rounded-[28px] bg-card p-6 ring-1 ring-line sm:p-8">
        <Bar
          title="Renting an apartment"
          segs={apt}
          total={aptTotal}
          max={max}
          note={`Estimates: utilities ${money(A.utilities)}/mo, Wi-Fi ${money(A.wifi)}/mo, basic furniture ${money(A.furniture)}, application and setup fees ${money(A.fees + A.setup)}, and ${A.breakMonths} months' rent to leave a ${A.leaseMonths}-month lease early. Refundable deposits left out.`}
        />
        <Bar
          title="A Fortwell room"
          segs={ours}
          total={ourTotal}
          max={max}
          note={`Sample room at ${money(weekly)}/week with power, water, gas, trash, Wi-Fi and furniture included. Refundable deposit left out.`}
        />
        <p className="border-t border-line pt-4 text-xs text-muted">For comparison only. Your real costs will differ; ask us for the exact move-in total of any room.</p>
      </div>
    </div>
  );
}
