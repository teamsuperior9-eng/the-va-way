"use client";

// One contact's run through a workflow: where it is, why, what's next, and the controls (pause,
// pick up again, skip this step, start over, take out). Every change is logged with who made it.
// Used by a workflow's Contacts panel and by a contact's "Their automations" card.

import { useState } from "react";
import type { WorkflowRun } from "@/lib/workflow-types";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { describeStep, findStep } from "@/lib/workflows";
import { exitRun, pauseRun, restartRun, resumeRun, skipRunStep } from "@/lib/ops-automations";
import { addDays, dayString } from "@/lib/ops";

const ended = (r: WorkflowRun) => r.status === "done" || r.status === "exited" || r.status === "failed";
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** "Next: Send an email · Tue, Dec 2, 9:00 AM", or why it's stopped. */
export function runNext(state: ReturnType<typeof useStore>["state"], r: WorkflowRun): string {
  if (r.status === "done") return "Finished.";
  if (ended(r)) return r.why ?? "Ended.";
  const w = state.workflows.find((x) => x.id === r.workflowId);
  const x = findStep(w?.published?.steps ?? [], r.stepId);
  const step = x ? describeStep(x, state).title : "the next step";
  if (r.status === "paused") return r.nextAt ? `Paused. Picks up at “${step}” on ${when(r.nextAt)}.` : `Paused at “${step}” until someone picks it up again.`;
  if (w && w.status !== "live") return `The workflow is ${w.status}. It waits at “${step}”.`;
  if (state.settings.automations?.paused) return `Every automation is paused. It waits at “${step}”.`;
  if (r.status === "waiting" && x?.type === "wait_for") return `Waiting at “${step}”${r.until ? ` until ${when(r.until)}` : ""}.`;
  if (r.nextAt) return `Next: “${step}” ${when(r.nextAt)}.`;
  return `Next: “${step}”, within a few minutes.`;
}

type Ask = null | "pause" | "stop";

export function RunControls({ run, compact = false }: { run: WorkflowRun; compact?: boolean }) {
  const { state, act } = useStore();
  const acc = useAccount();
  const by = acc?.me?.name ?? state.org.ownerName ?? undefined;
  const [ask, setAsk] = useState<Ask>(null);
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState<"" | "1" | "3" | "7">("3");
  const w = state.workflows.find((x) => x.id === run.workflowId);
  if (ended(run)) {
    return w?.status === "live" && w.published ? (
      <div className="flex flex-wrap gap-1.5">
        <button className="btn sm ghost" title="Runs it again from the first step. Messages it already sent won't go again." onClick={() => act((s, now) => restartRun(s, run.id, by, now))}>Start over</button>
      </div>
    ) : null;
  }
  const paused = run.status === "paused" || run.status === "held";
  const close = () => { setAsk(null); setReason(""); };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1.5">
        {paused
          ? <button className="btn sm" onClick={() => act((s, now) => resumeRun(s, run.id, by, now))}>Pick up again</button>
          : <button className={`btn sm ${ask === "pause" ? "pri" : ""}`} onClick={() => setAsk(ask === "pause" ? null : "pause")}>Pause</button>}
        {run.stepId ? <button className="btn sm ghost" title="Skips the step it's on (a wait, or a message that hasn't gone) and moves to the next one." onClick={() => act((s, now) => skipRunStep(s, run.id, by, now))}>Skip this step</button> : null}
        {!compact && w?.status === "live" ? <button className="btn sm ghost" title="Runs it again from the first step. Messages it already sent won't go again." onClick={() => act((s, now) => restartRun(s, run.id, by, now))}>Start over</button> : null}
        <button className={`btn sm ghost danger ${ask === "stop" ? "on" : ""}`} onClick={() => setAsk(ask === "stop" ? null : "stop")}>Take out</button>
      </div>
      {ask ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[12px] bg-[var(--gold-l)] px-3 py-2 text-[12.5px]">
          {ask === "pause" ? (
            <select className="input !h-8 !w-auto !py-0 text-[12.5px]" aria-label="Pause for how long" value={until} onChange={(e) => setUntil(e.target.value as typeof until)}>
              <option value="1">For 1 day</option>
              <option value="3">For 3 days</option>
              <option value="7">For a week</option>
              <option value="">Until I pick it up</option>
            </select>
          ) : <span className="font-semibold">Nothing more from this workflow goes to them. Messages it hasn&apos;t sent are skipped.</span>}
          <input className="input !h-8 min-w-[160px] flex-1 text-[12.5px]" placeholder="Why (optional, kept in its history)" value={reason} maxLength={140} onChange={(e) => setReason(e.target.value)} />
          <button className="btn sm" onClick={close}>Cancel</button>
          <button className={`btn sm ${ask === "stop" ? "danger" : "pri"}`} onClick={() => {
            if (ask === "pause") act((s, now) => pauseRun(s, run.id, { until: until ? `${addDays(dayString(new Date(now)), Number(until))}T13:00:00.000Z` : undefined, reason, by }, now));
            else act((s, now) => exitRun(s, run.id, now, { reason, by }));
            close();
          }}>{ask === "pause" ? "Pause" : "Take out"}</button>
        </div>
      ) : null}
    </div>
  );
}

/** What happened, newest first, with who did it. */
export function RunHistory({ run, max = 12 }: { run: WorkflowRun; max?: number }) {
  const rows = [...run.log].reverse().slice(0, max);
  return (
    <ol className="flex flex-col gap-1 border-l-2 border-[var(--line)] pl-3 text-[12px]">
      {rows.map((e, i) => (
        <li key={i} className="relative">
          <span className="absolute -left-[17px] top-[5px] h-2 w-2 rounded-full bg-[var(--line)]" style={i === 0 ? { background: "var(--acc)" } : undefined} />
          <span className="faint tabular-nums">{new Date(e.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
          {" · "}{e.text}{e.by ? <span className="faint"> ({e.by})</span> : null}
        </li>
      ))}
      {run.log.length > max ? <li className="faint">{run.log.length - max} earlier</li> : null}
    </ol>
  );
}
