"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString, uid } from "@/lib/ops";
import { AUDIENCE_LABEL, PLACEHOLDERS, audiencePeople, blockedFor, campaignStats, dueSends, emailFooter, sentToday, stepWhen, type DueSend } from "@/lib/grow";
import { addCampaign, announce, enroll, removeCampaign, sendStep, setUnsubscribed, skipStep, stopEnrollment, updateCampaign, updateOutreach } from "@/lib/ops-grow";
import type { Audience, Campaign, CampaignStep, Enrollment } from "@/lib/types";
import { autoStateOf, type AutoState } from "@/lib/campaign-send";
import { campaignGaps } from "@/lib/provider-gaps";
import { useConnected } from "@/components/automations/useConnected";
import { Empty, NumberField, PersonLink, Stat, TextField, fmtDate, useToast } from "@/components/ui";

const STATUS: Record<Campaign["status"], { text: string; tone: string }> = { running: { text: "Running", tone: "g" }, paused: { text: "Paused", tone: "y" }, draft: { text: "Draft", tone: "" } };
const ENR: Record<Enrollment["status"], { text: string; tone: string }> = { active: { text: "In progress", tone: "b" }, replied: { text: "Replied", tone: "g" }, done: { text: "Finished", tone: "" }, stopped: { text: "Stopped", tone: "" }, unsubscribed: { text: "Unsubscribed", tone: "r" } };
const KIND_LABEL: Record<CampaignStep["kind"], string> = { email: "Email", text: "Text", task: "Task: call" };

