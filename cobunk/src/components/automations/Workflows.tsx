"use client";

// Workflows: your own and the built-in ones on the left; the selected one's canvas, toolbar and
// step drawer on the right. Edits stay in this draft until Save draft; Publish makes them live.

import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { useAccount } from "@/lib/cloud/auth";
import { uid } from "@/lib/ops";
import type { Workflow, WorkflowStep } from "@/lib/workflow-types";
import {
  AUDIENCES, BUILT_INS, CORE_AUTOMATIONS, runId, startByHand, flatSteps, RUN_LABEL, TEMPLATES, builtInId, automationSettings, checkWorkflow, describeStep, describeTrigger, liveOverlap, findStep, flowStats, insertStep, newStep, removeStep, testRun, updateStep,
  type Place, type TestLine, type TestOptions,
} from "@/lib/workflows";
import { addWorkflow, updateAutomationSettings, duplicateWorkflow, publishWorkflow, removeWorkflow, resumeWorkflow, saveWorkflowDraft, setBuiltIn, setWorkflowStatus, type WorkflowDraft } from "@/lib/ops-automations";
import { RunControls, RunHistory, runNext } from "./RunControls";
import { companyValues } from "@/lib/company-profile";
import { AUDIENCE_LABEL, audiencePeople } from "@/lib/grow";
import type { Audience } from "@/lib/types";
import { todayString } from "@/lib/money";
import { followTarget, nudgeSettings } from "@/lib/follow-ups";
import { workflowGaps } from "@/lib/provider-gaps";
import { useConnected } from "./useConnected";
import { ago, fmtDate, useToast } from "@/components/ui";
import { Canvas } from "./Canvas";
import { AddStep, StepDrawer, TriggerDrawer } from "./StepDrawer";
import { Toggle } from "./Sections";
import { useAutoScope } from "./scope";
import { AUTO_SCOPE, triggerInScope } from "@/lib/auto-scope";

const PILL: Record<Workflow["status"], { text: string; tone: string }> = { live: { text: "Live", tone: "g" }, draft: { text: "Draft", tone: "b" }, paused: { text: "Paused", tone: "y" }, archived: { text: "Archived", tone: "" } };

