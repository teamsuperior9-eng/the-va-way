"use client";

// Automations & AI pieces other than Plans (Workflows) and To send: problems and setup, campaigns,
// activity, the rules every plan follows, and the AI's voice.

import { AUTO_SCOPE } from "@/lib/auto-scope";
import { useAutoScope } from "./scope";
import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import type { TwilioStatus } from "@/lib/contact";
import type { EmojiLevel, Personality } from "@/lib/workflow-types";
import { DEFAULT_EMOJI, DEFAULT_PERSONALITY, EMOJIS, PERSONALITIES, VOICE_NOTES_MAX } from "@/lib/ai-voice";
import { AI_REPLIES_PER_DAY } from "@/lib/ai-replies";
import { AUDIENCE_LABEL, campaignStats, dueSends } from "@/lib/grow";
import { companyValues } from "@/lib/company-profile";
import { DETAILS, OWNER_DAY_CAP, RUN_LABEL, automationSettings, draftFlags, problems } from "@/lib/workflows";
import { setAutomationsPaused, updateAutomationSettings } from "@/lib/ops-automations";
import { CONTACT_RULES } from "@/lib/automation-rules";
import { liveGaps } from "@/lib/provider-gaps";
import { useConnected } from "./useConnected";
import { prettyPhone, STOP_LINE } from "../../../functions/src/sms";
import { ago } from "@/components/ui";
import type { SectionKey } from "./Hub";

type Go = (k: SectionKey, wf?: string) => void;

function Head({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><h2>{title}</h2><p className="muted mt-0.5 max-w-[70ch] text-[13.5px]">{children}</p></div>;
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`relative h-[22px] w-[40px] flex-none rounded-full ${on ? "bg-[var(--acc)]" : "bg-[#c4d0cb]"}`}>
      <span className={`absolute top-[3px] h-4 w-4 rounded-full bg-white transition-all ${on ? "right-[3px]" : "left-[3px]"}`} />
    </button>
  );
}

// ---------- Waiting for you: what stopped ----------

/** Connections missing, sends that failed and runs a rule held. Nothing when all is well. */
export function ProblemsCard({ go }: { go: Go }) {
  const { state } = useStore();
  const failedSends = state.toSend.filter((t) => t.status === "failed").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const held = problems(state);
  const gaps = liveGaps(state, useConnected());
  if (!held.length && !failedSends.length && !gaps.length) return null;
  return (
    <div className="card">
      <h3 className="mb-1">Stopped · needs you first</h3>
      {gaps.map((g) => (
        <div key={g.provider} className="au-row"><span><b>{g.provider === "email" ? "Email" : "Texts"}: not connected</b><br /><span className="text-[12.5px] text-[var(--muted)]">{g.text} Nothing fails or goes twice: connect it and the next ones go by themselves.</span></span><Link className="btn sm" href="/settings/integrations">Connect</Link></div>
      ))}
      {failedSends.slice(0, 4).map((t) => (
        <div key={t.id} className="au-row"><span><b>{t.channel === "text" ? "Text" : "Email"} to {state.people.find((p) => p.id === t.personId)?.name ?? "a contact"} didn&apos;t send</b><br /><span className="text-[12.5px] text-[var(--muted)]">{t.note ?? "The provider turned it down."} Send it below, or skip it. It won&apos;t go twice.</span></span></div>
      ))}
      {held.slice(0, 6).map((r) => (
        <div key={r.id} className="au-row"><span><b>{r.label}</b><br /><span className="text-[12.5px] text-[var(--muted)]">{r.why ?? RUN_LABEL[r.status].text}</span></span><button className="btn sm" onClick={() => go("plans", r.workflowId)}>Open the plan</button></div>
      ))}
    </div>
  );
}

// ---------- Rules & voice: setup still to do ----------

