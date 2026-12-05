"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { activity, addDays, task } from "@/lib/ops";
import type { Agency } from "@/lib/types";
import { fillReferral, scriptById, suggestedForAgency } from "@/lib/referral-scripts";
import { caseworkerFor, messageHref, referralContext } from "@/lib/referral-context";
import { Icon } from "@/components/Icon";

/** Three scripts that fit this agency's stage, right on its record. */
export function ReferralPlaybook({ a, onToast }: { a: Agency; onToast: (m: string) => void }) {
  const { state, act } = useStore();
  const contact = caseworkerFor(state, a);
  const ctx = referralContext(state, a, contact);
  const ids = suggestedForAgency(a);
  const phone = scriptById(ids.phone);
  const email = scriptById(ids.email);
  const text = scriptById(ids.text);
  const emailText = email?.body ? { subject: email.subject ? fillReferral(email.subject, ctx) : undefined, body: fillReferral(email.body, ctx) } : undefined;
  const textText = text?.body ? { body: fillReferral(text.body, ctx) } : undefined;
  const book = (id: string) => `/partners/calls?agency=${encodeURIComponent(a.id)}&script=${encodeURIComponent(id)}#agency-playbook`;
  const call = (id: string) => `/partners/calls?agency=${encodeURIComponent(a.id)}&script=${encodeURIComponent(id)}`;
  const followUp = () => {
    act((s, now) => {
      let out = task(s, {
        title: `Follow up with ${a.name} — referral partner`,
        owner: "VA",
        due: addDays(now, 3),
        agencyId: a.id,
        ...(contact ? { personId: contact.id } : {}),
        fromWorkflow: "Referral playbook",
        cal: "care",
      }, now);
      out = activity(out, { at: now, kind: "note", text: `Scheduled a referral follow-up with ${a.name} in 3 days.`, agencyId: a.id, ...(contact ? { personId: contact.id } : {}) });
      return out;
    });
    onToast("Follow-up added to Calendar & tasks.");
  };

  return (
    <section className="pp-dv-sec pp-play">
      <div className="pp-play-head">
        <h4>Referral playbook</h4>
        <Link href={`/partners/calls?agency=${encodeURIComponent(a.id)}#agency-playbook`}>All scripts <Icon name="arrow" size={12} /></Link>
      </div>
      <p className="pp-dv-note">The next three moves for this relationship. Every link uses the agency, the saved caseworker and your first open home.</p>
      <div className="pp-play-grid">
        {phone ? (
          <Link className="pp-play-card" href={call(phone.id)}>
            <span className="pp-play-k"><Icon name="phone" size={12} /> Phone</span>
            <b>{phone.title}</b>
            <span>{phone.when}</span>
          </Link>
        ) : null}
        {email && emailText && contact?.email ? (
          <Link className="pp-play-card" href={messageHref({ channel: "email", ...emailText }, contact.id, emailText)}>
            <span className="pp-play-k">✉ Email</span>
            <b>{email.title}</b>
            <span>{email.when}</span>
          </Link>
        ) : email ? (
          <Link className="pp-play-card muted" href={book(email.id)}>
            <span className="pp-play-k">✉ Email</span>
            <b>{email.title}</b>
            <span>{contact ? "Add an email to the caseworker" : "Add a caseworker to send it"}</span>
          </Link>
        ) : null}
        {text && textText && contact?.textOk ? (
          <Link className="pp-play-card" href={messageHref({ channel: "text", ...textText }, contact.id, textText)}>
            <span className="pp-play-k">▣ Text</span>
            <b>{text.title}</b>
            <span>{text.when}</span>
          </Link>
        ) : text ? (
          <Link className="pp-play-card muted" href={book(text.id)}>
            <span className="pp-play-k">▣ Text</span>
            <b>{text.title}</b>
            <span>{contact ? "Needs the contact’s text consent" : "Add a caseworker to text"}</span>
          </Link>
        ) : null}
      </div>
      <div className="pp-play-acts">
        <button className="btn sm" onClick={followUp}><Icon name="plus" size={13} strokeWidth={2.4} /> Follow up in 3 days</button>
        <Link className="btn sm" href="/calendar">Open Calendar &amp; tasks</Link>
        <span className="pp-dv-note">AI drafts in the Message center; a person sends.</span>
      </div>
    </section>
  );
}
