"use client";

// The operating manual's checks for the step on screen (lib/book-checks.ts), as tick boxes.

import type { BookCheck } from "@/lib/book-checks";
import { CheckRow } from "@/components/Guided";

export function BookChecks({ checks, values, onChange, skipped }: { checks: BookCheck<never>[]; values: Record<string, boolean> | undefined; onChange: (key: string, v: boolean) => void; skipped?: { reason: string } }) {
  if (!checks.length) return null;
  return (
    <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto">Don&apos;t skip these</h3>
        {skipped ? <span className="chip r" title={skipped.reason}>Skipped: {skipped.reason}</span> : null}
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {checks.map((c) => (
          <CheckRow key={c.key} label={c.label} hint={`Chapter ${c.ch}${c.optional ? " · if it applies" : ""}`} checked={!!values?.[c.key]} onChange={(v) => onChange(c.key, v)} />
        ))}
      </ul>
    </div>
  );
}
