"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { addNote } from "@/lib/ops";
import { completeLaunchStep, goToLaunchStep, updateLaunch } from "@/lib/ops-launch";
import { LAUNCH_STEPS, bedsIn, launchCtx, shotsDone, type LaunchCtx } from "@/lib/launch-steps";
import { firstOpen } from "@/lib/flow";
import { checkAd, SHOTS } from "@/lib/listing";
import type { Launch } from "@/lib/types";
import { CheckRow, NeedsPanel, NotesHistory, StepRail, TaskBox } from "@/components/Guided";
import { Icon } from "@/components/Icon";
import { ProofList } from "@/components/Files";
import { ago, Empty, fmtDate, PersonLink, TextField, useToast, Windows } from "@/components/ui";
import { CallButton } from "@/components/calls/ScriptPanel";
import { BookChecks } from "@/components/steps/BookChecks";
import { OpeningTimeline } from "@/components/OpeningTimeline";
import { TourVideoCard } from "@/components/plan/TourVideo";
import { useSkipAsk } from "@/components/steps/SkipDialog";
import { bookChecks } from "@/lib/book-checks";
import { jumpSkips, skipAhead } from "@/lib/step-tracker";

export default function LaunchWorkspace() {
  const { id } = useParams<{ id: string }>();
  const { state, act } = useStore();
  const router = useRouter();
  const toast = useToast();
  const [tried, setTried] = useState(false);
  const skip = useSkipAsk();

  const l = state.launches.find((x) => x.id === id);
  const c = l && launchCtx(state, l);
  if (!l || !c) return <Empty title="We couldn't find that launch">It may have been removed. <Link className="underline" href="/launch">Back to House launches</Link></Empty>;
  const { h } = c;

  const N = LAUNCH_STEPS.length;
  const opened = l.status === "open" && l.step >= N;
  const stepIdx = Math.min(l.step, N - 1);
  const step = LAUNCH_STEPS[stepIdx];
  const needs = step.needs(c);
  const missing = needs.filter((n) => !n.ok);
  const revisiting = l.completed.includes(stepIdx);
  const tasks = state.tasks.filter((t) => t.launchId === l.id || (t.houseId === h.id && !t.dealId && !t.placementId));
  const log = state.activities.filter((a) => a.launchId === l.id || a.houseId === h.id);
  const manager = state.people.find((p) => p.id === h.managerId);

  const patch = (fn: (x: Launch) => Launch) => act((s, now) => updateLaunch(s, l.id, fn, now));

  async function finish() {
    setTried(true);
    if (revisiting) {
      const all = l!.completed.length >= N;
      act((s, now) => (all ? updateLaunch(s, l!.id, (x) => ({ ...x, step: N }), now) : goToLaunchStep(s, l!.id, firstOpen(l!.completed, N), now)));
      setTried(false);
      return;
    }
    // Unfinished items: "Skip it? Why?" The skip and the reason are saved on the launch.
    let reason: string | undefined;
    if (missing.length) {
      const r = await skip.ask({ steps: [{ title: step.title, missing: missing.map((n) => n.label) }] });
      if (!r) return;
      reason = r;
    }
    let miss: string[] = [];
    act((s, now) => {
      const r = completeLaunchStep(s, l!.id, now, reason);
      miss = r.missing;
      return r.state;
    });
    if (miss.length) return toast.show(`Still needed: ${miss.join(", ")}.`);
    setTried(false);
    if (reason) return toast.show(`${step.title} skipped. It's on Today until it's done.`);
    toast.show(stepIdx === N - 1 ? "Beds are open. They're on the Room board and in the caseworker portal." : `${step.title} done. Next: ${LAUNCH_STEPS[stepIdx + 1].title}.`);
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[26px]">{h.address} launch</h2>
            {opened ? <span className="chip dark">Open</span> : <span className="chip g">Step {stepIdx + 1} of {N}</span>}
            {l.fields.openDate ? <span className="chip y">Opens {fmtDate(l.fields.openDate)}</span> : null}
          </div>
          <div className="muted mt-1 text-sm">
            {l.completed.length} of {N} steps done · House manager <PersonLink p={manager} /> · <Link className="underline" href={`/houses/${h.id}`}>House record</Link>
            {c.deal ? <> · <Link className="underline" href={`/deals/${c.deal.id}`}>Deal</Link></> : null}
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <span className="faint flex items-center gap-2 text-[12.5px]" aria-live="polite">
            <span className="win lit" style={{ width: 9 }} aria-hidden="true" /> Saved {ago(l.savedAt)}
          </span>
          <div className="flex flex-wrap justify-end gap-2">
            <CallButton person={state.people.find((x) => x.id === h.ownerId)} ctx={{ launchId: l.id, houseId: h.id }} label="Call the landlord" onSaved={toast.show} />
            <button className="btn sm" onClick={() => { toast.show("Saved. It's on Today under Pick up where you left off."); setTimeout(() => router.push("/today"), 700); }}>
              Save &amp; finish later
            </button>
          </div>
        </div>
      </section>

      <div className="flex h-2 gap-1" aria-hidden="true">
        {LAUNCH_STEPS.map((s, i) => <span key={s.key} className="flex-1 rounded-full" style={{ background: l.completed.includes(i) ? "var(--gold)" : i === stepIdx && !opened ? "#4fd1a1" : "var(--line)" }} />)}
      </div>

      <StepRail steps={LAUNCH_STEPS} completed={l.completed} current={opened ? -1 : stepIdx} onPick={async (i) => {
        // Jumping ahead past unfinished steps asks why, and logs a skip for each.
        const passed = jumpSkips(state, "launch", l.id, i);
        if (!passed.length) return act((s, now) => goToLaunchStep(s, l.id, i, now));
        const why = await skip.ask({ steps: passed });
        if (why) act((s, now) => skipAhead(s, "launch", l.id, i, why, now));
      }} label="Launch steps" cols="2xl:grid-cols-8" />

      <OpeningTimeline house={h} />

      <TourVideoCard h={h} />

      {opened ? (
        <Opened c={c} />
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
              checks={bookChecks("launch", step.key, c)}
              values={l.checks}
              onChange={(k, v) => patch((x) => ({ ...x, checks: { ...x.checks, [k]: v } }))}
              skipped={[...(l.skips ?? [])].reverse().find((k) => k.step === stepIdx)}
            />
          </section>

          <aside className="flex flex-col gap-4">
            <NeedsPanel needs={needs} tried={tried} automatic={step.automatic} link={step.link ? { href: step.link.href(c), label: step.link.label } : undefined}>
              <button className="btn pri w-full" onClick={finish}>
                {revisiting ? "Save & back to the current step" : missing.length ? `Finish step (${missing.length} left)` : stepIdx === N - 1 ? "Finish: open the beds" : "Finish step"}
                <Icon name="arrow" size={16} strokeWidth={2.2} />
              </button>
            </NeedsPanel>
            <TaskBox title="Tasks for this launch" tasks={tasks} />
          </aside>
        </div>
      )}

      <NotesHistory log={log} savedText="Saved on the launch and the house." onSave={(text) => act((s, now) => addNote(s, text, { houseId: h.id }, now))} />
      {toast.node}
      {skip.node}
    </div>
  );
}

