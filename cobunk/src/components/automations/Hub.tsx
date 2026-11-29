"use client";

// Automations & AI: one place for workflows, AI drafts, texts and email, and the rules they follow.
// Send steps go by themselves only to people already working with the company; new owners and cold leads get drafts (lib/workflows.ts).

import { AUTO_SCOPE, toSendInScope, triggerInScope, type AutoScope } from "@/lib/auto-scope";
import { AutoScopeProvider } from "./scope";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { useResend } from "@/lib/resend-store";
import { useTwilio } from "@/lib/contact";
import { automationSettings, problems, sourceOf } from "@/lib/workflows";
import { dueSends } from "@/lib/grow";
import { dayString } from "@/lib/ops";
import { WorkflowsView } from "./Workflows";
import { ToSendView } from "./ToSendList";
import { ActivityView, AiView, AudiencesView, CampaignsView, ContentView, HomeView, PhoneView, RulesView, SourcesView, SOURCE_CARDS } from "./Sections";

export type SectionKey = "home" | "tosend" | "workflows" | "campaigns" | "audiences" | "content" | "ai" | "phone" | "sources" | "activity" | "settings";

const P: Record<SectionKey, string> = {
  home: "M3 11l9-8 9 8M5 10v10h14V10",
  tosend: "M4 5h16v11H8l-4 4z",
  workflows: "M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 6h6a4 4 0 0 1 0 8h-4a4 4 0 0 0 0 8h6",
  campaigns: "M3 11v2l13 6V5L3 11zM16 8a4 4 0 0 1 0 8",
  audiences: "M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 20a6 6 0 0 1 12 0M17 11a3 3 0 1 0 0-6M21 20a6 6 0 0 0-4-5.6",
  content: "M6 3h9l4 4v14H6zM9 12h7M9 16h7",
  ai: "M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z",
  phone: "M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 6a2 2 0 0 1 2-2",
  sources: "M4 13h5l1 3h4l1-3h5M4 13l3-8h10l3 8v6H4z",
  activity: "M3 12h4l3 8 4-16 3 8h4",
  settings: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
};

