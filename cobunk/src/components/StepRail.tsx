"use client";

// A stepped module's header and footer (arch.ts stepAt): the numbered steps at the top of every page, with
// the one you're on lit, and a "Next step" card at the bottom that leads into the one after.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { STAGES, moduleHref, stepAt, type StepAt } from "@/lib/arch";
import { Icon } from "./Icon";

/** The top of a stepped page: business stages, "Step 2 of 5", the step's name and the step rail. */
export function StepHeader({ at }: { at: StepAt }) {
  const { module: m, n, total, tab } = at;
  const area = STAGES.find((s) => s.key === m.area);
  const cur = n - 1;
  return (
    <header className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="stages" aria-label="Business stages">
          {STAGES.map((s) => (
            <Link key={s.key} href={s.href} className={`stage ${m.area === s.key ? "on" : ""}`} aria-current={m.area === s.key ? "true" : undefined}>
              <span className="n">{s.n}</span>
              {s.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 text-[13px]">
          <span className="chip">Run by: {tab.owner ?? m.owner}</span>
          <NextChip at={at} />
        </div>
      </div>

      <div className="mt-4">
        <div className="text-[12px] font-bold uppercase tracking-[.1em] text-[#7a888c]">
          {area ? `${area.n} · ` : ""}{m.label} · Step {n} of {total}
        </div>
        <h1 className="mt-1">{tab.label}</h1>
        {tab.hint ? <p className="muted mt-1 text-[15px]">{tab.hint}</p> : null}
      </div>

      <ol className="mt-5 grid rounded-[18px] border border-[var(--line)] bg-white px-2 pb-3 pt-4" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }} aria-label={`${m.label} steps`}>
        {m.tabs.map((t, i) => {
          const on = i === cur;
          const past = i < cur;
          return (
            <li key={t.key} className="relative">
              {i > 0 ? <span aria-hidden="true" className="absolute left-0 right-1/2 top-[19px] h-[3px]" style={{ background: i <= cur ? "var(--acc)" : "var(--line)" }} /> : null}
              {i < total - 1 ? <span aria-hidden="true" className="absolute left-1/2 right-0 top-[19px] h-[3px]" style={{ background: i < cur ? "var(--acc)" : "var(--line)" }} /> : null}
              <Link href={t.href} aria-current={on ? "step" : undefined} className="group relative flex flex-col items-center gap-1.5 px-1 text-center no-underline">
                <span
                  className="flex h-10 w-10 items-center justify-center rounded-full border-2 text-[15px] font-extrabold transition group-hover:scale-105"
                  style={on
                    ? { background: "var(--gold)", borderColor: "var(--ink)", color: "#4a3300", boxShadow: "0 0 0 5px rgba(255,212,94,.35)" }
                    : past
                      ? { background: "var(--acc)", borderColor: "var(--acc)", color: "#fff" }
                      : { background: "#fff", borderColor: "#cfdad6", color: "#5e6e73" }}
                >
                  {i + 1}
                </span>
                <span className={`text-[12px] leading-tight sm:text-[13.5px] ${on ? "font-extrabold text-[var(--ink)]" : "font-bold text-[#5e6e73] group-hover:text-[var(--ink)]"}`}>{t.label}</span>
                {t.hint ? <span className="hidden max-w-[24ch] text-[12px] leading-snug text-[#7a888c] lg:block">{t.hint}</span> : null}
              </Link>
            </li>
          );
        })}
      </ol>
    </header>
  );
}

function NextChip({ at }: { at: StepAt }) {
  const next = at.next;
  if (!next) return null;
  const href = "tab" in next ? next.tab.href : moduleHref(next.module.key);
  const label = "tab" in next ? `Step ${next.n}: ${next.tab.label}` : next.module.label;
  return (
    <Link href={href} className="chip g no-underline">
      Next: {label} <Icon name="arrow" size={13} strokeWidth={2.4} />
    </Link>
  );
}

/** The bottom of a stepped page: the step you're on, the one before, and a big card into the next one. */
export function StepNext() {
  const at = stepAt(usePathname());
  if (!at) return null;
  const { module: m, n, total, prev, next } = at;
  const href = next ? ("tab" in next ? next.tab.href : moduleHref(next.module.key)) : undefined;
  return (
    <nav className="mt-10 flex flex-col gap-3" aria-label="Next step">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[12px] font-bold uppercase tracking-[.1em] text-[#7a888c]">{m.label} · Step {n} of {total}</span>
        <span className="flex gap-1" aria-hidden="true">
          {m.tabs.map((t, i) => <span key={t.key} className="h-2 w-6 rounded-full" style={{ background: i < n - 1 ? "var(--acc)" : i === n - 1 ? "var(--gold)" : "var(--line)" }} />)}
        </span>
        {prev ? (
          <Link href={prev.tab.href} className="ml-auto text-[13.5px] font-bold text-[var(--acc-ink)] no-underline hover:underline">← Step {prev.n}: {prev.tab.label}</Link>
        ) : null}
      </div>
      {next && href ? (
        <Link href={href} className="card dusk group flex flex-wrap items-center gap-4 !border-0 no-underline">
          <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-[var(--gold)] text-[18px] font-extrabold text-[#4a3300]" aria-hidden="true">
            {"tab" in next ? next.n : <Icon name={next.module.key} size={22} />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-bold text-[#8fb3b0]">{"tab" in next ? `Next step · ${next.n} of ${total}` : `Done with ${m.label.toLowerCase()}? Next: ${next.module.label}`}</span>
            <span className="mt-0.5 block text-[22px] font-bold text-white">{"tab" in next ? next.tab.label : next.module.label}</span>
            <span className="block text-[14px] text-[#bcd2cf]">{"tab" in next ? next.tab.hint : next.module.purpose}</span>
          </span>
          <span className="btn gold transition group-hover:translate-x-1">Go <Icon name="arrow" size={15} strokeWidth={2.4} /></span>
        </Link>
      ) : null}
    </nav>
  );
}