function StepForm({ c, patch }: { c: LaunchCtx; patch: (fn: (x: Launch) => Launch) => void }) {
  const { l, h, deal, s } = c;
  const key = LAUNCH_STEPS[Math.min(l.step, LAUNCH_STEPS.length - 1)].key;
  const setField = (k: string, v: string) => patch((x) => ({ ...x, fields: { ...x.fields, [k]: v } }));
  const setCheck = (k: string, v: boolean) => patch((x) => ({ ...x, checks: { ...x.checks, [k]: v } }));
  const check = (k: string, label: string, hint?: string) => <CheckRow key={k} label={label} hint={hint} checked={!!l.checks[k]} onChange={(v) => setCheck(k, v)} />;
  const beds = bedsIn(h);

  if (key === "lease") {
    return (
      <div className="flex flex-col gap-3">
        <div className="chip g self-start">Carried over from the deal</div>
        {deal ? (
          <ul className="grid gap-2 text-[14px] md:grid-cols-2">
            <li className="rounded-[14px] bg-[#f4f8f6] p-3"><b>{deal.mode === "buy" ? "Purchase agreement" : "Company lease"}</b><span className="faint block">{deal.mode === "buy" ? `Closing ${deal.fields.closingDate || "date not set"}` : `${deal.offer.termMonths} months from ${deal.fields.leaseStart || deal.offer.startDate || "the start date"}`}</span></li>
            {deal.mode === "lease" ? <li className="rounded-[14px] bg-[#f4f8f6] p-3"><b>Room-rental permission</b><span className="faint block">{deal.fields.permissionSigned === "Yes" ? "Signed" : "Not signed"}</span></li> : null}
          </ul>
        ) : <p className="muted text-sm">This house has no deal on file. Add the signed lease to the house record.</p>}
      </div>
    );
  }

  if (key === "rules") {
    return (
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 md:grid-cols-2">
          <TextField label="Most unrelated adults the city allows here" value={l.fields.peopleLimit ?? ""} onChange={(v) => setField("peopleLimit", v)} placeholder="6 unrelated adults" hint={`You plan ${beds.length} beds.`} />
          <TextField label="Insurance policy number" value={l.fields.policy ?? ""} onChange={(v) => setField("policy", v)} placeholder="Policy #" hint="Room-rental coverage, with the landlord named if the lease asks for it." />
        </div>
        <ul className="grid gap-2">{check("rulesChecked", "I checked the city's rules for this address", "Occupancy limits, rooming-house license, rental registration or inspection.")}</ul>
      </div>
    );
  }

  if (key === "utilities") {
    return (
      <div className="flex flex-col gap-4">
        <ul className="grid gap-2 md:grid-cols-2">
          {check("power", "Power in the company name")}
          {check("water", "Water and sewer")}
          {check("gas", "Gas", "Skip if the house is all-electric: tick it anyway.")}
          {check("internet", "Internet installed")}
        </ul>
        <TextField label="Wi-Fi name for members" value={l.fields.wifi ?? ""} onChange={(v) => setField("wifi", v)} placeholder="PineSt-Members" hint="Goes on the rules poster. Keep the password in the house record, not on the poster." />
      </div>
    );
  }

  if (key === "furnish") {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3 rounded-[14px] bg-[#14252e] p-4">
          <Windows beds={beds} size={22} />
          <span className="text-[13px] font-bold text-[#d7e4e3]">{h.rooms.length} rooms · {beds.length} beds · not open yet</span>
        </div>
        <p className="muted text-[14px]">Standard room kit: bed and mattress protector, dresser, lamp, hangers, and a keyed lock on the door.</p>
        <ul className="grid gap-2 md:grid-cols-2">
          {check("bedsSetUp", "Every bed set up with the room kit")}
          {check("locks", "Locks on every bedroom door")}
        </ul>
      </div>
    );
  }

  if (key === "safety") {
    return (
      <div className="flex flex-col gap-4">
        <ul className="grid gap-2 md:grid-cols-2">
          {check("smoke", "Smoke alarms in every bedroom and hall", "Test each one.")}
          {check("co", "Carbon monoxide alarm", "Near the bedrooms, on every floor with gas.")}
          {check("extinguisher", "Fire extinguisher mounted in the kitchen")}
          {check("exits", "Exits clear and bedroom windows open")}
        </ul>
        <ProofList
          title="A photo of each"
          rows={[["smoke", "Smoke alarms"], ["co", "CO alarm"], ["extinguisher", "Extinguisher"], ["exits", "Exits and windows"]]}
          target={(k) => ({ launchId: l.id, houseId: h.id, check: k })}
          photosOnly
          note="Photos are proof for inspections and insurance. The check is logged in Upkeep › Safety."
        />
      </div>
    );
  }

  if (key === "poster") {
    const rules = s.settings.houseRules.filter((r) => r.on);
    return (
      <div className="flex flex-col gap-4">
        <ol className="grid gap-x-6 gap-y-1 text-[14px] md:grid-cols-2">
          {rules.map((r, i) => <li key={r.id}><b>{i + 1}. {r.t}</b> <span className="muted">{r.d}</span></li>)}
        </ol>
        <Link className="btn self-start" href={`/launch/rules?house=${h.id}`}>Edit rules &amp; print the poster</Link>
        <ul className="grid gap-2">{check("poster", "Poster printed and up in the kitchen and hall")}</ul>
      </div>
    );
  }

  if (key === "listing") {
    const done = shotsDone(l);
    const flags = checkAd(l.fields.ad ?? "");
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div className="bar flex-1"><span style={{ width: `${(done / SHOTS.length) * 100}%` }} /></div>
          <b className="text-sm">{done} of {SHOTS.length} photos</b>
        </div>
        <div className={`rounded-[14px] p-4 text-[14px] ${flags.length ? "bg-[var(--gold-l)]" : "bg-[var(--mint)]"}`}>
          {flags.length ? <><b>The ad wording check found {flags.length} {flags.length === 1 ? "phrase" : "phrases"} to fix:</b> {flags.map((f) => `"${f.text}"`).join(", ")}.</> : <b>The ad passes the wording check.</b>}
        </div>
        <Link className="btn pri self-start" href={`/launch/listing?launch=${l.id}`}>Open the shot list &amp; ad</Link>
      </div>
    );
  }

  // open
  const matched = beds.filter((b) => b.matchedId);
  return (
    <div className="flex flex-col gap-4">
      <TextField label="Open date" type="date" value={l.fields.openDate ?? ""} onChange={(v) => setField("openDate", v)} hint="It shows on the calendar and in the caseworker portal." />
      <div className="flex flex-col gap-2">
        <h3 className="text-[16px]">Already matched</h3>
        {matched.length ? (
          <ul className="flex flex-col gap-2">
            {matched.map((b) => {
              const p = s.people.find((x) => x.id === b.matchedId);
              const pl = s.placements.find((x) => x.personId === b.matchedId && x.status === "active");
              return (
                <li key={b.id} className="flex items-center gap-3 rounded-[12px] border border-[var(--line)] p-3 text-[14px]">
                  <span className="win open" style={{ width: 14 }} aria-hidden="true" />
                  <span className="flex-1">Bed {b.label}: <PersonLink p={p} /></span>
                  {pl ? <Link className="text-[13px] font-bold text-[var(--acc-ink)]" href={`/placements/${pl.id}`}>Placement →</Link> : null}
                </li>
              );
            })}
          </ul>
        ) : <p className="muted text-sm">No one is matched yet. You can match people from the waitlist once the beds are open.</p>}
      </div>
    </div>
  );
}

function Opened({ c }: { c: LaunchCtx }) {
  const beds = bedsIn(c.h);
  return (
    <section className="card dusk flex flex-col items-start gap-4 !border-0 !p-8">
      <span className="chip y">Opened {ago(c.l.openedAt)}</span>
      <h2 className="text-[30px] text-white">{c.h.address} is open.</h2>
      <div className="flex flex-wrap gap-2" aria-label={`${beds.length} beds`}>
        {beds.map((b, i) => <span key={b.id} className={`win ${b.status === "filled" ? "lit" : "open"}`} style={{ width: 30, animationDelay: `${i * 0.12}s` }} title={`Bed ${b.label}`} />)}
      </div>
      <p className="max-w-[60ch] text-[15px] text-[#bcd2cf]">Every bed is on the Room board. Match people from the waitlist and each one moves in through their placement steps.</p>
      <div className="flex flex-wrap gap-2">
        <Link className="btn gold" href="/rooms">Open the Room board</Link>
        <Link className="btn" href="/placements">Waitlist &amp; applicants</Link>
      </div>
    </section>
  );
}
