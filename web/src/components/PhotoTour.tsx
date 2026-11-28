"use client";

import { motion } from "motion/react";
import Image from "next/image";
import { useRef } from "react";
import type { TourPhoto } from "@/content/site";

// "Walk through a real house": a sideways gallery of our own photos in arch-topped frames.
// Scrolling is native (scroll-snap, works with touch, trackpad and the arrow buttons).
// Animation tool: Motion only (frames rise in; captions lift on hover).

function Slot({ p, i }: { p: TourPhoto; i: number }) {
  return (
    <motion.figure
      className={`group relative shrink-0 snap-start ${p.tall ? "w-[min(78vw,380px)]" : "w-[min(86vw,520px)]"}`}
      initial={{ opacity: 0, y: 40 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px -10% 0px 0px" }}
      transition={{ duration: 0.6, delay: (i % 4) * 0.08, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className={`relative overflow-hidden ${i % 2 ? "rounded-[28px]" : "arch"} ${p.tall ? "aspect-[4/5]" : "aspect-[4/3]"} bg-paper-2 ring-1 ring-line`}>
        {p.src ? (
          <Image
            src={p.src}
            alt={`${p.house}: ${p.space}. ${p.caption}.`}
            fill
            sizes="(max-width: 768px) 86vw, 520px"
            className="object-cover transition duration-700 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="absolute inset-0 grid place-items-center bg-[repeating-linear-gradient(135deg,transparent_0_14px,rgba(23,37,29,.035)_14px_28px)] p-8 text-center">
            <div>
              <svg className="mx-auto text-ink/30" width="44" height="44" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 7h3l2-2.5h6L17 7h3v12H4z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                <circle cx="12" cy="13" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.16em] text-ink/45">Real photo goes here</p>
              <p className="mt-1 text-sm text-ink/55">
                {p.house} · {p.space}
              </p>
            </div>
          </div>
        )}
        <span className="absolute left-4 top-4 rounded-full bg-paper/90 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.14em] text-ink backdrop-blur">
          {p.house}
        </span>
      </div>
      <figcaption className="mt-3 flex items-baseline justify-between gap-4 px-1">
        <span className="font-display text-xl font-bold tracking-tight">{p.space}</span>
        <span className="text-right text-sm text-muted">{p.caption}</span>
      </figcaption>
    </motion.figure>
  );
}

export default function PhotoTour({ photos }: { photos: TourPhoto[] }) {
  const strip = useRef<HTMLDivElement>(null);
  const nudge = (dir: 1 | -1) => strip.current?.scrollBy({ left: dir * Math.min(560, window.innerWidth * 0.8), behavior: "smooth" });
  return (
    <div>
      <div className="wrap flex justify-end gap-2">
        {([-1, 1] as const).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => nudge(d)}
            aria-label={d < 0 ? "Previous photos" : "Next photos"}
            className="grid h-12 w-12 place-items-center rounded-full bg-card text-xl ring-1 ring-line transition hover:bg-ink hover:text-paper"
          >
            {d < 0 ? "←" : "→"}
          </button>
        ))}
      </div>
      <div
        ref={strip}
        className="mt-6 flex snap-x snap-mandatory items-end gap-6 overflow-x-auto scroll-smooth px-5 pb-6 [scrollbar-width:thin] md:scroll-px-[var(--gutter)] md:px-[var(--gutter)]"
        role="region"
        aria-label="Photo tour"
        tabIndex={0}
      >
        {photos.map((p, i) => (
          <Slot key={p.id} p={p} i={i} />
        ))}
      </div>
    </div>
  );
}
