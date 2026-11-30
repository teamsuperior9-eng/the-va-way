"use client";

// The guided steps of one placement, from inquiry to move-in. It sits on the member record (/members/[id]).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { addNote, updatePerson } from "@/lib/ops";
import { bedChoices, completePlacementStep, declinePlacement, declineProblem, goToPlacementStep, holdBed, updatePlacement, withdrawPlacement } from "@/lib/ops-fill";
import { RULE_KINDS, approveProblem, incomeOf, screeningOf } from "@/lib/screening";
import { PLACEMENT_STEPS, RENT_PLAN_LABEL, SOURCE_APPLICANT, bedName, placementCtx, placementLabel, planAmount, firstPaymentText, type PlacementCtx, type RentPlan } from "@/lib/placement-steps";
import { firstOpen } from "@/lib/flow";
import type { ApplicantSource, Placement, ScreenResult } from "@/lib/types";
import { CheckRow, NeedsPanel, NotesHistory, StepRail, TaskBox } from "@/components/Guided";
import { Icon } from "@/components/Icon";
import { ProofList } from "@/components/Files";
import { DocsFor } from "@/components/documents/DocStatus";
import { EmailButton } from "@/components/Email";
import { PayLinks } from "@/components/PayLinks";
import { ApplicationAnswers } from "@/components/ApplicationAnswers";
import { callName, caseworkerUpdate, incomeReminder } from "@/lib/mail-text";
import { ago, Empty, money, PersonLink, TextField, useToast } from "@/components/ui";
import { CallButton } from "@/components/calls/ScriptPanel";
import { BookChecks } from "@/components/steps/BookChecks";
import { useSkipAsk } from "@/components/steps/SkipDialog";
import { bookChecks } from "@/lib/book-checks";
import { jumpSkips, skipAhead } from "@/lib/step-tracker";
import { released } from "@/lib/joining";
import { HoldPayment, Prescreen, ReleaseBox, RoomInventory } from "@/components/members/Joining";
import { ReferralFit } from "@/components/members/ReferralFit";

