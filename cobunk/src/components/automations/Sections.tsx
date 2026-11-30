"use client";

// Automations & AI sections other than Workflows and To send.

import { AUTO_SCOPE } from "@/lib/auto-scope";
import { useAutoScope } from "./scope";
import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import type { TwilioStatus } from "@/lib/contact";
import type { EmojiLevel, Personality, SourceKey } from "@/lib/workflow-types";
import { DEFAULT_EMOJI, DEFAULT_PERSONALITY, EMOJIS, PERSONALITIES, VOICE_NOTES_MAX } from "@/lib/ai-voice";
import { AI_REPLIES_PER_DAY } from "@/lib/ai-replies";
import { useOutreach } from "@/lib/contact";
import { AUDIENCE_LABEL, campaignStats, dueSends } from "@/lib/grow";
import { companyValues, profileOf, setProfile } from "@/lib/company-profile";
import { AUDIENCES, DETAILS, OWNER_DAY_CAP, RUN_LABEL, automationSettings, draftFlags, flatSteps, problems, sourceOf } from "@/lib/workflows";
import { MERGE_FIELDS, SNIPPETS, fieldsIn } from "@/lib/starter-library";
import type { DetailKey } from "@/lib/workflow-types";
import { GROUP_LABEL } from "./content-groups";
import { LaunchPackContent } from "./LaunchPackContent";
import { setAutomationsPaused, updateAutomationSettings } from "@/lib/ops-automations";
import { CONTACT_RULES, MANUAL_PAUSE_DAYS } from "@/lib/automation-rules";
import { liveGaps } from "@/lib/provider-gaps";
import { useConnected } from "./useConnected";
import { prettyPhone, STOP_LINE } from "../../../functions/src/sms";
import { ago } from "@/components/ui";
import type { SectionKey } from "./Hub";

type Go = (k: SectionKey, wf?: string) => void;

