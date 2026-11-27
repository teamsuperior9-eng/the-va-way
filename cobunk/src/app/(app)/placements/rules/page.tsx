"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { updateSettings } from "@/lib/ops-fill";
import { uid } from "@/lib/ops";
import { NumberField } from "@/components/ui";

// Words that would make a rule about who someone is, or where their income comes from, rather than what they can do.
const BLOCKED = /\b(section\s*8|vouchers?|ssi|ssdi|disabilit|welfare|benefits? only|religio|christian|muslim|jewish|race|ethnic|national origin|immigra|pregnan|children|kids|famil|married|gender|\bsex\b|years old|diagnos|mental|medical|wheelchair)/i;

export default function ScreeningRulesPage() {
  const { state, act } = useStore();
  const [draft, setDraft] = useState("");
  const rules = state.settings.screeningRules;
  const blocked = BLOCKED.test(draft);
  const inUse = (id: string) => state.placements.some((p) => p.status === "active" && p.screen[id]);

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <section className="card flex flex-col gap-4">
        <div>
          <h3>Your written screening rules</h3>
          <p className="muted mt-1 text-[14px]">Every applicant is screened against the same list. A &ldquo;no&rdquo; has to name one of these rules, and CoBunk saves it on the record.</p>
        </div>
        <ol className="flex flex-col gap-2">
          {rules.map((r, i) => (
            <li key={r.id} className="flex items-center gap-3 rounded-[14px] border border-[var(--line)] p-3">
              <span className="flex h-7 w-7 flex-none items-center justify-center rounded-[9px] bg-[var(--mint)] text-[13px] font-extrabold text-[var(--acc-ink)]">{i + 1}</span>
              <input className="input !min-h-[36px] flex-1" value={r.text} aria-label={`Rule ${i + 1}`} onChange={(e) => {
                const text = e.target.value;
                act((s) => updateSettings(s, (x) => ({ ...x, screeningRules: x.screeningRules.map((y) => (y.id === r.id ? { ...y, text } : y)) })));
              }} />
              <button className="btn sm ghost danger" disabled={rules.length <= 1 || inUse(r.id)} title={inUse(r.id) ? "Someone is being screened with this rule" : undefined} onClick={() => act((s) => updateSettings(s, (x) => ({ ...x, screeningRules: x.screeningRules.filter((y) => y.id !== r.id) })))}>Remove</button>
            </li>
          ))}
        </ol>
        <div className="flex flex-col gap-2">
          <label className="field">
            Add a rule
            <input className="input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="No evictions in the last 3 years" />
          </label>
          {blocked ? <p className="text-[13px] font-semibold text-[#9b1c1c]" role="alert">This rule looks like it&apos;s about who someone is or where their income comes from. Rules can only be about things like income amount, rental history and following the house rules.</p> : null}
          <button className="btn self-start" disabled={!draft.trim() || blocked} onClick={() => { act((s) => updateSettings(s, (x) => ({ ...x, screeningRules: [...x.screeningRules, { id: uid("sr"), text: draft.trim() }] }))); setDraft(""); }}>Add rule</button>
        </div>
      </section>

      <aside className="flex flex-col gap-4">
        <div className="card flex flex-col gap-3">
          <h3>Deposit</h3>
          <NumberField label="Deposit for every member" prefix="$" step={50} value={state.settings.deposit} onChange={(n) => act((s) => updateSettings(s, (x) => ({ ...x, deposit: n })))} hint="Held in a separate deposit account. The same amount for everyone." />
        </div>
        <div className="card flex flex-col gap-2 text-[13.5px]">
          <h3>What CoBunk never asks</h3>
          <p className="muted">Diagnoses, medical records, religion, ethnicity or national origin. It won&apos;t take rules based on where income comes from: VA benefits, SSI, vouchers and program payments count the same as a paycheck.</p>
          <p className="muted">If someone needs a ground-floor room or another accommodation, note only that on their placement.</p>
          <p className="faint text-[12px]">General information, not legal advice. Check your state and city rules.</p>
        </div>
      </aside>
    </div>
  );
}
