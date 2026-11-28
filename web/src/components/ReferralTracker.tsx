"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

// What a caseworker sees after referring someone: a referral moving through its steps.
// Animation tool: Motion only (the moving marker uses a shared layout animation).

const STAGES = [
  { t: "Referral received", d: "Name, best contact, move-in window and who's paying. Nothing about health or history." },
  { t: "We call your client", d: "Within one business day, at the number you gave us." },
  { t: "Tour booked", d: "In person or by video. You can join." },
  { t: "Application decided", d: "The same written criteria for everyone, and a clear answer." },
  { t: "Keys handed over", d: "Lease, receipt and the program paperwork, sent to you." },
];

export default function ReferralTracker() {
  const [stage, setStage] = useState(1);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    let s = 0;
    const id = setInterval(() => {
      s += 1;
      setStage(s);
      if (s >= STAGES.length - 1) {
        clearInterval(id);
        setPlaying(false);
      }
    }, 1300);
    return () => clearInterval(id);
  }, [playing]);

  const play = () => {
    setStage(0);
    setPlaying(true);
  };

  return (
    <div className="rounded-[28px] bg-card p-6 shadow-[0_30px_60px_-40px_rgba(23,37,29,.55)] ring-1 ring-line sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted">Referral FW-0142</p>
          <p className="mt-1 font-display text-2xl font-bold tracking-tight">Client: J. R. · SSVF</p>
        </div>
        <button
          type="button"
          onClick={play}
          className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper transition hover:bg-forest"
        >
          {playing ? "Playing…" : "Watch it move"}
        </button>
      </div>
      <ol className="mt-7 space-y-1" aria-live="polite">
        {STAGES.map((s, i) => {
          const done = i < stage;
          const current = i === stage;
          return (
            <li key={s.t} className="relative flex gap-4 rounded-2xl p-3">
              {current && (
                <motion.span
                  layoutId="rt-current"
                  className="absolute inset-0 rounded-2xl bg-sky/70"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  aria-hidden="true"
                />
              )}
              <span
                className={`relative z-10 mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full font-mono text-xs transition-colors ${done ? "bg-forest text-paper" : current ? "bg-terra text-paper" : "bg-paper-2 text-muted"}`}
              >
                {done ? "✓" : i + 1}
              </span>
              <span className="relative z-10">
                <span className={`block font-semibold ${done || current ? "text-ink" : "text-muted"}`}>
                  {s.t}
                  {current && <span className="sr-only"> (current step)</span>}
                </span>
                <AnimatePresence initial={false}>
                  {current && (
                    <motion.span
                      className="block overflow-hidden text-sm text-muted"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3 }}
                    >
                      {s.d}
                    </motion.span>
                  )}
                </AnimatePresence>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
