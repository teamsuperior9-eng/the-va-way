"use client";

// Every email and text template, in one library. Each one has its own switch for automations:
// they send it by themselves, they always leave a draft, or they never send it (your team sends
// it by hand from a conversation). So a template you send by hand never also goes out automatically.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import type { TemplateMode } from "@/lib/workflow-types";
import type { Snippet } from "@/lib/starter-library";
import { TEMPLATE_MODE_LABEL, automationSettings, templateMode } from "@/lib/workflows";
import { updateAutomationSettings } from "@/lib/ops-automations";
import { templateChoices, templateSends, templateUses } from "@/lib/message-center";
import { GROUP_LABEL } from "@/components/automations/content-groups";

const MODES: TemplateMode[] = ["auto", "draft", "manual"];

export function TemplatesView() {
  const { state } = useStore();
  const [ch, setCh] = useState<"all" | "email" | "text">("all");
  const [q, setQ] = useState("");
  const [g, setG] = useState<Snippet["group"] | "all">("all");
  const n = q.trim().toLowerCase();
  const all = templateChoices();
  const list = all.filter((x) => (ch === "all" || x.channel === ch) && (g === "all" || x.group === g) && (!n || `${x.title} ${x.when} ${x.body}`.toLowerCase().includes(n)));
  const groups = [...new Set(all.map((x) => x.group))];
  const counts = MODES.map((m) => all.filter((x) => templateMode(state, x.key) === m).length);

  return (
    <div className="flex flex-col gap-4">
      {/* A template's three paths: automations send it, they leave a draft, or only your team sends it. */}
      <section className="tv-flow" aria-label="How a template can go out">
        <div className="tv-src"><span className="tv-doc" aria-hidden><i /><i /><i /></span><b>{all.length} templates</b><span className="faint text-[12px]">Every email and text, CoBunk&apos;s and the Launch Pack&apos;s</span></div>
        <svg className="tv-fork" viewBox="0 0 120 150" preserveAspectRatio="none" aria-hidden>
          <path d="M0 75 C60 75 60 18 120 18" /><path d="M0 75 L120 75" /><path d="M0 75 C60 75 60 132 120 132" />
        </svg>
        <ol className="tv-ends">
          {MODES.map((m, i) => (
            <li key={m} className={`tv-end ${m}`}>
              <span className="tv-n">{counts[i]}</span>
              <span><b>{TEMPLATE_MODE_LABEL[m].label}</b><span className="faint block text-[12px]">{TEMPLATE_MODE_LABEL[m].hint}</span></span>
            </li>
          ))}
        </ol>
      </section>
      <p className="faint max-w-[80ch] text-[12.5px]">However a template is set, an automation never sends one your team sent that person by hand in the last 14 days, and each contact has their own switch in their conversation. Use a template from any conversation: open someone, then Templates.</p>

      <div className="flex flex-wrap items-center gap-2">
        <span className="mc-seg" role="radiogroup" aria-label="Kind">
          {(["all", "email", "text"] as const).map((k) => <button key={k} role="radio" aria-checked={ch === k} className={ch === k ? "on" : ""} onClick={() => setCh(k)}>{k === "all" ? "All" : k === "email" ? "Emails" : "Texts"}</button>)}
        </span>
        <span className="flex flex-wrap gap-1">
          <button className={`mc-chip ${g === "all" ? "on" : ""}`} onClick={() => setG("all")}>Every group</button>
          {groups.map((x) => <button key={x} className={`mc-chip ${g === x ? "on" : ""}`} onClick={() => setG(x)}>{GROUP_LABEL[x]}</button>)}
        </span>
        <input className="input !min-h-[36px] ml-auto !w-[240px]" placeholder="Search templates" aria-label="Search templates" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <ul className="tv-list">
        {list.map((x) => <TemplateRow key={x.key} x={x} />)}
        {!list.length ? <li className="faint p-6 text-center text-[13px]">No template matches.</li> : null}
      </ul>
    </div>
  );
}

function TemplateRow({ x }: { x: Snippet }) {
  const { state, act } = useStore();
  const [open, setOpen] = useState(false);
  const [now] = useState(() => new Date().toISOString());
  const mode = templateMode(state, x.key);
  const uses = templateUses(state, x.key);
  const sends = templateSends(state, x.key, now);
  const set = (m: TemplateMode) => act((s) => {
    const cur = { ...(automationSettings(s).templates ?? {}) };
    if (m === "auto") delete cur[x.key];
    else cur[x.key] = m;
    return updateAutomationSettings(s, { templates: cur });
  });
  return (
    <li className={`tv-row ${mode}`}>
      <span className={`tv-ch ${x.channel}`} aria-hidden>{x.channel === "text" ? "SMS" : "@"}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <button className="text-left font-bold" aria-expanded={open} onClick={() => setOpen(!open)}>{x.title}</button>
          <span className="faint text-[12px]">{GROUP_LABEL[x.group]} · {x.when}</span>
        </div>
        <div className="tv-meta">
          {uses.length ? uses.map((u) => <Link key={u.workflow.id} href="/automations?s=workflows" className={`mc-pill ${u.live ? "g" : ""}`}>{u.workflow.name}{u.live ? "" : " (off)"}</Link>) : <span className="faint">Not in a workflow</span>}
          {sends.auto || sends.byHand ? <span className="faint">Last 30 days: {sends.auto} by itself · {sends.byHand} by hand</span> : null}
        </div>
        {open ? <div className="tv-body">{x.subject ? <b className="mb-1 block">{x.subject}</b> : null}{x.body}</div> : null}
      </div>
      <div className="tv-seg" role="radiogroup" aria-label={`Automations and ${x.title}`}>
        {MODES.map((m) => <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? `on ${m}` : ""} title={TEMPLATE_MODE_LABEL[m].hint} onClick={() => set(m)}>{TEMPLATE_MODE_LABEL[m].label}</button>)}
      </div>
    </li>
  );
}