export default function CampaignsPage() {
  const { state } = useStore();
  const toast = useToast();
  const today = dayString(new Date());
  const [sel, setSel] = useState<string | null>(null);
  const [mode, setMode] = useState<"none" | "new" | "announce">("none");
  const due = dueSends(state, today);
  const sent = sentToday(state, today);
  const limit = state.settings.outreach.dailyLimit;
  const all = state.campaigns.map((c) => ({ c, st: campaignStats(state, c) }));
  const reached = state.enrollments.filter((e) => e.sent > 0).length;
  const replied = state.enrollments.filter((e) => e.status === "replied").length;
  const current = state.campaigns.find((c) => c.id === (sel ?? state.campaigns[0]?.id));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="muted mr-auto text-[14px]">Email sequences to landlords, caseworkers and applicants. Each one stops the moment they reply.</p>
        <button className="btn sm" onClick={() => setMode(mode === "announce" ? "none" : "announce")}>One-time email</button>
        <button className="btn sm pri" onClick={() => setMode(mode === "new" ? "none" : "new")}>New sequence</button>
      </div>
      {mode === "new" ? <NewSequence onDone={(id, m) => { setMode("none"); if (id) setSel(id); if (m) toast.show(m); }} /> : null}
      {mode === "announce" ? <Announcement onDone={(m) => { setMode("none"); if (m) toast.show(m); }} /> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Due today" value={due.length} sub={`${sent} of ${limit} sent today`} tone={due.length ? "y" : undefined} />
        <Stat label="Contacts in a sequence" value={state.enrollments.filter((e) => e.status === "active").length} sub={`${state.campaigns.filter((c) => c.status === "running").length} sequences running`} />
        <Stat label="Reply rate" value={reached ? `${Math.round((replied / reached) * 100)}%` : "—"} sub={`${replied} of ${reached} replied`} tone="g" />
        <Stat label="Unsubscribed" value={state.people.filter((p) => p.unsubscribed).length} sub="Never emailed again" />
      </div>

      <DueToday due={due} left={Math.max(0, limit - sent)} onDone={toast.show} />

      <section className="card flex flex-col gap-3">
        <h3>Sequences</h3>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Sequence</th><th>Who gets it</th><th>Steps</th><th>Sends</th><th>Active</th><th>Sent</th><th>Replied</th><th>Status</th></tr></thead>
            <tbody>
              {all.map(({ c, st }) => (
                <tr key={c.id} className={`cursor-pointer ${current?.id === c.id ? "sel" : ""}`} onClick={() => setSel(c.id)}>
                  <td><button className="text-left font-semibold" onClick={() => setSel(c.id)}>{c.name}</button></td>
                  <td>{AUDIENCE_LABEL[c.audience]}</td>
                  <td>{c.steps.length}</td>
                  <td>{c.autoSend ? <span className="chip b">By itself</span> : <span className="chip">By hand</span>}</td>
                  <td>{st.active}</td>
                  <td>{st.sent}</td>
                  <td>{st.replyRate === null ? "—" : `${st.replyRate}%`}</td>
                  <td><span className={`chip ${STATUS[c.status].tone}`}>{STATUS[c.status].text}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="faint text-[12.5px]">Opens are tracked once email is connected with cloud accounts. Replies count when you log them in the Inbox.</p>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        {current ? <SequenceEditor key={current.id} c={current} onDone={toast.show} onRemoved={() => setSel(null)} /> : <Empty title="No sequences yet">Start one with New sequence.</Empty>}
        <Safeguards />
      </div>
      {toast.node}
    </div>
  );
}

const AUTO_TONE: Record<AutoState["kind"], string> = { goes: "g", waits: "y", draft: "b", skip: "", hand: "" };
const AUTO_LABEL: Record<AutoState["kind"], string> = { goes: "Going out by itself", waits: "Waiting", draft: "Becomes a draft in To send", skip: "Skipped", hand: "" };

function DueToday({ due, left, onDone }: { due: DueSend[]; left: number; onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const now = new Date().toISOString();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="mr-auto">Due today</h3>
        <span className="muted text-[13px]">In a sequence that sends by itself, each step goes out on its own from your email or Twilio number, with the same rules as your workflows. In the others, CoBunk copies each message and you send it yourself.</span>
      </div>
      {due.map((d) => {
        const msg = d.step.kind === "email" ? `Subject: ${d.subject ?? ""}\n\n${d.body}` : d.body;
        const capped = d.step.kind !== "task" && left <= 0;
        const auto = d.c.autoSend ? autoStateOf(state, d, now, left) : null;
        return (
          <div key={d.e.id} className="rounded-[14px] border border-[var(--line)] p-3">
            <div className="flex flex-wrap items-center gap-2 text-[14px]">
              <span className="mr-auto min-w-0">
                <PersonLink p={d.p} /> <span className="muted">· {d.c.name} · step {d.e.step + 1} of {d.c.steps.length} · {KIND_LABEL[d.step.kind]}{d.e.nextOn && d.e.nextOn < dayString(new Date()) ? ` · due ${fmtDate(d.e.nextOn)}` : ""}</span>
              </span>
              <button className="btn sm ghost" onClick={() => setOpen(open === d.e.id ? null : d.e.id)} aria-expanded={open === d.e.id}>{open === d.e.id ? "Hide" : "Preview"}</button>
              {auto && auto.kind !== "hand" ? (
                <>
                  <span className={`chip ${AUTO_TONE[auto.kind]}`} title={auto.why}>{AUTO_LABEL[auto.kind]}</span>
                  <button className="btn sm ghost" onClick={() => { act((s, n) => skipStep(s, d.e.id, n)); onDone(`Skipped this step for ${d.p.name}.`); }}>Skip step</button>
                </>
              ) : d.blocked ? (
                <>
                  <span className="chip r">{d.blocked}</span>
                  <button className="btn sm" onClick={() => { act((s, now) => skipStep(s, d.e.id, now)); onDone(`Skipped this step for ${d.p.name}.`); }}>Skip step</button>
                </>
              ) : d.step.kind === "task" ? (
                <button className="btn sm pri" onClick={() => { act((s, now) => sendStep(s, d.e.id, now)); onDone("Call task added to Today."); }}>Add call task</button>
              ) : (
                <>
                  <button className="btn sm ghost" onClick={() => { act((s, now) => skipStep(s, d.e.id, now)); onDone("Skipped."); }}>Skip</button>
                  <button className="btn sm pri" disabled={capped} title={capped ? "Daily limit reached" : undefined} onClick={() => {
                    navigator.clipboard?.writeText(msg);
                    act((s, now) => sendStep(s, d.e.id, now));
                    onDone(`Copied. Send it to ${d.p.name} ${d.step.kind === "email" ? `at ${d.p.email}` : "by text"}; it's logged in the Inbox.`);
                  }}>Copy &amp; mark sent</button>
                </>
              )}
            </div>
            {auto && auto.kind !== "hand" && auto.kind !== "goes" ? <p className="faint mt-1 text-[12.5px]">{auto.why}</p> : null}
            {open === d.e.id ? <p className="mt-2 whitespace-pre-line rounded-[12px] bg-[#f6f8f7] p-3 text-[13.5px]">{msg}</p> : null}
          </div>
        );
      })}
      {!due.length ? <p className="muted text-[14px]">Nothing due today.</p> : null}
      {left <= 0 && due.length ? <p className="text-[13px] font-semibold text-[#9b1c1c]">You&apos;ve reached today&apos;s limit. The rest stay here for tomorrow.</p> : null}
    </section>
  );
}

function SequenceEditor({ c, onDone, onRemoved }: { c: Campaign; onDone: (m: string) => void; onRemoved: () => void }) {
  const { state, act } = useStore();
  const [name, setName] = useState(c.name);
  const [adding, setAdding] = useState(false);
  const list = state.enrollments.filter((e) => e.campaignId === c.id).sort((a, b) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) || b.startedOn.localeCompare(a.startedOn));
  const setSteps = (steps: CampaignStep[]) => act((s) => updateCampaign(s, c.id, { steps }));
  const upd = (id: string, patch: Partial<CampaignStep>) => setSteps(c.steps.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const textInLandlord = c.audience === "landlords";
  const conn = useConnected();
  const gaps = campaignGaps(c, conn);
  const gapNote = (on: boolean) => { const g = campaignGaps({ autoSend: on, steps: c.steps }, conn); return g.length ? ` ${g.join(" ")}` : ""; };

  return (
    <section className="card flex flex-col gap-4" aria-label={`Sequence: ${c.name}`}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[240px] flex-1"><TextField label="Sequence name" value={name} onChange={setName} /></div>
        {name.trim() && name !== c.name ? <button className="btn sm" onClick={() => act((s) => updateCampaign(s, c.id, { name: name.trim() }))}>Save name</button> : null}
        <span className={`chip ${STATUS[c.status].tone}`}>{STATUS[c.status].text}</span>
        {c.status === "running" ? (
          <button className="btn sm" onClick={() => { act((s) => updateCampaign(s, c.id, { status: "paused" })); onDone("Paused. Nothing new comes due until you resume."); }}>Pause</button>
        ) : (
          <button className="btn sm pri" disabled={!c.steps.length} onClick={() => { act((s) => updateCampaign(s, c.id, { status: "running" })); onDone(c.autoSend ? `Running. Due steps go out during your sending hours.${gapNote(true)}` : "Running. Due steps show up in Due today."); }}>{c.status === "draft" ? "Start" : "Resume"}</button>
        )}
      </div>
      <p className="muted -mt-2 text-[13.5px]">To {AUDIENCE_LABEL[c.audience].toLowerCase()}. Stops as soon as they reply or say stop. Use {PLACEHOLDERS.join(", ")} in any step.</p>
      <div className={`flex flex-wrap items-center gap-3 rounded-[14px] border px-3 py-2.5 ${c.autoSend ? "border-[var(--acc)] bg-[var(--mint)]" : "border-[var(--line)]"}`}>
        <div className="pj-seg w-[300px] max-w-full" role="radiogroup" aria-label="How this sequence sends">
          <button type="button" role="radio" aria-checked={!c.autoSend} className={!c.autoSend ? "on" : ""} onClick={() => act((s) => updateCampaign(s, c.id, { autoSend: false }))}>You send each one</button>
          <button type="button" role="radio" aria-checked={!!c.autoSend} className={c.autoSend ? "on" : ""} onClick={() => { act((s) => updateCampaign(s, c.id, { autoSend: true })); onDone(`Sends by itself now. Due steps go out during your sending hours.${gapNote(true)}`); }}>Sends by itself</button>
        </div>
        <span className="faint min-w-[220px] flex-1 text-[12.5px]">{c.autoSend
          ? `Due emails${textInLandlord ? "" : " and texts"} go out on their own during your sending hours, within the daily limit, to contacts already working with you. New owners and cold leads get a draft in To send. Nothing goes for 2 days after your own call or message, or after they reply or opt out.`
          : "Due steps wait in Due today. CoBunk copies each message and you send it from your own email or phone."}</span>
      </div>
      {gaps.length ? (
        <div role="status" className="-mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] bg-[var(--gold-l)] px-3 py-2.5 text-[13px] text-[var(--gold-ink)]">
          <div className="min-w-0 flex-1">{gaps.map((x) => <div key={x}>{x}</div>)}</div>
          <Link className="btn sm" href="/settings/integrations">Connect in Integrations</Link>
        </div>
      ) : null}

      <ol className="flex flex-col gap-3">
        {c.steps.map((st, i) => (
          <li key={st.id} className="flex gap-3">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-[#dcefe6] text-[13px] font-bold text-[var(--acc-ink)]">{i + 1}</span>
            <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-[14px] border border-[var(--line)] p-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-[110px]"><NumberField label="Day" value={st.day} onChange={(n) => upd(st.id, { day: Math.max(0, Math.round(n)) })} /></div>
                <label className="field">Kind
                  <select className="input" value={st.kind} onChange={(e) => upd(st.id, { kind: e.target.value as CampaignStep["kind"] })}>
                    <option value="email">Email</option>
                    {!textInLandlord ? <option value="text">Text (only people who said yes)</option> : null}
                    <option value="task">Task: call them</option>
                  </select>
                </label>
                <span className="faint mr-auto self-center text-[12.5px]">{stepWhen(st, i)}</span>
                <button className="btn sm ghost" aria-label={`Remove step ${i + 1}`} onClick={() => setSteps(c.steps.filter((x) => x.id !== st.id))}>Remove</button>
              </div>
              {st.kind === "email" ? <TextField label="Subject" value={st.subject ?? ""} onChange={(v) => upd(st.id, { subject: v })} /> : null}
              <label className="field">{st.kind === "task" ? "Task" : "Message"}
                <textarea className="input min-h-[80px] py-2" value={st.body} onChange={(e) => upd(st.id, { body: e.target.value })} />
              </label>
            </div>
          </li>
        ))}
      </ol>
      <button className="btn sm self-start" onClick={() => { const last = c.steps.at(-1); setSteps([...c.steps, { id: uid("st"), day: (last?.day ?? 0) + 3, kind: "email", subject: "", body: "Hi {first name}, " }]); }}>+ Add step</button>
      {textInLandlord ? <p className="faint -mt-2 text-[12.5px]">No texts in landlord sequences: owners haven&apos;t agreed to texts, and CoBunk never sends cold texts.</p> : null}

      <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="mr-auto text-[15px] font-bold">Contacts in this sequence</h4>
          <button className="btn sm" onClick={() => setAdding(!adding)}>{adding ? "Done" : "Add contacts"}</button>
          {!list.length ? <button className="btn sm ghost" onClick={() => { if (confirm(`Delete "${c.name}"?`)) { act((s) => removeCampaign(s, c.id)); onRemoved(); } }}>Delete sequence</button> : null}
        </div>
        {adding ? <AddPeople c={c} onDone={(m) => { setAdding(false); onDone(m); }} /> : null}
        {list.map((e) => {
          const p = state.people.find((x) => x.id === e.personId);
          return (
            <div key={e.id} className="flex flex-wrap items-center gap-2 border-b border-[#f0f2f1] py-2 text-[14px] last:border-0">
              <span className="mr-auto">{p ? <PersonLink p={p} /> : "?"} <span className="muted">· added {fmtDate(e.startedOn)} · {e.sent} sent{e.status === "active" && e.nextOn ? ` · step ${e.step + 1} on ${fmtDate(e.nextOn)}` : ""}</span></span>
              <span className={`chip ${ENR[e.status].tone}`}>{ENR[e.status].text}</span>
              {e.status === "active" ? <button className="btn sm ghost" onClick={() => act((s) => stopEnrollment(s, e.id))}>Stop</button> : null}
            </div>
          );
        })}
        {!list.length ? <p className="muted text-[14px]">Nobody yet.</p> : null}
      </div>
    </section>
  );
}

function AddPeople({ c, onDone }: { c: Campaign; onDone: (m: string) => void }) {
  const { state, act } = useStore();
  const inIt = new Set(state.enrollments.filter((e) => e.campaignId === c.id && e.status === "active").map((e) => e.personId));
  const first = c.steps[0]?.kind ?? "email";
  const people = audiencePeople(state, c.audience).filter((p) => !inIt.has(p.id));
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <div className="flex flex-col gap-2 rounded-[14px] bg-[#f6f8f7] p-3">
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {people.map((p) => {
          const why = blockedFor(p, first);
          return (
            <li key={p.id}>
              <label className="check"><input type="checkbox" disabled={!!p.unsubscribed} checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />
                <span>{p.name}{why ? <span className="faint text-[12.5px]"> · {why}</span> : null}</span>
              </label>
            </li>
          );
        })}
        {!people.length ? <li className="muted text-[13px]">Everyone in this group is already in it.</li> : null}
      </ul>
      <button className="btn sm pri self-start" disabled={!picked.length} onClick={() => {
        let added = 0;
        act((s, now) => { const r = enroll(s, c.id, picked, now); added = r.added; return r.state; });
        onDone(`${added} added.${c.status !== "running" ? " Start the sequence to send step 1." : c.autoSend ? " Step 1 goes out during your sending hours." : " Step 1 is in Due today."}`);
      }}>Add {picked.length || ""} {picked.length === 1 ? "contact" : "contacts"}</button>
    </div>
  );
}

function NewSequence({ onDone }: { onDone: (id?: string, m?: string) => void }) {
  const { act } = useStore();
  const [name, setName] = useState("");
  const [audience, setAudience] = useState<Audience>("landlords");
  return (
    <section className="card flex flex-col gap-3 border-[var(--acc)]" aria-label="New sequence">
      <h3>New sequence</h3>
      <div className="grid gap-3 md:grid-cols-2">
        <TextField label="Name" value={name} onChange={setName} placeholder="Landlord intro (after a call)" required />
        <label className="field">Who gets it<select className="input" value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>{(Object.keys(AUDIENCE_LABEL) as Audience[]).map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}</select></label>
      </div>
      <p className="faint text-[12.5px]">It starts with ready-made steps for this group. Edit any of them before you start it.</p>
      <div className="flex gap-2">
        <button className="btn pri" disabled={!name.trim()} onClick={() => { let id = ""; act((s, now) => { const r = addCampaign(s, { name: name.trim(), audience }, now); id = r.campaignId; return r.state; }); onDone(id, "Draft saved. Edit the steps, add people, then start it."); }}>Create draft</button>
        <button className="btn ghost" onClick={() => onDone()}>Cancel</button>
      </div>
    </section>
  );
}

function Announcement({ onDone }: { onDone: (m?: string) => void }) {
  const { state, act } = useStore();
  const [audience, setAudience] = useState<Audience>("caseworkers");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const people = audiencePeople(state, audience);
  const ok = people.filter((p) => !blockedFor(p, "email"));
  const [skip, setSkip] = useState<string[]>([]);
  const to = ok.filter((p) => !skip.includes(p.id));
  const full = body + emailFooter(state);
  return (
    <section className="card flex flex-col gap-3 border-[var(--acc)]" aria-label="One-time email">
      <h3>One-time email</h3>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="field">To<select className="input" value={audience} onChange={(e) => { setAudience(e.target.value as Audience); setSkip([]); }}>{(Object.keys(AUDIENCE_LABEL) as Audience[]).map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}</select></label>
        <TextField label="Subject" value={subject} onChange={setSubject} placeholder="Two beds open in December" required />
      </div>
      <label className="field">Message<textarea className="input min-h-[110px] py-2" value={body} onChange={(e) => setBody(e.target.value)} /></label>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13.5px]">
        {people.map((p) => {
          const why = blockedFor(p, "email");
          return <label key={p.id} className={`check ${why ? "opacity-60" : ""}`}><input type="checkbox" disabled={!!why} checked={!why && !skip.includes(p.id)} onChange={(e) => setSkip(e.target.checked ? skip.filter((x) => x !== p.id) : [...skip, p.id])} />{p.name}{why ? ` · ${why}` : ""}</label>;
        })}
      </div>
      <p className="faint text-[12.5px]">Put the addresses in BCC so nobody sees the others. The footer with your mailing address and how to stop these emails is added for you.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn" disabled={!to.length} onClick={() => { navigator.clipboard?.writeText(to.map((p) => p.email).join(", ")); }}>Copy {to.length} addresses</button>
        <button className="btn" disabled={!body.trim()} onClick={() => navigator.clipboard?.writeText(`${subject}\n\n${full}`)}>Copy message</button>
        <button className="btn pri" disabled={!to.length || !subject.trim() || !body.trim()} onClick={() => {
          let n = 0;
          act((s, now) => { const r = announce(s, { audience, subject: subject.trim(), body: body.trim(), personIds: to.map((p) => p.id) }, now); n = r.count; return r.state; });
          onDone(`Logged as sent to ${n} ${n === 1 ? "person" : "people"}.`);
        }}>I sent it: log for {to.length}</button>
        <button className="btn ghost" onClick={() => onDone()}>Cancel</button>
      </div>
    </section>
  );
}

function Safeguards() {
  const { state, act } = useStore();
  const o = state.settings.outreach;
  const [addr, setAddr] = useState(o.mailingAddress);
  const unsub = state.people.filter((p) => p.unsubscribed);
  return (
    <section className="card flex flex-col gap-3">
      <h3>Sending safeguards</h3>
      <TextField label="Your mailing address (in every footer)" value={addr} onChange={setAddr} hint={addr.trim() ? undefined : "Required: marketing email must show a real postal address."} />
      {addr !== o.mailingAddress ? <button className="btn sm self-start" onClick={() => act((s) => updateOutreach(s, { mailingAddress: addr.trim() }))}>Save address</button> : null}
      <NumberField label="Daily limit" value={o.dailyLimit} onChange={(n) => act((s) => updateOutreach(s, { dailyLimit: Math.max(1, Math.min(500, Math.round(n))) }))} suffix="/ day" hint="Start low (about 40) while a new sending address warms up." />
      <div className="grid grid-cols-2 gap-2">
        <TextField label="Send from" type="time" value={o.windowFrom} onChange={(v) => act((s) => updateOutreach(s, { windowFrom: v }))} />
        <TextField label="Until" type="time" value={o.windowTo} onChange={(v) => act((s) => updateOutreach(s, { windowTo: v }))} />
      </div>
      <label className="check"><input type="checkbox" checked={o.weekdaysOnly} onChange={(e) => act((s) => updateOutreach(s, { weekdaysOnly: e.target.checked }))} />Weekdays only</label>
      <ul className="flex flex-col gap-1.5 text-[13.5px]">
        <li className="flex justify-between"><span>How to stop, in every email</span><span className="chip g">Always</span></li>
        <li className="flex justify-between"><span>Skip unsubscribed people</span><span className="chip g">Always</span></li>
        <li className="flex justify-between"><span>Texts only with a yes to texts</span><span className="chip g">Always</span></li>
        <li className="flex justify-between"><span>Sequences that send by themselves keep to these hours and the limit, their time</span><span className="chip g">Always</span></li>
        <li className="flex justify-between"><span>Sends from your own domain</span><span className="chip">With cloud accounts</span></li>
      </ul>
      {unsub.length ? (
        <div className="border-t border-[var(--line)] pt-3">
          <h4 className="mb-1 text-[14px] font-bold">Unsubscribed</h4>
          {unsub.map((p) => (
            <div key={p.id} className="flex items-center justify-between text-[13.5px]">
              <PersonLink p={p} />
              <button className="btn sm ghost" onClick={() => { if (confirm(`Only do this if ${p.name} asked to get your emails again. Continue?`)) act((s, now) => setUnsubscribed(s, p.id, false, now)); }}>They asked back in</button>
            </div>
          ))}
        </div>
      ) : null}
      <p className="faint text-[12.5px]">Replies show up in the <Link className="underline" href="/inbox">Inbox</Link>. Log one there and the sequence stops; a reply of &ldquo;stop&rdquo; unsubscribes them.</p>
    </section>
  );
}
