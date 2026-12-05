"use client";

// The message center: everyone in one list, each conversation with what automations and the AI
// are doing beside it, every email and text template one click away, and the person's record and
// automation switch next to the conversation. Inbox and People are one place.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { updatePerson } from "@/lib/ops";
import { leadReplied, logMessage, markThreadRead } from "@/lib/ops-run";
import { CHANNEL_LABEL, GROUP_LABEL, houseFor, suggestedReplies, type InboxGroup } from "@/lib/run-data";
import type { AutoMode, Channel, Person } from "@/lib/types";
import type { ToSend } from "@/lib/workflow-types";
import { HouseLink, PersonLink, ROLE_LABEL, TextField, useToast } from "@/components/ui";
import { FromLine, MailChip, useFrom } from "@/components/Email";
import { useMail } from "@/lib/mail";
import { useOutreach, useTwilio } from "@/lib/contact";
import { useAccount } from "@/lib/cloud/auth";
import { Linkify } from "@/components/Linkify";
import { sampleText } from "@/lib/ops-contact";
import { holdToSend, sendProblem, sendToSendSample, skipToSend } from "@/lib/ops-automations";
import { sampleReply } from "@/lib/ai-replies";
import { AUTO_MODE_LABEL, TEMPLATE_MODE_LABEL, inProcess } from "@/lib/workflows";
import { sourceOf } from "@/lib/campaign-send";
import { afterHandSend, blocksSend, fillTemplate, groupsFor, inLane, missingIn, peopleRows, templateChoices, templateConflicts, templateMode, timeline, type Lane, type PersonRow } from "@/lib/message-center";
import { snippetFor } from "@/lib/template-library";
import { GROUP_LABEL as TPL_GROUP } from "@/components/automations/content-groups";
import { PersonJourney } from "@/components/automations/PersonJourney";
import { ZillowAlerts } from "./ZillowAlerts";
import { CallButton, ScriptView } from "@/components/calls/ScriptPanel";
import { when } from "./when";

const GROUPS: InboxGroup[] = ["all", "landlords", "caseworkers", "members", "applicants"];

