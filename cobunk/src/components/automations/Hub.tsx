"use client";

// Automations & AI in three places: what's waiting for a person, the plans that run on their own,
// and the rules and AI voice every plan follows. Message templates live in the Message center and
// lead sources in House leads, so each thing has one home.
// Send steps go by themselves only to people already working with the company; new owners and cold leads get drafts (lib/workflows.ts).

import { AUTO_SCOPE, toSendInScope, triggerInScope, type AutoScope } from "@/lib/auto-scope";
import { AutoScopeProvider } from "./scope";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { useResend } from "@/lib/resend-store";
import { useOutreach, useTwilio } from "@/lib/contact";
import { automationSettings, problems } from "@/lib/workflows";
import { campaignsToMove } from "@/lib/campaign-plans";
import Link from "next/link";
import { WorkflowsView } from "./Workflows";
import { ToSendView } from "./ToSendList";
import { ActivityView, AiView, ProblemsCard, RulesView, SetupCard } from "./Sections";

export type SectionKey = "waiting" | "plans" | "rules";

/** Old links (?s=tosend, ?s=workflows…) still open the section that now holds that view. */
const OLD_KEYS: Record<string, SectionKey> = {
  home: "waiting", tosend: "waiting", activity: "waiting",
  workflows: "plans", campaigns: "plans", audiences: "plans",
  ai: "rules", phone: "rules", settings: "rules",
};
/** Views that moved out of Automations & AI, and where they live now. */
export const MOVED: Record<string, string> = { content: "/inbox/templates", sources: "/leads/find#lead-sources" };

export function sectionFor(s: string | null): SectionKey | undefined {
  if (!s) return undefined;
  if (s === "waiting" || s === "plans" || s === "rules") return s;
  return OLD_KEYS[s];
}

const P: Record<SectionKey, string> = {
  waiting: "M4 5h16v11H8l-4 4z",
  plans: "M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 6h6a4 4 0 0 1 0 8h-4a4 4 0 0 0 0 8h6",
  rules: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
};

export const SECTIONS: { key: SectionKey; label: string; what: string }[] = [
  { key: "waiting", label: "Waiting for you", what: "Drafts to read and send, and anything a rule stopped" },
  { key: "plans", label: "Plans", what: "What runs on its own, step by step, and who is in each" },
  { key: "rules", label: "Rules & voice", what: "Sending rules, connections and how the AI sounds" },
];

