"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AREA_LABEL, MODULES, STAGES, locate, moduleHref, stepAt } from "@/lib/arch";
import { Icon } from "./Icon";
import { StepHeader } from "./StepRail";

/** The strip at the top of every screen: which stage you're in, what this module is for, who owns it, and what comes next. */
export function ModuleTabs() {
  const pathname = usePathname();
  const { module: m, tab } = locate(pathname);
  const next = m.next ? MODULES[m.next] : undefined;
  const area = STAGES.find((s) => s.key === m.area);
  // A stepped module (Open & fill houses) shows its numbered steps instead of tabs.
  const at = stepAt(pathname);
  if (at) return <StepHeader at={at} />;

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
          <span className="chip">Run by: {m.owner}</span>
          {next ? (
            <Link href={moduleHref(next.key)} className="chip g no-underline">
              Next: {next.label} <Icon name="arrow" size={13} strokeWidth={2.4} />
            </Link>
          ) : null}
        </div>
      </div>
      <div className="mt-4 flex items-end gap-3">
        <div>
          <div className="text-[12px] font-bold uppercase tracking-[.1em] text-[#7a888c]">{area ? `${area.n} · ${area.label}` : AREA_LABEL[m.area]}</div>
          <h1 className="mt-1">{m.label}</h1>
          <p className="muted mt-1 text-[15px]">{m.purpose}</p>
        </div>
      </div>
      {m.tabs.length > 1 ? (
        <nav className="mtabs" aria-label={`${m.label} sections`}>
          {m.tabs.map((t) => (
            <Link key={t.key} href={t.href} className={`mtab ${tab?.key === t.key ? "on" : ""}`} aria-current={tab?.key === t.key ? "page" : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}
