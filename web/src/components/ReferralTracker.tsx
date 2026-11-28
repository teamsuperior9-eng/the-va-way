"use client";

import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

// What a caseworker sees after referring someone: a referral moving through its steps.
// It plays on its own while it's on screen: a step every 1.6s, a pause on "Keys handed over", then again.
// Off screen it pauses; with reduced motion it stays on the last step.
// Animation tool: Motion only (the moving marker uses a shared layout animation).

const STAGES = [
  { t: "Referral received", d: "Name, best contact, move-in window and who's paying. Nothing about health or history." },
  { t: "We call your client", d: "Within one business day, at the number you gave us." },
  { t: "Tour booked", d: "In person or by video. You can join." },
  { t: "Application decided", d: "The same written criteria for everyone, and a clear answer." },
  { t: "Keys handed over", d: "Lease, receipt and the program paperwork, sent to you." },
];
const LAST = STAGES.length - 1;
const STEP_MS = 1600;
const HOLD_MS = 3200;

export default function ReferralTracker() {
  const root = useRef<HTMLDivElement>(null);
  const inView = useInView(root, { amount: 0.5 });
  const reduce = useReducedMotion();
  const [step, setStep] = useState(0);
  const stage = reduce ? LAST : step;

  useEffect(() => {
    if (!inView || reduce) return;
    const id = setTimeout(() => setStep((s) => (s >= LAST ? 0 : s + 1)), step >= LAST ? HOLD_MS : STEP_MS);
    return () => clearTimeout(id);
  }, [inView, reduce, step]);

  return (
    <div
      ref={root}
      className="rounded-[28px] bg-card p-6 shadow-[0_30px_60px_-40px_rgba(23,37,29,.55)] ring-1 ring-line sm:p-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted">Referral FW-0142</p>
          <p className="mt-1 font-display text-2xl font-bold tracking-tight">Client: J. R. · SSVF</p>
        </div>
        <p className="flex items-center gap-2 rounded-full bg-paper-2 px-3 py-1.5 font-mono text-xs text-muted" aria-hidden="true">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-forest/60 motion-reduce:hidden" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-forest" />
          </span>
          Step {stage + 1} of {STAGES.length}
        </p>
      </div>
      <ol className="mt-7 space-y-1">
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