export function WorkflowsView({ open, setOpen }: { open: string | null; setOpen: (id: string | null) => void }) {
  const { state, act } = useStore();
  const acc = useAccount();
  const toast = useToast();
  const [gallery, setGallery] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const scope = useAutoScope();
  const fits = (w: Workflow) => triggerInScope(scope, w.published?.trigger ?? w.trigger);
  const builtIns = BUILT_INS.filter((b) => triggerInScope(scope, b.trigger));
  const mine = state.workflows.filter((w) => w.status !== "archived" && !w.builtIn && fits(w));
  const live = mine.filter((w) => w.status === "live" || w.status === "paused");
  const drafts = mine.filter((w) => w.status === "draft");
  const archived = state.workflows.filter((w) => w.status === "archived" && fits(w));
  const current = state.workflows.find((w) => w.id === open) ?? (gallery || preview ? undefined : mine[0]);
  const nudgesHere = triggerInScope(scope, { kind: "lead_messaged" });
  const nudges = nudgeSettings(state);
  const nudgesWaiting = state.tasks.filter((t) => t.followUp && !t.done && !t.followUp.closed).length;
  const builtOn = builtIns.filter((b) => state.workflows.find((w) => w.id === builtInId(b.key))?.status === "live").length + (nudgesHere && nudges.on ? 1 : 0);
  const setNudgesOn = (on: boolean) => {
    act((s) => updateAutomationSettings(s, { nudges: { ...s.settings.automations?.nudges, off: !on } }));
    toast.show(on ? "Owner nudges are on. Every first message to an owner adds two nudges, each with a draft." : "Owner nudges are off. No new nudges; the ones already on Today stay until you send or close them.");
  };

  const toggle = (key: string, on: boolean) => {
    let problems: string[] = [];
    act((s, now) => {
      const r = setBuiltIn(s, key, on, acc?.me?.name ?? state.org.ownerName, now);
      problems = r.problems;
      return r.state;
    });
    const name = BUILT_INS.find((b) => b.key === key)?.name ?? "It";
    toast.show(problems.length ? `Couldn't turn it on: ${problems[0]}` : on ? `${name} is on. Only what happens from now on starts it. Emails to anyone already working with you go by themselves; anything for someone new waits in To send.` : `${name} is off. Anyone part-way through stays where they are.`);
  };

  const create = (key: string | null) => {
    let id = "";
    act((s, now) => {
      const r = addWorkflow(s, key, now);
      id = r.id;
      // A blank workflow starts with this stage's usual trigger, so it stays in this stage's list.
      if (!key && scope) return { ...r.state, workflows: r.state.workflows.map((w) => (w.id === r.id ? { ...w, trigger: { kind: AUTO_SCOPE[scope].start } } : w)) };
      return r.state;
    });
    if (id) setOpen(id);
    setGallery(false);
    setPreview(null);
  };

  const item = (w: Workflow) => {
    const st = flowStats(state, w.id);
    return (
      <button key={w.id} className={`au-li ${current?.id === w.id && !gallery ? "on" : ""}`} onClick={() => { setGallery(false); setPreview(null); setOpen(w.id); }}>
        <div className="text-[13px] font-bold leading-snug">{w.name}</div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--muted)]">
          <span className={`chip ${PILL[w.status].tone}`}>{PILL[w.status].text}</span>
          {w.edited && w.published ? <span className="chip y">Unpublished changes</span> : null}
          <span>{describeTrigger(w.published?.trigger ?? w.trigger)}</span>
        </div>
        {w.published ? <div className="mt-1 text-[12px] text-[var(--muted)]">{st.active} in progress · {st.done} finished{st.failed ? ` · ${st.failed} failed` : ""}{st.waitingDrafts ? ` · ${st.waitingDrafts} to send` : ""}</div> : null}
      </button>
    );
  };

  return (
    <>
      <div>
        <h2>Workflows</h2>
        <p className="muted mt-0.5 max-w-[70ch] text-[13.5px]">Everything that happens on its own, step by step: your own workflows and the built-in ones. Send steps go by themselves to people already working with you; everything else waits in To send for a person.</p>
      </div>
      <div className="grid gap-3 xl:grid-cols-[250px_minmax(0,1fr)]">
        <div className="flex flex-col gap-1.5">
          <button className="btn gold sm w-full" onClick={() => { setPreview(null); setGallery(true); }}>+ New workflow</button>
          <div className="mt-2 text-[11px] font-bold uppercase tracking-[.08em] text-[var(--faint)]">My workflows · {live.length}</div>
          {live.map(item)}
          {drafts.length ? <div className="mt-2 text-[11px] font-bold uppercase tracking-[.08em] text-[var(--faint)]">Drafts · {drafts.length}</div> : null}
          {drafts.map(item)}
          <div className="mt-2 text-[11px] font-bold uppercase tracking-[.08em] text-[var(--faint)]">Built in · {builtOn} of {builtIns.length + (nudgesHere ? 1 : 0)} on</div>
          {nudgesHere ? (
            <div className={`au-li flex items-start gap-2 ${preview === NUDGES ? "on" : ""}`}>
              <button className="min-w-0 flex-1 text-left" onClick={() => { setGallery(false); setOpen(null); setPreview(NUDGES); }}>
                <div className="text-[13px] font-bold leading-snug">Owner nudges, {nudges.days[0]} and {nudges.days[1]} days</div>
                <div className="mt-0.5 text-[12px] text-[var(--muted)]">Your first message to an owner{nudgesWaiting ? ` · ${nudgesWaiting} waiting` : ""}</div>
              </button>
              <Toggle label={`Owner nudges: ${nudges.on ? "on" : "off"}`} on={nudges.on} onChange={setNudgesOn} />
            </div>
          ) : null}
          {builtIns.map((b) => {
            const w = state.workflows.find((x) => x.id === builtInId(b.key));
            const on = w?.status === "live";
            const sel = w ? current?.id === w.id && !gallery : preview === b.key;
            return (
              <div key={b.key} className={`au-li flex items-start gap-2 ${sel ? "on" : ""}`}>
                <button className="min-w-0 flex-1 text-left" onClick={() => { setGallery(false); if (w) { setPreview(null); setOpen(w.id); } else { setOpen(null); setPreview(b.key); } }}>
                  <div className="text-[13px] font-bold leading-snug">{b.name}</div>
                  <div className="mt-0.5 text-[12px] text-[var(--muted)]">{describeTrigger(b.trigger)}{w?.published && on ? ` · ${flowStats(state, w.id).active} in progress` : ""}</div>
                </button>
                <Toggle label={`${b.name}: ${on ? "on" : "off"}`} on={on} onChange={(v) => toggle(b.key, v)} />
              </div>
            );
          })}
          {scope ? null : <div className="mt-2 text-[11px] font-bold uppercase tracking-[.08em] text-[var(--faint)]">Also part of CoBunk</div>}
          {(scope ? [] : CORE_AUTOMATIONS).map((b) => (
            <Link key={b.name} href={b.href} className="au-li block no-underline">
              <div className="text-[13px] font-bold text-[var(--ink)]">{b.name}</div>
              <div className="mt-0.5 text-[12px] text-[var(--muted)]">{b.what}</div>
            </Link>
          ))}
          {archived.length ? <div className="mt-2 text-[11px] font-bold uppercase tracking-[.08em] text-[var(--faint)]">Archived · {archived.length}</div> : null}
          {archived.map(item)}
        </div>
        {preview === NUDGES ? <NudgesPanel onOn={setNudgesOn} />
          : preview && !current ? <BuiltInPreview k={preview} onOn={() => toggle(preview, true)} />
          : gallery || !current ? <Gallery onPick={create} onCancel={mine.length ? () => setGallery(false) : undefined} />
          : <Editor key={current.id} w={current} onGone={() => setOpen(null)} onOpen={setOpen} />}
      </div>
      {toast.node}
    </>
  );
}