/** What's left to set up. Gone once everything is done. */
export function SetupCard({ go }: { go: Go }) {
  const { state } = useStore();
  const set = automationSettings(state);
  const steps: { label: string; done: boolean; to?: SectionKey; href?: string }[] = [
    { label: "Your AI's voice and sign-off", done: !!set.signOff.trim() && !!set.personality, href: "#ai-voice" },
    { label: "Mailing address for owner emails", done: !!state.settings.outreach.mailingAddress.trim(), href: "/campaigns" },
    { label: "A lead source bringing in leads", done: state.leads.length > 0, href: "/leads/find#lead-sources" },
    { label: "Rent reminders on", done: state.workflows.some((w) => w.status === "live" && w.published?.trigger.kind === "rent_due_soon"), to: "plans" },
    { label: "Owner follow-up plan live", done: state.workflows.some((w) => w.status === "live" && w.published?.trigger.kind === "lead_messaged"), to: "plans" },
    { label: "Your phone and links for CoBunk's messages", done: DETAILS.every((d) => !!companyValues(state)[d.key]), href: "/settings/business#company-profile" },
  ];
  const left = steps.filter((x) => !x.done).length;
  if (!left) return null;
  return (
    <div className="card">
      <h3 className="mb-1">Setup · {steps.length - left} of {steps.length} done</h3>
      {steps.map((x) => (
        <div key={x.label} className="au-row"><span>{x.label}</span>
          {x.done ? <span className="font-bold text-[var(--acc)]">Done</span>
            : x.href ? <Link className="btn sm" href={x.href}>To do</Link>
            : <button className="btn sm" onClick={() => go(x.to!)}>To do</button>}
        </div>
      ))}
    </div>
  );
}

// ---------- Plans: campaigns ----------

export function CampaignsView() {
  const { state: all } = useStore();
  const scope = useAutoScope();
  // In a stage, only the campaigns to that stage's audience.
  const state = scope ? { ...all, campaigns: all.campaigns.filter((c) => c.audience === AUTO_SCOPE[scope].campaign) } : all;
  const due = dueSends(all, dayString(new Date())).filter((d) => !scope || d.c.audience === AUTO_SCOPE[scope].campaign).length;
  return (
    <div className="card flex flex-col gap-2">
      <div className="flex items-center gap-2"><h3 className="mr-auto">Campaigns</h3><Link className="btn sm" href="/campaigns">Open Campaigns</Link></div>
      <p className="muted text-[13px]">Email sequences and one-time emails to a list. Texts to owners stay one at a time.</p>
      {state.campaigns.length ? state.campaigns.map((c) => {
        const st = campaignStats(state, c);
        return (
          <div key={c.id} className="au-row">
            <span><b>{c.name}</b><br /><span className="text-[12.5px] text-[var(--muted)]">{AUDIENCE_LABEL[c.audience]} · {c.steps.length} steps · {st.active} in it · {st.sent} sent</span></span>
            <span className={`chip ${c.status === "running" ? "g" : c.status === "paused" ? "y" : "b"}`}>{c.status === "running" ? "Running" : c.status === "paused" ? "Paused" : "Draft"}</span>
          </div>
        );
      }) : <p className="muted text-[13.5px]">No campaigns yet.</p>}
      {due ? <p className="text-[13.5px] font-semibold">{due} campaign {due === 1 ? "email is" : "emails are"} due today. Send {due === 1 ? "it" : "them"} from Campaigns.</p> : null}
    </div>
  );
}

// ---------- Plans: activity ----------