function Head({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><h2>{title}</h2><p className="muted mt-0.5 max-w-[70ch] text-[13.5px]">{children}</p></div>;
}

function Tile({ label, value, sub, onClick }: { label: string; value: React.ReactNode; sub: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-[16px] border border-[var(--line)] bg-white px-4 py-3 text-left hover:border-[#c4d0cb]">
      <div className="text-[12px] font-semibold text-[var(--muted)]">{label}</div>
      <div className="h text-[26px] tabular-nums">{value}</div>
      <div className="text-[12px] text-[var(--faint)]">{sub}</div>
    </button>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={`relative h-[22px] w-[40px] flex-none rounded-full ${on ? "bg-[var(--acc)]" : "bg-[#c4d0cb]"}`}>
      <span className={`absolute top-[3px] h-4 w-4 rounded-full bg-white transition-all ${on ? "right-[3px]" : "left-[3px]"}`} />
    </button>
  );
}

// ---------- Home ----------

export function HomeView({ go }: { go: Go }) {
  const { state, mode } = useStore();
  const api = useOutreach();
  const [running, setRunning] = useState<"idle" | "busy" | "done" | string>("idle");
  const weekAgo = new Date(new Date().getTime() - 7 * 86_400_000).toISOString();
  const byItself = state.toSend.filter((t) => t.auto && t.status === "sent" && (t.doneAt ?? "") > weekAgo).length;
  const going = state.toSend.filter((t) => t.status === "queued").length;
  const failed = state.toSend.filter((t) => t.status === "failed").length;
  const runNow = async () => {
    setRunning("busy");
    try { await api.runNow(); setRunning("done"); } catch (e) { setRunning((e as Error).message); }
  };
  const live = state.workflows.filter((w) => w.status === "live").length;
  const drafts = state.workflows.filter((w) => w.status === "draft").length;
  const paused = state.workflows.filter((w) => w.status === "paused").length;
  const inProgress = state.workflowRuns.filter((r) => r.status === "active" || r.status === "waiting" || r.status === "held" || r.status === "paused").length;
  const failedSends = state.toSend.filter((t) => t.status === "failed").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const waiting = state.toSend.filter((t) => t.status === "waiting").length;
  const held = problems(state);
  const gaps = liveGaps(state, useConnected());
  const today = dayString(new Date());
  const heldToday = held.filter((r) => r.log.some((e) => dayString(new Date(e.at)) === today)).length;
  const set = automationSettings(state);
  const steps: [string, boolean, SectionKey][] = [
    ["Your AI's voice and personality", !!set.signOff.trim() && !!set.personality, "ai"],
    ["Mailing address for owner emails", !!state.settings.outreach.mailingAddress.trim(), "settings"],
    ["A lead source bringing in leads", state.leads.length > 0, "sources"],
    ["Rent reminders on", state.workflows.some((w) => w.status === "live" && w.published?.trigger.kind === "rent_due_soon"), "workflows"],
    ["Owner follow-up workflow live", state.workflows.some((w) => w.status === "live" && w.published?.trigger.kind === "lead_messaged"), "workflows"],
    ["Your phone and links for CoBunk's messages", DETAILS.every((d) => !!companyValues(state)[d.key]), "content"],
  ];
  return (
    <>
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto"><Head title="Home">What runs on its own, what needs you, and what to set up next. Your automations run every 5 minutes, even when nobody has CoBunk open.</Head></div>
        {mode !== "local" ? (
          <div className="flex items-center gap-2">
            {running === "done" ? <span role="status" className="text-[13px] font-semibold text-[var(--acc-ink)]">Done. Everything is up to date.</span> : running !== "idle" && running !== "busy" ? <span role="alert" className="text-[13px] font-semibold text-[#b42318]">{running}</span> : null}
            <button className="btn sm" disabled={running === "busy"} onClick={runNow}>{running === "busy" ? "Running…" : "Run now"}</button>
          </div>
        ) : null}
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-5">
        <Tile label="Live workflows" value={live} sub={`${drafts} drafts · ${paused} paused`} onClick={() => go("workflows")} />
        <Tile label="Contacts in progress" value={inProgress} sub="in your workflows now" onClick={() => go("activity")} />
        <Tile label="To send, waiting for you" value={waiting} sub="drafts to read and send" onClick={() => go("tosend")} />
        <Tile label="Went by itself" value={byItself} sub={`in the last 7 days${going ? ` · ${going} going now` : ""}${failed ? ` · ${failed} didn't send` : ""}`} onClick={() => go("tosend")} />
        <Tile label="Held today" value={heldToday} sub="by the sending rules" onClick={() => go("activity")} />
      </div>
      <div className="grid gap-2.5 lg:grid-cols-2">
        <div className="card">
          <h3 className="mb-1">Problems</h3>
          {gaps.map((g) => (
            <div key={g.provider} className="au-row"><span><b>{g.provider === "email" ? "Email" : "Texts"}: not connected</b><br /><span className="text-[12.5px] text-[var(--muted)]">{g.text} Nothing fails or goes twice: connect it and the next ones go by themselves.</span></span><Link className="btn sm" href="/settings/integrations">Connect</Link></div>
          ))}
          {failedSends.slice(0, 4).map((t) => (
            <div key={t.id} className="au-row"><span><b>{t.channel === "text" ? "Text" : "Email"} to {state.people.find((p) => p.id === t.personId)?.name ?? "a contact"} didn&apos;t send</b><br /><span className="text-[12.5px] text-[var(--muted)]">{t.note ?? "The provider turned it down."} Send it from To send, or skip it. It won&apos;t go twice.</span></span><button className="btn sm" onClick={() => go("tosend")}>Fix</button></div>
          ))}
          {held.slice(0, 6).map((r) => (
            <div key={r.id} className="au-row"><span><b>{r.label}</b><br /><span className="text-[12.5px] text-[var(--muted)]">{r.why ?? RUN_LABEL[r.status].text}</span></span><button className="btn sm" onClick={() => go("workflows", r.workflowId)}>Open</button></div>
          ))}
          {!held.length && !failedSends.length && !gaps.length ? <p className="muted text-[13.5px]">Nothing held or failed.</p> : null}
        </div>
        <div className="card">
          <h3 className="mb-1">Setup checklist · {steps.filter((x) => x[1]).length} of {steps.length} done</h3>
          {steps.map(([label, done, to]) => (
            <div key={label} className="au-row"><span>{label}</span>{done ? <span className="font-bold text-[var(--acc)]">Done</span> : <button className="btn sm" onClick={() => go(to)}>To do</button>}</div>
          ))}
        </div>
      </div>
    </>
  );
}

// ---------- Campaigns ----------

export function CampaignsView() {
  const { state: all } = useStore();
  const scope = useAutoScope();
  // In a stage, only the campaigns to that stage's audience.
  const state = scope ? { ...all, campaigns: all.campaigns.filter((c) => c.audience === AUTO_SCOPE[scope].campaign) } : all;
  const due = dueSends(all, dayString(new Date())).filter((d) => !scope || d.c.audience === AUTO_SCOPE[scope].campaign).length;
  return (
    <>
      <Head title="Campaigns">Email sequences and one-time emails to an audience. Texts to owners stay one at a time.</Head>
      <div className="card">
        {state.campaigns.length ? state.campaigns.map((c) => {
          const st = campaignStats(state, c);
          return (
            <div key={c.id} className="au-row">
              <span><b>{c.name}</b><br /><span className="text-[12.5px] text-[var(--muted)]">{AUDIENCE_LABEL[c.audience]} · {c.steps.length} steps · {st.active} in it · {st.sent} sent</span></span>
              <span className={`chip ${c.status === "running" ? "g" : c.status === "paused" ? "y" : "b"}`}>{c.status === "running" ? "Running" : c.status === "paused" ? "Paused" : "Draft"}</span>
            </div>
          );
        }) : <p className="muted text-[13.5px]">No campaigns yet.</p>}
      </div>
      {due ? <p className="text-[13.5px] font-semibold">{due} campaign {due === 1 ? "email is" : "emails are"} due today. Send {due === 1 ? "it" : "them"} from Campaigns.</p> : null}
      <div><Link className="btn sm pri" href="/campaigns">Open Campaigns</Link></div>
    </>
  );
}

// ---------- Audiences ----------

export function AudiencesView() {
  const { state } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const today = dayString(new Date());
  return (
    <>
      <Head title="Audiences">Who your workflows and campaigns reach. Built from your records, so they stay up to date.</Head>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {AUDIENCES.map((a) => {
          const people = a.who(state, today);
          return (
            <div key={a.key} className="card flat !p-4">
              <div className="flex items-center justify-between gap-2"><b>{a.label}</b><span className="chip g">Built in</span></div>
              <button className="mt-1 text-[12.5px] text-[var(--muted)] underline-offset-2 hover:underline" onClick={() => setOpen(open === a.key ? null : a.key)}>{people.length} {people.length === 1 ? "person" : "people"}</button>
              {open === a.key ? <ul className="mt-1 text-[12.5px]">{people.slice(0, 25).map((p) => <li key={p.id}><Link href={`/people/${p.id}`}>{p.name}</Link>{p.unsubscribed ? " · unsubscribed" : p.textOptOut ? " · texted STOP" : ""}</li>)}</ul> : null}
            </div>
          );
        })}
      </div>
    </>
  );
}

// ---------- Content ----------

export function ContentView({ go }: { go: Go }) {
  const { state, act } = useStore();
  const set = automationSettings(state);
  // The company profile (Settings › Business setup) is where these live; this form edits the same values.
  const prof = profileOf(state);
  const current: Partial<Record<DetailKey, string>> = { phone: prof.phone, application_link: prof.applicationLink, pay_link: prof.payLink, tour_link: prof.tourLink };
  const [details, setDetails] = useState<Partial<Record<DetailKey, string>>>(current);
  const [saved, setSaved] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const changed = DETAILS.some((d) => (details[d.key] ?? "") !== (current[d.key] ?? ""));
  const used = (key: string) => state.workflows.filter((w) => w.status !== "archived" && flatSteps(w.published?.steps ?? w.steps).some((x) => x.config.snippet === key)).length;
  const groups = [...new Set(SNIPPETS.map((x) => x.group))];
  return (
    <>
      <Head title="Content">CoBunk&apos;s messages for the everyday jobs, and every email, text and script from the Launch Pack. Use them in a workflow&apos;s draft steps, or copy them into your own.</Head>
      <div className="card flex flex-col gap-3">
        <h3>Your details for these messages</h3>
        <p className="muted text-[13px]">Saved in your <Link href="/settings/business#company-profile" className="font-semibold text-[var(--acc-ink)]">company profile</Link> with your logo and address. Filled in for you wherever a message has the field. Until you add one, drafts keep the field (like {"{pay_link}"}) and Send waits until a person fills it in.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {DETAILS.map((d) => (
            <label key={d.key} className="field">{d.label} <span className="faint text-[12px]">{`{${d.key}}`}</span>
              <input className="input" maxLength={300} placeholder={d.hint} value={details[d.key] ?? ""} onChange={(e) => { setDetails({ ...details, [d.key]: e.target.value }); setSaved(false); }} />
            </label>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button className="btn sm pri" disabled={!changed} onClick={() => { act((s) => setProfile(s, { ...s.settings.profile, phone: details.phone?.trim(), applicationLink: details.application_link?.trim(), payLink: details.pay_link?.trim(), tourLink: details.tour_link?.trim() })); setSaved(true); }}>Save details</button>
          {saved && !changed ? <span className="text-[13px] font-semibold text-[var(--acc)]">Saved.</span> : null}
        </div>
      </div>
      {groups.map((g) => (
        <div key={g} className="card">
          <h3 className="mb-1">{GROUP_LABEL[g]}</h3>
          {SNIPPETS.filter((x) => x.group === g).map((x) => {
            const flags = draftFlags(`${x.subject ?? ""}
${x.body}`, set);
            const n = used(x.key);
            const isOpen = openKey === x.key;
            return (
              <div key={x.key} className="au-row flex-col !items-stretch">
                <button className="flex w-full items-start gap-2 text-left" aria-expanded={isOpen} onClick={() => setOpenKey(isOpen ? null : x.key)}>
                  <span className="min-w-0 flex-1">
                    <b>{x.title}</b> <span className={`chip ${x.channel === "text" ? "b" : ""}`}>{x.channel === "text" ? "Text" : "Email"}</span>
                    <br /><span className="text-[12.5px] text-[var(--muted)]">When: {x.when}</span>
                    <span className="mt-1 flex flex-wrap gap-1">{fieldsIn(x).map((f) => <span key={f} className="au-tok" title={MERGE_FIELDS[f] ?? f}>{`{${f}}`}</span>)}</span>
                  </span>
                  <span className="flex-none text-[12.5px] text-[var(--muted)]">{flags.length ? <span className="chip r">Check wording</span> : n ? `In ${n} workflow${n === 1 ? "" : "s"}` : ""}</span>
                </button>
                {isOpen ? (
                  <div className="mt-2 rounded-[12px] bg-[var(--bg)] p-3 text-[13px]">
                    {x.subject ? <p className="mb-2"><b>Subject:</b> {x.subject}</p> : null}
                    <p className="whitespace-pre-wrap">{x.body}</p>
                    {x.channel === "text" ? <p className="faint mt-2 text-[12px]">A draft a person sends, one at a time, to someone who reached out first or agreed to texts.</p> : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ))}
      <LaunchPackContent />
      <div className="card">
        <div className="au-row">
          <span><b>Texting consent wording</b><br /><span className="text-[12.5px] text-[var(--muted)]">The first text CoBunk sends to a number names your company and ends with “{STOP_LINE}”.</span></span>
          <span className="chip g">Always added</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2"><button className="btn sm" onClick={() => go("workflows")}>Use one in a workflow</button><Link className="btn sm ghost" href="/campaigns">Campaign emails</Link></div>
    </>
  );
}

// ---------- AI assistant ----------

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
      <Head title="AI assistant">How the AI sounds, and what it does by itself. The fair housing check and the facts-only rule apply whatever voice you pick.</Head>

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

// ---------- Phone and texts ----------

export function PhoneView({ status }: { status: TwilioStatus | null | undefined }) {
  return (
    <>
      <Head title="Phone and texts">Your Twilio number and how calls and texts work with your automations. A person places every call.</Head>
      <div className="card">
        <div className="au-row"><span><b>{status?.phone ? prettyPhone(status.phone) : "No number yet"}</b>{status?.test ? " · test mode" : ""}</span><span>{status?.connected ? "Owner outreach, replies into Inbox" : <Link href="/settings/integrations">Connect Twilio</Link>}</span></div>
        <div className="au-row"><span>Texts to new owners and cold leads</span><span>A person sends each one</span></div>
        <div className="au-row"><span>Texts to contacts already working with you</span><span>A Send a text step sends them by itself</span></div>
        <div className="au-row"><span>Your own call or text to a contact</span><span>Pauses their workflows {MANUAL_PAUSE_DAYS} days</span></div>
        <div className="au-row"><span>Sending window</span><span>8 AM to 9 PM their time</span></div>
        <div className="au-row"><span>STOP and do-not-contact</span><span className="font-bold text-[var(--acc)]">Always honored</span></div>
        <div className="au-row"><span>Replies and STOP</span><span>{status?.webhookUrl ? "Come back to CoBunk" : "Set up in Integrations"}</span></div>
        <div className="au-row"><span>AI answering or placing calls</span><span className="text-[var(--muted)]">Not offered</span></div>
      </div>
      <div><Link className="btn sm" href="/settings/integrations">Twilio settings in Integrations</Link></div>
    </>
  );
}

// ---------- Lead sources ----------

export const SOURCE_CARDS: { name: string; how: string; keys: SourceKey[]; setup: string }[] = [
  { name: "Facebook Marketplace and groups", how: "Pasted posts, or found by the finder", keys: ["facebook"], setup: "/leads/search" },
  { name: "Zillow", how: "Saved-search emails into your inbox, or pasted listings", keys: ["zillow"], setup: "/leads/search" },
  { name: "Craigslist", how: "Pasted listings", keys: ["craigslist"], setup: "/leads/find" },
  { name: "HotPads and other sites", how: "Pasted listings", keys: ["hotpads", "other_site"], setup: "/leads/find" },
  { name: "Website contact form", how: "The form on your own site", keys: ["website"], setup: "/settings/integrations" },
  { name: "Referrals", how: "Partners, caseworkers and owners you know", keys: ["referral"], setup: "/leads" },
  { name: "Mailer replies", how: "Calls and texts back from your mailers", keys: ["mailer", "records"], setup: "/leads" },
];

export function SourcesView({ go }: { go: Go }) {
  const { state } = useStore();
  const [opened] = useState(() => Date.now());
  const week = new Date(opened - 7 * 86_400_000).toISOString();
  const month = new Date(opened - 30 * 86_400_000).toISOString();
  const starts = (keys: SourceKey[]) => state.workflows.filter((w) => w.status === "live" && w.published && (w.published.trigger.kind === "lead_messaged" || (w.published.trigger.kind === "lead_added" && (!w.published.trigger.source || keys.includes(w.published.trigger.source)))));
  return (
    <>
      <Head title="Lead sources">Where your houses come from, and which workflows each one starts.</Head>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {SOURCE_CARDS.map((c) => {
          const leads = state.leads.filter((l) => c.keys.includes(sourceOf(state, l)));
          const recent = leads.filter((l) => l.createdAt >= week).length;
          const on = leads.some((l) => l.createdAt >= month);
          const flows = starts(c.keys);
          return (
            <div key={c.name} className="card flat flex flex-col gap-1 !p-4">
              <div className="flex items-center justify-between gap-2"><b>{c.name}</b><span className={`chip ${on ? "g" : "y"}`}>{on ? "Bringing in leads" : "Nothing in 30 days"}</span></div>
              <div className="text-[12.5px] text-[var(--muted)]">{c.how}{recent ? ` · ${recent} new in 7 days` : ""} · {leads.length} leads in all</div>
              <div className="text-[12.5px] text-[var(--muted)]">Starts: {flows.length ? flows.map((w) => w.name).join(", ") : "no workflow yet"}</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5"><button className="btn sm" onClick={() => go("workflows")}>Create a workflow</button><Link className="btn sm ghost" href={c.setup}>Set it up</Link></div>
            </div>
          );
        })}
      </div>
    </>
  );
}

// ---------- Activity ----------

export function ActivityView({ go }: { go: Go }) {
  const { state } = useStore();
  const [filter, setFilter] = useState<"all" | "problems">("all");
  const runs = [...state.workflowRuns].filter((r) => filter === "all" || r.status === "held" || r.status === "failed")
    .sort((a, b) => (b.log[b.log.length - 1]?.at ?? b.startedAt).localeCompare(a.log[a.log.length - 1]?.at ?? a.startedAt)).slice(0, 60);
  const upcoming = state.workflowRuns.filter((r) => (r.status === "waiting" || r.status === "held") && r.nextAt).sort((a, b) => (a.nextAt ?? "").localeCompare(b.nextAt ?? "")).slice(0, 8);
  const name = (id: string) => state.workflows.find((w) => w.id === id)?.name ?? "Workflow";
  return (
    <>
      <Head title="Activity">What ran, what was drafted, what was held and why, and what&apos;s coming up.</Head>
      <div className="flex gap-2">
        <button className={`btn sm ${filter === "all" ? "pri" : ""}`} onClick={() => setFilter("all")}>Everything</button>
        <button className={`btn sm ${filter === "problems" ? "pri" : ""}`} onClick={() => setFilter("problems")}>Held and failed · {problems(state).length}</button>
      </div>
      <div className="card">
        {runs.length ? runs.map((r) => {
          const last = r.log[r.log.length - 1];
          return (
            <div key={r.id} className="au-row">
              <span className="min-w-0"><b>{name(r.workflowId)}</b> · {r.label}<br /><span className="text-[12.5px] text-[var(--muted)]">{r.status === "held" || r.status === "failed" ? r.why : last?.text} · {ago(last?.at ?? r.startedAt)}</span></span>
              <span className="flex flex-none items-center gap-2"><span className={`chip ${RUN_LABEL[r.status].tone}`}>{RUN_LABEL[r.status].text}</span><button className="btn sm ghost" onClick={() => go("workflows", r.workflowId)}>Open</button></span>
            </div>
          );
        }) : <p className="muted text-[13.5px]">{filter === "all" ? "Nothing has run yet." : "Nothing held or failed."}</p>}
      </div>
      <div className="card">
        <h3 className="mb-1">Coming up</h3>
        {upcoming.length ? upcoming.map((r) => (
          <div key={r.id} className="au-row"><span><b>{name(r.workflowId)}</b> · {r.label}</span><span className="text-[13px] tabular-nums text-[var(--muted)]">{new Date(r.nextAt!).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span></div>
        )) : <p className="muted text-[13.5px]">Nothing scheduled.</p>}
      </div>
    </>
  );
}

// ---------- Settings and rules ----------

export function RulesView({ email }: { email?: boolean }) {
  const { state, act } = useStore();
  const set = automationSettings(state);
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Head title="Settings and rules">Rules every workflow follows. A workflow can&apos;t turn them off.</Head>
      <div className="card">
        <div className="au-row">
          <span><b>Pause everything</b><br /><span className="text-[12.5px] text-[var(--muted)]">{set.paused ? `Paused ${ago(set.pausedAt)}. Workflows are stopped where they are; drafts stay in To send.` : "Workflows stop where they are; drafts stay in To send."}</span></span>
          {set.paused ? <button className="btn sm pri" onClick={() => act((s, now) => setAutomationsPaused(s, false, now))}>Turn back on</button>
            : confirm ? <span className="flex gap-1.5"><button className="btn sm" onClick={() => setConfirm(false)}>Cancel</button><button className="btn sm danger" onClick={() => { act((s, now) => setAutomationsPaused(s, true, now)); setConfirm(false); }}>Pause all</button></span>
            : <button className="btn sm" onClick={() => setConfirm(true)}>Pause</button>}
        </div>
        <div className="au-row"><span>Sending window, their time zone</span><span>8 AM to 9 PM</span></div>
        <div className="au-row"><span>Texts and emails to new owners and cold leads</span><span>A person sends each one</span></div>
        <div className="au-row"><span>Texts only to people who agreed to texts</span><span>Others get an email draft</span></div>
        <div className="au-row"><span>Owners reached a day</span><span>{OWNER_DAY_CAP}</span></div>
        <div className="au-row"><span>STOP and do-not-contact</span><span className="font-bold text-[var(--acc)]">Always honored</span></div>
        <div className="au-row"><span>Fair housing check on every draft</span><span className="font-bold text-[var(--acc)]">Always on</span></div>
        <div className="au-row"><span>Email sends from</span><span>{email ? "Your company's connected mailbox" : <Link href="/settings/integrations">Connect email</Link>}</span></div>
        <div className="au-row"><span>Mailing address in every owner email</span><span>{state.settings.outreach.mailingAddress.trim() ? "Set" : <Link href="/campaigns">Add it in Campaigns</Link>}</span></div>      </div>
      <div className="card">
        <h3 className="mb-1">When your team and your contacts act</h3>
        <p className="faint mb-2 text-[12.5px]">The same rules apply to workflows, campaigns and messages your team sends from To send. Each one shows in the contact&apos;s history, with why.</p>
        {CONTACT_RULES.map((r) => (
          <div key={r.when} className="au-row items-start">
            <span className="min-w-0"><b>{r.when}</b><br /><span className="text-[12.5px] text-[var(--muted)]">{r.detail}</span></span>
            <span className={`chip flex-none ${r.does === "Stops" ? "r" : r.does === "Pauses" || r.does === "Holds" ? "y" : "b"}`}>{r.does}</span>
          </div>
        ))}
      </div>
      <p className="faint text-[12.5px]">Workflows run on CoBunk&apos;s server every 5 minutes, even when no one has CoBunk open, and in the app while it&apos;s open.</p>
    </>
  );
}
