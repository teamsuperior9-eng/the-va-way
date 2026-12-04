"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { CATEGORY_LABEL, EMAIL_SCRIPTS, REFERRAL_SEQUENCES, TEXT_SCRIPTS, fillReferral, scriptById, type ReferralScript } from "@/lib/referral-scripts";
import { caseworkerFor, messageHref, referralContext } from "@/lib/referral-context";
import { scheduleFollowUp, scheduleMeeting, startReferralSequence } from "@/lib/referral-actions";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/ui";

type SendChannel = "email" | "text";

function textOf(script: ReferralScript, ctx: ReturnType<typeof referralContext>) {
  return { subject: script.subject ? fillReferral(script.subject, ctx) : undefined, body: script.body ? fillReferral(script.body, ctx) : "" };
}

/**
 * The non-phone part of the referral playbook, on the same screen as the call queue. It reads the
 * current agency and caseworker, so switching the queue also switches the email/text/sequence
 * context without a second tab or a separate page.
 */
export function AgencyPlaybook({ agencyId, contactId, initialScriptId }: { agencyId?: string; contactId?: string; initialScriptId?: string }) {
  const { state, act } = useStore();
  const toast = useToast();
  const agency = state.agencies.find((a) => a.id === agencyId);
  const contact = state.people.find((p) => p.id === contactId) ?? caseworkerFor(state, agency);
  const ctx = referralContext(state, agency, contact);

  const initial = initialScriptId ? scriptById(initialScriptId) : undefined;
  const startChannel: SendChannel = initial?.channel === "text" ? "text" : "email";
  const [channel, setChannel] = useState<SendChannel>(startChannel);
  const [selectedId, setSelectedId] = useState(initial?.channel === startChannel ? initial.id : "");
  const [days, setDays] = useState("3");
  const scripts = channel === "email" ? EMAIL_SCRIPTS : TEXT_SCRIPTS;
  const current = scripts.find((s) => s.id === selectedId) ?? scripts[0];
  const merged = current ? textOf(current, ctx) : { subject: undefined, body: "" };
  const sendHref = contact && current && (current.channel === "email" ? contact.email : contact.textOk)
    ? messageHref({ channel: current.channel as "email" | "text", ...merged }, contact.id, merged)
    : "";
  const phoneHref = agency ? `/partners/calls?agency=${encodeURIComponent(agency.id)}` : "/partners/calls";

  const copy = () => {
    if (!current) return;
    const words = `${merged.subject ? `${merged.subject}\n\n` : ""}${merged.body}`;
    navigator.clipboard?.writeText(words);
    toast.show("Copied. Paste it into the Message center and send it, or edit it first.");
  };

  const followUp = () => {
    if (!current) return;
    const n = parseInt(days, 10) || current.followUpDays || 3;
    scheduleFollowUp(act, current, agency, contact?.id, n);
    toast.show(`Follow-up added for ${agency?.name ?? "this partner"} in ${n} day${n === 1 ? "" : "s"}.`);
  };

  const meeting = () => {
    if (!current) return;
    scheduleMeeting(act, current, agency, contact?.id);
    toast.show("Meeting added to Calendar & tasks for 3 days from now.");
  };

  const startSequence = (seq: (typeof REFERRAL_SEQUENCES)[number]) => {
    if (!agency) return;
    startReferralSequence(act, seq, agency, contact);
    toast.show(`Started “${seq.title}” for ${agency.name}. The follow-ups are on Calendar & tasks.`);
  };

  return (
    <section className="rs pc-playbook" id="agency-playbook" aria-label="Email, text and sequences">
      <div className="rs-sec-h">
        <p className="pp-eyebrow dark">Same relationship, next channel</p>
        <h2>Email, text and sequences for {agency?.name ?? "your partner"}</h2>
        <p>After the call, use the words that fit what happened. Everything fills in from the agency, the saved caseworker and your open home. A person sends every message.</p>
      </div>

      <div className="rs-toolbar pc-play-toolbar">
        <div className="rs-channels" role="tablist" aria-label="Message channel">
          {(["email", "text"] as SendChannel[]).map((c) => (
            <button
              key={c}
              role="tab"
              aria-selected={channel === c}
              className={`rs-chip ${channel === c ? "on" : ""}`}
              onClick={() => { setChannel(c); setSelectedId((c === "email" ? EMAIL_SCRIPTS[0] : TEXT_SCRIPTS[0])?.id ?? ""); }}
            >
              {c === "email" ? "✉ Email" : "▣ Text"}
            </button>
          ))}
        </div>
        <span className="pc-full-badge">{scripts.length} templates</span>
        <Link className="pc-pick-link" href={phoneHref}><Icon name="phone" size={12} /> Back to the call sheet</Link>
      </div>

      {current ? (
        <div className="rs-grid">
          <aside className="rs-list" aria-label={`${channel} scripts`}>
            <div className="rs-items">
              {scripts.map((s) => (
                <button key={s.id} className={`rs-item ${current.id === s.id ? "on" : ""}`} onClick={() => setSelectedId(s.id)}>
                  <span className={`rs-ch ${s.channel}`}>{s.channel === "email" ? "✉" : "▣"}</span>
                  <span className="rs-item-main"><b>{s.title}</b><span>{s.when}</span></span>
                  <Icon name="arrow" size={13} />
                </button>
              ))}
            </div>
          </aside>

          <article className="rs-detail">
            <header className="rs-detail-head">
              <div>
                <p className="pp-eyebrow dark"><span className={`rs-ch ${current.channel}`}>{current.channel === "email" ? "✉" : "▣"}</span>{channel === "email" ? "Email" : "Text"} · {CATEGORY_LABEL[current.category]}</p>
                <h2>{current.title}</h2>
                <p className="rs-when">{current.when}</p>
              </div>
              <span className="rs-goal"><b>Goal</b>{current.goal}</span>
            </header>

            <div className="rs-actions">
              {sendHref ? (
                <Link className="btn pri" href={sendHref}>Open in Message center</Link>
              ) : (
                <span className="btn pri opacity-50" aria-disabled="true">{contact ? (current.channel === "email" ? "Add an email to the caseworker" : "Text needs consent") : "Add a caseworker first"}</span>
              )}
              <button className="btn" onClick={copy}>Copy the words</button>
              <button className="btn" onClick={followUp}>+ Follow-up task</button>
              <label className="rs-days">in <input className="input !min-h-[32px] !w-[52px] !px-2 text-center" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Days until follow-up" /> days</label>
              <button className="btn" onClick={meeting}>Book a meeting</button>
              {current.channel === "text" && contact && !contact.textOk ? <span className="rs-warn">The saved contact has not agreed to texts. Use email or phone.</span> : null}
            </div>

            <div className="rs-body-wrap">
              {current.channel === "email" ? (
                <>
                  {merged.subject ? <div className="rs-subject"><span>Subject</span><b>{merged.subject}</b></div> : null}
                  <div className="rs-mail">{merged.body}</div>
                </>
              ) : (
                <div className="rs-textbubble">{merged.body}</div>
              )}
            </div>

            <footer className="rs-detail-foot">
              <p><b>AI help:</b> open a message in the Message center and press <b>✦ Write it for me</b> to adapt it. The AI drafts; a person sends.</p>
              <Link href="/automations?s=workflows" className="rs-foot-link">Partner follow-up automation <Icon name="arrow" size={12} /></Link>
            </footer>
          </article>
        </div>
      ) : null}

      <section className="rs-sequences" aria-label="Referral sequences">
        <div className="rs-sec-h">
          <p className="pp-eyebrow dark">Put it on the calendar</p>
          <h2>Sequences that do the remembering</h2>
          <p>Start a sequence and CoBunk adds the follow-ups as tasks with due dates. They show on Calendar &amp; tasks and Today. A person still makes every call and sends every message.</p>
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
              <button className="btn sm pri" disabled={!agency} onClick={() => startSequence(seq)}>{agency ? `Start for ${agency.name}` : "Pick an agency first"}</button>
            </article>
          ))}
        </div>
      </section>
      {toast.node}
    </section>
  );
}
