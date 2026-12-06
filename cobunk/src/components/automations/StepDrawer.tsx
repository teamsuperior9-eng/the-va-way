"use client";

// The step drawer: what the selected step (or the trigger) does, and its settings.

import type { AgencyOutcome, CheckKind, DateField, DraftAudience, Goal, LeadMove, OwnerAnswer, SourceKey, StepConfig, StepType, Trigger, TriggerKind, WaitForEvent, WaitUnit, WorkflowStep } from "@/lib/workflow-types";
import type { LeadStatus, TaskOwner } from "@/lib/types";
import { OUTCOME_LABEL } from "@/lib/ops";
import {
  ADDABLE, AGENCY_OUTCOME_LABEL, ANSWER_LABEL, AUDIENCE_LABEL, CHECK_LABEL, DATE_LABEL, DOC_TRIGGERS, GOAL_LABEL, goalLabel, MOVE_LABEL, OWNERS, SOURCE_LABEL, STEP_INFO, TOKENS, TRIGGERS, WAIT_FOR_LABEL, WEEKDAYS, describeStep, draftFlags, isMessage,
} from "@/lib/workflows";
import { LINK_FIELD, docChoice, docChoices } from "@/lib/auto-docs";
import { useStore } from "@/lib/store";
import { MERGE_FIELDS } from "@/lib/starter-library";
import { templateChoices } from "@/lib/message-center";
import { snippetFor } from "@/lib/template-library";
import { StepIcon } from "./Canvas";
import { GROUP_LABEL } from "./content-groups";

const field = "field";

function Num({ label, value, onChange, min = 1, max }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <label className={field}>{label}
      <input className="input" type="number" min={min} max={max} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(Math.round(Number(e.target.value)))} />
    </label>
  );
}

function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <label className={field}>{label}
      <select className="select" value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="check text-[13.5px]">
      <input type="checkbox" className="mt-0.5 h-[18px] w-[18px] accent-[var(--acc)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function Fields({ onPick }: { onPick: (t: string) => void }) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-[12.5px]">
      <span className="faint">Add a field</span>
      <select className="select max-w-[300px]" value="" aria-label="Add a field" onChange={(e) => { if (e.target.value) onPick(e.target.value); }}>
        <option value="">Choose…</option>
        <optgroup label="CoBunk message fields">
          {Object.entries(MERGE_FIELDS).map(([k, l]) => <option key={k} value={`{${k}}`}>{`{${k}}`} · {l}</option>)}
        </optgroup>
        <optgroup label="Workflow fields">
          {TOKENS.map((x) => <option key={x.key} value={`{{${x.key}}}`}>{`{{${x.key}}}`} · {x.label}</option>)}
        </optgroup>
      </select>
    </label>
  );
}

