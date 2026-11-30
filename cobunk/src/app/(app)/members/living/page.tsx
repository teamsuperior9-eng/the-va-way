"use client";

// Open & fill houses › Step 5, Life in the house: everyone living in a house now, by house, with the first
// month, notices and late rent called out. A bed that opens loops back to step 2, Fill the waitlist (the book's
// part 6, "Refill empty beds fast"). Rent, repairs and the house record are the next module, Run houses.

import Link from "next/link";
import { useMemo } from "react";
import { useStore } from "@/lib/store";
import { memberRows, type MemberRow } from "@/lib/lifecycle";
import { STAGE } from "@/lib/stages";
import { BED_STATE, bedRows, type BedRow } from "@/lib/bed-flow";
import { bedsIn } from "@/lib/launch-steps";
import { Empty, fmtDate, Windows } from "@/components/ui";

export default function LifeInTheHouse() {
  const { state } = useStore();
  const now = useMemo(() => new Date().toISOString(), []);
  const rows = useMemo(() => memberRows(state, now), [state, now]);
  const beds = useMemo(() => bedRows(state, now, rows), [state, now, rows]);
  const living = rows.filter((r) => STAGE[r.stage].part === "member");
  const late = new Set(beds.filter((b) => b.late && b.bed.memberId).map((b) => b.bed.memberId));
  const firstMonth = living.filter((r) => r.stage === "living" && r.firstMonth).length;
  const leaving = living.filter((r) => r.stage === "leaving").length;
  const lateCount = living.filter((r) => late.has(r.personId)).length;

  const houses = state.houses
    .filter((h) => living.some((r) => r.houseId === h.id))
    .map((h) => ({ h, people: living.filter((r) => r.houseId === h.id).sort(order) }));
  const noHouse = living.filter((r) => !r.houseId);
  // Beds coming free: open now in a running house, a move-out date set, or turning over.
  const freeing = beds
    .filter((b) => b.state === "open" || b.state === "leaving" || b.state === "turnover")
    .sort((a, b) => (a.state === "open" ? "" : a.on ?? "9").localeCompare(b.state === "open" ? "" : b.on ?? "9"));

  return (
    <div className="flex flex-col gap-5">
      <section className="card dusk flex flex-wrap items-center gap-6 !border-0">
        <div className="min-w-0 flex-1 basis-[300px]">
          <div className="text-[13px] font-bold text-[#8fb3b0]">Who lives where</div>
          <h2 className="mt-1 text-[26px] text-white">{living.length} {living.length === 1 ? "member" : "members"} in {houses.length} {houses.length === 1 ? "house" : "houses"}</h2>
          <p className="mt-1 max-w-[60ch] text-[14px] text-[#bcd2cf]">The first 30 days get extra care. When someone gives notice, their bed goes back to step 2 to refill for the day it opens.</p>
        </div>
        <ul className="flex flex-wrap gap-6" aria-label="At a glance">
          <Count n={firstMonth} label="in their first month" tone="var(--gold)" />
          <Count n={leaving} label="leaving" tone="#f6b56b" />
          <Count n={lateCount} label="rent late" tone="#ff8f87" />
        </ul>
      </section>

      <Refill beds={freeing} />

      {houses.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {houses.map(({ h, people }) => (
            <section key={h.id} className="card flex flex-col gap-3" aria-label={h.address}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/houses/${h.id}`} className="text-[17px] font-bold text-[var(--ink)] underline decoration-[#cfe0d8] underline-offset-4">{h.address}</Link>
                <Windows beds={bedsIn(h)} size={13} />
              </div>
              <ul className="flex flex-col">
                {people.map((r) => <Person key={r.personId} r={r} late={late.has(r.personId)} />)}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <Empty title="No one lives in a house yet">When someone moves in at step 4, Move in, they show here.</Empty>
      )}

      {noHouse.length ? (
        <section className="card flex flex-col gap-2">
          <h3>Members without a bed on record</h3>
          <ul className="flex flex-col">{noHouse.map((r) => <Person key={r.personId} r={r} late={late.has(r.personId)} />)}</ul>
        </section>
      ) : null}
    </div>
  );
}

function Refill({ beds }: { beds: BedRow[] }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <section className="flex flex-wrap items-center gap-5 rounded-[20px] border-2 border-dashed border-[var(--gold-ink)] bg-[var(--gold-l)] p-5" aria-label="Refill empty beds fast">
      <span className="flex h-14 w-14 flex-none items-center justify-center rounded-full bg-[var(--gold)] text-[26px] font-extrabold text-[#4a3300]" aria-hidden="true">↺</span>
      <div className="min-w-0 flex-1 basis-[280px]">
        <div className="text-[13px] font-bold text-[var(--gold-ink)]">Refill empty beds fast</div>
        <h2 className="mt-0.5 text-[22px]">{beds.length ? `${beds.length} ${beds.length === 1 ? "bed opens" : "beds open"}: back to step 2` : "No beds opening right now"}</h2>
        <p className="mt-1 max-w-[62ch] text-[14px] text-[#5e4a1a]">When someone gives notice or a bed sits empty, go back to step 2: post the room, tell your caseworkers, and invite the waitlist to tour the same day.</p>
        {beds.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {beds.slice(0, 8).map((b) => (
              <li key={`${b.house.id}:${b.bed.id}`} className="flex items-center gap-2 rounded-full bg-white px-3 py-1 text-[12.5px] font-semibold text-[var(--ink)]">
                <span className={`win ${BED_STATE[b.state].win}`} style={{ width: 11 }} aria-hidden="true" />
                {b.house.address} · {b.room.name}, bed {b.bed.label}
                <span className="faint">{b.state === "open" ? "open now" : b.on ? (b.on <= today ? "opens now" : `opens ${fmtDate(b.on)}`) : BED_STATE[b.state].label.toLowerCase()}</span>
              </li>
            ))}
            {beds.length > 8 ? <li className="faint self-center text-[12.5px]">+{beds.length - 8} more</li> : null}
          </ul>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <Link className="btn gold" href="/listings">Back to step 2: Fill the waitlist</Link>
        <Link className="text-center text-[13px] font-bold text-[var(--gold-ink)] no-underline hover:underline" href="/members/beds">Who&apos;s next for a bed →</Link>
      </div>
    </section>
  );
}

// Leaving first (soonest out), then the first month, then everyone else by name.
function order(a: MemberRow, b: MemberRow) {
  const rank = (r: MemberRow) => (r.stage === "leaving" ? 0 : r.firstMonth ? 1 : 2);
  return rank(a) - rank(b) || (a.moveOutOn ?? "").localeCompare(b.moveOutOn ?? "") || a.name.localeCompare(b.name);
}

function Count({ n, label, tone }: { n: number; label: string; tone: string }) {
  return (
    <li className="flex flex-col">
      <b className="text-[28px] leading-none" style={{ color: n ? tone : "#8fb3b0" }}>{n}</b>
      <span className="text-[13px] font-semibold text-[#d7e4e3]">{label}</span>
    </li>
  );
}

function Person({ r, late }: { r: MemberRow; late: boolean }) {
  const { state } = useStore();
  const h = state.houses.find((x) => x.id === r.houseId);
  const room = h?.rooms.find((x) => x.beds.some((b) => b.id === r.bedId));
  const bed = room?.beds.find((b) => b.id === r.bedId);
  return (
    <li className="border-t border-[#eef2f0] first:border-t-0">
      <Link href={r.href} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] px-2 py-2.5 no-underline hover:bg-[#f6faf8]">
        <span className={`win ${late ? "lit late" : "lit"}`} style={{ width: 12 }} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <b className="block truncate text-[15px] text-[var(--ink)]">{r.name}</b>
          <span className="faint block truncate text-[12.5px]">{room ? `${room.name}${bed ? `, bed ${bed.label}` : ""}` : "No bed on record"} · since {fmtDate(r.since.slice(0, 10))}</span>
        </span>
        <span className="flex flex-wrap justify-end gap-1">
          {r.stage === "leaving" ? <span className="chip y">Moves out {r.moveOutOn ? fmtDate(r.moveOutOn) : "soon"}</span> : null}
          {r.stage === "living" && r.firstMonth ? <span className="chip g">First month</span> : null}
          {late ? <span className="chip r">Rent late</span> : null}
          {r.stage === "living" && !r.firstMonth && !late ? <span className="chip">Member</span> : null}
        </span>
      </Link>
    </li>
  );
}
