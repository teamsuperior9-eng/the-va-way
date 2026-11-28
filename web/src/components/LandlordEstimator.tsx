"use client";

import { useState, type CSSProperties } from "react";

// "Lease your house to us": pick the number of bedrooms and the house fills with doors.
// Animation tool: CSS transitions only (the .door class). No prices here: rent is offered in writing after a walkthrough.

const MIN = 3, MAX = 7;

export default function LandlordEstimator() {
  const [beds, setBeds] = useState(4);
  const fill = `${((beds - MIN) / (MAX - MIN)) * 100}%`;
  return (
    <div className="rounded-[28px] bg-forest p-6 text-paper sm:p-8">
      <label htmlFor="beds" className="flex items-baseline justify-between gap-4">
        <span className="font-mono text-xs uppercase tracking-[0.16em] text-paper/70">Bedrooms in your house</span>
        <span className="font-display text-5xl font-extrabold tracking-tight">{beds}</span>
      </label>
      <input
        id="beds"
        type="range"
        min={MIN}
        max={MAX}
        step={1}
        value={beds}
        onChange={(e) => setBeds(Number(e.target.value))}
        className="brass mt-4 w-full"
        style={{ "--fill": fill } as CSSProperties}
      />
      {/* the house, with one door per bedroom */}
      <div className="mt-8 rounded-t-[999px] bg-paper/10 px-6 pb-6 pt-16" aria-hidden="true">
        <div className="flex items-end justify-center gap-2.5">
          {Array.from({ length: MAX }, (_, i) => {
            const on = i < beds;
            return (
              <span
                key={i}
                className="door arch block h-20 w-9 origin-bottom bg-sun"
                style={{ transform: on ? "scaleY(1)" : "scaleY(0)", opacity: on ? 1 : 0, transitionDelay: `${i * 40}ms`, width: on ? undefined : 0, marginInline: on ? undefined : -5 }}
              />
            );
          })}
        </div>
        <div className="mt-3 h-1.5 rounded-full bg-paper/30" />
      </div>
      <p className="mt-6 text-lg">
        A {beds}-bedroom house could fit how we run things. We lease the whole house on a written lease, pay one fixed rent each
        month, and take care of the residents and day-to-day upkeep.
      </p>
      <p className="mt-2 text-sm text-paper/70">After a walkthrough we put a rent offer in writing. Every house is different, so we don&rsquo;t quote online.</p>
      <a href="#ask" className="mt-6 inline-flex rounded-full bg-sun px-5 py-3 font-semibold text-ink transition hover:bg-paper">
        Book a walkthrough
      </a>
    </div>
  );
}
