"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { addNote, toggleTask, updatePerson } from "@/lib/ops";
import { stepTitle } from "@/lib/deal-steps";
import { ago, dueLabel, Empty, HouseLink, LeadChip, ROLE_LABEL, TextField, useToast } from "@/components/ui";
import { MemberAccess, useResidents } from "@/components/MemberAccess";
import { CaseworkerAccess, useCaseworkers } from "@/components/CaseworkerAccess";
import { appMembers } from "@/lib/portal";
import { PersonJourney } from "@/components/automations/PersonJourney";
import { PersonDocs } from "@/components/documents/PersonDocs";
import { EndMembership } from "@/components/EndMembership";
import { rowFor } from "@/lib/lifecycle";
import { STAGE } from "@/lib/stages";

export default function PersonRecord() {
  const { id } = useParams<{ id: string }>();
  const { state, act } = useStore();
  const toast = useToast();
  const links = useResidents();
  const partnerLinks = useCaseworkers();
  const [note, setNote] = useState("");
  const p = state.people.find((x) => x.id === id);
  if (!p) return <Empty title="We couldn't find that person"><Link className="underline" href="/people">Back to people</Link></Empty>;

  const owns = state.houses.filter((h) => h.ownerId === p.id);
  const lives = state.houses.flatMap((h) => h.rooms.flatMap((r) => r.beds.filter((b) => b.memberId === p.id).map((b) => ({ h, b }))));
  const matched = state.houses.flatMap((h) => h.rooms.flatMap((r) => r.beds.filter((b) => b.matchedId === p.id).map((b) => ({ h, b }))));
  const manages = state.houses.filter((h) => h.managerId === p.id);
  const leads = state.leads.filter((l) => l.personId === p.id);
  const deals = state.deals.filter((d) => d.ownerId === p.id);
  const tasks = state.tasks.filter((t) => t.personId === p.id);
  const log = state.activities.filter((a) => a.personId === p.id);
  const set = (patch: Parameters<typeof updatePerson>[2]) => act((s) => updatePerson(s, p.id, patch));
  const livesHere = appMembers(state).some((x) => x.id === p.id);
  const member = rowFor(state, p, new Date().toISOString());

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-wrap items-start gap-4">
        <span className="flex h-14 w-14 flex-none items-center justify-center rounded-[18px] bg-[var(--mint)] text-[22px] font-extrabold text-[var(--acc-ink)]" aria-hidden="true">{p.name.replace(/^(Ms\.|Mr\.)\s*/, "").charAt(0)}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[26px]">{p.name}</h2>
          <div className="mt-1 flex flex-wrap gap-1">{p.roles.map((r) => <span key={r} className="chip">{ROLE_LABEL[r]}</span>)}{p.company ? <span className="chip b">{p.company}</span> : null}</div>
          <p className="faint mt-2 text-[12.5px]">One record for this person, whatever their role. Every house, deal, task and note about them shows here.</p>
        </div>
        {member ? <Link className="btn" href={`/members/${p.id}`}>Member record · {STAGE[member.stage].label}</Link> : null}
        <Link className="btn pri" href={`/inbox?p=${p.id}`}>Message</Link>
        {p.phone ? <a className="btn" href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>Call {p.phone}</a> : null}
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-5">
          <section className="card grid gap-4 md:grid-cols-2">
            <TextField label="Name" value={p.name} onChange={(v) => set({ name: v })} />
            <TextField label="Phone" type="tel" value={p.phone ?? ""} onChange={(v) => set({ phone: v })} />
            <TextField label="Email" type="email" value={p.email ?? ""} onChange={(v) => set({ email: v })} />
            <TextField label="Agency or company" value={p.company ?? ""} onChange={(v) => set({ company: v })} />
            <label className="check md:col-span-2">
              <input type="checkbox" checked={p.textOk} onChange={(e) => set({ textOk: e.target.checked })} />
              <span><b>OK to text.</b> Only check this if they said yes. CoBunk never texts people who haven&apos;t, by hand or by an automation.</span>
            </label>
            <label className="field md:col-span-2">About them<textarea className="textarea" value={p.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} /></label>
          </section>

          {p.application ? (
            <section className="card flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h3>Application</h3>
                <p className="muted text-[12.5px]">
                  From the website form, {ago(p.application.at)}. Saved as they answered it, question by question, so it
                  outlives the message it came in.
                </p>
              </div>
              {p.application.sections.map((sec) => (
                <div key={sec.title} className="flex flex-col gap-2">
                  <h4 className="text-[13.5px] font-semibold">{sec.title}</h4>
                  <dl className="flex flex-col gap-2">
                    {sec.answers.map((x) => (
                      <div key={x.q} className="border-t pt-2" style={{ borderColor: "var(--line)" }}>
                        <dt className="muted text-[12.5px]">{x.q}</dt>
                        <dd className="text-[13.5px] whitespace-pre-wrap">{x.a}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </section>
          ) : null}

          <section className="card flex flex-col gap-3">
            <h3>Houses & deals</h3>
            <ul className="flex flex-col gap-2 text-[14px]">
              {owns.map((h) => <li key={h.id}>Owns <HouseLink h={h} /></li>)}
              {lives.map(({ h, b }) => <li key={b.id}>Lives at <HouseLink h={h} />, bed {b.label}{b.late ? <span className="chip r ml-2">Rent late</span> : null}</li>)}
              {matched.map(({ h, b }) => <li key={b.id}>Matched to <HouseLink h={h} />, bed {b.label} (moving in)</li>)}
              {manages.map((h) => <li key={h.id}>Manages <HouseLink h={h} /></li>)}
              {leads.map((l) => <li key={l.id} className="flex items-center gap-2">Lead for <HouseLink h={state.houses.find((h) => h.id === l.houseId)} /> <LeadChip status={l.status} /></li>)}
              {deals.map((d) => <li key={d.id}><Link className="underline" href={`/deals/${d.id}`}>Deal for {state.houses.find((h) => h.id === d.houseId)?.address}</Link> <span className="faint">· {d.status === "signed" ? "signed" : d.status === "lost" ? "closed" : stepTitle(d.step, d)}</span></li>)}
              {!owns.length && !lives.length && !matched.length && !manages.length && !leads.length && !deals.length ? <li className="faint">Not linked to a house yet.</li> : null}
            </ul>
          </section>

          <EndMembership p={p} />
        </div>

        <div className="flex flex-col gap-5">
          {livesHere ? (
            <section className="card flex flex-col gap-3">
              <h3>Member app</h3>
              <p className="muted text-[13.5px]">Their rent, house rules and repair requests on their own phone. They see only their own room.</p>
              <MemberAccess person={p} links={links} onDone={toast.show} />
            </section>
          ) : null}
          {p.roles.includes("caseworker") ? (
            <section className="card flex flex-col gap-3">
              <h3>Partner portal</h3>
              <p className="muted text-[13.5px]">Your open beds, a referral form and their referrals&apos; status, on their own sign-in. They never see members or your records.</p>
              <CaseworkerAccess person={p} links={partnerLinks} onDone={toast.show} />
            </section>
          ) : null}
          <PersonJourney p={p} />
          <PersonDocs p={p} />
          <section className="card flex flex-col gap-3">
            <h3>Tasks</h3>
            {tasks.length ? (
              <ul className="flex flex-col gap-2">
                {tasks.map((t) => (
                  <li key={t.id}><label className="check"><input type="checkbox" checked={t.done} onChange={() => act((s) => toggleTask(s, t.id))} /><span className={t.done ? "faint line-through" : ""}>{t.title}<span className="faint block text-[12px]">{t.owner} · {dueLabel(t.due).text}</span></span></label></li>
                ))}
              </ul>
            ) : <p className="faint text-sm">No tasks about {p.name}.</p>}
          </section>
          <section className="card flex flex-col gap-3">
            <h3>Calls, notes & history</h3>
            <div className="flex gap-2">
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={`Add a note about ${p.name}`} aria-label="New note" />
              <button className="btn" disabled={!note.trim()} onClick={() => { act((s, now) => addNote(s, note, { personId: p.id }, now)); setNote(""); toast.show("Note saved."); }}>Save</button>
            </div>
            <ul className="flex flex-col gap-2">
              {log.map((a) => <li key={a.id} className="text-[13.5px]"><span className="faint">{ago(a.at)} ·</span> {a.text}</li>)}
              {!log.length ? <li className="faint text-sm">Nothing yet.</li> : null}
            </ul>
          </section>
        </div>
      </div>
      {toast.node}
    </div>
  );
}
