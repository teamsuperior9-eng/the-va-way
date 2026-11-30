"use client";

// A stepped module's header and footer (arch.ts stepAt): the numbered steps at the top of every page, with
// the one you're on lit, steps that run side by side bracketed together, and the loop back drawn under the
// rail; then a "Next step" card at the bottom that leads into the one after.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { STAGES, moduleHref, stepAt, type StepAt, type StepRef } from "@/lib/arch";
import { Icon } from "./Icon";

/** The top of a stepped page: business stages, "Step 2 of 5", the step's name and the step rail. */
export function StepHeader({ at }: { at: StepAt }) {
  const { module: m, n, total, tab } = at;
  const area = STAGES.find((s) => s.key === m.area);
  const cur = n - 1;
  const cols = { gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` };
  const idx = (key: string) => m.tabs.findIndex((t) => t.key === key);
  // Steps that run side by side, as [first, last] column indexes.
  const pairs = m.tabs.flatMap((t, i) => (t.alongside && idx(t.alongside) >= 0 ? [[Math.min(i, idx(t.alongside)), Math.max(i, idx(t.alongside))] as const] : []));
  const together = (i: number) => pairs.some(([a, b]) => i >= a && i < b);
  const loops = m.tabs.flatMap((t, i) => (t.loopTo && idx(t.loopTo.key) >= 0 ? [{ from: i, to: idx(t.loopTo.key), when: t.loopTo.when }] : []));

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
          {at.alongside ? <span className="ml-2 normal-case tracking-normal text-[var(--acc-ink)]">Runs alongside step {at.alongside.n}</span> : null}
        </div>
        <h1 className="mt-1">{tab.label}</h1>
        {tab.hint ? <p className="muted mt-1 text-[15px]">{tab.hint}</p> : null}
      </div>

      <div className="mt-5 rounded-[18px] border border-[var(--line)] bg-white px-2 pb-3 pt-3">
        {pairs.length ? (
          <div className="mb-2 grid" style={cols} aria-hidden="true">
            {pairs.map(([a, b]) => (
              <div key={`${a}-${b}`} className="relative mx-[8%] h-5 rounded-t-[10px] border-2 border-b-0 border-[var(--acc)]" style={{ gridColumn: `${a + 1} / ${b + 2}` }}>
                <span className="absolute left-1/2 top-[-9px] -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--mint)] px-2 text-[11.5px] font-bold text-[var(--acc-ink)]">Run side by side</span>
              </div>
            ))}
          </div>
        ) : null}

        <ol className="grid" style={cols} aria-label={`${m.label} steps`}>
          {m.tabs.map((t, i) => {
            const on = i === cur;
            const past = i < cur;
            const tog = together(i);
            const togL = i > 0 && together(i - 1);
            return (
              <li key={t.key} className="relative">
                {i > 0 ? <span aria-hidden="true" className={`absolute left-0 right-1/2 top-[19px] ${togL ? "h-0 border-t-[3px] border-dotted" : "h-[3px]"}`} style={togL ? { borderColor: "var(--acc)" } : { background: i <= cur ? "var(--acc)" : "var(--line)" }} /> : null}
                {i < total - 1 ? <span aria-hidden="true" className={`absolute left-1/2 right-0 top-[19px] ${tog ? "h-0 border-t-[3px] border-dotted" : "h-[3px]"}`} style={tog ? { borderColor: "var(--acc)" } : { background: i < cur ? "var(--acc)" : "var(--line)" }} /> : null}
                {tog ? <span aria-hidden="true" className="absolute right-0 top-[10px] z-[2] flex h-5 w-5 translate-x-1/2 items-center justify-center rounded-full bg-[var(--acc)] text-[14px] font-extrabold leading-none text-white">+</span> : null}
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
                  {t.hint ? <span className="hidden max-w-[24ch] text-[12px] leading-snug text-[#7a888c] xl:block">{t.hint}</span> : null}
                </Link>
              </li>
            );
          })}
        </ol>

        {loops.map((l) => {
          const a = Math.min(l.from, l.to);
          const b = Math.max(l.from, l.to);
          const half = `${50 / (b - a + 1)}%`;
          return (
            <div key={`${l.from}-${l.to}`} className="mt-2 grid" style={cols}>
              <div className="flex flex-col items-center" style={{ gridColumn: `${a + 1} / ${b + 2}` }}>
                <span aria-hidden="true" className="relative block h-4 self-stretch rounded-b-[12px] border-2 border-t-0 border-dashed border-[var(--gold-ink)]" style={{ marginLeft: half, marginRight: half }}>
                  <span className="absolute top-[-7px] h-0 w-0 -translate-x-1/2 border-x-[6px] border-b-[8px] border-x-transparent border-b-[var(--gold-ink)]" style={{ left: l.to < l.from ? 0 : "100%" }} />
                </span>
                <Link href={m.tabs[l.to].href} className="mt-1 rounded-full bg-[var(--gold-l)] px-3 py-0.5 text-[12px] font-bold text-[var(--gold-ink)] no-underline hover:underline">
                  ↺ {l.when}? Back to step {l.to + 1}, {m.tabs[l.to].label}
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </header>
  );
}

function NextChip({ at }: { at: StepAt }) {
  const next = at.next;
  if (!next) return null;
  const href = "tab" in next ? next.tab.href : moduleHref(next.module.key);
  const side = "tab" in next && at.alongside?.tab.key === next.tab.key && next.n > at.n;
  const label = "tab" in next ? `${side ? "Start alongside" : "Next"}: Step ${next.n}, ${next.tab.label}` : `Next: ${next.module.label}`;
  return (
    <Link href={href} className="chip g no-underline">
      {label} <Icon name="arrow" size={13} strokeWidth={2.4} />
    </Link>
  );
}

/** The bottom of a stepped page: the step you're on, the one before, the loop back, and a big card into the next one. */
export function StepNext() {
  const at = stepAt(usePathname());
  if (!at) return null;
  const { module: m, n, total, prev, next, alongside, loop } = at;
  const href = next ? ("tab" in next ? next.tab.href : moduleHref(next.module.key)) : undefined;
  // Step 1's next step runs beside it, so the card says "start it now" and names the step after both.
  const side = !!next && "tab" in next && alongside?.tab.key === next.tab.key && next.n > n;
  const after: StepRef | undefined = side ? (n + 1 < total ? { n: n + 2, tab: m.tabs[n + 1] } : undefined) : undefined;
  const prevSide = prev && alongside?.tab.key === prev.tab.key;
  return (
    <nav className="mt-10 flex flex-col gap-3" aria-label="Next step">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[12px] font-bold uppercase tracking-[.1em] text-[#7a888c]">{m.label} · Step {n} of {total}</span>
        <span className="flex gap-1" aria-hidden="true">
          {m.tabs.map((t, i) => <span key={t.key} className="h-2 w-6 rounded-full" style={{ background: i < n - 1 ? "var(--acc)" : i === n - 1 ? "var(--gold)" : "var(--line)" }} />)}
        </span>
        {prev ? (
          <Link href={prev.tab.href} className="ml-auto text-[13.5px] font-bold text-[var(--acc-ink)] no-underline hover:underline">← Step {prev.n}: {prev.tab.label}{prevSide ? " (runs alongside)" : ""}</Link>
        ) : null}
      </div>

      {loop ? (
        <Link href={loop.tab.href} className="group flex flex-wrap items-center gap-4 rounded-[18px] border-2 border-dashed border-[var(--gold-ink)] bg-[var(--gold-l)] p-5 no-underline">
          <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-[var(--gold)] text-[22px] font-extrabold text-[#4a3300]" aria-hidden="true">↺</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-bold text-[var(--gold-ink)]">{loop.when}? Back to step {loop.n}</span>
            <span className="mt-0.5 block text-[20px] font-bold text-[var(--ink)]">{loop.tab.label}</span>
            <span className="block text-[14px] text-[#5e4a1a]">{loop.tab.hint}</span>
          </span>
          <span className="btn gold transition group-hover:-translate-x-1">Back to step {loop.n}</span>
        </Link>
      ) : null}

      {next && href ? (
        <Link href={href} className="card dusk group flex flex-wrap items-center gap-4 !border-0 no-underline">
          <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-[var(--gold)] text-[18px] font-extrabold text-[#4a3300]" aria-hidden="true">
            {"tab" in next ? next.n : <Icon name={next.module.key} size={22} />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-bold text-[#8fb3b0]">
              {"tab" in next ? (side ? `Start it now, alongside this step · Step ${next.n} of ${total}` : `Next step · ${next.n} of ${total}`) : `Every day after that: ${next.module.label}`}
            </span>
            <span className="mt-0.5 block text-[22px] font-bold text-white">{"tab" in next ? next.tab.label : next.module.label}</span>
            <span className="block text-[14px] text-[#bcd2cf]">{"tab" in next ? next.tab.hint : next.module.purpose}</span>
          </span>
          <span className="btn gold transition group-hover:translate-x-1">Go <Icon name="arrow" size={15} strokeWidth={2.4} /></span>
        </Link>
      ) : null}

      {after ? (
        <Link href={after.tab.href} className="self-end text-[13.5px] font-bold text-[var(--acc-ink)] no-underline hover:underline">
          After that: Step {after.n}, {after.tab.label} →
        </Link>
      ) : null}
    </nav>
  );
}
