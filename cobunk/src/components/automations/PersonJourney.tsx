"use client";

// A person's automations, as tracks: for each workflow they're in, the steps they've passed, where
// they are now, and how many are left. With what was sent to them (by itself, by a person, or the
// AI's answers) and whether messages to them go by themselves or wait for a person.

import Link from "next/link";
import type { AutoMode, Person } from "@/lib/types";
import type { WorkflowRun, WorkflowStep } from "@/lib/workflow-types";
import { useStore } from "@/lib/store";
import { AUTO_MODE_LABEL, RUN_LABEL, STEP_INFO, describeStep, findStep, flatSteps, inProcess } from "@/lib/workflows";
import { updatePerson } from "@/lib/ops";
import { ago } from "@/components/ui";
import { useState } from "react";
import { RunControls, RunHistory, runNext } from "./RunControls";

const ended = (r: WorkflowRun) => r.status === "done" || r.status === "exited" || r.status === "failed";

function Track({ run }: { run: WorkflowRun }) {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const w = state.workflows.find((x) => x.id === run.workflowId);
  const steps: WorkflowStep[] = w?.published?.steps ?? w?.steps ?? [];
  const passedIds = [...new Set(run.log.map((e) => e.stepId).filter((id): id is string => !!id && id !== run.stepId))];
  const passed = passedIds.map((id) => findStep(steps, id)).filter((x): x is WorkflowStep => !!x);
  const here = !ended(run) && run.stepId ? findStep(steps, run.stepId) : undefined;
  const left = Math.max(0, flatSteps(steps).length - passed.length - (here ? 1 : 0));
  const shown = passed.slice(-3);
  return (
    <li className="pj-run">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-[13.5px]">{w?.name ?? "A workflow"}</b>
        <span className={`chip ${RUN_LABEL[run.status].tone}`}>{RUN_LABEL[run.status].text}</span>
        <span className="faint ml-auto text-[12px]">started {ago(run.startedAt)}</span>
        <button className="btn sm ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide history" : "History"}</button>
      </div>
      <p className={`text-[12.5px] ${run.status === "paused" || run.status === "held" || run.status === "failed" ? "font-semibold text-[var(--gold-ink,#7a5b00)]" : "faint"}`}>
        {run.status === "paused" || run.status === "held" ? `${run.why ?? ""} ` : ""}{runNext(state, run)}
      </p>
      <ol className="pj-track" aria-label={`${w?.name ?? "Workflow"} steps`}>
        {passed.length > shown.length ? <li className="pj-st more"><span className="pj-dot" />{passed.length - shown.length} earlier</li> : null}
        {shown.map((x) => <li key={x.id} className="pj-st done"><span className="pj-dot">✓</span>{describeStep(x, state).title}</li>)}
        {here ? <li className={`pj-st now ${STEP_INFO[here.type].tone}`}><span className="pj-dot" />{describeStep(here, state).title}{run.until ? <span className="faint block text-[11px]">until {new Date(run.until).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span> : null}</li> : null}
        {!ended(run) && left ? <li className="pj-st next"><span className="pj-dot" />{left} more</li> : null}
        {ended(run) ? <li className="pj-st end"><span className="pj-dot">■</span>{run.why ?? "Finished"}</li> : null}
      </ol>
      <RunControls run={run} compact />
      {open ? <RunHistory run={run} /> : null}
    </li>
  );
}

export function PersonJourney({ p }: { p: Person }) {
  const { state, act } = useStore();
  const mode: AutoMode = p.autoMode ?? "on";
  const runs = state.workflowRuns.filter((r) => r.subject.personId === p.id).sort((a, b) => (ended(a) === ended(b) ? (a.startedAt < b.startedAt ? 1 : -1) : ended(a) ? 1 : -1)).slice(0, 6);
  const sends = state.toSend.filter((t) => t.personId === p.id).sort((a, b) => ((a.doneAt ?? a.createdAt) < (b.doneAt ?? b.createdAt) ? 1 : -1)).slice(0, 5);
  const auto = inProcess(state, p, new Date().toISOString()) && mode !== "off" && mode !== "drafts";
  const stopped = p.unsubscribed;
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto">Their automations</h3>
        <span className={`pj-mode ${stopped ? "off" : auto ? "on" : ""}`}>{stopped ? "Asked not to be contacted" : auto ? "Messages go by themselves" : "Messages wait for a person"}</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="pj-seg" role="radiogroup" aria-label={`Automations for ${p.name}`}>
          {(Object.keys(AUTO_MODE_LABEL) as AutoMode[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={mode === k} className={mode === k ? "on" : ""} onClick={() => act((s) => updatePerson(s, p.id, { autoMode: k === "on" ? undefined : k }))}>{AUTO_MODE_LABEL[k].label}</button>
          ))}
        </div>
        <span className="faint text-[12px]">{AUTO_MODE_LABEL[mode].hint} Whatever the setting, an automation won&apos;t send a message your team sent them by hand in the last 14 days.</span>
      </div>
      <p className="faint text-[12.5px]">{mode === "off" ? `Automations are off for ${p.name.split(" ")[0]}.` : stopped ? "Nothing goes to them by itself or from a draft." : auto ? `${p.name.split(" ")[0]} is already working with you, so Send steps and the AI's routine answers go to them by themselves.${p.textOk ? "" : " No texts: they haven't agreed to texts."}` : `${p.name.split(" ")[0]} is new to you, so every message to them is a draft in To send.`}</p>
      {runs.length ? <ul className="flex flex-col gap-3">{runs.map((r) => <Track key={r.id} run={r} />)}</ul> : <p className="faint text-sm">Not in any workflow yet.</p>}
      {sends.length ? (
        <div className="flex flex-col gap-1.5 border-t border-[var(--line)] pt-2">
          {sends.map((t) => (
            <div key={t.id} className="flex items-center gap-2 text-[12.5px]">
              <span className={`au-dot ${t.status === "failed" ? "r" : t.status === "waiting" || t.status === "queued" ? "a" : ""}`} />
              <span className="min-w-0 flex-1 truncate">{t.doc ? "Document" : t.channel === "text" ? "Text" : "Email"}{t.subject ? `: ${t.subject}` : `: ${t.body.slice(0, 50)}`}</span>
              <span className="faint flex-none">{t.status === "sent" ? (t.replyTo ? "AI answered" : t.auto ? "went by itself" : "sent") : t.status === "queued" ? "going out" : t.status === "waiting" ? "waiting for you" : t.status === "failed" ? "didn't send" : "skipped"} · {ago(t.doneAt ?? t.createdAt)}</span>
            </div>
          ))}
          <Link className="text-[12.5px] font-semibold" href="/automations?s=waiting">Open To send</Link>
        </div>
      ) : null}
    </section>
  );
}