export function PlacementWork({ id }: { id: string }) {
  const { state, act } = useStore();
  const router = useRouter();
  const toast = useToast();
  const [tried, setTried] = useState(false);
  const skip = useSkipAsk();

  const p = state.placements.find((x) => x.id === id);
  const c = p && placementCtx(state, p);
  if (!p || !c) return <Empty title="We couldn't find that placement">It may have been removed. <Link className="underline" href="/members">Back to Members</Link></Empty>;
  const { person } = c;

  const N = PLACEMENT_STEPS.length;
  const closed = p.status !== "active";
  const stepIdx = Math.min(p.step, N - 1);
  const step = PLACEMENT_STEPS[stepIdx];
  const needs = step.needs(c);
  const missing = needs.filter((n) => !n.ok);
  const revisiting = p.completed.includes(stepIdx);
  const lab = placementLabel(p);
  const tasks = state.tasks.filter((t) => t.placementId === p.id || (t.personId === person.id && !t.dealId));
  const patch = (fn: (x: Placement) => Placement) => act((s, now) => updatePlacement(s, p.id, fn, now));

  async function finish() {
    setTried(true);
    if (revisiting) {
      act((s, now) => goToPlacementStep(s, p!.id, firstOpen(p!.completed, N), now));
      setTried(false);
      return;
    }
    // Unfinished items: "Skip it? Why?" The skip and the reason are saved on the placement.
    let reason: string | undefined;
    // The decision is never skipped: every written rule has to be met (screening.ts).
    if (step.key === "screening") {
      const why = approveProblem(screeningOf(state, p!, new Date().toISOString()));
      if (why) return toast.show(why);
      if (!c!.bed) return toast.show("Choose the bed to hold.");
    } else if (missing.length) {
      const r = await skip.ask({ steps: [{ title: step.title, missing: missing.map((n) => n.label) }] });
      if (!r) return;
      reason = r;
    }
    let miss: string[] = [];
    act((s, now) => {
      const r = completePlacementStep(s, p!.id, now, reason);
      miss = r.missing;
      return r.state;
    });
    if (miss.length) return toast.show(`Still needed: ${miss.join(", ")}.`);
    setTried(false);
    if (reason) return toast.show(`${step.title} skipped. It's on Today until it's done.`);
    toast.show(stepIdx === N - 1 ? `${person.name} moved in. Their window is lit on Members › Beds.` : `${step.title} done. Next: ${PLACEMENT_STEPS[stepIdx + 1].title}.`);
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1 basis-[360px]">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[26px]">{person.name}</h2>
            <span className={`chip ${lab.tone}`}>{lab.text}</span>
            {!closed ? <span className="chip g">Step {stepIdx + 1} of {N}</span> : null}
          </div>
          <div className="muted mt-1 text-sm">
            <PersonLink p={person} /> · {SOURCE_APPLICANT[p.source]}{c.caseworker ? <> · caseworker <PersonLink p={c.caseworker} />{c.caseworker.company ? ` (${c.caseworker.company})` : ""}</> : null}
            {c.bed ? <> · {bedName(c.house, c.bed)}</> : null}
          </div>
          {c.caseworker && released(p) ? (
            <div className="mt-2">
              <EmailButton small person={c.caseworker} label={`Email ${callName(c.caseworker)} an update`} {...caseworkerUpdate(state, p, person, c.caseworker)} about={{ placementId: p.id }} onSent={toast.show} />
            </div>
          ) : c.caseworker && !closed ? <div className="mt-3"><ReleaseBox c={c} /></div> : null}
        </div>
        <div className="flex flex-col items-end gap-2">
          <span className="faint flex items-center gap-2 text-[12.5px]" aria-live="polite"><span className="win lit" style={{ width: 9 }} aria-hidden="true" /> Saved {ago(p.savedAt)}</span>
          <div className="flex flex-wrap justify-end gap-2">
            <CallButton person={person} ctx={{ placementId: p.id, houseId: p.houseId }} label={`Call ${person.name.split(" ")[0]}`} onSaved={toast.show} />
            {c.caseworker ? <CallButton person={c.caseworker} ctx={{ placementId: p.id, houseId: p.houseId }} label="Call their caseworker" onSaved={toast.show} /> : null}
            {!closed ? <button className="btn sm ghost danger" onClick={() => { if (confirm(`Mark ${person.name} as withdrawn from the waitlist?`)) act((s, now) => withdrawPlacement(s, p.id, now)); }}>They withdrew</button> : null}
            <button className="btn sm" onClick={() => { toast.show("Saved. It's on Today under Pick up where you left off."); setTimeout(() => router.push("/today"), 700); }}>Save &amp; finish later</button>
          </div>
        </div>
      </section>

      {!closed ? <ReferralFit p={p} /> : null}

      <StepRail steps={PLACEMENT_STEPS} completed={p.completed} current={closed ? -1 : stepIdx} onPick={async (i) => {
        // Jumping ahead past unfinished steps asks why, and logs a skip for each.
        const decide = PLACEMENT_STEPS.findIndex((x) => x.key === "screening");
        if (i > decide && p.decision !== "approved") return toast.show("Nobody moves on to the agreement without an approval. Finish the Screening decision first.");
        const passed = jumpSkips(state, "placement", p.id, i);
        if (!passed.length) return act((s, now) => goToPlacementStep(s, p.id, i, now));
        const why = await skip.ask({ steps: passed });
        if (why) act((s, now) => skipAhead(s, "placement", p.id, i, why, now));
      }} disabled={closed} label="Placement steps" cols="lg:grid-cols-6" />

      {closed ? (
        <Closed c={c} />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <section className="card flex flex-col gap-5">
            <div>
              <div className="text-[12px] font-bold uppercase tracking-[.1em] text-[#7a888c]">Step {stepIdx + 1} · {step.owner}</div>
              <h2 className="mt-1 text-[24px]">{step.title}</h2>
              <p className="muted mt-1 max-w-[70ch] text-[15px]">{step.what}</p>
            </div>
            <StepForm c={c} patch={patch} />
            <BookChecks
              checks={bookChecks("placement", step.key, c)}
              values={p.checks}
              onChange={(k, v) => patch((x) => ({ ...x, checks: { ...x.checks, [k]: v } }))}
              skipped={[...(p.skips ?? [])].reverse().find((k) => k.step === stepIdx)}
            />
          </section>
          <aside className="flex flex-col gap-4">
            <NeedsPanel needs={needs} tried={tried} automatic={step.automatic} link={step.link ? { href: step.link.href(c), label: step.link.label } : undefined}>
              <button className="btn pri w-full" onClick={finish}>
                {revisiting ? "Save & back to the current step" : missing.length ? `Finish step (${missing.length} left)` : step.key === "screening" ? "Approve & hold the bed" : stepIdx === N - 1 ? "Finish: moved in" : "Finish step"}
                <Icon name="arrow" size={16} strokeWidth={2.2} />
              </button>
            </NeedsPanel>
            <TaskBox title="Tasks for this person" tasks={tasks} />
          </aside>
        </div>
      )}

      <DocsFor placementId={p.id} />
      {/* The record below shows the full history, so this is notes only. */}
      <NotesHistory savedText="Saved on their record." onSave={(text) => act((s, now) => addNote(s, text, { personId: person.id }, now))} />
      {toast.node}
      {skip.node}
    </div>
  );
}

