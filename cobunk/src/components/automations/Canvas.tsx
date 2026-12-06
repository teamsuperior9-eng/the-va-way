"use client";

// The workflow canvas: the trigger on top, then each step as a card, with + between them and two
// paths side by side for Wait for and If / else.

import { Fragment } from "react";
import type { Goal, Trigger, WorkflowStep } from "@/lib/workflow-types";
import { STEP_INFO, goalLabel, TRIGGERS, describeStep, describeTrigger, type FlowStats, type Place, type StepTone } from "@/lib/workflows";
import { useStore } from "@/lib/store";

const TONE: Record<StepTone, [string, string, string]> = {
  trig: ["#ecebfb", "#5b4fc4", "M13 2L4 14h7l-1 8 9-12h-7z"],
  wait: ["#fdf1d8", "#b7791f", "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18"],
  send: ["#ddf1e8", "#119a6c", "M4 5h16v11H8l-4 4z"],
  office: ["#fbeae3", "#d4613a", "M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"],
  lead: ["#e4f0fa", "#2f7fc1", "M4 7h16M4 12h10M4 17h6"],
  task: ["#fbeae3", "#d4613a", "M9 11l3 3 8-8M20 12v7H4V5h11"],
  check: ["#e4e9fb", "#2b45a8", "M6 3v12M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9"],
  end: ["#eef2f0", "#5e6e73", "M6 6h12v12H6z"],
};

export function StepIcon({ tone }: { tone: StepTone }) {
  const [bg, fg, d] = TONE[tone];
  return (
    <span className="au-ib" style={{ background: bg, color: fg }}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
    </span>
  );
}

