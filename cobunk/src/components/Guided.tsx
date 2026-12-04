"use client";

// Building blocks shared by the guided workspaces (launches and placements):
// the step rail, the "what this step needs" panel, tasks and notes.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Activity, Task } from "@/lib/types";
import type { Need } from "@/lib/flow";
import { useStore } from "@/lib/store";
import { toggleTask } from "@/lib/ops";
import { Icon } from "./Icon";
import { ago, dueLabel } from "./ui";

const SRC_LABEL = { record: "From records", needed: "You add", calculated: "Worked out" } as const;

/** On phones a step rail is one sideways-scrolling row (.rail in globals.css): keep the current step in view. */
export function useRailScroll(current: number) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const ol = ref.current;
    const li = ol?.children[current] as HTMLElement | undefined;
    if (!ol || !li || ol.scrollWidth <= ol.clientWidth) return;
    ol.scrollLeft += li.getBoundingClientRect().left - ol.getBoundingClientRect().left - 16;
  }, [current]);
  return ref;
}

export function StepRail({ steps, completed, current, onPick, disabled, label, cols = "lg:grid-cols-8" }: { steps: { key: string; title: string; owner: string }[]; completed: number[]; current: number; onPick: (i: number) => void; disabled?: boolean; label: string; cols?: string }) {
  const ref = useRailScroll(current);
  return (
    <ol ref={ref} className={`rail grid grid-cols-2 gap-2 sm:grid-cols-4 ${cols}`} aria-label={label}>
      {steps.map((s, i) => {
        const done = completed.includes(i);
        const cur = i === current;
        return (
          <li key={s.key}>
            <button
              className={`flex h-full w-full items-center gap-3 rounded-[16px] border p-3 text-left transition ${cur ? "border-[var(--acc)] bg-white shadow-[0_8px_20px_-12px_rgba(11,122,85,.6)]" : "border-[var(--line)] bg-white/60 hover:bg-white"}`}
              onClick={() => onPick(i)}
              disabled={disabled}
              aria-current={cur ? "step" : undefined}
            >
              <span className={`flex h-8 w-8 flex-none items-center justify-center rounded-[10px] text-[13px] font-extrabold ${done ? "bg-[var(--acc)] text-white" : cur ? "bg-[var(--gold)] text-[#4a3300]" : "bg-[#eef2f0] text-[#7a888c]"}`}>
                {done ? <Icon name="check" size={16} strokeWidth={3} /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className="line-clamp-2 block text-[13.5px] font-bold leading-tight" title={s.title}>{s.title}</span>
                <span className="faint block text-[11.5px] font-semibold">{s.owner}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function NeedsPanel({ needs, tried, automatic, link, children }: { needs: Need[]; tried: boolean; automatic: string[]; link?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <div className="card flex flex-col gap-3">
      <h3>What this step needs</h3>
      <ul className="flex flex-col gap-2">
        {needs.map((n) => (
          <li key={n.label} className={`flex items-center gap-3 rounded-[12px] p-2 ${tried && !n.ok ? "bg-[#fff4f2] ring-1 ring-[#f3c2bb]" : ""}`}>
            <span className={`flex h-6 w-6 flex-none items-center justify-center rounded-full ${n.ok ? "bg-[var(--acc)] text-white" : "border-2 border-dashed border-[#c6d3ce]"}`} aria-hidden="true">
              {n.ok ? <Icon name="check" size={13} strokeWidth={3} /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold">{n.label}</span>
              <span className="faint block truncate text-[12.5px]">{n.value || "Not yet"}</span>
            </span>
            <span className={`src ${n.source}`}>{SRC_LABEL[n.source]}</span>
          </li>
        ))}
      </ul>
      <div className="rounded-[14px] bg-[#f4f8f6] p-3">
        <div className="text-[12px] font-bold uppercase tracking-[.08em] text-[#7a888c]">When you finish, CoBunk will</div>
        <ul className="mt-2 flex flex-col gap-1 text-[13.5px]">
          {automatic.map((a) => <li key={a} className="flex gap-2"><span className="text-[var(--acc)]">✓</span>{a}</li>)}
        </ul>
      </div>
      {link ? <Link href={link.href} className="text-[13.5px] font-bold text-[var(--acc-ink)]">{link.label} →</Link> : null}
      {children}
    </div>
  );
}

export function TaskBox({ title, tasks }: { title: string; tasks: Task[] }) {
  const { act } = useStore();
  return (
    <div className="card flex flex-col gap-3">
      <h3>{title}</h3>
      {tasks.length ? (
        <ul className="flex flex-col gap-2">
          {tasks.slice(-6).map((t) => (
            <li key={t.id}>
              <label className="check">
                <input type="checkbox" checked={t.done} onChange={() => act((s) => toggleTask(s, t.id))} />
                <span className={t.done ? "faint line-through" : ""}>
                  {t.title}
                  <span className="faint block text-[12px]">{t.owner} · {t.done ? "Done" : dueLabel(t.due).text}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : <p className="faint text-sm">Tasks appear here as you finish steps.</p>}
    </div>
  );
}

/** Notes, with the recent history beside them. Leave out `log` where the page already shows the full history. */
export function NotesHistory({ log, onSave, savedText }: { log?: Activity[]; onSave: (text: string) => void; savedText: string }) {
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  return (
    <section className={`card grid gap-5 ${log ? "md:grid-cols-2" : ""}`}>
      <div className="flex flex-col gap-3">
        <h3>Notes</h3>
        <textarea className="textarea" value={note} onChange={(e) => { setNote(e.target.value); setSaved(false); }} placeholder="Anything the next person should know…" aria-label="New note" />
        <div className="flex items-center gap-3">
          <button className="btn" disabled={!note.trim()} onClick={() => { onSave(note); setNote(""); setSaved(true); }}>Save note</button>
          {saved ? <span className="faint text-[13px]" role="status">{savedText}</span> : null}
        </div>
      </div>
      {log ? (
        <div className="flex flex-col gap-3">
          <h3>History</h3>
          <ul className="flex flex-col gap-2">
            {log.slice(0, 8).map((a) => <li key={a.id} className="text-[13.5px]"><span className="faint">{ago(a.at)} ·</span> {a.text}</li>)}
            {!log.length ? <li className="faint text-sm">Nothing yet.</li> : null}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** A tidy yes/no checklist row bound to a record's checks. */
export function CheckRow({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <li className={`rounded-[14px] border p-3 ${checked ? "border-[#bfe5d3] bg-[#f1faf5]" : "border-[var(--line)] bg-white"}`}>
      <label className="check">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span>
          {label}
          {hint ? <span className="faint block text-[12.5px]">{hint}</span> : null}
        </span>
      </label>
    </li>
  );
}