function StepForm({ c, patch }: { c: PlacementCtx; patch: (fn: (x: Placement) => Placement) => void }) {
  const { state, act } = useStore();
  const toast = useToast();
  const { p, person } = c;
  const key = PLACEMENT_STEPS[Math.min(p.step, PLACEMENT_STEPS.length - 1)].key;
  const setField = (k: string, v: string) => patch((x) => ({ ...x, fields: { ...x.fields, [k]: v } }));
  const check = (k: string, label: string, hint?: string) => <CheckRow key={k} label={label} hint={hint} checked={!!p.checks[k]} onChange={(v) => patch((x) => ({ ...x, checks: { ...x.checks, [k]: v } }))} />;

  if (key === "inquiry") {
    const caseworkers = state.people.filter((x) => x.roles.includes("caseworker"));
    return (
      <div className="flex flex-col gap-4">
        <div className="chip g self-start">Changes here save to {person.name}&apos;s record</div>
        <div className="grid gap-4 md:grid-cols-3">
          <TextField label="Name" value={person.name} onChange={(v) => act((s) => updatePerson(s, person.id, { name: v }))} />
          <TextField label="Phone" type="tel" value={person.phone ?? ""} onChange={(v) => act((s) => updatePerson(s, person.id, { phone: v }))} />
          <TextField label="Email" type="email" value={person.email ?? ""} onChange={(v) => act((s) => updatePerson(s, person.id, { email: v }))} />
          <label className="field">
            Came from
            <select className="select" value={p.source} onChange={(e) => patch((x) => ({ ...x, source: e.target.value as ApplicantSource }))}>
              {Object.entries(SOURCE_APPLICANT).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
          {p.source === "referral" ? (
            <label className="field">
              Caseworker
              <select className="select" value={p.caseworkerId ?? ""} onChange={(e) => { const cw = state.people.find((x) => x.id === e.target.value); patch((x) => ({ ...x, caseworkerId: cw?.id, agencyId: cw?.agencyId })); }}>
                <option value="">Choose…</option>
                {caseworkers.map((cw) => <option key={cw.id} value={cw.id}>{cw.name}{cw.company ? ` · ${cw.company}` : ""}</option>)}
              </select>
            </label>
          ) : null}
          <TextField label="Wants to move by" type="date" value={p.fields.wantsBy ?? ""} onChange={(v) => patch((x) => ({ ...x, fields: { ...x.fields, wantsBy: v, moveIn: x.fields.moveIn || v } }))} />
        </div>
        <label className="check"><input type="checkbox" checked={person.textOk} onChange={(e) => act((s) => updatePerson(s, person.id, { textOk: e.target.checked }))} /><span>{person.name} said yes to texts</span></label>
        <TextField label="Accommodations (only what helps find the right bed)" value={p.fields.note ?? ""} onChange={(v) => setField("note", v)} placeholder="Needs a ground-floor room" />
        <Prescreen c={c} />
      </div>
    );
  }

  if (key === "application") {
    return (
      <div className="flex flex-col gap-4">
        <ul className="grid gap-2 md:grid-cols-2">
          {check("applied", "Application filled in", "Same questions for everyone: contact details, move-in date, income, and an emergency contact.")}
          {check("rulesRead", "Read the house rules", "The rules every member signs.")}
        </ul>
        <ApplicationAnswers p={p} />
        <TextField label="Move-in date" type="date" value={p.fields.moveIn ?? ""} onChange={(v) => setField("moveIn", v)} />
        <Link href="/launch/rules" className="text-[13.5px] font-bold text-[var(--acc-ink)]">See the house rules →</Link>
      </div>
    );
  }

  if (key === "documents") {
    return (
      <div className="flex flex-col gap-4">
        <ul className="grid gap-2 md:grid-cols-3">
          {check("id", "Photo ID")}
          {check("income", "Proof of income", "Pay stubs, a benefits letter (VA, SSI, SSDI), a voucher or a program letter all count the same.")}
          {check("consent", "Background check consent signed")}
        </ul>
        <TextField label="Monthly income" type="number" value={p.fields.income ?? (incomeOf(p) ? String(incomeOf(p)) : "")} onChange={(v) => setField("income", v.replace(/[^\d.]/g, ""))} placeholder="1800" hint="The total a month from every lawful source. Your income rule reads this against the bed price." />
        {!p.checks.income && person.email ? (
          <div className="self-start">
            <EmailButton person={person} label={`Email ${callName(person)} a reminder`} {...incomeReminder(state, person)} about={{ placementId: p.id }} onSent={toast.show} />
          </div>
        ) : !p.checks.income && person.textOk ? (
          <button className="btn self-start" onClick={() => { navigator.clipboard?.writeText(incomeReminder(state, person).text); toast.show("Reminder copied. Send it from your phone."); }}>
            Copy a reminder text for {person.name}
          </button>
        ) : null}
        <ProofList
          title="Upload the papers"
          rows={[["id", "Photo ID"], ["income", "Proof of income"], ["consent", "Signed consent"]]}
          target={(k) => ({ placementId: p.id, personId: p.personId, check: k })}
          access="office"
          kind="Record"
          onSaved={(label) => toast.show(`${label} saved and ticked.`)}
          note={<>A photo or a PDF. Only owners and VAs can open these, and they stay with {person.name}&apos;s record. Uploading one ticks it above.</>}
        />
        {toast.node}
      </div>
    );
  }

  if (key === "screening") return <Screening c={c} patch={patch} />;

  if (key === "agreement") {
    const plan = (p.fields.plan as RentPlan) || "";
    const price = c.bed?.price ?? 0;
    return (
      <div className="flex flex-col gap-4">
        <div className="field">
          Rent plan
          <div className="flex flex-wrap gap-2" role="group" aria-label="Rent plan">
            {(Object.keys(RENT_PLAN_LABEL) as RentPlan[]).map((k) => (
              <button key={k} className={`btn sm ${plan === k ? "pri" : ""}`} aria-pressed={plan === k} onClick={() => setField("plan", k)}>
                {RENT_PLAN_LABEL[k]} · {money(planAmount(price, k))}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 text-[14px] md:grid-cols-3">
          <div className="rounded-[14px] bg-[#f4f8f6] p-3"><b className="block">Bed</b>{bedName(c.house, c.bed) || "Choose a bed in screening"}</div>
          <div className="rounded-[14px] bg-[#f4f8f6] p-3"><b className="block">First payment</b>{firstPaymentText(price, plan || "monthly", p.fields.moveIn, c.house)}</div>
          <div className="rounded-[14px] bg-[#f4f8f6] p-3"><b className="block">Deposit</b>{money(state.settings.deposit)}, held in the separate deposit account</div>
        </div>
        {/* The hold payment's check is the book's "Hold payment received and logged" below, ticked by the form or the pay link. */}
        <ul className="grid gap-2 md:grid-cols-2">
          {check("agreement", "Membership agreement and house rules signed")}
          {check("deposit", "Deposit paid", "Ticks by itself when they pay the link below.")}
        </ul>
        <HoldPayment c={c} />
        <PayLinks c={c} onSaid={toast.show} />
        {toast.node}
        <p className="faint text-[12.5px]">At move-in, CoBunk starts their rent schedule in Money, holds the deposit apart and files the signed agreement in Documents. Once you connect Stripe, they can pay rent online from the member app. Send the membership agreement for e-signing from Documents: they can sign it in the member app.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <TextField label="Move-in date" type="date" value={p.fields.moveIn ?? ""} onChange={(v) => setField("moveIn", v)} />
        <TextField label="Time" type="time" value={p.fields.moveInTime ?? ""} onChange={(v) => setField("moveInTime", v)} />
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {check("keys", "Keys handed over")}
        {check("walkthrough", "Room walk-through with photos", "Walk the room together and note anything already worn or broken.")}
      </ul>
      <RoomInventory c={c} />
    </div>
  );
}

const RESULT: { v: ScreenResult; label: string; cls: string }[] = [
  { v: "pass", label: "Met", cls: "pri" },
  { v: "waiting", label: "Waiting", cls: "" },
  { v: "fail", label: "Not met", cls: "danger" },
];
const VERDICT: Record<ScreenResult, { text: string; chip: string; dot: string }> = {
  pass: { text: "Met", chip: "g", dot: "bg-[var(--acc)]" },
  waiting: { text: "Waiting", chip: "y", dot: "bg-[#e9b949]" },
  fail: { text: "Not met", chip: "r", dot: "bg-[#f04438]" },
};

function Screening({ c, patch }: { c: PlacementCtx; patch: (fn: (x: Placement) => Placement) => void }) {
  const { state, act } = useStore();
  const { p, person } = c;
  const [rule, setRule] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const now = new Date().toISOString();
  const sc = screeningOf(state, p, now);
  const failed = sc.rows.filter((x) => x.v.result === "fail");
  const choices = bedChoices(state, person.id);
  const setResult = (id: string, v: ScreenResult | null, reason = "") => patch((y) => {
    const screen = { ...y.screen };
    const screenWhy = { ...(y.screenWhy ?? {}) };
    if (v) { screen[id] = v; if (reason.trim()) screenWhy[id] = reason.trim().slice(0, 300); else delete screenWhy[id]; }
    else { delete screen[id]; delete screenWhy[id]; }
    return { ...y, screen, screenWhy };
  });
  const declineWhy = rule ? declineProblem(state, p.id, rule, now) : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[16px]">Screening rules (the same for everyone)</h3>
          <span className="flex flex-wrap items-center gap-2 text-[12.5px] font-bold">
            <span className="chip g">{sc.passed} met</span>
            {sc.waiting ? <span className="chip y">{sc.waiting} waiting</span> : null}
            {sc.failed ? <span className="chip r">{sc.failed} not met</span> : null}
            <Link className="text-[var(--acc-ink)]" href="/settings/member-rules">Edit rules →</Link>
          </span>
        </div>
        <ul className="flex flex-col">
          {sc.rows.map(({ rule: r, v }) => (
            <li key={r.id} className="flex flex-col gap-2 border-t border-[#eef2f0] py-3 first:border-t-0">
              <div className="flex flex-wrap items-start gap-3">
                <span className={`mt-[6px] h-[10px] w-[10px] flex-none rounded-full ${VERDICT[v.result].dot}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-[14px]">{r.text}</b>
                    <span className={`chip ${VERDICT[v.result].chip}`}>{VERDICT[v.result].text}</span>
                  </div>
                  <p className="muted mt-[2px] text-[13px]">{v.why}</p>
                  <p className="faint text-[11.5px]">
                    {v.by === "you" ? "Set by you" : r.kind === "review" ? "Your call" : `Read by CoBunk · ${RULE_KINDS.find((k) => k.kind === r.kind)?.label}`}
                    {v.auto ? ` · CoBunk reads ${VERDICT[v.auto.result].text.toLowerCase()}: ${v.auto.why}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  {v.by === "you" ? <button className="btn sm ghost" onClick={() => setResult(r.id, null)}>{r.kind === "review" ? "Clear" : "Use CoBunk's reading"}</button> : null}
                  <button className="btn sm" onClick={() => { setEditing(editing === r.id ? null : r.id); setWhy(p.screenWhy?.[r.id] ?? ""); }} aria-expanded={editing === r.id}>{v.by === "you" ? "Change" : "Set it yourself"}</button>
                </div>
              </div>
              {editing === r.id ? (
                <div className="ml-[22px] flex flex-col gap-2 rounded-[12px] bg-[#f4f8f6] p-3">
                  <TextField label="The reason (saved on the record)" value={why} onChange={setWhy} placeholder={r.kind === "review" ? "Explained the 2019 eviction; landlord reference checks out" : "What you checked"} />
                  <div className="flex flex-wrap gap-1" role="group" aria-label={r.text}>
                    {RESULT.map((x) => (
                      <button key={x.v} className={`btn sm ${x.cls}`} disabled={x.v !== "waiting" && !why.trim()} title={x.v !== "waiting" && !why.trim() ? "Write the reason first" : undefined}
                        onClick={() => { setResult(r.id, x.v, why); setEditing(null); }}>{x.label}</button>
                    ))}
                    <button className="btn sm ghost" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        {!sc.rows.length ? <p className="muted text-sm">No screening rules yet. <Link className="underline" href="/settings/member-rules">Write them first</Link>.</p> : null}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-[16px]">Bed</h3>
        {c.bed ? <div className="chip g self-start">Holding {bedName(c.house, c.bed)}</div> : null}
        <ul className="grid gap-2 md:grid-cols-2">
          {choices.slice(0, 6).map(({ house, bed, room, when }) => {
            const on = c.bed?.id === bed.id;
            return (
              <li key={bed.id}>
                <button className={`flex w-full items-center gap-3 rounded-[14px] border p-3 text-left ${on ? "border-[var(--acc)] bg-[#f1faf5]" : "border-[var(--line)] bg-white hover:border-[var(--acc)]"}`} aria-pressed={on} onClick={() => act((s, now) => holdBed(s, p.id, house.id, bed.id, now))}>
                  <span className={`win ${bed.status === "open" ? "open" : bed.status === "setup" ? "setup" : "turn"}`} style={{ width: 16 }} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <b className="block text-[14px]">{house.address} · {room}, bed {bed.label}</b>
                    <span className="faint text-[12.5px]">{money(bed.price)} a month · {when}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {!choices.length ? <p className="muted text-sm">No open beds right now. They stay on the waitlist until one opens.</p> : null}
      </div>

      <div className="flex flex-col gap-2 rounded-[16px] border border-[#f3c2bb] bg-[#fff8f6] p-4">
        <b className="text-[14px]">Not approving?</b>
        {failed.length ? (
          <>
            <p className="muted text-[13.5px]">Choose the rule they don&apos;t meet. CoBunk saves it, with every rule&apos;s result, on the record and makes a task to send the notice with the reason.</p>
            <div className="flex flex-wrap items-center gap-2">
              <select className="select !w-auto" value={rule} onChange={(e) => setRule(e.target.value)} aria-label="Rule the decision is based on">
                <option value="">Choose the rule…</option>
                {failed.map(({ rule: r }) => <option key={r.id} value={r.id}>{r.text}</option>)}
              </select>
              <button className="btn sm danger" disabled={!rule || !!declineWhy} title={declineWhy ?? undefined} onClick={() => { if (confirm(`Decline ${person.name}, based on "${failed.find((x) => x.rule.id === rule)?.rule.text}"?`)) act((s, now) => declinePlacement(s, p.id, rule, now)); }}>Decline (reason required)</button>
            </div>
          </>
        ) : (
          <p className="muted text-[13.5px]">A &ldquo;no&rdquo; has to name a written rule they don&apos;t meet. None is marked not met. If one isn&apos;t, choose &ldquo;Set it yourself&rdquo; on that rule and give the reason.</p>
        )}
      </div>
      <p className="faint text-[12.5px]">CoBunk doesn&apos;t ask for diagnoses, medical records, religion or ethnicity, and won&apos;t let a rule depend on where income comes from.</p>
    </div>
  );
}

function Closed({ c }: { c: PlacementCtx }) {
  const { p, person } = c;
  if (p.status === "moved_in") {
    return (
      <section className="card dusk flex flex-col items-start gap-4 !border-0 !p-8">
        <span className="chip y">Moved in {ago(p.movedInAt)}</span>
        <h2 className="text-[30px] text-white">{person.name} is home.</h2>
        <span className="win lit" style={{ width: 40 }} aria-hidden="true" />
        <p className="max-w-[60ch] text-[15px] text-[#bcd2cf]">{bedName(c.house, c.bed) || "Their bed"} is lit on Members › Beds. {c.caseworker ? `${c.caseworker.name} has been told.` : ""}</p>
        <div className="flex flex-wrap gap-2">
          <Link className="btn gold" href="/members/beds">Open Beds</Link>
          <Link className="btn" href={`/people/${person.id}`}>Their record</Link>
        </div>
      </section>
    );
  }
  return (
    <section className="card flex flex-col gap-3">
      <h3>{p.status === "declined" ? "Not approved" : "Withdrew from the waitlist"}</h3>
      {p.declineRule ? <p className="text-[14px]">Based on the written rule: <b>&ldquo;{p.declineRule}&rdquo;</b>. Send the notice with this reason.</p> : <p className="muted text-[14px]">Their record stays in Contacts. Add them again any time.</p>}
      <Link className="btn self-start" href="/members">Back to Members</Link>
    </section>
  );
}
