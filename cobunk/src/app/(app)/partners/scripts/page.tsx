"use client";

import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { activity, addDays, task } from "@/lib/ops";
import { addEvent } from "@/lib/ops-launch";
import type { Agency, Person } from "@/lib/types";
import {
  CATEGORY_LABEL,
  CHANNEL_LABEL,
  EMAIL_SCRIPTS,
  PHONE_SCRIPTS,
  REFERRAL_SEQUENCES,
  TEXT_SCRIPTS,
  fillReferral,
  scriptById,
  scriptsFor,
  suggestedForAgency,
  type ReferralCategory,
  type ReferralChannel,
  type ReferralContext,
  type ReferralScript,
} from "@/lib/referral-scripts";
import { caseworkerFor, messageHref, referralContext } from "@/lib/referral-context";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/ui";

type Filter = "all" | ReferralChannel;

export default function Page() {
  return <Suspense fallback={null}><ReferralPlaybook /></Suspense>;
}

function ReferralPlaybook() {
  const params = useSearchParams();
  const { state, act } = useStore();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [channel, setChannel] = useState<Filter>("all");
  const [category, setCategory] = useState<"all" | ReferralCategory>("all");
  const [agencyId, setAgencyId] = useState(params.get("agency") ?? "");
  const [selectedId, setSelectedId] = useState(params.get("script") ?? "");
  const agency = state.agencies.find((a) => a.id === agencyId);
  const contact = caseworkerFor(state, agency);
  const ctx = referralContext(state, agency, contact);

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return scriptsFor(channel === "all" ? undefined : channel).filter((s) =>
      (category === "all" || s.category === category) &&
      (!n || `${s.title} ${s.when} ${s.body ?? ""} ${s.steps?.map((x) => `${x.label} ${x.say}`).join(" ") ?? ""}`.toLowerCase().includes(n)),
    );
  }, [channel, category, q]);
  const current = (selectedId ? scriptById(selectedId) : undefined) ?? list[0] ?? PHONE_SCRIPTS[0];

  const pick = (id: string) => {
    setSelectedId(id);
    const url = new URLSearchParams(window.location.search);
    url.set("script", id);
    if (agencyId) url.set("agency", agencyId);
    window.history.replaceState(null, "", `/partners/scripts?${url.toString()}`);
  };

  const pickAgency = (id: string) => {
    setAgencyId(id);
    const url = new URLSearchParams(window.location.search);
    if (id) url.set("agency", id); else url.delete("agency");
    if (selectedId) url.set("script", selectedId);
    window.history.replaceState(null, "", `/partners/scripts?${url.toString()}`);
  };

  return (
    <div className="rs">
      <section className="rs-hero">
        <div className="rs-hero-copy">
          <p className="pp-eyebrow">The words, the timing, the record</p>
          <h1>The referral playbook</h1>
          <p className="rs-sub">Every phone call, email and text for a referral partner — connected to the agency, the caseworker, the Message center and the calendar. Pick an agency and the words fill in.</p>
          <div className="rs-hero-actions">
            <Link className="btn gold" href="/partners/calls"><Icon name="phone" size={15} /> Open the call queue</Link>
            <Link className="btn pp-glass" href="/automations?s=workflows">Partner automation</Link>
          </div>
        </div>
        <dl className="rs-stats">
          <div><dt>Phone</dt><dd>{PHONE_SCRIPTS.length}</dd></div>
          <div><dt>Email</dt><dd>{EMAIL_SCRIPTS.length}</dd></div>
          <div><dt>Text</dt><dd>{TEXT_SCRIPTS.length}</dd></div>
          <div><dt>Sequences</dt><dd>{REFERRAL_SEQUENCES.length}</dd></div>
        </dl>
      </section>

      <section className="rs-toolbar">
        <label className="rs-agency">
          <span>Use with</span>
          <select className="select" value={agencyId} onChange={(e) => pickAgency(e.target.value)}>
            <option value="">A general script (no agency)</option>
            {state.agencies.map((a) => <option key={a.id} value={a.id}>{a.name}{a.area ? ` · ${a.area}` : ""}</option>)}
          </select>
        </label>
        <div className="rs-channels" role="tablist" aria-label="Channel">
          {(["all", "phone", "email", "text"] as Filter[]).map((c) => (
            <button key={c} role="tab" aria-selected={channel === c} className={`rs-chip ${channel === c ? "on" : ""}`} onClick={() => { setChannel(c); setSelectedId(""); }}>
              {c === "all" ? "All" : CHANNEL_LABEL[c]}
            </button>
          ))}
        </div>
        <label className="rs-search"><Icon name="search" size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the words" aria-label="Search referral scripts" /></label>
      </section>

      {agency ? (
        <section className="rs-context">
          <span className="rs-context-dot" />
          <p><b>{agency.name}</b>{contact ? <> · {contact.name}{contact.title ? `, ${contact.title}` : ""}</> : <> · no caseworker saved yet</>}</p>
          <p className="rs-context-muted">The scripts below use {contact ? contact.name.split(" ")[0] : "a general greeting"} and {ctx.property || "your first open home"}. Edit any line before you send it.</p>
          <Link className="rs-context-link" href="/partners">Open the agency record <Icon name="arrow" size={13} /></Link>
        </section>
      ) : (
        <section className="rs-context quiet">
          <span className="rs-context-dot" />
          <p>Pick an agency to fill in the contact and home. Without one, the scripts stay general.</p>
          <Link className="rs-context-link" href="/partners">Add or open an agency <Icon name="arrow" size={13} /></Link>
        </section>
      )}

      <div className="rs-grid">
        <aside className="rs-list" aria-label="Referral scripts">
          <div className="rs-cats" role="group" aria-label="Type of script">
            <button className={`rs-cat ${category === "all" ? "on" : ""}`} onClick={() => setCategory("all")}>All <span>{list.length}</span></button>
            {(Object.keys(CATEGORY_LABEL) as ReferralCategory[]).map((c) => {
              const n = scriptsFor(channel === "all" ? undefined : channel).filter((s) => s.category === c).length;
              if (!n) return null;
              return <button key={c} className={`rs-cat ${category === c ? "on" : ""}`} onClick={() => setCategory(c)}>{CATEGORY_LABEL[c]} <span>{n}</span></button>;
            })}
          </div>
          <div className="rs-items">
            {list.map((s) => (
              <button key={s.id} className={`rs-item ${current.id === s.id ? "on" : ""}`} onClick={() => pick(s.id)}>
                <span className={`rs-ch ${s.channel}`}>{s.channel === "phone" ? <Icon name="phone" size={12} /> : s.channel === "email" ? "✉" : "▣"}</span>
                <span className="rs-item-main"><b>{s.title}</b><span>{s.when}</span></span>
                <Icon name="arrow" size={13} />
              </button>
            ))}
            {!list.length ? <p className="faint p-4 text-[13px]">Nothing matches. Try another channel or search.</p> : null}
          </div>
        </aside>

        <article className="rs-detail">
          <header className="rs-detail-head">
            <div>
              <p className="pp-eyebrow dark"><span className={`rs-ch ${current.channel}`}>{current.channel === "phone" ? <Icon name="phone" size={11} /> : current.channel === "email" ? "✉" : "▣"}</span>{CHANNEL_LABEL[current.channel]} · {CATEGORY_LABEL[current.category]}</p>
              <h2>{current.title}</h2>
              <p className="rs-when">{current.when}</p>
            </div>
            <span className="rs-goal"><b>Goal</b>{current.goal}</span>
          </header>

          <Actions script={current} agency={agency} contact={contact} ctx={ctx} text={mergeScript(current, ctx)} onToast={toast.show} onSchedule={(days) => scheduleFollowUp(act, current, agency, contact?.id, days)} onMeeting={() => scheduleMeeting(act, current, agency, contact?.id)} />

          <div className="rs-body-wrap">
            {current.channel === "phone" ? (
              <>
                <div className="rs-phone-steps">
                  {(current.steps ?? []).map((s, i) => (
                    <div key={s.label} className="rs-step">
                      <span className="rs-step-n">{String(i + 1).padStart(2, "0")}</span>
                      <div><b>{s.label}</b><p>{fillReferral(s.say, ctx)}</p></div>
                    </div>
                  ))}
                </div>
                {current.checklist?.length ? (
                  <div className="rs-check">
                    <h4>Before you hang up</h4>
                    <ul>{current.checklist.map((x) => <li key={x}>{x}</li>)}</ul>
                  </div>
                ) : null}
                {current.qa?.length ? (
                  <div className="rs-qa">
                    <h4>If they ask</h4>
                    {current.qa.map((x) => <details key={x.q}><summary>{x.q}</summary><p>{fillReferral(x.a, ctx)}</p></details>)}
                  </div>
                ) : null}
              </>
            ) : current.channel === "email" ? (
              <>
                <div className="rs-subject"><span>Subject</span><b>{mergeScript(current, ctx).subject}</b></div>
                <div className="rs-mail">{mergeScript(current, ctx).body}</div>
              </>
            ) : (
              <div className="rs-textbubble">{mergeScript(current, ctx).body}</div>
            )}
          </div>

          <footer className="rs-detail-foot">
            <p><b>AI help:</b> open a message in the Message center and press <b>✦ Write it for me</b> to adapt it to the contact. The AI drafts; a person sends.</p>
            <Link href="/automations?s=workflows" className="rs-foot-link">See the partner follow-up automation <Icon name="arrow" size={12} /></Link>
          </footer>
        </article>
      </div>

      <section className="rs-sequences">
        <div className="rs-sec-h">
          <p className="pp-eyebrow dark">Put it on the calendar</p>
          <h2>Sequences that do the remembering</h2>
          <p>Start a sequence and CoBunk adds the follow-ups as tasks with due dates. They show on Calendar &amp; tasks and on Today. A person still makes every call and sends every message.</p>
        </div>
        <div className="rs-seq-grid">
          {REFERRAL_SEQUENCES.map((seq) => (
            <article key={seq.id} className="rs-seq">
              <h3>{seq.title}</h3>
              <p>{seq.when}</p>
              <ol>
                {seq.steps.map((s) => (
                  <li key={`${seq.id}-${s.day}-${s.scriptId}`}><span className="rs-day">{s.day === 0 ? "Day 0" : s.day > 0 ? `+${s.day}d` : `${s.day}d`}</span><span className={`rs-ch ${s.channel}`}>{s.channel === "phone" ? <Icon name="phone" size={10} /> : s.channel === "email" ? "✉" : "▣"}</span><span>{s.title}</span></li>
                ))}
              </ol>
              <button className="btn sm pri" disabled={!agency} onClick={() => startSequence(act, seq, agency, contact?.id, toast.show)}>{agency ? `Start for ${agency.name}` : "Pick an agency first"}</button>
            </article>
          ))}
        </div>
      </section>
      {toast.node}
    </div>
  );
}