/** A built-in that hasn't been turned on yet: what it does, step by step. */
const NUDGES = "owner-nudges";

/** Owner nudges (follow-ups.ts) as a built-in plan: how it goes, its days, and who's waiting on one. */
function NudgesPanel({ onOn }: { onOn: (on: boolean) => void }) {
  const { state, act } = useStore();
  const toast = useToast();
  const set = nudgeSettings(state);
  const [a, setA] = useState(String(set.days[0]));
  const [b, setB] = useState(String(set.days[1]));
  const d1 = parseInt(a, 10), d2 = parseInt(b, 10);
  const valid = d1 >= 1 && d2 > d1 && d2 <= 30;
  const changed = valid && (d1 !== set.days[0] || d2 !== set.days[1]);
  const both = state.workflows.filter((w) => w.status === "live" && w.published?.trigger.kind === "lead_messaged" && flatSteps(w.published.steps).some((x) => x.type.startsWith("draft_") || x.type.startsWith("send_")));
  const pending = state.tasks.filter((t) => t.followUp && !t.done && !t.followUp.closed).sort((x, y) => (x.due ?? "").localeCompare(y.due ?? ""));
  const rows = [...new Map(pending.map((t) => [t.followUp!.leadId ?? t.followUp!.postId ?? t.id, t])).values()];
  const today = todayString();
  const save = () => {
    act((s) => updateAutomationSettings(s, { nudges: { ...s.settings.automations?.nudges, days: [d1, d2] } }));
    toast.show(`Saved. New nudges come ${d1} and ${d2} days after the first message. Ones already made keep their day.`);
  };
  const chip = "rounded-full px-3 py-1 text-[12.5px] font-semibold";
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto text-[17px]">Owner nudges</h3>
          <span className={`chip ${set.on ? "g" : ""}`}>{set.on ? "On" : "Off"}</span>
          <button className={`btn sm ${set.on ? "" : "pri"}`} onClick={() => onOn(!set.on)}>{set.on ? "Turn off" : "Turn on"}</button>
        </div>
        <p className="muted text-[13.5px]">Most owners don&apos;t answer the first message. After yours (a text, email, call, a message on the listing site or on Facebook), CoBunk adds two nudges, each with a draft ready to send. A person sends each one.</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`${chip} bg-[var(--night)] text-white`}>You message an owner</span>
          <span className="text-[var(--faint)]">→</span>
          <span className={`${chip} border border-dashed border-[var(--line)] text-[var(--muted)]`}>⏱ {set.days[0]} days</span>
          <span className="text-[var(--faint)]">→</span>
          <span className={`${chip} bg-[var(--blue-l)] text-[var(--blue-ink)]`}>Nudge 1</span>
          <span className="text-[var(--faint)]">→</span>
          <span className={`${chip} border border-dashed border-[var(--line)] text-[var(--muted)]`}>⏱ {set.days[1] - set.days[0]} more days</span>
          <span className="text-[var(--faint)]">→</span>
          <span className={`${chip} bg-[var(--blue-l)] text-[var(--blue-ink)]`}>Nudge 2</span>
        </div>
        <p className="faint text-[12.5px]">A weekend moves a nudge to Monday. Nudges close by themselves when the owner replies, answers (Interested, Not interested, a deal), opts out, or the lead is gone.</p>
        <div className="flex flex-wrap items-end gap-3 border-t border-[var(--line)] pt-3">
          <label className="text-[13px] font-semibold">Nudge 1 after<input className="input mt-1 block w-[90px]" inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} aria-label="Days until nudge 1" /></label>
          <label className="text-[13px] font-semibold">Nudge 2 after<input className="input mt-1 block w-[90px]" inputMode="numeric" value={b} onChange={(e) => setB(e.target.value)} aria-label="Days until nudge 2" /></label>
          <span className="pb-2 text-[13px] text-[var(--muted)]">days</span>
          <button className="btn sm pri mb-1" disabled={!changed} onClick={save}>Save days</button>
          {!valid ? <span className="pb-2 text-[12.5px] text-[#9b1c1c]">Nudge 2 has to come after nudge 1, within 30 days.</span> : null}
        </div>
        {set.on && both.length ? (
          <div role="status" className="rounded-[14px] bg-[var(--gold-l)] px-4 py-2.5 text-[13px] text-[var(--gold-ink)]">
            “{both.map((w) => w.name).join("”, “")}” {both.length === 1 ? "is" : "are"} live and also start{both.length === 1 ? "s" : ""} on your first message, so an owner can get both. Turn one off if that&apos;s not what you want.
          </div>
        ) : null}
      </div>
      <div className="card flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2"><h3 className="mr-auto">Owners waiting on a nudge · {rows.length}</h3><Link className="btn sm" href="/today">Send them from Today</Link></div>
        {!rows.length ? <p className="muted text-[13.5px]">No one right now.</p> : (
          <div className="overflow-x-auto">
            <table className="tbl text-[13px]">
              <thead><tr><th>Owner</th><th>Next</th><th>Due</th></tr></thead>
              <tbody>
                {rows.slice(0, 50).map((t) => (
                  <tr key={t.id}>
                    <td className="font-semibold">{t.followUp!.leadId ? <Link href={`/leads?sel=${t.followUp!.leadId}`}>{followTarget(state, t.followUp!).name}</Link> : followTarget(state, t.followUp!).name}</td>
                    <td>Nudge {t.followUp!.n} of 2</td>
                    <td>{t.due ? (t.due < today ? <span className="chip r">{fmtDate(t.due)}</span> : t.due === today ? <span className="chip y">Today</span> : fmtDate(t.due)) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function BuiltInPreview({ k, onOn }: { k: string; onOn: () => void }) {
  const b = BUILT_INS.find((x) => x.key === k);
  const steps = useMemo(() => b?.steps((n) => `${builtInId(k)}-${n}`) ?? [], [b, k]);
  if (!b) return null;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="card flex flex-wrap items-center gap-2">
        <div className="mr-auto min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h3>{b.name}</h3><span className="chip">Off</span><span className="chip b">Built in</span></div>
          <p className="muted mt-1 max-w-[70ch] text-[13px]">{b.description} {flatSteps(steps).some((x) => x.type.startsWith("send_")) ? "Messages go by themselves to people already working with you; anyone new gets a draft in To send." : "Every message is a draft in To send that a person reads and sends."} Texts only go to people who agreed to texts.</p>
        </div>
        <button className="btn sm pri" onClick={onOn}>Turn on</button>
      </div>
      <div className="au-ro"><Canvas trigger={b.trigger} goals={b.goals} steps={steps} sel={null} onSelect={() => undefined} onAdd={() => undefined} /></div>
      <p className="faint text-[12.5px]">Turn it on to change its steps, words or timing. Only what happens after you turn it on starts it.</p>
    </div>
  );
}

function Gallery({ onPick, onCancel }: { onPick: (key: string | null) => void; onCancel?: () => void }) {
  const scope = useAutoScope();
  return (
    <div className="card flex flex-col gap-3">
      <div className="flex items-center gap-2"><h3 className="mr-auto">Start from a template</h3>{onCancel ? <button className="btn sm ghost" onClick={onCancel}>Cancel</button> : null}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        {TEMPLATES.filter((t) => triggerInScope(scope, t.trigger)).map((t) => (
          <button key={t.key} className="rounded-[14px] border border-[var(--line)] bg-white p-3 text-left hover:border-[var(--acc)]" onClick={() => onPick(t.key)}>
            <div className="text-[13.5px] font-bold">{t.name}</div>
            <div className="mt-0.5 text-[12px] font-semibold text-[var(--acc-ink)]">{describeTrigger(t.trigger)}</div>
            <div className="mt-1 text-[12.5px] text-[var(--muted)]">{t.description}</div>
          </button>
        ))}
        <button className="rounded-[14px] border border-dashed border-[#c4d0cb] bg-white p-3 text-left hover:border-[var(--acc)]" onClick={() => onPick(null)}>
          <div className="text-[13.5px] font-bold">Blank workflow</div>
          <div className="mt-1 text-[12.5px] text-[var(--muted)]">Pick what starts it, then add steps.</div>
        </button>
      </div>
    </div>
  );
}

type Panel = "none" | "add" | "test" | "people" | "versions";

function Editor({ w, onGone, onOpen }: { w: Workflow; onGone: () => void; onOpen: (id: string) => void }) {
  const { state, act } = useStore();
  const acc = useAccount();
  const toast = useToast();
  const set = automationSettings(state);
  const [d, setD] = useState<WorkflowDraft>({ name: w.name, description: w.description, trigger: w.trigger, goals: w.goals, steps: w.steps });
  const [dirty, setDirty] = useState(false);
  const [sel, setSel] = useState<string | null>(() => w.steps[0]?.id ?? "trigger");
  const [adding, setAdding] = useState<Place | null>(null);
  const [panel, setPanel] = useState<Panel>("none");
  const [issues, setIssues] = useState<string[] | null>(null);
  const [confirm, setConfirm] = useState<"remove" | "step" | null>(null);
  const stats = useMemo(() => (w.published ? flowStats(state, w.id) : undefined), [state, w]);
  const check0 = checkWorkflow(d, set, companyValues(state));
  const overlap = liveOverlap(state, { id: w.id, trigger: d.trigger });
  const check = overlap ? { ...check0, warnings: [...check0.warnings, overlap] } : check0;
  const conn = useConnected();
  const gaps = workflowGaps(d.steps, conn);
  const gapNote = gaps.length ? ` Until you connect ${conn.email === false && conn.text === false ? "your email and Twilio" : conn.email === false ? "your email" : "Twilio"}, what it sends by itself waits in To send as drafts.` : "";
  const step = sel && sel !== "trigger" ? findStep(d.steps, sel) : undefined;
  const differs = JSON.stringify(d.steps) !== JSON.stringify(w.published?.steps) || JSON.stringify(d.trigger) !== JSON.stringify(w.published?.trigger) || JSON.stringify(d.goals) !== JSON.stringify(w.published?.goals);

  const change = (p: Partial<WorkflowDraft>) => { setD((x) => ({ ...x, ...p })); setDirty(true); setIssues(null); };
  const save = () => { act((s, now) => saveWorkflowDraft(s, w.id, d, now)); setDirty(false); toast.show("Draft saved. What's live hasn't changed."); };
  const publish = () => {
    let problems: string[] = [];
    act((s, now) => {
      const saved = saveWorkflowDraft(s, w.id, d, now);
      const r = publishWorkflow(saved, w.id, acc?.me?.name ?? state.org.ownerName, now);
      problems = r.problems;
      return r.problems.length ? (dirty ? saved : s) : r.state;
    });
    setDirty(false);
    if (problems.length) setIssues(problems);
    else toast.show(`Published. ${w.published ? "Contacts already in it carry on with the new version." : "It starts with what happens from now on."}${gapNote}`);
  };
  const add = (at: Place) => { setAdding(at); setSel(null); };
  const pick = (type: WorkflowStep["type"]) => {
    if (!adding) return;
    const id = `${w.id}-${uid("s").split("-")[1]}`;
    change({ steps: insertStep(d.steps, adding, newStep(type, id)) });
    setAdding(null);
    setSel(id);
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input className="input min-w-[200px] flex-1 text-[16px] font-extrabold" aria-label="Workflow name" value={d.name} maxLength={100} onChange={(e) => change({ name: e.target.value })} />
        <span className={`chip ${PILL[w.status].tone}`}>{PILL[w.status].text}{w.published ? ` · v${w.published.n}` : ""}</span>
        {dirty ? <span className="chip y">Not saved</span> : w.published && differs ? <span className="chip y">Draft differs from live</span> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {d.trigger.kind === "added_by_hand" ? <button className={`btn sm ${panel === "add" ? "pri" : ""}`} onClick={() => setPanel(panel === "add" ? "none" : "add")}>+ Add contacts</button> : null}
        <button className={`btn sm ${panel === "test" ? "pri" : ""}`} onClick={() => setPanel(panel === "test" ? "none" : "test")}>Test run</button>
        <button className={`btn sm ${panel === "people" ? "pri" : ""}`} onClick={() => setPanel(panel === "people" ? "none" : "people")}>Contacts{stats ? ` · ${stats.active}` : ""}{stats?.paused ? ` · ${stats.paused} paused` : ""}</button>
        <button className={`btn sm ${panel === "versions" ? "pri" : ""}`} onClick={() => setPanel(panel === "versions" ? "none" : "versions")}>Versions</button>
        <span className="flex-1" />
        {w.status === "live" ? <button className="btn sm" onClick={() => { act((s, now) => setWorkflowStatus(s, w.id, "paused", now)); toast.show("Paused. Everyone in it stays where they are."); }}>Pause</button> : null}
        {w.status === "paused" ? <button className="btn sm" onClick={() => {
          let problems: string[] = [];
          act((s, now) => { const r = resumeWorkflow(s, w.id, now); problems = r.problems; return r.state; });
          if (problems.length) setIssues(problems); else toast.show(`Running again. Everyone picks up where they were.${gapNote}`);
        }}>Resume</button> : null}
        <button className="btn sm" disabled={!dirty} onClick={save}>Save draft</button>
        <button className="btn sm pri" onClick={publish}>Publish</button>
      </div>

      {issues ? (
        <div role="alert" className="rounded-[14px] border border-[#f3c1bd] bg-[var(--red-l)] px-4 py-3 text-[13.5px] text-[#9b1c1c]">
          <b>Fix these before it can go live:</b>
          <ul className="mt-1 list-disc pl-5">{issues.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      ) : check.warnings.length ? (
        <div className="rounded-[14px] bg-[var(--blue-l)] px-4 py-2.5 text-[13px] text-[var(--blue-ink)]">{check.warnings.map((x) => <div key={x}>{x}</div>)}</div>
      ) : null}
      {gaps.length ? (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] bg-[var(--gold-l)] px-4 py-2.5 text-[13px] text-[var(--gold-ink)]">
          <div className="min-w-0 flex-1">{gaps.map((x) => <div key={x}>{x}</div>)}</div>
          <Link className="btn sm" href="/settings/integrations">Connect in Integrations</Link>
        </div>
      ) : null}

      {panel === "add" ? <AddContactsPanel w={w} onDone={() => setPanel("people")} /> : null}
      {panel === "test" ? <TestPanel w={{ ...w, ...d }} /> : null}
      {panel === "people" ? <PeoplePanel w={w} /> : null}
      {panel === "versions" ? (
        <div className="card flex flex-col gap-1">
          <h3>Versions</h3>
          {w.history?.length ? w.history.map((h) => <div key={h.n} className="au-row"><span><b>Version {h.n}</b>{h.by ? ` · by ${h.by}` : ""}</span><span className="muted">{fmtDate(h.at.slice(0, 10), { month: "short", day: "numeric", year: "numeric" })}</span></div>) : <p className="muted text-[13.5px]">Not published yet.</p>}
          <p className="faint mt-1 text-[12.5px]">Publishing again moves everyone already in it onto the new version, at the step they&apos;re on. If that step was removed, their run stops and shows in Activity.</p>
        </div>
      ) : null}

      <Canvas trigger={d.trigger} goals={d.goals} steps={d.steps} sel={adding ? null : sel} onSelect={(id) => { setAdding(null); setSel(id); }} onAdd={add} stats={stats} />

      {adding ? <AddStep onPick={pick} onCancel={() => setAdding(null)} /> : null}
      {!adding && sel === "trigger" ? <TriggerDrawer trigger={d.trigger} goals={d.goals} onTrigger={(t) => change({ trigger: t })} onGoals={(g) => change({ goals: g })} /> : null}
      {!adding && step ? (
        confirm === "step" ? (
          <div className="card flex flex-wrap items-center gap-2">
            <p className="mr-auto text-[13.5px]">Remove “{describeStep(step, state).title}”{step.yes || step.no ? " and both of its paths" : ""}?</p>
            <button className="btn sm" onClick={() => setConfirm(null)}>Keep it</button>
            <button className="btn sm danger" onClick={() => { change({ steps: removeStep(d.steps, step.id) }); setSel("trigger"); setConfirm(null); }}>Remove</button>
          </div>
        ) : (
          <StepDrawer step={step} neverUse={set.neverUse} onChange={(p) => change({ steps: updateStep(d.steps, step.id, p) })} onRemove={() => setConfirm("step")} />
        )
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3">
        <span className="faint mr-auto text-[12.5px]">{w.published ? `Live since ${fmtDate((w.liveSince ?? w.published.at).slice(0, 10), { month: "short", day: "numeric", year: "numeric" })}. Saved ${ago(w.updatedAt)}.` : "Not live yet. Publish when it's ready."}</span>
        <button className="btn sm ghost" onClick={() => { let id = ""; act((s, now) => { const r = duplicateWorkflow(s, w.id, now); id = r.id; return r.state; }); if (id) onOpen(id); }}>Duplicate</button>
        {w.published && w.status !== "archived" ? <button className="btn sm ghost" onClick={() => { act((s, now) => setWorkflowStatus(s, w.id, "archived", now)); toast.show("Archived. Everyone in it was taken out, and its messages that hadn't gone were skipped."); }}>Archive</button> : null}
        {!w.published || w.status === "archived" ? (
          confirm === "remove"
            ? <><span className="text-[13px]">Delete it for good?</span><button className="btn sm" onClick={() => setConfirm(null)}>No</button><button className="btn sm danger" onClick={() => { act((s) => removeWorkflow(s, w.id)); onGone(); }}>Delete</button></>
            : <button className="btn sm ghost danger" onClick={() => setConfirm("remove")}>Delete</button>
        ) : null}
      </div>
      {toast.node}
    </div>
  );
}

const OPT_LABEL: Record<keyof TestOptions, string> = { replies: "They reply", interested: "They say they're interested", textOk: "They agreed to texts", email: "They have an email" };

function TestPanel({ w }: { w: Workflow }) {
  const { state } = useStore();
  const [opts, setOpts] = useState<TestOptions>({ replies: false, textOk: true, email: true, interested: false });
  const [lines, setLines] = useState<TestLine[] | null>(null);
  const when = (iso: string, start: string) => {
    const days = Math.floor((new Date(iso).getTime() - new Date(start).getTime()) / 86_400_000);
    return `Day ${days} · ${new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  };
  return (
    <div className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto">Test run</h3>
        <span className="chip">Sample owner Pat Sample · 12 Sample St</span>
      </div>
      <p className="muted text-[13.5px]">Walks a pretend contact through this draft on a simulated clock. Practice only: nothing is saved, drafted or sent.</p>
      <div className="flex flex-wrap gap-4">
        {(Object.keys(OPT_LABEL) as (keyof TestOptions)[]).map((k) => (
          <label key={k} className="check text-[13.5px]"><input type="checkbox" className="h-[18px] w-[18px] accent-[var(--acc)]" checked={opts[k]} onChange={(e) => { setOpts({ ...opts, [k]: e.target.checked }); setLines(null); }} />{OPT_LABEL[k]}</label>
        ))}
      </div>
      <div><button className="btn sm pri" onClick={() => setLines(testRun(state, w, opts))}>Run the test</button></div>
      {lines ? (
        <ol className="flex flex-col gap-1.5">
          {lines.map((l, i) => (
            <li key={i} className={`flex gap-3 rounded-[10px] px-3 py-1.5 text-[13px] ${l.tone === "send" ? "bg-[var(--mint)]" : l.tone === "warn" ? "bg-[var(--gold-l)]" : l.tone === "end" ? "bg-[#eef2f0]" : ""}`}>
              <span className="w-[120px] flex-none tabular-nums text-[var(--muted)]">{when(l.at, lines[0].at)}</span><span>{l.text}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

const LISTS: { key: string; label: string; who: (s: ReturnType<typeof useStore>["state"], today: string) => { id: string }[] }[] = [
  ...(["landlords", "caseworkers", "applicants", "members"] as Audience[]).map((a) => ({ key: `a:${a}`, label: `All ${AUDIENCE_LABEL[a].toLowerCase()}`, who: (s: ReturnType<typeof useStore>["state"]) => audiencePeople(s, a) })),
  ...AUDIENCES.filter((a) => a.key !== "members" && a.key !== "partners"),
];

/** For plans that start with "You add contacts": pick a list or contacts one by one, then add them. */
function AddContactsPanel({ w, onDone }: { w: Workflow; onDone: () => void }) {
  const { state, act } = useStore();
  const toast = useToast();
  const today = todayString();
  const [list, setList] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const counts = useMemo(() => new Map(LISTS.map((l) => [l.key, l.who(state, today).length])), [state, today]);
  const fromList = useMemo(() => (list ? LISTS.find((l) => l.key === list)?.who(state, today).map((p) => p.id) ?? [] : []), [list, state, today]);
  const ids = [...new Set([...fromList, ...picked])];
  const inIt = (id: string) => state.workflowRuns.some((r) => r.id === runId(w.id, `hand:${id}`));
  const why = (id: string) => {
    const p = state.people.find((x) => x.id === id);
    return !p ? "Gone" : p.unsubscribed ? "Unsubscribed" : inIt(id) ? "Already in it" : null;
  };
  const skip = ids.filter((id) => why(id));
  const add = ids.length - skip.length;
  const found = q.trim().length < 2 ? [] : state.people.filter((p) => `${p.name} ${p.email ?? ""} ${p.phone ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8);
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const go = () => {
    let r = { added: 0, skipped: 0 };
    act((s, now) => { const out = startByHand(s, w.id, ids, now); r = out; return out.state; });
    toast.show(r.added ? `Added ${r.added} ${r.added === 1 ? "contact" : "contacts"}. Their first step runs on the next check.${r.skipped ? ` ${r.skipped} skipped.` : ""}` : "No one new to add.");
    setList(null); setPicked(new Set()); setQ("");
    if (r.added) onDone();
  };

  if (!w.published) return <div className="card"><h3>Add contacts</h3><p className="muted text-[13.5px]">Publish this plan first. Then add contacts here and it starts with each of them.</p></div>;
  return (
    <div className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-2"><h3 className="mr-auto">Add contacts</h3><span className="faint text-[12.5px]">Each one starts at step 1. No one is added twice, and no one who unsubscribed.</span></div>
      <div>
        <div className="mb-1.5 text-[12px] font-extrabold uppercase tracking-wide text-[var(--faint)]">1 · Pick a list</div>
        <div className="flex flex-wrap gap-1.5">
          {LISTS.map((l) => (
            <button key={l.key} className={`btn sm ${list === l.key ? "pri" : ""}`} disabled={!counts.get(l.key)} onClick={() => setList(list === l.key ? null : l.key)}>
              {l.label} <span className="opacity-70">· {counts.get(l.key) ?? 0}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1.5 text-[12px] font-extrabold uppercase tracking-wide text-[var(--faint)]">2 · Or add them one by one</div>
        <input className="input w-full max-w-[420px]" placeholder="Search by name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search contacts" />
        {found.length ? (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {found.map((p) => <button key={p.id} className={`btn sm ${picked.has(p.id) ? "pri" : "ghost"}`} onClick={() => toggle(p.id)}>{picked.has(p.id) ? "✓ " : "+ "}{p.name}</button>)}
          </div>
        ) : null}
        {picked.size ? <div className="faint mt-1.5 text-[12.5px]">Picked: {[...picked].map((id) => state.people.find((p) => p.id === id)?.name).filter(Boolean).join(", ")}</div> : null}
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-[14px] bg-[var(--paper)] px-4 py-3">
        <div className="min-w-0 flex-1 text-[13.5px]">
          <div className="mb-1 text-[12px] font-extrabold uppercase tracking-wide text-[var(--faint)]">3 · Add them</div>
          {ids.length ? <><b>{add}</b> will start{skip.length ? <span className="muted"> · {skip.length} skipped ({[...new Set(skip.map(why))].join(", ").toLowerCase()})</span> : null}</> : <span className="muted">Pick a list or contacts above.</span>}
        </div>
        <button className="btn pri" disabled={!add} onClick={go}>Add {add || ""} {add === 1 ? "contact" : "contacts"}</button>
      </div>
    </div>
  );
}

function PeoplePanel({ w }: { w: Workflow }) {
  const { state } = useStore();
  const runs = state.workflowRuns.filter((r) => r.workflowId === w.id).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const steps = w.published?.steps ?? w.steps;
  const [openRun, setOpenRun] = useState<string | null>(null);
  return (
    <div className="card flex flex-col gap-2">
      <h3>Contacts in this workflow</h3>
      <p className="faint text-[12.5px]">Click a name for its history. A call or message from your team pauses a contact for 2 days; a reply, opt-out or closed lead ends it. See Settings and rules.</p>
      {!runs.length ? <p className="muted text-[13.5px]">No one yet. {w.published ? "Runs start when what starts it happens." : "Publish it to start."}</p> : (
        <div className="overflow-x-auto">
          <table className="tbl text-[13px]">
            <thead><tr><th>Who</th><th>Status</th><th>Step it&apos;s on</th><th>What&apos;s next</th><th>Started</th><th /></tr></thead>
            <tbody>
              {runs.map((r) => {
                const at = findStep(steps, r.stepId);
                const done = r.status === "done" || r.status === "exited" || r.status === "failed";
                return (
                  <tr key={r.id} className={openRun === r.id ? "sel" : ""}>
                    <td>
                      <button className="text-left font-semibold" onClick={() => setOpenRun(openRun === r.id ? null : r.id)}>{r.label}</button>
                      {openRun === r.id ? <div className="mt-1.5"><RunHistory run={r} max={40} /></div> : null}
                    </td>
                    <td><span className={`chip ${RUN_LABEL[r.status].tone}`}>{RUN_LABEL[r.status].text}</span>{r.why && r.status !== "done" ? <div className="faint mt-1 max-w-[260px] text-[12px]">{r.why}</div> : null}</td>
                    <td>{at ? describeStep(at, state).title : done ? "—" : ""}</td>
                    <td className="max-w-[240px] text-[12.5px]">{runNext(state, r)}</td>
                    <td>{fmtDate(r.startedAt.slice(0, 10))}</td>
                    <td className="text-right"><div className="flex flex-col items-end gap-1.5"><RunControls run={r} compact />{done && r.subject.leadId ? <Link className="btn sm ghost" href={`/leads?sel=${r.subject.leadId}`}>Open lead</Link> : null}</div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
