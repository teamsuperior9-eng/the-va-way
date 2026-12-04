"use client";

// "Skip it? Why?": asked when someone moves past a step with unfinished items. The reason is
// required; it's saved on the record with what was left (lib/step-skips.ts).

import { useCallback, useId, useRef, useState } from "react";

export type SkipAsk = { steps: { title: string; missing: string[] }[] };

export function useSkipAsk() {
  const [ask, setAsk] = useState<SkipAsk | null>(null);
  const done = useRef<((reason: string | null) => void) | null>(null);
  const open = useCallback((a: SkipAsk) => new Promise<string | null>((resolve) => { done.current = resolve; setAsk(a); }), []);
  const close = (reason: string | null) => { done.current?.(reason); done.current = null; setAsk(null); };
  const node = ask ? <SkipDialog ask={ask} onClose={close} /> : null;
  return { ask: open, node };
}

function SkipDialog({ ask, onClose }: { ask: SkipAsk; onClose: (reason: string | null) => void }) {
  const [reason, setReason] = useState("");
  const id = useId();
  const one = ask.steps.length === 1;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgba(20,37,46,.45)] p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(null); }}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        className="card flex max-h-[90vh] w-full max-w-[520px] flex-col gap-3 overflow-y-auto"
        onSubmit={(e) => { e.preventDefault(); if (reason.trim()) onClose(reason.trim()); }}
        onKeyDown={(e) => { if (e.key === "Escape") onClose(null); }}
      >
        <h3 id={`${id}-t`}>Skip it? Why?</h3>
        <p className="muted text-[14px]">{one ? <>&ldquo;{ask.steps[0].title}&rdquo; isn&apos;t finished.</> : "These steps aren't finished."} What&apos;s left stays on Today until it&apos;s done.</p>
        {ask.steps.map((s) => (
          <div key={s.title} className="rounded-[12px] bg-[#fff4f2] p-3 ring-1 ring-[#f3c2bb]">
            {!one ? <b className="block text-[13.5px]">{s.title}</b> : null}
            <ul className="ml-4 list-disc text-[13.5px]">{s.missing.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        ))}
        <label className="field">Why are you skipping {one ? "it" : "them"}?
          <textarea className="textarea" autoFocus value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="The owner wants to sign first and tour after" required />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn" onClick={() => onClose(null)}>Go back and finish it</button>
          <button className="btn pri" disabled={!reason.trim()}>Skip and log why</button>
        </div>
      </form>
    </div>
  );
}