function mergeScript(s: ReferralScript, ctx: ReturnType<typeof referralContext>) {
  return { subject: s.subject ? fillReferral(s.subject, ctx) : undefined, body: s.body ? fillReferral(s.body, ctx) : "" };
}

function Actions({ script, agency, contact, ctx, text, onToast, onSchedule, onMeeting }: {
  script: ReferralScript;
  agency?: Agency;
  contact?: Person;
  ctx: ReferralContext;
  text: { subject?: string; body: string };
  onToast: (m: string) => void;
  onSchedule: (days: number) => void;
  onMeeting: () => void;
}) {
  const [days, setDays] = useState(String(script.followUpDays ?? 3));
  const copy = () => {
    const words = script.channel === "phone"
      ? `${script.title}\n\n${(script.steps ?? []).map((s, i) => `${i + 1}. ${s.label}\n${fillReferral(s.say, ctx)}`).join("\n\n")}`
      : `${text.subject ? `${text.subject}\n\n` : ""}${text.body}`;
    navigator.clipboard?.writeText(words);
    onToast("Copied. Paste it into the call notes or your message and send it.");
  };
  const phoneHref = agency ? `/partners/calls?agency=${encodeURIComponent(agency.id)}&script=${encodeURIComponent(script.id)}` : "/partners/calls";
  const emailHref = contact && ((script.channel === "email" && contact.email) || (script.channel === "text" && contact.textOk))
    ? messageHref({ channel: script.channel, ...text }, contact.id, { subject: text.subject, body: text.body })
    : "";
  return (
    <div className="rs-actions">
      {script.channel === "phone" ? (
        <Link className={`btn pri ${!agency ? "pointer-events-none opacity-50" : ""}`} href={phoneHref}><Icon name="phone" size={14} /> {agency ? "Open call script" : "Pick an agency to call"}</Link>
      ) : emailHref ? (
        <Link className="btn pri" href={emailHref}>{script.channel === "text" ? "Open text in Message center" : "Open email in Message center"}</Link>
      ) : (
        <span className="btn pri opacity-50">{script.channel === "text" ? (contact ? "Text needs consent" : "Add a caseworker to text") : (contact ? "Add an email to the caseworker" : "Add a caseworker to email")}</span>
      )}
      <button className="btn" onClick={copy}>Copy the words</button>
      <button className="btn" onClick={() => onSchedule(parseInt(days, 10) || 3)}>+ Follow-up task</button>
      <label className="rs-days">in <input className="input !min-h-[32px] !w-[52px] !px-2 text-center" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Days until follow-up" /> days</label>
      <button className="btn" onClick={onMeeting}>Book a meeting</button>
      {script.channel === "text" && contact && !contact.textOk ? <span className="rs-warn">The saved contact has not agreed to texts. Use email or phone.</span> : null}
    </div>
  );
}

