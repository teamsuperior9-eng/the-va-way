"use client";

// One record per member, from the first inquiry to moving out: where they are on the way, the work of their
// stage, and everything that has happened, in one timeline. Contacts keeps the plain contact card.

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { rowFor } from "@/lib/lifecycle";
import { STAGE, placementStage } from "@/lib/stages";
import { historyOf } from "@/lib/member-history";
import { isLate, nextDue } from "@/lib/money";
import { bedName, RENT_PLAN_LABEL } from "@/lib/placement-steps";
import { addNote, dayString, toggleTask } from "@/lib/ops";
import { PlacementWork } from "@/components/members/PlacementWork";
import { StageJourney } from "@/components/flow/StageJourney";
import { Timeline } from "@/components/flow/Timeline";
import { MemberAccess, useResidents } from "@/components/MemberAccess";
import { EndMembership } from "@/components/EndMembership";
import { PersonDocs } from "@/components/documents/PersonDocs";
import { PersonJourney } from "@/components/automations/PersonJourney";
import { FirstMonth, MoveOutInspection } from "@/components/members/Joining";
import { dueLabel, Empty, fmtDate, money, useToast } from "@/components/ui";

export default function MemberRecord() {
  const { id } = useParams<{ id: string }>();
  const { state } = useStore();
  const now = useMemo(() => new Date().toISOString(), []);
  const person = state.people.find((x) => x.id === id);
  const row = person ? rowFor(state, person, now) : null;
  const history = useMemo(() => (person ? historyOf(state, person.id) : []), [state, person]);
  if (!person) return <Empty title="We couldn't find that person"><Link className="underline" href="/members">Back to Members</Link></Empty>;
  if (!row) {
    return (
      <Empty title={`${person.name} isn't a member or applicant`}>
        <Link className="underline" href={`/people/${person.id}`}>Open their contact card</Link>, or add them from <Link className="underline" href="/members">Members</Link>.
      </Empty>
    );
  }

  const p = row.placementId ? state.placements.find((x) => x.id === row.placementId) : undefined;
  const joining = STAGE[row.stage].part === "joining" || row.stage === "declined" || row.stage === "withdrew";
  // Where a closed placement stopped on the rail.
  const reached = p && (row.stage === "declined" || row.stage === "withdrew") ? placementStage({ ...p, status: "active", decision: undefined }) : undefined;

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2" aria-label="Their stage">
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <Link className="faint no-underline hover:underline" href="/members">Members</Link>
          <span className="faint">/</span>
          <b>{STAGE[row.stage].label}</b>
          <span className={`text-[12.5px] font-semibold ${row.stuck ? "text-[#b42318]" : "text-[#7a888c]"}`}>· {row.days === 0 ? "since today" : `${row.days} ${row.days === 1 ? "day" : "days"} at this stage`}{row.stuck ? ", stuck" : ""}</span>
          <Link className="faint ml-auto underline" href={`/people/${person.id}`}>Contact card</Link>
        </div>
        <StageJourney stage={row.stage} reached={reached} days={row.days} />
      </section>

      {joining && p ? <PlacementWork id={p.id} /> : <Living personId={person.id} stage={row.stage} since={row.since} firstMonth={!!row.firstMonth} />}

      <section className="card flex flex-col gap-3">
        <div>
          <h3>Everything about {person.name.split(" ")[0]}</h3>
          <p className="muted text-[13.5px]">Steps, decisions, documents, payments, messages, repairs and automations, newest first.</p>
        </div>
        <Timeline items={history} />
      </section>
    </div>
  );
}

