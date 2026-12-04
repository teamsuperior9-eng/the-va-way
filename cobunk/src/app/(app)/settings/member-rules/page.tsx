"use client";

// Settings › Member rules: the terms that are the same for every member. Written screening rules, each a kind of check
// CoBunk can read from the record (screening.ts; the fair-housing check runs on every rule, new or edited),
// the deposit, the notice period, and how long each stage should take before someone shows as stuck.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { updateSettings } from "@/lib/ops-fill";
import { uid } from "@/lib/ops";
import { DEFAULT_DAYS, DEFAULT_RATIO, DOC_LABEL, RULE_KINDS, docOf, kindOf, ratioOf, ruleProblem, type DocKey, type RuleKind, type ScreeningRule } from "@/lib/screening";
import { NumberField } from "@/components/ui";
import { NoticeDaysSetting } from "@/components/EndMembership";
import { STAGE, STAGES, type StageKey } from "@/lib/stages";
import { stageDaysOf } from "@/lib/lifecycle";
import { STAGE_COLOR } from "@/components/flow/FunnelBand";

function KindFields({ r, onChange }: { r: ScreeningRule; onChange: (patch: Partial<ScreeningRule>) => void }) {
  const kind = kindOf(r);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="field w-[220px] text-[12.5px]">How it&apos;s checked
        <select className="select !min-h-[34px] !py-1" value={kind} onChange={(e) => onChange({ kind: e.target.value as RuleKind })}>
          {RULE_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
        </select>
      </label>
      {kind === "income" ? (
        <label className="field w-[150px] text-[12.5px]">Times the bed price
          <input className="input !min-h-[34px]" type="number" min={1} max={5} step={0.5} value={ratioOf(r)} onChange={(e) => onChange({ ratio: Math.min(5, Math.max(1, Number(e.target.value) || DEFAULT_RATIO)) })} />
        </label>
      ) : kind === "document" ? (
        <label className="field w-[220px] text-[12.5px]">Which document
          <select className="select !min-h-[34px] !py-1" value={docOf(r)} onChange={(e) => onChange({ doc: e.target.value as DocKey })}>
            {(Object.keys(DOC_LABEL) as DocKey[]).map((d) => <option key={d} value={d}>{DOC_LABEL[d]}</option>)}
          </select>
        </label>
      ) : kind === "date" ? (
        <label className="field w-[190px] text-[12.5px]">Days after the bed is ready
          <input className="input !min-h-[34px]" type="number" min={0} max={120} value={r.days ?? DEFAULT_DAYS} onChange={(e) => onChange({ days: Math.min(120, Math.max(0, Math.round(Number(e.target.value)) || 0)) })} />
        </label>
      ) : null}
      <span className="faint pb-2 text-[12px]">{RULE_KINDS.find((k) => k.kind === kind)?.hint}</span>
    </div>
  );
}

function RuleRow({ r, n, canRemove, removeWhy }: { r: ScreeningRule; n: number; canRemove: boolean; removeWhy?: string }) {
  const { act } = useStore();
  const [text, setText] = useState(r.text);
  const problem = text !== r.text ? ruleProblem(text) : null;
  const patch = (p: Partial<ScreeningRule>) => act((s) => updateSettings(s, (x) => ({ ...x, screeningRules: x.screeningRules.map((y) => (y.id === r.id ? { ...y, kind: kindOf(y), ...p } : y)) })));
  const save = () => { if (text !== r.text && !ruleProblem(text)) patch({ text: text.trim() }); };
  return (
    <li className="flex flex-col gap-2 rounded-[14px] border border-[var(--line)] p-3">
      <div className="flex items-center gap-3">
        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-[9px] bg-[var(--mint)] text-[13px] font-extrabold text-[var(--acc-ink)]">{n}</span>
        <input className="input !min-h-[36px] flex-1" value={text} aria-label={`Rule ${n}`} aria-invalid={!!problem || undefined} onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
        <button className="btn sm ghost danger" disabled={!canRemove} title={removeWhy} onClick={() => act((s) => updateSettings(s, (x) => ({ ...x, screeningRules: x.screeningRules.filter((y) => y.id !== r.id) })))}>Remove</button>
      </div>
      {problem ? <p className="text-[13px] font-semibold text-[#9b1c1c]" role="alert">{problem} Not saved.</p> : null}
      <div className="pl-10"><KindFields r={r} onChange={patch} /></div>
    </li>
  );
}

