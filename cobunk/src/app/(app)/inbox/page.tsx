"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { leadReplied, logMessage, markThreadRead } from "@/lib/ops-run";
import { CHANNEL_LABEL, GROUP_LABEL, groupOf, houseFor, suggestedReplies, threads, type InboxGroup, type Thread } from "@/lib/run-data";
import type { Channel, Person } from "@/lib/types";
import { Empty, HouseLink, PersonLink, TextField, useToast } from "@/components/ui";
import { MailChip, MailNote } from "@/components/Email";
import { useMail } from "@/lib/mail";
import { alertTitle, recentAlerts } from "@/lib/inbound-email";
import { EmailInbox } from "@/components/EmailInbox";

const GROUPS: InboxGroup[] = ["all", "landlords", "caseworkers", "members", "applicants"];

function when(iso: string, now = new Date()) {
  const d = new Date(iso);
  const today = dayString(now);
  const day = dayString(d);
  if (day === today) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (day === dayString(y)) return "Yesterday";
  if ((now.getTime() - d.getTime()) / 86400000 < 6) return d.toLocaleDateString("en-US", { weekday: "short" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function initials(name: string) {
  return name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
}

function duration(sec?: number) {
  if (!sec) return "";
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

export default function InboxPage() {
  return (
    <Suspense fallback={null}>
      <Inbox />
    </Suspense>
  );
}

function Inbox() {
  const { state, act } = useStore();
  const params = useSearchParams();
  const toast = useToast();
  const [group, setGroup] = useState<InboxGroup>("all");
  const [sel, setSel] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [jump, setJump] = useState(false);
  const all = threads(state);
  const list = group === "all" ? all : all.filter((t) => t.group === group);
  const pid = sel ?? params.get("p") ?? list[0]?.person.id;
  const person = state.people.find((p) => p.id === pid);
  const open = (id: string) => { setSel(id); setStarting(false); setJump(true); act((s) => markThreadRead(s, id)); };
  const [view, setView] = useState<"people" | "email">(params.get("view") === "email" ? "email" : "people");
  const views = (
    <div className="flex gap-1.5" role="tablist" aria-label="Inbox view">
      <button role="tab" aria-selected={view === "people"} className={`btn sm ${view === "people" ? "pri" : ""}`} onClick={() => setView("people")}>Conversations</button>
      <button role="tab" aria-selected={view === "email"} className={`btn sm ${view === "email" ? "pri" : ""}`} onClick={() => setView("email")}>Email</button>
    </div>
  );
  if (view === "email") {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {views}
          <p className="muted mr-auto text-[14px]">Email to your company&apos;s Resend address. Replies from leads also show on their conversation.</p>
        </div>
        <EmailInbox compose={params.get("compose") ?? undefined} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {views}
        <p className="muted mr-auto text-[14px]">Email, texts and calls in one place, attached to the person and the house.</p>
        <button className="btn sm pri" onClick={() => setStarting(!starting)}>New message</button>
      </div>
      {starting ? <NewThread onPick={open} onCancel={() => setStarting(false)} /> : null}
      <ZillowAlerts />

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Who">
        {GROUPS.map((g) => {
          const n = g === "all" ? all.length : all.filter((t) => t.group === g).length;
          const unread = (g === "all" ? all : all.filter((t) => t.group === g)).reduce((a, t) => a + t.unread, 0);
          return (
            <button key={g} role="tab" aria-selected={group === g} className={`btn sm ${group === g ? "pri" : ""}`} onClick={() => setGroup(g)}>
              {GROUP_LABEL[g]} <span className="opacity-70">{n}</span>{unread ? <span className="ml-1 inline-block h-2 w-2 rounded-full bg-[#e2563f]" aria-label={`${unread} unread`} /> : null}
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section className="card flex flex-col !p-2" aria-label="Conversations">
          {list.map((t) => <ThreadItem key={t.person.id} t={t} on={t.person.id === pid} onOpen={() => open(t.person.id)} />)}
          {!list.length ? <p className="faint p-6 text-center text-[13px]">No conversations here yet.</p> : null}
        </section>
        {person ? <ThreadView key={person.id} p={person} onDone={toast.show} jump={jump} /> : <Empty title="No conversation open">Pick one on the left, or start a new message.</Empty>}
      </div>
      <p className="faint text-[12.5px]">Emails you write here are sent from CoBunk, and replies go to your own email. Texts are copied for you to send from your phone. Log the replies you get here, so everything stays on the person&apos;s record.</p>
      {toast.node}
    </div>
  );
}

function ThreadItem({ t, on, onOpen }: { t: Thread; on: boolean; onOpen: () => void }) {
  const m = t.last;
  const what = m.channel === "voicemail" ? `Voicemail · ${duration(m.seconds)}` : m.dir === "out" ? `You: ${m.body}` : m.body;
  return (
    <button onClick={onOpen} aria-current={on} className={`flex gap-3 rounded-[14px] p-3 text-left transition-colors ${on ? "bg-[#eef8f3]" : "hover:bg-[#f4f8f6]"}`}>
      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[#dcefe6] text-[13px] font-bold text-[var(--acc-ink)]">{initials(t.person.name)}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <b className={`truncate text-[14.5px] ${t.unread ? "" : "font-semibold"}`}>{t.person.name}</b>
          <span className="faint ml-auto flex-none text-[12px]">{when(m.at)}</span>
        </span>
        <span className="muted block truncate text-[12.5px]">{CHANNEL_LABEL[m.channel]} · {GROUP_LABEL[t.group].replace(/s$/, "")}{t.house ? ` · ${t.house.address}` : ""}</span>
        <span className={`block truncate text-[13px] ${t.unread ? "font-semibold text-[#14252e]" : "muted"}`}>{what}</span>
      </span>
      {t.unread ? <span className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full bg-[#e2563f]" aria-label={`${t.unread} unread`} /> : null}
    </button>
  );
}

function ThreadView({ p, onDone, jump }: { p: Person; onDone: (m: string) => void; jump?: boolean }) {
  const { state, act } = useStore();
  const ref = useRef<HTMLElement>(null);
  // On phones the conversation sits under the list, so bring it into view when one is picked.
  useEffect(() => {
    if (jump && window.matchMedia("(max-width: 1023px)").matches) ref.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }, [jump]);
  const h = houseFor(state, p);
  const lead = state.leads.find((l) => l.personId === p.id && ["new", "no_answer", "voicemail", "call_back"].includes(l.status));
  const msgs = state.messages.filter((m) => m.personId === p.id);
  const calls = state.activities.filter((a) => a.personId === p.id && a.kind === "call" && !a.text.includes("(you sent it)"));
  const items = [
    ...msgs.map((m) => ({ at: m.at, key: m.id, m })),
    ...calls.map((a) => ({ at: a.at, key: a.id, a })),
  ].sort((x, y) => x.at.localeCompare(y.at));
  const repliedIn = msgs.some((m) => m.dir === "in");
  const owned = state.houses.filter((x) => x.ownerId === p.id).length;
  const g = groupOf(p);
  const role = g === "landlords" ? (owned ? `Owner of ${owned === 1 ? "1 house" : `${owned} houses`}` : "Owner") : GROUP_LABEL[g].replace(/s$/, "");

  return (
    <section ref={ref} className="card flex min-w-0 scroll-mt-16 flex-col gap-4" aria-label={`Conversation with ${p.name}`}>
      <div className="flex flex-wrap items-start gap-3 border-b border-[var(--line)] pb-3">
        <div className="mr-auto">
          <h3><PersonLink p={p} /></h3>
          <p className="muted text-[13.5px]">{role}{h ? <> · <HouseLink h={h} /></> : null}{!p.textOk ? " · no text consent" : ""}</p>
        </div>
        {p.phone ? <a className="btn sm" href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>Call {p.phone}</a> : null}
      </div>

      {lead && repliedIn ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[14px] bg-[#fff6d8] p-3 text-[14px]">
          <span className="mr-auto">{p.name.split(" ")[0]} replied. Their lead is still <b>{lead.status.replace("_", " ")}</b> in Leads.</span>
          <button className="btn sm pri" onClick={() => { act((s, now) => leadReplied(s, p.id, now)); onDone("Lead moved to Interested."); }}>Move to Interested</button>
        </div>
      ) : null}

      <ol className="flex flex-col gap-3">
        {items.map((it) => {
          if ("a" in it) return <li key={it.key} className="faint text-center text-[12.5px]">{when(it.a.at)} · {it.a.text}</li>;
          const m = it.m;
          const out = m.dir === "out";
          return (
            <li key={it.key} className={`flex flex-col ${out ? "items-end" : "items-start"}`}>
              <div className={`max-w-[85%] whitespace-pre-line rounded-[18px] px-4 py-2.5 text-[14px] ${out ? "bg-[#e9f6ef]" : "border border-[var(--line)] bg-white"} ${!m.read && !out ? "ring-2 ring-[#f2c94c]" : ""}`}>
                {m.subject ? <b className="mb-1 block">{m.subject}</b> : null}
                {m.channel === "voicemail" || m.channel === "call" ? <span className="muted mb-1 block text-[12.5px]">{m.channel === "voicemail" ? "Voicemail" : "Call"}{m.seconds ? ` · ${duration(m.seconds)}` : ""}</span> : null}
                {m.body}
              </div>
              <span className={`faint mt-1 flex flex-wrap items-center gap-1.5 text-[12px] ${out ? "justify-end" : ""}`}>{CHANNEL_LABEL[m.channel]} · {when(m.at)}{out ? (m.via === "sent" ? " · from CoBunk" : m.via === "copied" ? " · you sent it" : " · logged") : m.via === "logged" ? " · you logged it" : m.channel === "email" && m.via === "received" ? " · received" : ""}{!out && m.simulated ? " · Sample" : ""}{m.mailId ? <MailChip id={m.mailId} /> : null}</span>
            </li>
          );
        })}
        {!items.length ? <li className="faint text-center text-[13px]">Nothing yet. Write the first message below.</li> : null}
      </ol>

      <Composer p={p} houseId={h?.id} onDone={onDone} />
    </section>
  );
}

function Composer({ p, houseId, onDone }: { p: Person; houseId?: string; onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const mail = useMail();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"email" | "text" | "call" | "got">(p.email ? "email" : p.textOk ? "text" : "call");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [minutes, setMinutes] = useState("");
  const [gotChannel, setGotChannel] = useState<Channel>("text");
  const replies = suggestedReplies(state, p);
  const textBlocked = !p.textOk;
  const now = () => new Date().toISOString();
  const reset = () => { setBody(""); setSubject(""); setMinutes(""); };

  const send = () => {
    navigator.clipboard?.writeText(mode === "email" && subject ? `${subject}\n\n${body}` : body);
    act((s) => markThreadRead(logMessage(s, { personId: p.id, channel: mode as Channel, dir: "out", at: now(), subject: mode === "email" ? subject || undefined : undefined, body: body.trim(), houseId, via: "copied" }), p.id));
    reset();
    onDone(`Copied. Paste it into your ${mode === "email" ? "email" : "phone's messages"} and send it to ${p.name}.`);
  };
  const sendEmail = async () => {
    setBusy(true);
    setError(null);
    try {
      await mail.email(p, subject, body, { houseId });
      reset();
      onDone(mail.mode === "local" ? `Shown as sent to ${p.name}. Sample mode doesn't really send email.` : `Sending to ${p.email}…`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const logCall = () => {
    const sec = Math.round(parseFloat(minutes || "0") * 60);
    act((s) => markThreadRead(logMessage(s, { personId: p.id, channel: "call", dir: "out", at: now(), body: body.trim() || "Talked on the phone.", houseId, via: "logged", seconds: sec || undefined }), p.id));
    reset();
    onDone("Call logged.");
  };
  const logGot = () => {
    act((s) => markThreadRead(logMessage(s, { personId: p.id, channel: gotChannel, dir: "in", at: now(), body: body.trim(), houseId, via: "logged", read: true }), p.id));
    reset();
    onDone("Logged on their record.");
  };

  return (
    <div className="flex flex-col gap-3 border-t border-[var(--line)] pt-3">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="How">
        <button role="tab" aria-selected={mode === "email"} className={`btn sm ${mode === "email" ? "pri" : ""}`} disabled={!p.email} title={p.email ? undefined : "No email on file"} onClick={() => setMode("email")}>Email</button>
        <button role="tab" aria-selected={mode === "text"} className={`btn sm ${mode === "text" ? "pri" : ""}`} disabled={textBlocked} title={textBlocked ? "They haven't agreed to texts" : undefined} onClick={() => setMode("text")}>Text</button>
        <button role="tab" aria-selected={mode === "call"} className={`btn sm ${mode === "call" ? "pri" : ""}`} onClick={() => setMode("call")}>Log a call</button>
        <button role="tab" aria-selected={mode === "got"} className={`btn sm ${mode === "got" ? "pri" : ""}`} onClick={() => setMode("got")}>Log one you got</button>
      </div>

      {mode === "email" || mode === "text" ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            <span className="faint self-center text-[12.5px]">Ready-made replies:</span>
            {replies.map((r) => <button key={r.label} className="chip b cursor-pointer" onClick={() => setBody(r.body)}>{r.label}</button>)}
          </div>
          {mode === "email" ? <TextField label="Subject" value={subject} onChange={setSubject} /> : null}
          <label className="field">{mode === "email" ? `Email to ${p.email}` : `Text to ${p.phone ?? p.name}`}
            <textarea className="input min-h-[130px] py-2" value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          {mode === "text" ? <p className="faint text-[12.5px]">{body.length} characters{body.length > 160 ? ` · ${Math.ceil(body.length / 153)} texts` : ""}. Texts only go to people who said yes to texts. You send texts from your phone.</p> : <MailNote />}
          {error ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            {mode === "email" ? <button className="btn pri" disabled={busy || !body.trim() || !subject.trim() || !mail.can("message")} title={subject.trim() ? undefined : "Add a subject"} onClick={sendEmail}>{busy ? "Sending…" : "Send email"}</button> : null}
            <button className={`btn ${mode === "text" ? "pri" : ""}`} disabled={!body.trim()} onClick={send}>{mode === "email" ? "Copy instead" : "Copy & log as sent"}</button>
          </div>
        </>
      ) : mode === "call" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-[140px_minmax(0,1fr)]">
            <TextField label="Minutes" type="number" value={minutes} onChange={setMinutes} />
            <TextField label="What you talked about" value={body} onChange={setBody} placeholder="Wants to see the house Saturday" />
          </div>
          <button className="btn pri self-start" onClick={logCall}>Log call</button>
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

/** Zillow saved-search alerts received this week: their listings are New finds, not replies. */
function ZillowAlerts() {
  const { state } = useStore();
  const [now] = useState(() => new Date().toISOString());
  const alerts = recentAlerts(state, now);
  if (!alerts.length) return null;
  return (
    <section className="card flex flex-col gap-3" aria-label="Zillow alerts">
      {alerts.map((a) => (
        <div key={a.id} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="mr-auto text-[16px]">{alertTitle(a.added)}{a.posts.some((p) => p.sample) ? <span className="chip y ml-2 align-middle">Sample</span> : null}</h3>
            <span className="faint text-[12px]">{when(a.at)}</span>
            <Link className="btn sm" href="/leads/find">Open Find leads</Link>
          </div>
          {a.posts.length ? (
            <ul className="flex flex-col gap-1.5 text-[13.5px]">
              {a.posts.map((p) => (
                <li key={p.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-[12px] bg-[#f4f8f6] px-3 py-2">
                  <b className="mr-auto min-w-0 break-words">{p.address ? `${p.address}${p.city ? `, ${p.city}` : ""}` : p.title}</b>
                  <span className="muted">{[p.rent ? `$${p.rent.toLocaleString("en-US")}/mo` : "", p.bedrooms ? `${p.bedrooms} bd` : "", p.bathrooms ? `${p.bathrooms} ba` : "", p.sqft ? `${p.sqft.toLocaleString("en-US")} sqft` : ""].filter(Boolean).join(" · ")}</span>
                  {p.url && !p.sample ? <a className="underline" href={p.url} target="_blank" rel="noreferrer noopener">Open on Zillow</a> : p.sample ? <span className="faint" title={p.url}>Sample: the link goes nowhere</span> : null}
                </li>
              ))}
            </ul>
          ) : <p className="faint text-[13px]">{a.text}</p>}
          <p className="faint text-[12.5px]">Check &ldquo;Listed by&rdquo; on Zillow before you send a message yourself. CoBunk doesn&apos;t open Zillow or send anything.</p>
        </div>
      ))}
    </section>
  );
}

function NewThread({ onPick, onCancel }: { onPick: (id: string) => void; onCancel: () => void }) {
  const { state } = useStore();
  const [q, setQ] = useState("");
  const people = state.people.filter((p) => !p.roles.includes("team") && p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8);
  return (
    <section className="card flex flex-col gap-3 border-[var(--acc)]" aria-label="New message">
      <div className="flex items-end gap-2">
        <div className="flex-1"><TextField label="To" value={q} onChange={setQ} placeholder="Search people" /></div>
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
      <ul className="flex flex-wrap gap-2">
        {people.map((p) => <li key={p.id}><button className="btn sm" onClick={() => onPick(p.id)}>{p.name}</button></li>)}
        {!people.length ? <li className="faint text-[13px]">No one matches. <Link className="underline" href="/people">Add them in People</Link>.</li> : null}
      </ul>
    </section>
  );
}
