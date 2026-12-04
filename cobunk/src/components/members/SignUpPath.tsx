"use client";

// Open & fill houses › Step 3, Sign up members, as one path: first reply, the 3 questions and the tour, the
// application, the documents, then the decision that holds a bed. Approved people hand off to step 4, Move in.

import Link from "next/link";
import type { StageCount } from "@/lib/lifecycle";
import type { StageKey } from "@/lib/stages";
import { STAGE_COLOR } from "@/components/flow/FunnelBand";
import { Icon } from "@/components/Icon";

const PATH: { key: StageKey; t: string; d: string }[] = [
  { key: "interested", t: "First reply, 3 questions, tour", d: "Answer fast, check fit, show the room" },
  { key: "applied", t: "Application", d: "The same questions for everyone" },
  { key: "documents", t: "Documents", d: "Photo ID, income, background consent" },
  { key: "decision", t: "Decide and hold a bed", d: "Your written rules, then a bed" },
];

export function SignUpPath({ counts, lane, onPick, movingIn }: { counts: StageCount[]; lane: string; onPick: (k: StageKey) => void; movingIn: number }) {
  const at = (k: StageKey) => counts.find((c) => c.key === k);
  return (
    <section aria-label="Signing up, in order" className="flex flex-col gap-2">
      <ol className="grid gap-2 md:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,0.9fr)]">
        {PATH.map((p, i) => {
          const c = at(p.key);
          const on = lane === p.key;
          return (
            <li key={p.key} className="relative">
              <button
                onClick={() => onPick(p.key)}
                aria-pressed={on}
                className={`flex h-full w-full items-center gap-3 rounded-[16px] border-2 bg-white p-3 text-left transition hover:-translate-y-0.5 ${on ? "border-[var(--ink)]" : "border-[var(--line)] hover:border-[var(--acc)]"}`}
              >
                <span className="flex h-11 w-11 flex-none flex-col items-center justify-center rounded-[12px] text-[var(--ink)]" style={{ background: STAGE_COLOR[p.key] }}>
                  <b className="text-[18px] leading-none">{c?.count ?? 0}</b>
                </span>
                <span className="min-w-0">
                  <span className="block text-[11px] font-bold uppercase tracking-[.08em] text-[#7a888c]">{i + 1}</span>
                  <b className="block text-[14px] leading-tight text-[var(--ink)]">{p.t}</b>
                  <span className="faint block text-[12px]">{c?.stuck ? <span className="font-semibold text-[#b42318]">{c.stuck} stuck · </span> : null}{p.d}</span>
                </span>
              </button>
              {i < PATH.length - 1 ? <span className="absolute -right-[9px] top-1/2 z-[1] hidden -translate-y-1/2 text-[16px] font-bold text-[#9fb2ac] md:block" aria-hidden="true">›</span> : null}
            </li>
          );
        })}
        <li>
          <Link href="/members/beds" className="card dusk flex h-full items-center gap-3 !border-0 !p-3 no-underline">
            <span className="flex h-11 w-11 flex-none items-center justify-center rounded-[12px] bg-[var(--gold)] text-[18px] font-extrabold text-[#4a3300]">{movingIn}</span>
            <span className="min-w-0">
              <span className="block text-[11px] font-bold uppercase tracking-[.08em] text-[#8fb3b0]">Approved, bed held</span>
              <b className="flex items-center gap-1 text-[14px] text-white">Step 4: Move in <Icon name="arrow" size={13} strokeWidth={2.4} /></b>
            </span>
          </Link>
        </li>
      </ol>
    </section>
  );
}