export default function ScreeningRulesPage() {
  const { state, act } = useStore();
  const [draft, setDraft] = useState<ScreeningRule>({ id: "", text: "", kind: "review" });
  const rules = state.settings.screeningRules;
  const problem = draft.text ? ruleProblem(draft.text) : null;
  const inUse = (id: string) => state.placements.some((p) => p.status === "active" && p.screen[id]);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section className="card flex flex-col gap-4">
        <div>
          <h3>Your written screening rules</h3>
          <p className="muted mt-1 text-[14px]">Every applicant is checked against the same list. CoBunk reads what it can from the application, the documents and the bed, and shows what it decided from. Nobody is approved until every rule is met, and a &ldquo;no&rdquo; has to name a rule they don&apos;t meet.</p>
        </div>
        <ol className="flex flex-col gap-2">
          {rules.map((r, i) => (
            <RuleRow key={r.id} r={r} n={i + 1} canRemove={rules.length > 1 && !inUse(r.id)} removeWhy={inUse(r.id) ? "Someone is being screened with this rule" : rules.length <= 1 ? "Keep at least one rule" : undefined} />
          ))}
        </ol>
        <div className="flex flex-col gap-2 border-t border-[#eef2f0] pt-3">
          <label className="field">
            Add a rule
            <input className="input" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder="No evictions in the last 3 years" />
          </label>
          <KindFields r={draft} onChange={(p) => setDraft({ ...draft, ...p })} />
          {problem && draft.text.trim() ? <p className="text-[13px] font-semibold text-[#9b1c1c]" role="alert">{problem}</p> : null}
          <button className="btn self-start" disabled={!!problem || !draft.text.trim()} onClick={() => { act((s) => updateSettings(s, (x) => ({ ...x, screeningRules: [...x.screeningRules, { ...draft, id: uid("sr"), text: draft.text.trim() }] }))); setDraft({ id: "", text: "", kind: "review" }); }}>Add rule</button>
        </div>
      </section>

      <aside className="flex flex-col gap-4">
        <div className="card flex flex-col gap-3">
          <h3>Deposit</h3>
          <NumberField label="Deposit for every member" prefix="$" step={50} value={state.settings.deposit} onChange={(n) => act((s) => updateSettings(s, (x) => ({ ...x, deposit: n })))} hint="Held in a separate deposit account. The same amount for everyone." />
        </div>
        <div className="card flex flex-col gap-3">
          <h3>Notice to end a membership</h3>
          <NoticeDaysSetting compact />
          <p className="faint text-[12.5px]">The same for both sides, from your Member Agreement. House rules: <Link className="underline" href="/launch/rules">House rules poster</Link>.</p>
        </div>
        <StageTiming />
        <div className="card flex flex-col gap-2 text-[13.5px]">
          <h3>What CoBunk never asks</h3>
          <p className="muted">Diagnoses, medical records, religion, ethnicity or national origin. It won&apos;t take rules based on where income comes from: VA benefits, SSI, vouchers and program payments count the same as a paycheck. Assistance animals are always welcome.</p>
          <p className="muted">If someone needs a ground-floor room or another accommodation, note only that on their placement.</p>
          <p className="faint text-[12px]">General information, not legal advice. Check your state and city rules.</p>
        </div>
      </aside>
    </div>
  );
}

/** Days with no change before someone shows as stuck at a stage, on Members and Today. */
function StageTiming() {
  const { state, act } = useStore();
  const timed = STAGES.filter((d) => d.part === "joining");
  const set = (k: StageKey, n: number) => act((s) => updateSettings(s, (x) => {
    const stageDays = { ...(x.stageDays ?? {}) };
    if (n === STAGE[k].days) delete stageDays[k];
    else stageDays[k] = n;
    return { ...x, stageDays };
  }));
  return (
    <div id="timing" className="card flex flex-col gap-3 scroll-mt-6">
      <div>
        <h3>How long each stage should take</h3>
        <p className="muted mt-1 text-[13.5px]">After this many days with no change, the person shows as stuck on Members and Today.</p>
      </div>
      <ul className="flex flex-col gap-2">
        {timed.map((d) => (
          <li key={d.key} className="flex items-center gap-3">
            <span className="h-[10px] w-[10px] flex-none rounded-full" style={{ background: STAGE_COLOR[d.key] }} aria-hidden />
            <span className="flex-1 text-[14px] font-semibold">{d.label}<span className="faint block text-[12px] font-normal">{d.owner}</span></span>
            <label className="flex items-center gap-2 text-[13px]">
              <input className="input !min-h-[34px] !w-[70px] text-right" type="number" min={1} max={60} value={stageDaysOf(state, d.key)} aria-label={`Days at ${d.label}`} onChange={(e) => set(d.key, Math.min(60, Math.max(1, Math.round(Number(e.target.value)) || d.days)))} />
              days
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