/** Shows {{fields}} as tokens. */
export function Tokens({ text }: { text: string }) {
  const parts = text.split(/(\{\{\s*[a-z_]+\s*\}\})/g);
  return <>{parts.map((p, i) => (/^\{\{/.test(p) ? <span key={i} className="au-tok">{p.replace(/\s/g, "")}</span> : <Fragment key={i}>{p}</Fragment>))}</>;
}

/** On a message card: whether it goes by itself, or waits for a person. */
type Badge = "itself" | "draft";

function Card({ tone, kind, title, summary, foot, sel, trig, badge, onClick }: { tone: StepTone; kind: string; title: string; summary?: string; foot?: string; sel: boolean; trig?: boolean; badge?: Badge; onClick: () => void }) {
  return (
    <button type="button" className={`au-st ${sel ? "sel" : ""} ${trig ? "trig" : ""}`} onClick={onClick} aria-pressed={sel}>
      <div style={{ height: 4, background: TONE[tone][1] }} />
      <div className="flex gap-2.5 px-3 py-2.5">
        <StepIcon tone={tone} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5"><span className="au-k">{kind}</span>{badge ? <span className={`au-badge ${badge}`}>{badge === "itself" ? "Goes by itself" : "Draft for you"}</span> : null}</div>
          <div className="text-[13.5px] font-bold leading-snug">{title}</div>
          {summary ? <div className="mt-0.5 text-[12px] leading-[1.45] text-[var(--muted)]"><Tokens text={summary} /></div> : null}
        </div>
      </div>
      {foot ? <div className="border-t border-[var(--line)] px-3 py-1.5 text-[11.5px] tabular-nums text-[var(--muted)]">{foot}</div> : null}
    </button>
  );
}

function Plus({ onAdd, label }: { onAdd: () => void; label: string }) {
  return <button type="button" className="au-plus" onClick={onAdd} aria-label={label} title={label}>+</button>;
}

type Props = {
  trigger: Trigger;
  goals: Goal[];
  steps: WorkflowStep[];
  sel: string | null;
  onSelect: (id: string) => void;
  onAdd: (at: Place) => void;
  stats?: FlowStats;
};

export function Canvas({ trigger, goals, steps, sel, onSelect, onAdd, stats }: Props) {
  const { state } = useStore();
  let n = 0;
  const numbers = new Map<string, number>();
  const number = (list: WorkflowStep[]) => list.forEach((x) => { numbers.set(x.id, ++n); number(x.yes ?? []); number(x.no ?? []); });
  number(steps);
  const foot = (id: string) => {
    if (!stats) return undefined;
    const here = stats.here[id] ?? 0;
    const done = stats.passed[id] ?? 0;
    const parts = [here ? `${here} here now` : "", done ? `${done} done` : ""].filter(Boolean);
    return parts.length ? parts.join(" · ") : "No one yet";
  };
  const on = goals.filter((g) => g.on).map((g) => goalLabel(g.kind, trigger).toLowerCase());

  const list = (items: WorkflowStep[], parentId?: string, path?: "yes" | "no") => (
    <>
      {items.map((x, i) => {
        const info = STEP_INFO[x.type];
        const d = describeStep(x, state);
        const isDraft = x.type === "draft_text" || x.type === "draft_email";
        const isSend = x.type === "send_text" || x.type === "send_email" || x.type === "send_document";
        const draft = isDraft && stats ? stats.waitingDrafts : 0;
        const going = isSend && stats ? [stats.queued ? `${stats.queued} going out` : "", stats.sendFailed ? `${stats.sendFailed} didn't send` : ""].filter(Boolean).join(" · ") : "";
        return (
          <Fragment key={x.id}>
            <Card tone={info.tone} kind={`${info.kind} · step ${numbers.get(x.id)}`} title={d.title} summary={d.summary} badge={isSend ? "itself" : isDraft ? "draft" : undefined}
              foot={draft ? `${foot(x.id)} · ${draft} waiting for you` : going ? `${foot(x.id)} · ${going}` : foot(x.id)} sel={sel === x.id} onClick={() => onSelect(x.id)} />
            {info.paths ? (
              <div className="au-split">
                {(["yes", "no"] as const).map((p, k) => (
                  <div key={p} className="au-col">
                    <div className="au-vl" />
                    <span className="au-port" style={k === 0 ? { background: "var(--mint)", color: "#0b5c41" } : { background: "#fdf1d8", color: "#7a4f0e" }}>{info.paths![k]}</span>
                    {list(x[p] ?? [], x.id, p)}
                    <div className="au-vl" />
                    <Plus onAdd={() => onAdd({ parentId: x.id, path: p, index: (x[p] ?? []).length })} label={`Add a step on the “${info.paths![k]}” path`} />
                  </div>
                ))}
              </div>
            ) : i < items.length - 1 ? (
              <>
                <div className="au-vl" />
                <Plus onAdd={() => onAdd({ parentId, path, index: i + 1 })} label={`Add a step after step ${numbers.get(x.id)}`} />
                <div className="au-vl" />
              </>
            ) : null}
          </Fragment>
        );
      })}
    </>
  );

  const last = steps[steps.length - 1];
  const endsWithPaths = !!last && !!STEP_INFO[last.type].paths;

  return (
    <div className="au-canvas">
      <div className="au-tree">
        <Card
          trig tone="trig" kind="Starts when" title={describeTrigger(trigger, state)} sel={sel === "trigger"} onClick={() => onSelect("trigger")}
          summary={`${TRIGGERS[trigger.kind]?.hint ?? ""}${on.length ? ` Goal: stops when ${on.join(", ")}.` : ""}`}
          foot={stats ? `${stats.started} started · ${stats.active} in progress · ${stats.done} finished · ${stats.exited} ended early${stats.failed ? ` · ${stats.failed} failed` : ""}` : undefined}
        />
        <div className="au-vl" />
        <Plus onAdd={() => onAdd({ index: 0 })} label="Add a step at the start" />
        {steps.length ? <div className="au-vl" /> : null}
        {list(steps)}
        {steps.length && !endsWithPaths ? <><div className="au-vl" /><Plus onAdd={() => onAdd({ index: steps.length })} label="Add a step at the end" /></> : null}
        <div className="au-end">End of workflow</div>
      </div>
    </div>
  );
}