/** Living here, leaving or moved out: their home, rent, notice, member app and documents. */
function Living({ personId, stage, since, firstMonth }: { personId: string; stage: keyof typeof STAGE; since: string; firstMonth: boolean }) {
  const { state, act } = useStore();
  const toast = useToast();
  const links = useResidents();
  const [note, setNote] = useState("");
  const person = state.people.find((x) => x.id === personId)!;
  const today = new Date().toISOString().slice(0, 10);
  const stay = state.houses.flatMap((h) => h.rooms.flatMap((r) => r.beds.filter((b) => b.memberId === personId).map((b) => ({ h, b }))))[0];
  const account = state.accounts.filter((a) => a.personId === personId).sort((a, b) => b.startOn.localeCompare(a.startOn))[0];
  const late = account ? isLate(state, account.id, today) : false;
  const deposit = state.deposits.filter((d) => d.personId === personId).at(-1);
  const tasks = state.tasks.filter((t) => t.personId === personId && !t.done);
  const def = STAGE[stage];

  return (
    <>
      <section className="card flex flex-wrap items-start gap-4">
        <span className="flex h-14 w-14 flex-none items-center justify-center rounded-[18px] bg-[#0e2a30]" aria-hidden="true"><span className={`win ${stage === "moved_out" ? "" : "lit"}`} style={{ width: 22 }} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[26px]">{person.name}</h2>
            <span className={`chip ${def.tone}`}>{def.status}</span>
            {firstMonth && stage === "living" ? <span className="chip g">First 30 days</span> : null}
            {late ? <span className="chip r">Rent late</span> : null}
          </div>
          <p className="muted mt-1 text-[14px]">
            {stay ? bedName(stay.h, stay.b) : "No bed now"} · {stage === "moved_out" ? "Moved out" : `Member since ${fmtDate(since.length > 10 ? dayString(new Date(since)) : since)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className="btn pri" href={`/inbox?p=${person.id}`}>Message</Link>
          {person.phone ? <a className="btn" href={`tel:${person.phone.replace(/[^\d+]/g, "")}`}>Call</a> : null}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-5">
          <section className="card grid gap-4 sm:grid-cols-3">
            <Fact label="Rent plan" value={account ? `${RENT_PLAN_LABEL[account.plan]} · ${money(account.amount)}` : "None yet"} />
            <Fact label="Next due" value={account && !account.endOn ? nextDue(account, today)[0] ? fmtDate(nextDue(account, today)[0]) : "—" : account?.endOn ? `Ended ${fmtDate(account.endOn)}` : "—"} warn={late} />
            <Fact label="Deposit" value={deposit ? `${money(deposit.amount)} · ${deposit.status === "held" ? "held" : deposit.status === "returned" ? "returned" : "closed"}` : "None"} />
            <div className="flex flex-wrap gap-2 sm:col-span-3">
              <Link className="btn sm" href="/money">Rent &amp; bills</Link>
              {stay ? <Link className="btn sm" href={`/houses/${stay.h.id}`}>{stay.h.address}</Link> : null}
              <Link className="btn sm" href="/upkeep">Repairs</Link>
            </div>
          </section>
          {stage !== "moved_out" ? <EndMembership p={person} /> : null}
          {firstMonth && stage === "living" ? <FirstMonth personId={personId} /> : null}
          {stage === "leaving" || stage === "moved_out" ? <MoveOutInspection personId={personId} /> : null}
        </div>
        <div className="flex flex-col gap-5">
          {stage !== "moved_out" ? (
            <section className="card flex flex-col gap-3">
              <h3>Member app</h3>
              <p className="muted text-[13.5px]">Their rent, house rules and repair requests on their own phone. They see only their own room.</p>
              <MemberAccess person={person} links={links} onDone={toast.show} />
            </section>
          ) : null}
          <section className="card flex flex-col gap-3">
            <h3>To do for {person.name.split(" ")[0]}</h3>
            {tasks.length ? (
              <ul className="flex flex-col gap-2">
                {tasks.map((t) => <li key={t.id}><label className="check"><input type="checkbox" checked={t.done} onChange={() => act((s) => toggleTask(s, t.id))} /><span>{t.title}<span className="faint block text-[12px]">{t.owner} · {dueLabel(t.due).text}</span></span></label></li>)}
              </ul>
            ) : <p className="faint text-sm">Nothing open.</p>}
            <div className="flex gap-2">
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note" aria-label="New note" />
              <button className="btn" disabled={!note.trim()} onClick={() => { act((s, now) => addNote(s, note, { personId }, now)); setNote(""); toast.show("Note saved."); }}>Save</button>
            </div>
          </section>
          <PersonDocs p={person} />
          <PersonJourney p={person} />
        </div>
      </div>
      {toast.node}
    </>
  );
}

function Fact({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div>
      <div className="text-[11.5px] font-bold uppercase tracking-[.08em] text-[#7a888c]">{label}</div>
      <div className={`mt-1 text-[16px] font-bold ${warn ? "text-[#b42318]" : ""}`}>{value}</div>
    </div>
  );
}