export function ActivityView({ go }: { go: Go }) {
  const { state } = useStore();
  const [filter, setFilter] = useState<"all" | "problems">("all");
  const runs = [...state.workflowRuns].filter((r) => filter === "all" || r.status === "held" || r.status === "failed")
    .sort((a, b) => (b.log[b.log.length - 1]?.at ?? b.startedAt).localeCompare(a.log[a.log.length - 1]?.at ?? a.startedAt)).slice(0, 30);
  const upcoming = state.workflowRuns.filter((r) => (r.status === "waiting" || r.status === "held") && r.nextAt).sort((a, b) => (a.nextAt ?? "").localeCompare(b.nextAt ?? "")).slice(0, 8);
  const name = (id: string) => state.workflows.find((w) => w.id === id)?.name ?? "Plan";
  return (
    <>
      <div className="card">
        <h3 className="mb-1">Coming up</h3>
        {upcoming.length ? upcoming.map((r) => (
          <div key={r.id} className="au-row"><span><b>{name(r.workflowId)}</b> · {r.label}</span><span className="text-[13px] tabular-nums text-[var(--muted)]">{new Date(r.nextAt!).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span></div>
        )) : <p className="muted text-[13.5px]">Nothing scheduled.</p>}
      </div>
      <div className="card">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <h3 className="mr-auto">What ran</h3>
          <button className={`btn sm ${filter === "all" ? "pri" : ""}`} onClick={() => setFilter("all")}>Everything</button>
          <button className={`btn sm ${filter === "problems" ? "pri" : ""}`} onClick={() => setFilter("problems")}>Held and failed · {problems(state).length}</button>
        </div>
        {runs.length ? runs.map((r) => {
          const last = r.log[r.log.length - 1];
          return (
            <div key={r.id} className="au-row">
              <span className="min-w-0"><b>{name(r.workflowId)}</b> · {r.label}<br /><span className="text-[12.5px] text-[var(--muted)]">{r.status === "held" || r.status === "failed" ? r.why : last?.text} · {ago(last?.at ?? r.startedAt)}</span></span>
              <span className="flex flex-none items-center gap-2"><span className={`chip ${RUN_LABEL[r.status].tone}`}>{RUN_LABEL[r.status].text}</span><button className="btn sm ghost" onClick={() => go("plans", r.workflowId)}>Open</button></span>
            </div>
          );
        }) : <p className="muted text-[13.5px]">{filter === "all" ? "Nothing has run yet." : "Nothing held or failed."}</p>}
      </div>
    </>
  );
}

// ---------- Rules & voice: the AI ----------

export function AiView() {
  const { state, act } = useStore();
  const set = automationSettings(state);
  const start = { tone: set.tone, signOff: set.signOff, neverUse: set.neverUse, personality: set.personality ?? DEFAULT_PERSONALITY, emoji: set.emoji ?? DEFAULT_EMOJI, voiceNotes: set.voiceNotes ?? "" };
  const [form, setForm] = useState(start);
  const [saved, setSaved] = useState(false);
  const [practice, setPractice] = useState("");
  const edit = (p: Partial<typeof form>) => { setForm({ ...form, ...p }); setSaved(false); };
  const changed = (Object.keys(start) as (keyof typeof start)[]).some((k) => form[k] !== start[k]);
  const flags = practice.trim() ? draftFlags(practice, { neverUse: form.neverUse }) : [];
  const replies = set.aiReplies !== false;
  return (
    <>
      <div id="ai-voice" className="scroll-mt-4"><Head title="AI voice">How the AI sounds, and what it does by itself. The fair housing check and the facts-only rule apply whatever voice you pick.</Head></div>

      <div className="card flex flex-col gap-3">
        <h3>Its personality</h3>
        <div className="ai-voices" role="radiogroup" aria-label="Personality">
          {(Object.keys(PERSONALITIES) as Personality[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={form.personality === k} className={`ai-voice ${form.personality === k ? "on" : ""}`} onClick={() => edit({ personality: k })}>
              <span className="text-[13.5px] font-bold">{PERSONALITIES[k].label}</span>
              <span className="text-[12px] text-[var(--muted)]">{PERSONALITIES[k].hint}</span>
              <span className="ai-bubble">{withEmoji(PERSONALITIES[k].example, form.emoji)}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[13px] font-bold">Emojis</span>
          <div className="ai-seg" role="radiogroup" aria-label="Emojis">
            {(Object.keys(EMOJIS) as EmojiLevel[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={form.emoji === k} className={form.emoji === k ? "on" : ""} onClick={() => edit({ emoji: k })}>{EMOJIS[k].label}</button>
            ))}
          </div>
          <span className="faint text-[12px]">Never in messages about money owed, problems or notices.</span>
        </div>
        <label className="field">Anything else about how you talk (optional)
          <textarea className="textarea" rows={2} maxLength={VOICE_NOTES_MAX} value={form.voiceNotes} placeholder="Say “y'all”. Call members by their first name. Never say “unit”, we say “room”." onChange={(e) => edit({ voiceNotes: e.target.value })} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field">Sign-off<input className="input" maxLength={80} value={form.signOff} onChange={(e) => edit({ signOff: e.target.value })} /></label>
          <label className="field">Never use (commas between)<input className="input" maxLength={300} value={form.neverUse} onChange={(e) => edit({ neverUse: e.target.value })} /></label>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn sm pri" disabled={!changed} onClick={() => { act((s) => updateAutomationSettings(s, form)); setSaved(true); }}>Save</button>
          {saved ? <span role="status" className="text-[13px] font-semibold text-[var(--acc-ink)]">Saved.</span> : null}
        </div>
      </div>

      <div className="card flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <h3 className="mr-auto">When someone writes back</h3>
          <span className="text-[13px] font-semibold">{replies ? "AI answers routine questions" : "Off: every answer is a draft"}</span>
          <Toggle label="AI answers routine questions" on={replies} onChange={(v) => act((s) => updateAutomationSettings(s, { aiReplies: v }))} />
        </div>
        <div className="ai-flow" aria-label="How an answer is decided">
          <div className="ai-step"><span className="ai-dot">1</span><b>They text or email</b><span>An applicant, member, caseworker or landlord you&apos;re working with.</span></div>
          <span className="ai-arrow" aria-hidden="true" />
          <div className="ai-step"><span className="ai-dot">2</span><b>The AI reads their records</b><span>Move-in date, rent due, tour time, documents to sign. Nothing else.</span></div>
          <span className="ai-arrow" aria-hidden="true" />
          <div className="ai-split">
            <div className="ai-step ok"><span className="ai-dot">✓</span><b>Routine: it answers</b><span>In your voice, in the same conversation, up to {AI_REPLIES_PER_DAY} times a day each.</span></div>
            <div className="ai-step hold"><span className="ai-dot">!</span><b>Anything else: a draft for you</b><span>Money they question, legal, fair housing, a complaint, their application, an accommodation, moving out, or someone new.</span></div>
            <div className="ai-step urgent"><span className="ai-dot">⚡</span><b>An emergency: a task now</b><span>Gas, fire, flooding, someone hurt. Your house manager gets it, due today.</span></div>
          </div>
        </div>
        <p className="faint text-[12.5px]">When someone on your team wrote to them in the last 2 hours, the AI stays out of it. STOP and opt-outs are always honored.</p>
      </div>

      <div className="grid gap-2.5 lg:grid-cols-2">
        <div className="card flex flex-col">
          <h3 className="mb-1">Where else the AI helps</h3>
          <div className="au-row"><span>Writes your Send steps in your voice, just before they go</span><Toggle label="AI writes workflow messages" on={set.aiDrafts} onChange={(v) => act((s) => updateAutomationSettings(s, { aiDrafts: v }))} /></div>
          <div className="au-row"><span>Draft texts and emails to owners</span><Link className="text-[13px]" href="/leads">In Leads</Link></div>
          <div className="au-row"><span>Read pasted listings</span><Link className="text-[13px]" href="/leads/find">In Find leads</Link></div>
          <div className="au-row"><span>Summarize calls after you hang up</span><Link className="text-[13px]" href="/leads">In Leads</Link></div>
          <div className="au-row"><span>Writes to new owners by itself</span><span className="text-[var(--muted)]">Never</span></div>
          <div className="au-row"><span>Answers or places phone calls</span><span className="text-[var(--muted)]">Not offered</span></div>
        </div>
        <div className="card flex flex-col gap-2">
          <h3>Try the wording check</h3>
          <p className="muted text-[13.5px]">Paste a message and see what the check would flag. Practice only, nothing is saved or sent.</p>
          <textarea className="textarea" rows={3} value={practice} onChange={(e) => setPractice(e.target.value)} placeholder="Hi! Our home is perfect for…" aria-label="Message to check" />
          {practice.trim() ? (flags.length ? <ul className="list-disc pl-5 text-[13px] text-[#9b1c1c]">{flags.map((f) => <li key={f.text}>“{f.text}”: {f.why} {f.fix}</li>)}</ul> : <p className="text-[13px] font-semibold text-[var(--acc-ink)]">Nothing flagged.</p>) : null}
        </div>
      </div>
    </>
  );
}

/** The example in a voice card, with the emojis the company picked. */
function withEmoji(text: string, level: EmojiLevel) {
  if (level === "none") return text;
  return level === "some" ? `${text} 🏡` : `🎉 ${text} 🏡✨`;
}

// ---------- Rules & voice: the rules ----------

export function RulesView({ email, twilio }: { email?: boolean; twilio?: TwilioStatus | null }) {
  const { state, act } = useStore();
  const set = automationSettings(state);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Head title="Rules">Every plan, campaign and AI answer follows these. A plan can&apos;t turn them off.</Head>
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <div className="card">
          <h3 className="mb-1">Sending</h3>
          <div className="au-row">
            <span><b>Pause everything</b><br /><span className="text-[12.5px] text-[var(--muted)]">{set.paused ? `Paused ${ago(set.pausedAt)}. Plans are stopped where they are; drafts stay in Waiting for you.` : "Plans stop where they are; drafts stay in Waiting for you."}</span></span>
            {set.paused ? <button className="btn sm pri" onClick={() => act((s, now) => setAutomationsPaused(s, false, now))}>Turn back on</button>
              : confirm ? <span className="flex gap-1.5"><button className="btn sm" onClick={() => setConfirm(false)}>Cancel</button><button className="btn sm danger" onClick={() => { act((s, now) => setAutomationsPaused(s, true, now)); setConfirm(false); }}>Pause all</button></span>
              : <button className="btn sm" onClick={() => setConfirm(true)}>Pause</button>}
          </div>
          <div className="au-row"><span>Email sends from</span><span>{email ? "Your company's connected mailbox" : <Link href="/settings/integrations">Connect email</Link>}</span></div>
          <div className="au-row"><span>Texts send from</span><span>{twilio?.connected ? <>{twilio.phone ? prettyPhone(twilio.phone) : "Your Twilio number"}{twilio.test ? " · test mode" : ""}</> : <Link href="/settings/integrations">Connect Twilio</Link>}</span></div>
          <div className="au-row"><span>Replies and STOP</span><span>{twilio?.webhookUrl ? "Come back to CoBunk" : <Link href="/settings/integrations">Set up in Integrations</Link>}</span></div>
          <div className="au-row"><span>Sending window, their time zone</span><span>8 AM to 9 PM</span></div>
          <div className="au-row"><span>Texts and emails to new owners and cold leads</span><span>A person sends each one</span></div>
          <div className="au-row"><span>Texts only to people who agreed to texts</span><span>Others get an email</span></div>
          <div className="au-row"><span>Owners reached a day</span><span>{OWNER_DAY_CAP}</span></div>
          <div className="au-row"><span>STOP and do-not-contact</span><span className="font-bold text-[var(--acc)]">Always honored</span></div>
          <div className="au-row"><span>Fair housing check on every message</span><span className="font-bold text-[var(--acc)]">Always on</span></div>
          <div className="au-row"><span>First text to a number ends with “{STOP_LINE}”</span><span className="font-bold text-[var(--acc)]">Always added</span></div>
          <div className="au-row"><span>Mailing address in every owner email</span><span>{state.settings.outreach.mailingAddress.trim() ? "Set" : <Link href="/campaigns">Add it in Campaigns</Link>}</span></div>
        </div>
        <div className="card">
          <h3 className="mb-1">When your team and your contacts act</h3>
          <p className="faint mb-2 text-[12.5px]">The same rules apply to plans, campaigns and messages your team sends. Each one shows in the contact&apos;s history, with why.</p>
          {CONTACT_RULES.map((r) => (
            <div key={r.when} className="au-row items-start">
              <span className="min-w-0"><b>{r.when}</b><br /><span className="text-[12.5px] text-[var(--muted)]">{r.detail}</span></span>
              <span className={`chip flex-none ${r.does === "Stops" ? "r" : r.does === "Pauses" || r.does === "Holds" ? "y" : "b"}`}>{r.does}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