export const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "home", label: "Home" },
  { key: "tosend", label: "To send" },
  { key: "workflows", label: "Workflows" },
  { key: "campaigns", label: "Campaigns" },
  { key: "audiences", label: "Audiences" },
  { key: "content", label: "Content" },
  { key: "ai", label: "AI assistant" },
  { key: "phone", label: "Phone and texts" },
  { key: "sources", label: "Lead sources" },
  { key: "activity", label: "Activity" },
  { key: "settings", label: "Settings and rules" },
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
  const sections = SECTIONS.filter((x) => !scope || x.key !== "sources" || scope === "houses");
  const [section, setSection] = useState<SectionKey>(start ?? "workflows");
  const [openWorkflow, setOpenWorkflow] = useState<string | null>(null);
  const resend = useResend();
  const twilio = useTwilio();
  const set = automationSettings(state);
  const held = problems(state);
  const waiting = state.toSend.filter((t) => t.status === "waiting" && toSendInScope(state, scope, t)).length;
  const edited = state.workflows.filter((w) => (w.status === "draft" || w.edited) && triggerInScope(scope, w.published?.trigger ?? w.trigger)).length;
  const win = windowNow();
  const due = dueSends(state, dayString(new Date())).filter((d) => !scope || d.c.audience === AUTO_SCOPE[scope].campaign).length;
  const [opened] = useState(() => Date.now());
  const since = new Date(opened - 30 * 86_400_000).toISOString();
  const used = new Set(state.leads.filter((l) => l.createdAt >= since).map((l) => sourceOf(state, l)));
  const sourcesOn = SOURCE_CARDS.filter((c) => c.keys.some((k) => used.has(k))).length;
  const go = (k: SectionKey, wf?: string) => { setSection(k); if (wf) setOpenWorkflow(wf); };

  const health: { label: string; value: string; tone: "" | "a" | "r"; to: SectionKey }[] = [
    { label: "Email", value: resend.status === undefined ? "Checking" : resend.status?.connected ? "Connected" : "Not connected", tone: resend.status?.connected ? "" : "a", to: "settings" },
    { label: "Texts", value: twilio.status?.connected ? "You send each one" : "Twilio not connected", tone: twilio.status?.connected ? "" : "a", to: "phone" },
    { label: "Sending window", value: win.text, tone: win.open ? "" : "a", to: "settings" },
    ...(!scope || scope === "houses" ? [{ label: "Lead sources", value: `${sourcesOn} of ${SOURCE_CARDS.length}`, tone: (sourcesOn >= 3 ? "" : "a") as "" | "a", to: "sources" as SectionKey }] : []),
    { label: "AI writing", value: set.aiDrafts ? "On" : "Off", tone: set.aiDrafts ? "" : "a", to: "ai" },
    { label: "Problems", value: held.length ? `${held.length} to look at` : "None", tone: held.length ? "r" : "", to: "activity" },
  ];
  const badge: Partial<Record<SectionKey, { n: number; tone?: "a" }>> = {
    tosend: waiting ? { n: waiting } : undefined,
    workflows: edited ? { n: edited, tone: "a" } : undefined,
    activity: held.length ? { n: held.length, tone: "a" } : undefined,
    campaigns: due ? { n: due } : undefined,
  };

  return (
    <AutoScopeProvider value={scope}>
    <div className="flex flex-col gap-4">
      <section className="dusk rounded-[22px] px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-[13.5px] text-[#bcd2cf]">{state.org.name} · {scope ? `workflows, AI writing, texts and email for ${AUTO_SCOPE[scope].who}.` : "workflows, AI writing, texts and email in one place."} Messages go by themselves only to people already working with you. New owners always get a draft a person sends.</p>
          {set.paused ? <span className="chip y">Paused: nothing is moving</span> : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {health.map((h) => (
            <button key={h.label} className="au-hc" onClick={() => go(h.to)}>
              <span className={`au-dot ${h.tone}`} />{h.label} <b>{h.value}</b>
            </button>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[210px_minmax(0,1fr)]">
        <nav className="au-rail" aria-label="Automations sections">
          {sections.map((x) => (
            <button key={x.key} className={`au-rl ${section === x.key ? "on" : ""}`} onClick={() => go(x.key)} aria-current={section === x.key ? "page" : undefined}>
              <SectionIcon k={x.key} />{x.label}
              {badge[x.key] ? <span className={`ct ${badge[x.key]!.tone ?? ""}`}>{badge[x.key]!.n}</span> : null}
            </button>
          ))}
        </nav>
        <section className="flex min-w-0 flex-col gap-3" aria-live="polite">
          <div>
            <div className="text-[12px] text-[var(--faint)]">Automations &amp; AI › {SECTIONS.find((x) => x.key === section)?.label}</div>
          </div>
          {section === "home" ? <HomeView go={go} /> : null}
          {section === "tosend" ? <ToSendView /> : null}
          {section === "workflows" ? <WorkflowsView open={openWorkflow} setOpen={setOpenWorkflow} /> : null}
          {section === "campaigns" ? <CampaignsView /> : null}
          {section === "audiences" ? <AudiencesView /> : null}
          {section === "content" ? <ContentView go={go} /> : null}
          {section === "ai" ? <AiView /> : null}
          {section === "phone" ? <PhoneView status={twilio.status} /> : null}
          {section === "sources" ? <SourcesView go={go} /> : null}
          {section === "activity" ? <ActivityView go={go} /> : null}
          {section === "settings" ? <RulesView email={resend.status?.connected} /> : null}
        </section>
      </div>
      {mode === "local" ? <p className="faint text-center text-[12px]">Sample company and people. All names, addresses and numbers are made up.</p> : null}
    </div>
    </AutoScopeProvider>
  );
}