/** CoBunk's starter messages and the Launch Pack's, for this channel, as the choices for a draft step. */
function SnippetPick({ channel, value, onPick }: { channel: "text" | "email"; value?: string; onPick: (key: string) => void }) {
  const { state } = useStore();
  const list = templateChoices(state, channel);
  const groups = [...new Set(list.map((x) => x.group))];
  return (
    <label className={field}>Start from a built-in message
      <select className="select" value={value && list.some((x) => x.key === value) ? value : ""} onChange={(e) => e.target.value && onPick(e.target.value)}>
        <option value="">{value ? "Your own words" : "Choose one, or write your own"}</option>
        {groups.map((g) => (
          <optgroup key={g} label={GROUP_LABEL[g]}>
            {list.filter((x) => x.group === g).map((x) => <option key={x.key} value={x.key}>{x.title} · {x.when}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

const ROLES: [TaskOwner, string][] = OWNERS.map((o) => [o, o]);

/** Every document someone signs, for a send step or a document trigger. */
function DocPick({ label, value, any, onPick }: { label: string; value?: string; any?: string; onPick: (key: string | undefined) => void }) {
  const { state } = useStore();
  const list = docChoices(state);
  const missing = value && !list.some((d) => d.key === value);
  return (
    <label className={field}>{label}
      <select className="select" value={value ?? ""} onChange={(e) => onPick(e.target.value || undefined)}>
        {any !== undefined ? <option value="">{any}</option> : !value ? <option value="">Choose a document…</option> : null}
        {missing ? <option value={value}>A document that isn&apos;t in Documents any more</option> : null}
        {[...list].sort((a, b) => a.title.localeCompare(b.title)).map((d) => <option key={d.key} value={d.key}>{d.title}{d.pdf ? " (PDF: a person sends it)" : ""}</option>)}
      </select>
    </label>
  );
}

/** The trigger and goals. */
export function TriggerDrawer({ trigger, goals, onTrigger, onGoals }: { trigger: Trigger; goals: Goal[]; onTrigger: (t: Trigger) => void; onGoals: (g: Goal[]) => void }) {
  const groups = [...new Set(Object.values(TRIGGERS).map((t) => t.group))];
  const owner = TRIGGERS[trigger.kind].audience === "owner";
  const goal = (k: Goal["kind"]) => goals.find((g) => g.kind === k)?.on ?? false;
  const setGoal = (k: Goal["kind"], on: boolean) => onGoals([...goals.filter((g) => g.kind !== k), { kind: k, on }]);
  return (
    <div className="card flex flex-col gap-3">
      <div className="flex items-center gap-2"><StepIcon tone="trig" /><h3>Starts when</h3></div>
      <p className="muted text-[13.5px]">Pick anything CoBunk knows about. Only what happens after the workflow goes live starts it, and the same thing never starts it twice.</p>
      <label className={field}>What starts it
        <select className="select" value={trigger.kind} onChange={(e) => onTrigger({ kind: e.target.value as TriggerKind })}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {(Object.keys(TRIGGERS) as TriggerKind[]).filter((k) => TRIGGERS[k].group === g).map((k) => <option key={k} value={k}>{TRIGGERS[k].label}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <p className="faint text-[12.5px]">{TRIGGERS[trigger.kind].hint}</p>
      {trigger.kind === "lead_added" ? (
        <Select<SourceKey | "any"> label="From" value={trigger.source ?? "any"} options={[["any", "Any source"], ...(Object.entries(SOURCE_LABEL) as [SourceKey, string][])]} onChange={(v) => onTrigger({ ...trigger, source: v === "any" ? undefined : v })} />
      ) : null}
      {DOC_TRIGGERS.includes(trigger.kind) ? <DocPick label="Which document" value={trigger.template} any="Any document" onPick={(k) => onTrigger({ ...trigger, template: k })} /> : null}
      {trigger.kind === "agency_called" ? (
        <Select<AgencyOutcome | "any"> label="How the call went" value={trigger.outcome ?? "any"} options={[["any", "Any outcome but Not now"], ...(Object.entries(AGENCY_OUTCOME_LABEL) as [AgencyOutcome, string][])]} onChange={(v) => onTrigger({ ...trigger, outcome: v === "any" ? undefined : v })} />
      ) : null}
      {trigger.kind === "owner_answered" ? (
        <Select<OwnerAnswer | "any"> label="Answer" value={trigger.answer ?? "any"} options={[["any", "Any answer"], ...(Object.entries(ANSWER_LABEL) as [OwnerAnswer, string][])]} onChange={(v) => onTrigger({ ...trigger, answer: v === "any" ? undefined : v })} />
      ) : null}
      <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-3">
        <div className="text-[13px] font-bold">Goals: stop early when</div>
        {owner ? <Check label={GOAL_LABEL.replied} checked={goal("replied")} onChange={(v) => setGoal("replied", v)} /> : null}
        {owner || trigger.kind === "agency_called" ? <Check label={goalLabel("interested", trigger)} checked={goal("interested")} onChange={(v) => setGoal("interested", v)} /> : null}
        <Check label={`${GOAL_LABEL.opted_out} (always on)`} checked disabled onChange={() => undefined} />
      </div>
    </div>
  );
}

/** Choose the kind of step to add. */
export function AddStep({ onPick, onCancel }: { onPick: (t: StepType) => void; onCancel: () => void }) {
  return (
    <div className="card flex flex-col gap-3">
      <div className="flex items-center gap-2"><h3 className="mr-auto">Add a step</h3><button className="btn sm ghost" onClick={onCancel}>Cancel</button></div>
      <div className="grid gap-2 sm:grid-cols-2">
        {ADDABLE.map((t) => (
          <button key={t} type="button" className="flex items-start gap-2.5 rounded-[13px] border border-[var(--line)] bg-white p-2.5 text-left hover:border-[var(--acc)]" onClick={() => onPick(t)}>
            <StepIcon tone={STEP_INFO[t].tone} />
            <span><span className="block text-[13.5px] font-bold">{STEP_INFO[t].label}</span><span className="block text-[12px] text-[var(--muted)]">{STEP_INFO[t].hint}</span></span>
          </button>
        ))}
      </div>
      <p className="faint text-[12.5px]">Send steps go out by themselves only to people already working with you: applicants, members, caseworkers who referred someone, and landlords with a deal. New owners and cold leads always get a draft in To send.</p>
    </div>
  );
}

/** What happens to a message step's message, in a few lines. */
function SendRules({ sends, text }: { sends: boolean; text: boolean }) {
  return (
    <ul className="list-disc pl-5 text-[13px] leading-7">
      {sends ? <li>Goes out by itself to people already working with you. New owners and cold leads get a draft in To send instead.</li> : <li>It lands in your To send list. A person reads it, edits it if needed, and presses send.</li>}
      <li>Fields CoBunk can&apos;t fill (like a link you haven&apos;t added) stay as they are, and it waits for a person to fill them in.</li>
      {text ? <li>Only to people who agreed to texts, 8 AM to 9 PM in their time zone. Anyone else gets an email{sends ? "" : " draft"} instead.</li> : <li>Emails go from your own address, any time.</li>}
      <li>STOP is always honored. Owners count toward your 20 a day.</li>
      <li>The fair housing check runs on every message{sends ? ". Anything it flags waits for a person" : " before you see it"}.</li>
    </ul>
  );
}

/** One step's settings. */
export function StepDrawer({ step, neverUse, onChange, onRemove }: { step: WorkflowStep; neverUse: string; onChange: (patch: { title?: string; config?: Partial<StepConfig> }) => void; onRemove: () => void }) {
  const c = step.config;
  const info = STEP_INFO[step.type];
  const set = (p: Partial<StepConfig>) => onChange({ config: p });
  const flags = draftFlags([c.body, c.subject, c.message, c.title].filter(Boolean).join("\n"), { neverUse });
  const append = (key: "body" | "message" | "title") => (t: string) => set({ [key]: `${c[key] ?? ""}${c[key] && !/\s$/.test(c[key] ?? "") ? " " : ""}${t}` });
  const { state } = useStore();
  const text = step.type === "draft_text" || step.type === "send_text";
  const sends = step.type === "send_text" || step.type === "send_email";

  return (
    <div className="card flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <StepIcon tone={info.tone} />
        <div className="mr-auto"><div className="au-k">{info.kind}</div><h3>{describeStep(step, state).title}</h3></div>
        <button className="btn sm danger" onClick={onRemove}>Remove step</button>
      </div>
      <p className="muted text-[13.5px]">{info.hint}</p>

      {step.type === "wait" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Num label="Wait" value={c.amount ?? 1} onChange={(n) => set({ amount: n })} max={c.unit === "minutes" ? 43200 : c.unit === "hours" ? 8760 : 365} />
          <Select<WaitUnit> label="Unit" value={c.unit ?? "days"} options={[["minutes", "Minutes"], ["hours", "Hours"], ["days", "Days"]]} onChange={(v) => set({ unit: v })} />
          {c.unit === "days" || !c.unit ? <Check label="Count weekdays only" checked={!!c.weekdaysOnly} onChange={(v) => set({ weekdaysOnly: v })} /> : null}
          <Check label="Spread it a little (85–115%) so messages don't all land at once" checked={!!c.spread} onChange={(v) => set({ spread: v })} />
        </div>
      ) : null}

      {step.type === "wait_until" ? (
        <div className="flex flex-col gap-3">
          <Select<"weekdays" | "date" | "month"> label="Wait until" value={c.dayOfMonth ? "month" : c.date ? "date" : "weekdays"}
            options={[["weekdays", "A time on chosen weekdays"], ["date", "A date on the record"], ["month", "A day of the month"]]}
            onChange={(v) => set(v === "weekdays" ? { date: undefined, dayOfMonth: undefined, offsetDays: undefined } : v === "date" ? { date: c.date ?? "move_in", offsetDays: c.offsetDays ?? 0, dayOfMonth: undefined } : { dayOfMonth: c.dayOfMonth ?? 15, offsetDays: undefined })} />
          {c.date || c.dayOfMonth ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {c.dayOfMonth ? <Num label="Day of the month" value={c.dayOfMonth} onChange={(n) => set({ dayOfMonth: n })} max={28} /> : null}
              {!c.dayOfMonth ? <Num label="Days from the date (− before, + after)" value={c.offsetDays ?? 0} onChange={(n) => set({ offsetDays: n })} min={-90} max={90} /> : null}
              <Select<DateField | "none"> label={c.dayOfMonth ? "After" : "The date"} value={c.date ?? "none"}
                options={[...(c.dayOfMonth ? [["none", "Now"] as ["none", string]] : []), ...(Object.entries(DATE_LABEL) as [DateField, string][])]}
                onChange={(v) => set({ date: v === "none" ? undefined : v })} />
            </div>
          ) : null}
          <label className={field}>Time<input className="input max-w-[180px]" type="time" value={c.time ?? "09:00"} onChange={(e) => set({ time: e.target.value })} /></label>
          {!c.date && !c.dayOfMonth ? (
            <div className="flex flex-wrap gap-3">
              {WEEKDAYS.map((d, i) => <Check key={d} label={d} checked={(c.days ?? []).includes(i)} onChange={(v) => set({ days: v ? [...(c.days ?? []), i].sort() : (c.days ?? []).filter((x) => x !== i) })} />)}
            </div>
          ) : <p className="faint text-[12.5px]">If that time has already passed, the workflow goes on right away.</p>}
        </div>
      ) : null}

      {step.type === "wait_for" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Select<WaitForEvent> label="Wait for" value={c.event ?? "reply"} options={Object.entries(WAIT_FOR_LABEL) as [WaitForEvent, string][]} onChange={(v) => set({ event: v })} />
          <Num label="Up to (days)" value={c.timeoutDays ?? 3} onChange={(n) => set({ timeoutDays: n })} max={90} />
          <p className="faint text-[12.5px] sm:col-span-2">A reply counts by text, email, or one you mark in Leads (Facebook, the listing site, your own phone). It happened: the left path. Time ran out: the right path.</p>
        </div>
      ) : null}

      {step.type === "if_else" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Select<CheckKind> label="Check" value={c.check ?? "text_ok"} options={Object.entries(CHECK_LABEL) as [CheckKind, string][]} onChange={(v) => set({ check: v })} />
          {c.check === "source" ? <Select<SourceKey> label="Source" value={c.source ?? "facebook"} options={Object.entries(SOURCE_LABEL) as [SourceKey, string][]} onChange={(v) => set({ source: v })} /> : null}
          {c.check === "lead_status" ? <Select<LeadStatus> label="Stage" value={c.status ?? "interested"} options={Object.entries(OUTCOME_LABEL) as [LeadStatus, string][]} onChange={(v) => set({ status: v })} /> : null}
        </div>
      ) : null}

      {isMessage(step.type) ? (
        <div className="flex flex-col gap-3">
          <SnippetPick channel={text ? "text" : "email"} value={c.snippet} onPick={(k) => {
            const x = snippetFor(state, k)!;
            set({ snippet: k, body: x.body, ...(!text ? { subject: x.subject ?? c.subject } : {}) });
          }} />
          <Select<DraftAudience> label="Who it's for" value={c.audience ?? "subject"} options={Object.entries(AUDIENCE_LABEL) as [DraftAudience, string][]} onChange={(v) => set({ audience: v })} />
          {!text ? <label className={field}>Subject<input className="input" value={c.subject ?? ""} maxLength={150} onChange={(e) => set({ subject: e.target.value })} /></label> : null}
          <label className={field}>{c.ai ? "What the AI starts from" : "Message"}
            <textarea className="textarea" rows={text ? 4 : 6} maxLength={text ? 480 : 5000} value={c.body ?? ""} onChange={(e) => set({ body: e.target.value })} />
          </label>
          <Fields onPick={append("body")} />
          <Check label={sends ? "The AI writes it in your voice from these words, just before it goes" : "The AI rewrites it in your voice when a person opens it"} checked={!!c.ai} onChange={(v) => set({ ai: v })} />
          <SendRules sends={sends} text={text} />
          {text ? <p className="faint text-[12px]">{(c.body ?? "").length} of 480 characters</p> : null}
        </div>
      ) : null}

      {step.type === "send_document" ? (
        <div className="flex flex-col gap-3">
          <DocPick label="Document to sign" value={c.doc} onPick={(k) => set({ doc: k })} />
          <label className={field}>Email subject<input className="input" value={c.subject ?? ""} maxLength={150} onChange={(e) => set({ subject: e.target.value })} /></label>
          <label className={field}>The email with the link
            <textarea className="textarea" rows={6} maxLength={5000} value={c.body ?? ""} onChange={(e) => set({ body: e.target.value })} />
          </label>
          <Fields onPick={append("body")} />
          {!(c.body ?? "").includes(LINK_FIELD) ? <p role="alert" className="text-[13px] font-semibold text-[#b42318]">Keep {LINK_FIELD} in the email: it becomes their private link.</p> : null}
          <div className="au-path" aria-label="What happens">
            <span className="au-pn"><b>1</b>CoBunk fills in their name, the house and the date</span>
            <span className="au-pa" aria-hidden="true" />
            <span className="au-pn"><b>2</b>The email goes from your address with their private link</span>
            <span className="au-pa" aria-hidden="true" />
            <span className="au-pn"><b>3</b>They sign on their phone{docChoice(state, c.doc)?.roles.includes("company") ? ". You sign after them" : ""}</span>
            <span className="au-pa" aria-hidden="true" />
            <span className="au-pn"><b>4</b>Everyone gets the signed copy</span>
          </div>
          <p className="faint text-[12.5px]">Add <b>Wait for: it&apos;s signed</b> after this step to send a reminder or the next document. New owners, uploaded PDFs, and documents that need a witness wait for a person in To send.</p>
        </div>
      ) : null}

      {step.type === "notify" ? (
        <div className="flex flex-col gap-3">
          <Select<TaskOwner> label="Who" value={c.who ?? "VA"} options={ROLES} onChange={(v) => set({ who: v })} />
          <label className={field}>What they should know<textarea className="textarea" rows={3} maxLength={500} value={c.message ?? ""} onChange={(e) => set({ message: e.target.value })} /></label>
          <Fields onPick={append("message")} />
          <p className="faint text-[12.5px]">It shows as a task on Today, due the same day, on the lead or house it&apos;s about.</p>
        </div>
      ) : null}

      {step.type === "task" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={`${field} sm:col-span-2`}>Task<input className="input" maxLength={200} value={c.title ?? ""} onChange={(e) => set({ title: e.target.value })} /></label>
          <div className="sm:col-span-2"><Fields onPick={append("title")} /></div>
          <Select<TaskOwner> label="For" value={c.owner ?? "VA"} options={ROLES} onChange={(v) => set({ owner: v })} />
          <Num label="Due in (days)" value={c.dueDays ?? 1} min={0} max={60} onChange={(n) => set({ dueDays: n })} />
        </div>
      ) : null}

      {step.type === "update_lead" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Select<LeadMove> label="Move the lead to" value={c.to ?? "call_back"} options={Object.entries(MOVE_LABEL) as [LeadMove, string][]} onChange={(v) => set({ to: v })} />
          {c.to === "standby" ? <Num label="Check back in (days)" value={c.checkBackDays ?? 60} max={365} onChange={(n) => set({ checkBackDays: n })} /> : null}
          <p className="faint text-[12.5px] sm:col-span-2">A lead that&apos;s already a deal isn&apos;t moved.</p>
        </div>
      ) : null}

      {step.type !== "end" ? <label className={field}>Name on the canvas (optional)<input className="input" maxLength={80} value={step.title ?? ""} placeholder={describeStep({ ...step, title: "" }, state).title} onChange={(e) => onChange({ title: e.target.value })} /></label> : null}

      {flags.length ? (
        <div role="alert" className="rounded-[12px] bg-[var(--red-l)] px-3 py-2 text-[13px] text-[#9b1c1c]">
          <b>Fair housing and wording check:</b>
          <ul className="mt-1 list-disc pl-5">{flags.map((f) => <li key={f.text}>“{f.text}”: {f.why} {f.fix}</li>)}</ul>
        </div>
      ) : null}
    </div>
  );
}