function scheduleFollowUp(act: ReturnType<typeof useStore>["act"], script: ReferralScript, agency: Agency | undefined, personId: string | undefined, days: number) {
  act((s, now) => {
    let out = task(s, {
      title: `${script.channel === "phone" ? "Call" : "Follow up with"} ${agency?.name ?? "a referral partner"} — ${script.title}`,
      owner: "VA",
      due: addDays(now, Math.max(1, days)),
      ...(agency ? { agencyId: agency.id } : {}),
      ...(personId ? { personId } : {}),
      fromWorkflow: "Referral playbook",
      cal: "care",
    }, now);
    out = activity(out, { at: now, kind: "note", text: `Scheduled a referral follow-up: ${script.title}${agency ? ` with ${agency.name}` : ""} in ${days} day${days === 1 ? "" : "s"}.`, ...(agency ? { agencyId: agency.id } : {}), ...(personId ? { personId } : {}) });
    return out;
  });
}

function scheduleMeeting(act: ReturnType<typeof useStore>["act"], script: ReferralScript, agency: Agency | undefined, personId: string | undefined) {
  act((s, now) => {
    const date = addDays(now, 3);
    let out = addEvent(s, { date, time: "10:00", title: `Referral meeting · ${agency?.name ?? "partner"}`, kind: "tour", ...(personId ? { personId } : {}) });
    out = task(out, {
      title: `Meet ${agency?.name ?? "a referral partner"} — ${script.title}`,
      owner: "VA",
      due: date,
      ...(agency ? { agencyId: agency.id } : {}),
      ...(personId ? { personId } : {}),
      fromWorkflow: "Referral playbook",
      cal: "tour",
    }, now);
    out = activity(out, { at: now, kind: "note", text: `Booked a referral meeting with ${agency?.name ?? "a partner"} on ${date} at 10:00.`, ...(agency ? { agencyId: agency.id } : {}), ...(personId ? { personId } : {}) });
    return out;
  });
}

function startSequence(act: ReturnType<typeof useStore>["act"], seq: (typeof REFERRAL_SEQUENCES)[number], agency: Agency | undefined, personId: string | undefined, onToast: (m: string) => void) {
  if (!agency) return;
  act((s, now) => {
    let out = s;
    for (const step of seq.steps) {
      out = task(out, {
        title: `${step.title} · ${agency.name}`,
        owner: "VA",
        due: addDays(now, Math.max(0, step.day)),
        agencyId: agency.id,
        ...(personId ? { personId } : {}),
        fromWorkflow: `Referral sequence · ${seq.title}`,
        cal: "care" as const,
      }, now);
    }
    return activity(out, { at: now, kind: "note", text: `Started “${seq.title}” for ${agency.name}: ${seq.steps.length} follow-ups scheduled.`, agencyId: agency.id, ...(personId ? { personId } : {}) });
  });
  onToast(`Started “${seq.title}” for ${agency.name}. The follow-ups are on Calendar & tasks.`);
}