const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
const duration = (sec?: number) => (sec ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}` : "");
const first = (p: Person) => p.name.split(" ")[0];

export function MessageCenter() {
  const { state, act } = useStore();
  const params = useSearchParams();
  const toast = useToast();
  const [now] = useState(() => new Date().toISOString());
  const rows = useMemo(() => peopleRows(state, now), [state, now]);
  const [lane, setLane] = useState<Lane>(() => (params.get("p") || !peopleRows(state, now).some((r) => r.needs) ? "all" : "needs"));
  const [group, setGroup] = useState<InboxGroup>("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [jump, setJump] = useState(false);

  const n = q.trim().toLowerCase();
  const list = rows.filter((r) => inLane(r, lane) && (group === "all" || r.group === group) && (!n || `${r.person.name} ${r.person.phone ?? ""} ${r.person.email ?? ""} ${r.person.company ?? ""}`.toLowerCase().includes(n)));
  const pid = sel ?? params.get("p") ?? list[0]?.person.id;
  const person = state.people.find((p) => p.id === pid);
  const open = (id: string) => { setSel(id); setJump(true); act((s) => markThreadRead(s, id)); };
  const count = (l: Lane) => rows.filter((r) => inLane(r, l)).length;
  const waiting = rows.reduce((a, r) => a + r.drafts.length, 0);
  const unread = rows.reduce((a, r) => a + r.unread, 0);

  return (
    <div className="flex flex-col gap-4">
      {/* How a message moves: they write, the AI reads it, it answers or leaves you a draft, you send. Each stop opens its list. */}
      <nav className="mc-flow" aria-label="Where messages are">
        <button type="button" className={`mc-node coral ${lane === "needs" ? "on" : ""}`} aria-pressed={lane === "needs"} onClick={() => setLane("needs")}>
          <span className="mc-ico" aria-hidden>✉</span>
          <span className="mc-n">{count("needs")}</span>
          <span className="mc-l">Need you</span>
          <span className="mc-s">{unread} unread · {waiting} draft{waiting === 1 ? "" : "s"} to send</span>
        </button>
        <span className="mc-pipe" aria-hidden><i /></span>
        <div className="mc-node ghost" aria-hidden>
          <span className="mc-ico">✦</span>
          <span className="mc-l">The AI reads each one</span>
          <span className="mc-s">Routine: it answers. Anything else: a draft for you</span>
        </div>
        <span className="mc-pipe" aria-hidden><i /></span>
        <button type="button" className={`mc-node violet ${lane === "ai" ? "on" : ""}`} aria-pressed={lane === "ai"} onClick={() => setLane("ai")}>
          <span className="mc-ico" aria-hidden>↻</span>
          <span className="mc-n">{count("ai")}</span>
          <span className="mc-l">Handled by itself</span>
          <span className="mc-s">AI answers and automatic sends, this week</span>
        </button>
        <span className="mc-pipe" aria-hidden><i /></span>
        <button type="button" className={`mc-node ink ${lane === "all" ? "on" : ""}`} aria-pressed={lane === "all"} onClick={() => setLane("all")}>
          <span className="mc-ico" aria-hidden>◎</span>
          <span className="mc-n">{rows.length}</span>
          <span className="mc-l">All contacts</span>
          <span className="mc-s">Everyone you work with, messages or not</span>
        </button>
      </nav>

      <div className="mc-grid">
        <section className="card mc-list !p-2" aria-label="Contacts">
          <div className="flex flex-col gap-2 p-1.5">
            <input className="input !min-h-[38px]" placeholder="Search contacts" aria-label="Search contacts" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="flex flex-wrap gap-1" role="tablist" aria-label="Who">
              {GROUPS.map((g) => (
                <button key={g} role="tab" aria-selected={group === g} className={`mc-chip ${group === g ? "on" : ""}`} onClick={() => setGroup(g)}>{GROUP_LABEL[g]}</button>
              ))}
            </div>
          </div>
          <div className="flex flex-col">
            {list.map((r) => <Row key={r.person.id} r={r} on={r.person.id === pid} onOpen={() => open(r.person.id)} />)}
            {!list.length ? <p className="faint p-6 text-center text-[13px]">{lane === "needs" ? "Nobody needs you right now. Nice." : "No one here."}</p> : null}
          </div>
        </section>
        {person ? <Conversation key={person.id} p={person} onDone={toast.show} jump={jump} /> : <section className="card mc-empty"><b>Pick someone on the left</b><span className="faint text-[13px]">Their messages, drafts and automations show here.</span></section>}
        {person ? <PersonPanel key={`panel-${person.id}`} p={person} /> : null}
      </div>
      <ZillowAlerts />
      {toast.node}
    </div>
  );
}

function Row({ r, on, onOpen }: { r: PersonRow; on: boolean; onOpen: () => void }) {
  const m = r.last;
  const tone = r.urgent ? "urgent" : r.drafts.length ? "draft" : r.unread ? "unread" : r.queued ? "auto" : r.aiAnswered ? "ai" : "";
  const line = r.urgent ? "Urgent: a person should answer now"
    : r.drafts.length ? `${r.drafts.length === 1 ? "A draft" : `${r.drafts.length} drafts`} waiting for you`
    : !m ? "No messages yet"
    : m.channel === "voicemail" ? `Voicemail · ${duration(m.seconds)}`
    : `${m.dir === "out" ? "You: " : ""}${m.body}`;
  return (
    <button onClick={onOpen} aria-current={on} className={`mc-row ${on ? "on" : ""}`}>
      <span className={`mc-av ${tone}`}>{initials(r.person.name)}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <b className={`truncate text-[14px] ${r.unread ? "" : "font-semibold"}`}>{r.person.name}</b>
          {r.at ? <span className="faint ml-auto flex-none text-[11.5px]">{when(r.at)}</span> : null}
        </span>
        <span className={`block truncate text-[12.5px] ${r.unread || r.drafts.length ? "font-semibold text-[#14252e]" : "muted"}`}>{line}</span>
        <span className="mc-tags">
          <span>{GROUP_LABEL[r.group].replace(/s$/, "")}</span>
          {r.aiAnswered ? <span className="v">AI answered {r.aiAnswered}</span> : null}
          {r.queued ? <span className="g">Sending by itself</span> : null}
          {r.person.autoMode && r.person.autoMode !== "on" ? <span className="a">{AUTO_MODE_LABEL[r.person.autoMode].label}</span> : null}
        </span>
      </span>
      {r.unread ? <span className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full bg-[#e2563f]" aria-label={`${r.unread} unread`} /> : null}
    </button>
  );
}

function Conversation({ p, onDone, jump }: { p: Person; onDone: (m: string) => void; jump?: boolean }) {
  const { state, act } = useStore();
  const ref = useRef<HTMLElement>(null);
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (jump && window.matchMedia("(max-width: 1023px)").matches) ref.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }, [jump]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, []);
  const h = houseFor(state, p);
  const lead = state.leads.find((l) => l.personId === p.id && ["new", "no_answer", "voicemail", "call_back"].includes(l.status));
  const items = timeline(state, p.id);
  const aiBodies = new Set(state.toSend.filter((t) => t.personId === p.id && t.replyTo && t.status === "sent").map((t) => t.body.trim()));
  const repliedIn = state.messages.some((m) => m.personId === p.id && m.dir === "in");

  return (
    <section ref={ref} className="card mc-convo" aria-label={`Conversation with ${p.name}`}>
      <div className="flex flex-wrap items-start gap-3 border-b border-[var(--line)] pb-3">
        <span className="mc-av lg">{initials(p.name)}</span>
        <div className="mr-auto min-w-0">
          <h3 className="truncate"><PersonLink p={p} /></h3>
          <p className="muted text-[13px]">{p.roles.map((r) => ROLE_LABEL[r]).join(", ")}{h ? <> · <HouseLink h={h} /></> : null}{!p.textOk ? " · no text consent" : ""}</p>
        </div>
        <CallButton person={p} ctx={{ houseId: h?.id, leadId: lead?.id }} onSaved={onDone} />
      </div>

      {lead && repliedIn ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[14px] bg-[#fff6d8] p-3 text-[14px]">
          <span className="mr-auto">{first(p)} replied. Their lead is still <b>{lead.status.replace("_", " ")}</b> in Leads.</span>
          <button className="btn sm pri" onClick={() => { act((s, now) => leadReplied(s, p.id, now)); onDone("Lead moved to Interested."); }}>Move to Interested</button>
        </div>
      ) : null}

      <ol className="mc-tl">
        {items.map((it) => {
          if (it.kind === "event") return <li key={it.key} className="mc-ev"><span>{when(it.at)} · {it.text}</span></li>;
          if (it.kind === "auto") return <AutoBubble key={it.key} t={it.t} onDone={onDone} />;
          const m = it.m;
          const out = m.dir === "out";
          const ai = out && aiBodies.has(m.body.trim());
          return (
            <li key={it.key} className={`mc-msg ${out ? "out" : "in"} ${ai ? "ai" : ""}`}>
              <div className={`mc-bub ${!m.read && !out ? "new" : ""}`}>
                {m.subject ? <b className="mb-1 block">{m.subject}</b> : null}
                {m.channel === "voicemail" || m.channel === "call" ? <span className="muted mb-1 block text-[12.5px]">{m.channel === "voicemail" ? "Voicemail" : "Call"}{m.seconds ? ` · ${duration(m.seconds)}` : ""}</span> : null}
                <Linkify text={m.body} />
              </div>
              <span className="mc-meta">
                {ai ? <span className="mc-pill v">AI answered</span> : null}
                {m.template ? <span className="mc-pill">{snippetFor(state, m.template)?.title ?? "Template"}</span> : null}
                {CHANNEL_LABEL[m.channel]} · {when(m.at)}{out ? (m.via === "sent" ? " · from CoBunk" : m.via === "copied" ? " · you sent it" : " · logged") : m.via === "logged" ? " · you logged it" : ""}{m.simulated ? " · Sample" : ""}{m.mailId ? <MailChip id={m.mailId} /> : null}
              </span>
            </li>
          );
        })}
        {!items.length ? <li className="mc-ev"><span>Nothing yet. Pick a template or write the first message below.</span></li> : null}
        <li ref={end} aria-hidden />
      </ol>

      <Composer p={p} houseId={h?.id} onDone={onDone} />
    </section>
  );
}

/** A message automations made for them that hasn't gone yet: going by itself, waiting for you, or one that didn't send. */
function AutoBubble({ t, onDone }: { t: ToSend; onDone: (m: string) => void }) {
  const { state, act, mode } = useStore();
  const api = useOutreach();
  const [busy, setBusy] = useState(false);
  const wf = sourceOf(state, t);
  const label = t.status === "queued" ? "Going out by itself" : t.status === "failed" ? "Didn't send" : t.replyTo ? "The AI wrote an answer for you to check" : "Draft waiting for you";
  const problem = sendProblem(state, t);
  const send = async () => {
    if (mode === "local") { act((s, now) => sendToSendSample(s, t.id, now)); onDone("Shown as sent. Sample mode doesn't really send."); return; }
    setBusy(true);
    try { await api.sendToSend({ id: t.id, body: t.body, ...(t.subject !== undefined ? { subject: t.subject } : {}) }); onDone("Sent."); }
    catch (e) { onDone((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <li className={`mc-msg out auto ${t.status}`}>
      <div className="mc-bub">
        <span className="mc-auto-h"><span className="mc-dot" />{label}{wf ? <span className="faint"> · {wf.name}</span> : null}</span>
        {t.subject ? <b className="mb-1 block">{t.subject}</b> : null}
        <span className="line-clamp-4 whitespace-pre-line">{t.body}</span>
        {t.note ? <span className="mc-why">{t.note}</span> : null}
        <span className="mt-2 flex flex-wrap gap-1.5">
          {t.status === "queued" ? <button className="btn sm" onClick={() => { act((s) => holdToSend(s, t.id)); onDone("Stopped. It's a draft now, for a person to send."); }}>Stop, make it a draft</button> : null}
          {(t.status === "waiting" || t.status === "failed") && !t.leadId ? <button className="btn sm pri" disabled={busy || !!problem} title={problem ?? undefined} onClick={send}>{busy ? "Sending…" : "Send it"}</button> : null}
          {t.status === "waiting" || t.status === "failed" ? <button className="btn sm ghost" onClick={() => { act((s, now) => skipToSend(s, t.id, now)); onDone("Skipped."); }}>Skip</button> : null}
          <Link className="btn sm ghost" href="/automations?s=waiting">{t.leadId ? "Send from To send" : "Edit in To send"}</Link>
        </span>
      </div>
      <span className="mc-meta">{t.channel === "text" ? "Text" : t.doc ? "Document" : "Email"} · {when(t.createdAt)}</span>
    </li>
  );
}

function Composer({ p, houseId, onDone }: { p: Person; houseId?: string; onDone: (m: string) => void }) {
  const { state, act, mode: storeMode } = useStore();
  // A link can open this person with a template filled in: /inbox?p={id}&t={template key}.
  const params = useSearchParams();
  const askedFor = params.get("p") === p.id ? params.get("t") ?? undefined : undefined;
  const [start] = useState(() => (askedFor && snippetFor(state, askedFor) ? { key: askedFor, ...fillTemplate(state, p, askedFor, new Date().toISOString()) } : null));
  const mail = useMail();
  const from = useFrom();
  const api = useOutreach();
  const tw = useTwilio();
  const acc = useAccount();
  const by = acc?.me?.name || "Your team";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"email" | "text" | "call" | "got">(p.email ? "email" : p.textOk ? "text" : "call");
  const [subject, setSubject] = useState(start?.subject ?? "");
  const [body, setBody] = useState(start?.body ?? "");
  const [tpl, setTpl] = useState<string | undefined>(start?.key);
  const [picking, setPicking] = useState(false);
  const [say, setSay] = useState("");
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const [minutes, setMinutes] = useState("");
  const [gotChannel, setGotChannel] = useState<Channel>("text");
  const nowIso = new Date().toISOString();
  const channel = mode === "text" ? "text" : "email";
  const writing = mode === "email" || mode === "text";
  const conflicts = tpl && writing ? templateConflicts(state, p.id, tpl, channel, nowIso) : [];
  const stopNow = blocksSend(conflicts);
  const repeat = conflicts.some((c) => c.kind === "sent" || c.kind === "hand") && !again;
  const missing = writing ? missingIn(`${mode === "email" ? subject : ""}\n${body}`) : [];
  const replies = suggestedReplies(state, p);
  const reset = () => { setBody(""); setSubject(""); setMinutes(""); setTpl(undefined); setAiNote(null); setAgain(false); setSay(""); };
  const done = (ch: "email" | "text") => act((s, now) => markThreadRead(afterHandSend(s, p.id, tpl, ch, by, now), p.id));

  const pick = (key: string) => {
    const f = fillTemplate(state, p, key, new Date().toISOString());
    const x = snippetFor(state, key);
    if (x && (x.channel === "email" || x.channel === "text") && x.channel !== mode) setMode(x.channel === "text" && !p.textOk ? "email" : x.channel);
    setTpl(key); setBody(f.body); if (f.subject !== undefined) setSubject(f.subject);
    setPicking(false); setAgain(false); setAiNote(null);
  };
  const suggest = async () => {
    setBusy(true); setError(null);
    try {
      if (storeMode === "local") {
        const lastIn = state.messages.filter((m) => m.personId === p.id && m.dir === "in").sort((a, b) => (a.at < b.at ? 1 : -1))[0];
        const r = sampleReply(state, p, lastIn?.body ?? say ?? "", new Date().toISOString());
        setBody(r.reply); setAiNote(r.routine ? "Sample: written from their record. Check it before you send." : `Sample: ${r.why}`);
      } else {
        const r = await api.suggestReply({ personId: p.id, channel, ...(say.trim() ? { instruction: say.trim() } : {}) });
        setBody(r.reply); setAiNote([r.routine ? "Written from their record." : r.why, ...r.problems].filter(Boolean).join(" "));
      }
      setTpl(undefined);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const sendEmail = async () => {
    setBusy(true); setError(null);
    try {
      const about = { houseId, ...(tpl ? { template: tpl } : {}) };
      if (from.live) await from.email(p, subject, body, about);
      else await mail.email(p, subject, body, about);
      done("email"); reset();
      onDone(from.live ? `Sending to ${p.email} from ${from.box!.address}…` : mail.mode === "local" ? `Shown as sent to ${p.name}. Sample mode doesn't really send email.` : `Sending to ${p.email}…`);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const sendText = async () => {
    setBusy(true); setError(null);
    try {
      if (storeMode === "local") act((s, now) => sampleText(s, { personId: p.id, houseId, body, ...(tpl ? { template: tpl } : {}) }, now));
      else await api.sendText({ personId: p.id, body, ...(tpl ? { template: tpl } : {}) });
      done("text"); reset();
      onDone(storeMode === "local" ? "Shown as sent. Sample mode doesn't really text." : `Texted ${first(p)}.`);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const copy = () => {
    navigator.clipboard?.writeText(mode === "email" && subject ? `${subject}\n\n${body}` : body);
    act((s, now) => markThreadRead(afterHandSend(logMessage(s, { personId: p.id, channel: mode as Channel, dir: "out", at: now, subject: mode === "email" ? subject || undefined : undefined, body: body.trim(), houseId, via: "copied", ...(tpl ? { template: tpl } : {}) }), p.id, tpl, channel, by, now), p.id));
    reset();
    onDone(`Copied. Paste it into your ${mode === "email" ? "email" : "phone's messages"} and send it to ${p.name}.`);
  };
  const logCall = () => {
    const sec = Math.round(parseFloat(minutes || "0") * 60);
    act((s, now) => markThreadRead(logMessage(s, { personId: p.id, channel: "call", dir: "out", at: now, body: body.trim() || "Talked on the phone.", houseId, via: "logged", seconds: sec || undefined }), p.id));
    reset(); onDone("Call logged.");
  };
  const logGot = () => {
    act((s, now) => markThreadRead(logMessage(s, { personId: p.id, channel: gotChannel, dir: "in", at: now, body: body.trim(), houseId, via: "logged", read: true }), p.id));
    reset(); onDone("Logged on their record.");
  };
  const twilioOn = storeMode === "local" || !!tw.status?.connected;
  const cantSend = busy || !body.trim() || stopNow || repeat || missing.length > 0;

  return (
    <div className="mc-compose">
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="How">
        <button role="tab" aria-selected={mode === "email"} className={`mc-chip ${mode === "email" ? "on" : ""}`} disabled={!p.email} title={p.email ? undefined : "No email on file"} onClick={() => setMode("email")}>Email</button>
        <button role="tab" aria-selected={mode === "text"} className={`mc-chip ${mode === "text" ? "on" : ""}`} disabled={!p.textOk} title={p.textOk ? undefined : "They haven't agreed to texts"} onClick={() => setMode("text")}>Text</button>
        <button role="tab" aria-selected={mode === "call"} className={`mc-chip ${mode === "call" ? "on" : ""}`} onClick={() => setMode("call")}>Log a call</button>
        <button role="tab" aria-selected={mode === "got"} className={`mc-chip ${mode === "got" ? "on" : ""}`} onClick={() => setMode("got")}>Log one you got</button>
      </div>

      {writing ? (
        <>
          <div className="mc-tools">
            <button className={`btn sm ${picking ? "pri" : ""}`} aria-expanded={picking} onClick={() => setPicking(!picking)}>Templates</button>
            <span className="mc-ai">
              <input className="input !min-h-[34px]" placeholder={`Tell the AI what to say (optional)`} aria-label="What the AI should say" value={say} onChange={(e) => setSay(e.target.value)} />
              <button className="btn sm" disabled={busy} onClick={suggest}>✦ Write it for me</button>
            </span>
          </div>
          {picking ? <TemplatePicker p={p} channel={channel} onPick={pick} /> : null}
          {!picking && !tpl && !body ? (
            <div className="flex flex-wrap gap-1.5">
              {replies.map((r) => <button key={r.label} className="mc-chip" onClick={() => setBody(r.body)}>{r.label}</button>)}
            </div>
          ) : null}
          {tpl ? (
            <div className="mc-from">
              <span>From the template <b>{snippetFor(state, tpl)?.title}</b></span>
              {templateMode(state, tpl) !== "auto" ? <span className="mc-pill a">{TEMPLATE_MODE_LABEL[templateMode(state, tpl)].label}</span> : null}
              <button className="btn sm ghost ml-auto" onClick={() => setTpl(undefined)}>Not from a template</button>
            </div>
          ) : null}
          {conflicts.length ? (
            <ul className="mc-guard" aria-label="What automations are doing with this message">
              {conflicts.map((c, i) => (
                <li key={i} className={c.kind}>
                  <span className="mc-dot" />
                  <span className="mr-auto">{c.text}{c.kind === "waiting" ? " Sending yours skips that draft." : ""}</span>
                  {c.kind === "queued" && c.toSendId ? <button className="btn sm" onClick={() => act((s) => holdToSend(s, c.toSendId!))}>Stop the automatic one</button> : null}
                  {(c.kind === "sent" || c.kind === "hand") && !again ? <button className="btn sm" onClick={() => setAgain(true)}>Send again anyway</button> : null}
                </li>
              ))}
            </ul>
          ) : null}
          {mode === "email" ? <TextField label="Subject" value={subject} onChange={setSubject} /> : null}
          <label className="field">{mode === "email" ? `Email to ${p.email}` : `Text to ${p.phone ?? p.name}`}
            <textarea className="input min-h-[130px] py-2" value={body} onChange={(e) => { setBody(e.target.value); setAiNote(null); }} />
          </label>
          {aiNote ? <p className="mc-why">✦ {aiNote}</p> : null}
          {missing.length ? <p className="text-[12.5px] font-semibold text-[#9a5b00]">Fill in {missing.join(", ")} before you send.</p> : null}
          {mode === "text" ? <p className="faint text-[12.5px]">{body.length} characters{body.length > 160 ? ` · ${Math.ceil(body.length / 153)} texts` : ""}. Texts go 8 AM to 9 PM their time, and never to someone who texted STOP.</p> : <FromLine f={from} id={`mc-${p.id}`} />}
          {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            {mode === "email" ? <button className="btn pri" disabled={cantSend || !subject.trim() || (!from.live && !mail.can("message"))} title={subject.trim() ? undefined : "Add a subject"} onClick={sendEmail}>{busy ? "Sending…" : "Send email"}</button> : null}
            {mode === "text" && twilioOn ? <button className="btn pri" disabled={cantSend} onClick={sendText}>{busy ? "Sending…" : "Send text"}</button> : null}
            <button className={`btn ${mode === "text" && !twilioOn ? "pri" : ""}`} disabled={!body.trim() || stopNow || repeat} onClick={copy}>{mode === "email" ? "Copy instead" : twilioOn ? "Copy, I'll text from my phone" : "Copy & log as sent"}</button>
          </div>
        </>
      ) : mode === "call" ? (
        <>
          {/* The script for this call beside the notes, which save to the call log. */}
          <div className="@container">
          <div className="grid gap-3 @xl:grid-cols-[minmax(0,1fr)_minmax(0,240px)]">
            <ScriptView ctx={{ personId: p.id, houseId }} compact />
            <div className="flex flex-col gap-3">
              <TextField label="Minutes" type="number" value={minutes} onChange={setMinutes} />
              <label className="field">Notes
                <textarea className="input min-h-[120px] py-2" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Wants to see the house Saturday" />
              </label>
              <button className="btn pri self-start" onClick={logCall}>Log call</button>
            </div>
          </div>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
            <label className="field">How<select className="input" value={gotChannel} onChange={(e) => setGotChannel(e.target.value as Channel)}><option value="text">Text</option><option value="email">Email</option><option value="voicemail">Voicemail</option></select></label>
            <label className="field">What they said<textarea className="input min-h-[80px] py-2" value={body} onChange={(e) => setBody(e.target.value)} /></label>
          </div>
          <button className="btn pri self-start" disabled={!body.trim()} onClick={logGot}>Log it</button>
        </>
      )}
    </div>
  );
}

/** Every email or text template, the ones that fit this person first, filled in from their record when picked. */
function TemplatePicker({ p, channel, onPick }: { p: Person; channel: "email" | "text"; onPick: (key: string) => void }) {
  const { state } = useStore();
  const [q, setQ] = useState("");
  const [ch, setCh] = useState<"email" | "text">(channel);
  const fits = groupsFor(p);
  const n = q.trim().toLowerCase();
  const list = templateChoices(state, ch).filter((x) => !n || `${x.title} ${x.when} ${x.body}`.toLowerCase().includes(n));
  const groups = [...new Set([...fits, ...list.map((x) => x.group)])].filter((g) => list.some((x) => x.group === g));
  const nowIso = new Date().toISOString();
  return (
    <div className="mc-picker">
      <div className="flex flex-wrap items-center gap-2">
        <input className="input !min-h-[36px] flex-1" placeholder="Search templates" aria-label="Search templates" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="mc-seg" role="radiogroup" aria-label="Kind">
          <button role="radio" aria-checked={ch === "email"} className={ch === "email" ? "on" : ""} onClick={() => setCh("email")}>Emails</button>
          <button role="radio" aria-checked={ch === "text"} className={ch === "text" ? "on" : ""} disabled={!p.textOk} onClick={() => setCh("text")}>Texts</button>
        </span>
        <Link className="text-[12.5px] font-semibold" href="/inbox/templates">All templates</Link>
      </div>
      <div className="mc-picker-list">
        {groups.map((g) => (
          <div key={g}>
            <h4>{TPL_GROUP[g]}{fits.includes(g) ? <span className="mc-pill g">Fits {first(p)}</span> : null}</h4>
            {list.filter((x) => x.group === g).map((x) => {
              const c = templateConflicts(state, p.id, x.key, ch, nowIso);
              const m = templateMode(state, x.key);
              return (
                <button key={x.key} className="mc-tpl" onClick={() => onPick(x.key)}>
                  <b>{x.title}</b>
                  <span className="faint">{x.when}</span>
                  <span className="mc-tpl-tags">
                    {m !== "auto" ? <span className="mc-pill a">{TEMPLATE_MODE_LABEL[m].label}</span> : null}
                    {c.length ? <span className="mc-pill r">{c[0].kind === "upcoming" ? "An automation sends it later" : c[0].kind === "queued" ? "Sending by itself now" : c[0].kind === "waiting" ? "Draft waiting" : "Already sent"}</span> : null}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
        {!groups.length ? <p className="faint p-3 text-[13px]">No template matches.</p> : null}
      </div>
    </div>
  );
}

/** Their record beside the conversation: how to reach them, the automation switch, their workflows. */
function PersonPanel({ p }: { p: Person }) {
  const { state, act } = useStore();
  const mode: AutoMode = p.autoMode ?? "on";
  const open = state.tasks.filter((t) => t.personId === p.id && !t.done).slice(0, 4);
  const auto = inProcess(state, p, new Date().toISOString());
  return (
    <aside className="mc-panel" aria-label={`About ${p.name}`}>
      <section className="card flex flex-col gap-2">
        <div className="flex items-center gap-2"><h3 className="mr-auto text-[16px]">{p.name}</h3><Link className="text-[12.5px] font-semibold" href={`/people/${p.id}`}>Full record</Link></div>
        <dl className="mc-dl">
          {p.phone ? <><dt>Phone</dt><dd>{p.phone}{p.textOk ? <span className="mc-pill g">OK to text</span> : null}</dd></> : null}
          {p.email ? <><dt>Email</dt><dd className="break-all">{p.email}</dd></> : null}
          <dt>Role</dt><dd>{p.roles.map((r) => ROLE_LABEL[r]).join(", ") || "—"}</dd>
        </dl>
        <div className="mc-switch">
          <span className="text-[12.5px] font-semibold">Automations for {first(p)}</span>
          <div className="pj-seg" role="radiogroup" aria-label={`Automations for ${p.name}`}>
            {(Object.keys(AUTO_MODE_LABEL) as AutoMode[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={mode === k} className={mode === k ? "on" : ""} onClick={() => act((s) => updatePerson(s, p.id, { autoMode: k === "on" ? undefined : k }))}>{AUTO_MODE_LABEL[k].label}</button>
            ))}
          </div>
          <span className="faint text-[12px]">{AUTO_MODE_LABEL[mode].hint}{mode === "on" && !auto ? ` ${first(p)} is new to you, so their messages are drafts for now.` : ""}</span>
        </div>
        {open.length ? (
          <div className="flex flex-col gap-1 border-t border-[var(--line)] pt-2">
            <span className="text-[12.5px] font-semibold">To do</span>
            {open.map((t) => <span key={t.id} className="text-[12.5px]">· {t.title}</span>)}
          </div>
        ) : null}
      </section>
      <PersonJourney p={p} />
    </aside>
  );
}