export function SectionIcon({ k, size = 18 }: { k: SectionKey; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none"><path d={P[k]} /></svg>;
}

/** The sending window, in the browser's own time: 8 AM to 9 PM. */
function windowNow() {
  const h = new Date().getHours();
  return h >= 8 && h < 21 ? { open: true, text: "Open until 9 PM" } : { open: false, text: "Opens at 8 AM" };
}

export function AutomationsHub({ start, scope }: { start?: SectionKey; scope?: AutoScope } = {}) {
  const { state, mode } = useStore();
  const [section, setSection] = useState<SectionKey>(start ?? "waiting");
  const [openWorkflow, setOpenWorkflow] = useState<string | null>(null);
  const resend = useResend();
  const twilio = useTwilio();
  const api = useOutreach();
  const [running, setRunning] = useState<"idle" | "busy" | "done" | string>("idle");
  const set = automationSettings(state);
  const held = problems(state);
  const failed = state.toSend.filter((t) => t.status === "failed").length;
  const stopped = held.length + failed;
  const waiting = state.toSend.filter((t) => t.status === "waiting" && toSendInScope(state, scope, t)).length;
  const inScope = state.workflows.filter((w) => triggerInScope(scope, w.published?.trigger ?? w.trigger));
  const live = inScope.filter((w) => w.status === "live").length;
  const edited = inScope.filter((w) => w.status === "draft" || w.edited).length;
  const inProgress = state.workflowRuns.filter((r) => r.status === "active" || r.status === "waiting" || r.status === "held" || r.status === "paused").length;
  const win = windowNow();
  const toMove = campaignsToMove(state).length;
  const go = (k: SectionKey, wf?: string) => { setSection(k); if (wf) setOpenWorkflow(wf); };
  const runNow = async () => {
    setRunning("busy");
    try { await api.runNow(); setRunning("done"); } catch (e) { setRunning((e as Error).message); }
  };

  const health: { label: string; value: string; tone: "" | "a" | "r"; to: SectionKey }[] = [
    { label: "Email", value: resend.status === undefined ? "Checking" : resend.status?.connected ? "Connected" : "Not connected", tone: resend.status?.connected ? "" : "a", to: "rules" },
    { label: "Texts", value: twilio.status?.connected ? "Connected" : "Twilio not connected", tone: twilio.status?.connected ? "" : "a", to: "rules" },
    { label: "Sending window", value: win.text, tone: win.open ? "" : "a", to: "rules" },
    { label: "AI writing", value: set.aiDrafts ? "On" : "Off", tone: set.aiDrafts ? "" : "a", to: "rules" },
    { label: "Problems", value: stopped ? `${stopped} to look at` : "None", tone: stopped ? "r" : "", to: "waiting" },
  ];

  // Each tab says what's in it before you open it: a number and one line.
  const tab: Record<SectionKey, { n: number | string; sub: string; tone?: "r" | "a" }> = {
    waiting: {
      n: waiting,
      sub: `${waiting === 1 ? "draft" : "drafts"} to send${stopped ? ` · ${stopped} stopped` : ""}`,
      tone: stopped ? "r" : waiting ? "a" : undefined,
    },
    plans: {
      n: live,
      sub: `live · ${inProgress} ${inProgress === 1 ? "contact" : "contacts"} in them${edited ? ` · ${edited} unpublished` : ""}`,
      tone: edited ? "a" : undefined,
    },
    rules: {
      n: set.paused ? "Paused" : "On",
      sub: set.paused ? "nothing is moving" : `sending ${win.open ? "now" : "from 8 AM"} · AI ${set.aiDrafts ? "on" : "off"}`,
      tone: set.paused ? "a" : undefined,
    },
  };

  return (
    <AutoScopeProvider value={scope}>
    <div className="flex flex-col gap-4">
      <section className="dusk rounded-[22px] px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-[13.5px] text-[#bcd2cf]">{state.org.name} · {scope ? `plans, AI writing, texts and email for ${AUTO_SCOPE[scope].who}.` : "plans, AI writing, texts and email in one place."} They run every 5 minutes, even when nobody has CoBunk open. New owners always get a draft a person sends.</p>
          {set.paused ? <span className="chip y">Paused: nothing is moving</span> : null}
          {mode !== "local" ? (
            <span className="flex items-center gap-2">
              {running === "done" ? <span role="status" className="text-[12.5px] font-semibold text-white">Up to date.</span> : running !== "idle" && running !== "busy" ? <span role="alert" className="text-[12.5px] font-semibold text-[#ffb4b4]">{running}</span> : null}
              <button className="btn sm" disabled={running === "busy"} onClick={runNow}>{running === "busy" ? "Running…" : "Run now"}</button>
            </span>
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {health.map((h) => (
            <button key={h.label} className="au-hc" onClick={() => go(h.to)}>
              <span className={`au-dot ${h.tone}`} />{h.label} <b>{h.value}</b>
            </button>
          ))}
        </div>
      </section>

      <nav className="au-tabs" aria-label="Automations sections">
        {SECTIONS.map((x) => {
          const t = tab[x.key];
          return (
            <button key={x.key} className={`au-tab ${section === x.key ? "on" : ""}`} onClick={() => go(x.key)} aria-current={section === x.key ? "page" : undefined}>
              <span className="au-tab-ic"><SectionIcon k={x.key} size={20} /></span>
              <span className="min-w-0">
                <span className="au-tab-l">{x.label}</span>
                <span className="au-tab-n"><b className={t.tone ?? ""}>{t.n}</b> {t.sub}</span>
                <span className="au-tab-w">{x.what}</span>
              </span>
            </button>
          );
        })}
      </nav>

      <section className="flex min-w-0 flex-col gap-3" aria-live="polite">
        {section === "waiting" ? (
          <>
            <ProblemsCard go={go} />
            <ToSendView />
          </>
        ) : null}
        {section === "plans" ? (
          <>
            <WorkflowsView open={openWorkflow} setOpen={setOpenWorkflow} />
            {toMove ? (
              <div role="status" className="flex flex-wrap items-center gap-3 rounded-[14px] bg-[var(--gold-l)] px-4 py-3 text-[13.5px] text-[var(--gold-ink)]">
                <span className="min-w-0 flex-1"><b>Campaigns are plans now.</b> You have {toMove} {toMove === 1 ? "campaign" : "campaigns"} to move here. Everyone in {toMove === 1 ? "it" : "them"} keeps their place.</span>
                <Link className="btn sm pri" href="/campaigns">Move {toMove === 1 ? "it" : "them"}</Link>
              </div>
            ) : null}
            <ActivityView go={go} />
          </>
        ) : null}
        {section === "rules" ? (
          <>
            <SetupCard go={go} />
            <RulesView email={resend.status?.connected} twilio={twilio.status} />
            <AiView />
          </>
        ) : null}
      </section>
      {mode === "local" ? <p className="faint text-center text-[12px]">Sample company and contacts. All names, addresses and numbers are made up.</p> : null}
    </div>
    </AutoScopeProvider>
  );
}
