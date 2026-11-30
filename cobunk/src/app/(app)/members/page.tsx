"use client";

// Members › Flow: everyone from the first inquiry to moving out, as one funnel (lifecycle.ts). Choose a
// stage to see its people; with none chosen, the lane shows who needs you.

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useStore } from "@/lib/store";
import { memberRows, stageCounts, stageDaysOf, type MemberRow } from "@/lib/lifecycle";
import { STAGE, type StageKey } from "@/lib/stages";
import { SOURCE_APPLICANT, bedName } from "@/lib/placement-steps";
import { FunnelBand, STAGE_COLOR } from "@/components/flow/FunnelBand";
import { BedBand } from "@/components/flow/BedBand";
import { bedCounts, bedRows } from "@/lib/bed-flow";
import { AddApplicant } from "@/components/members/AddApplicant";
import { NextForBed } from "@/components/members/Joining";
import { SignUpPath } from "@/components/members/SignUpPath";
import { ApplicationLink } from "@/components/ApplicationLink";
import { Icon } from "@/components/Icon";
import { Empty, fmtDate, useToast } from "@/components/ui";

type Lane = StageKey | "needs" | "all";
const noSubscribe = () => () => {};

export default function MembersFlow() {
  const { state } = useStore();
  const toast = useToast();
  const [picked, setLane] = useState<Lane | null>(null);
  // Today's funnel opens a stage here (?stage=documents).
  const asked = useSyncExternalStore(noSubscribe, () => new URLSearchParams(window.location.search).get("stage"), () => null);
  const lane: Lane = picked ?? (asked && asked in STAGE ? (asked as StageKey) : "needs");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const now = useMemo(() => new Date().toISOString(), []);
  const rows = useMemo(() => memberRows(state, now), [state, now]);
  const counts = stageCounts(rows);
  const today = now.slice(0, 10);

  // Supply beside demand, from the same beds as Members › Beds (bed-flow.ts).
  const in30 = new Date(Date.parse(now) + 30 * 86_400_000).toISOString().slice(0, 10);
  const beds = useMemo(() => bedRows(state, now, rows), [state, now, rows]);
  const bc = bedCounts(beds);
  const openNow = bc.open;
  const opening = beds.filter((b) => (b.state === "leaving" || b.state === "turnover") && (!b.on || b.on <= in30)).length;
  const launching = bc.setup;
  const joining = rows.filter((r) => STAGE[r.stage].part === "joining");

  // Step 3 runs up to the decision and the held bed; approved people move in on step 4 (Move in).
  const signingUp = (r: MemberRow) => STAGE[r.stage].part === "joining" && r.stage !== "ready" && r.stage !== "moving_in";
  const needsYou = (r: MemberRow) => signingUp(r) && (r.stuck || r.stage === "decision");
  const movingIn = joining.filter((r) => r.stage === "ready" || r.stage === "moving_in").length;
  const term = q.trim().toLowerCase();
  const list = rows
    .filter((r) => (term ? r.name.toLowerCase().includes(term) : lane === "all" ? true : lane === "needs" ? needsYou(r) : r.stage === lane))
    .sort((a, b) => Number(b.stuck) - Number(a.stuck) || b.days - a.days);
  const title = term ? `Matching “${q.trim()}”` : lane === "needs" ? "Needs you now" : lane === "all" ? "Everyone" : STAGE[lane].label;
  const listing = `Furnished rooms in clean, managed shared homes in ${state.org.city}. Utilities, Wi-Fi and laundry included. Every member signs the same house rules. Join the waitlist: call or text us, or ask your caseworker to refer you.`;
  const closed = counts.filter((c) => c.key === "declined" || c.key === "withdrew");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Supply n={openNow} label={openNow === 1 ? "bed open now" : "beds open now"} tone="open" />
        <Supply n={opening} label="opening in 30 days" tone="turn" />
        {launching ? <Supply n={launching} label="in houses opening" tone="setup" /> : null}
        <Supply n={joining.length} label={joining.length === 1 ? "person on the way in" : "people on the way in"} tone="lit" />
        <div className="ml-auto flex flex-wrap gap-2">
          <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(listing); toast.show("Waitlist listing copied."); }}>Copy waitlist listing</button>
          <button className="btn sm pri" onClick={() => setAdding((v) => !v)} aria-expanded={adding}><Icon name="plus" size={15} /> {adding ? "Close" : "Add someone"}</button>
        </div>
      </div>

      {adding ? <AddApplicant onDone={() => setAdding(false)} /> : null}

      <SignUpPath counts={counts} lane={lane} onPick={(k) => setLane(lane === k ? "needs" : k)} movingIn={movingIn} />

      <section className="flex flex-col gap-3" aria-label="Members funnel">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[20px]">Members coming in, beds going round</h2>
            <p className="muted text-[13.5px]">Choose a stage to see who&apos;s there. Someone is stuck when nothing has changed for longer than the stage allows (<Link className="underline" href="/settings/member-rules#timing">Settings › Member rules</Link>).</p>
          </div>
          <div className="flex flex-wrap gap-1">
            {closed.map((c) => (
              <button key={c.key} className={`chip ${lane === c.key ? "dark" : ""}`} aria-pressed={lane === c.key} onClick={() => setLane(lane === c.key ? "needs" : c.key)}>{STAGE[c.key].label} · {c.count}</button>
            ))}
          </div>
        </div>
        <FunnelBand counts={counts} on={lane === "needs" || lane === "all" ? null : lane} onPick={(k) => setLane(lane === k ? "needs" : k)} />
        <BedBand beds={beds} />
      </section>

      <NextForBed />

      <section className="flex flex-col gap-3 border-t border-[var(--line)] pt-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto flex items-center gap-2 text-[20px]">
            {lane !== "needs" && lane !== "all" && !term ? <span className="h-3 w-3 rounded-full" style={{ background: STAGE_COLOR[lane] }} aria-hidden /> : null}
            {title} <span className="faint text-[15px] font-semibold">· {list.length}</span>
          </h2>
          <div className="flex gap-1" role="group" aria-label="Show">
            <button className={`btn sm ${lane === "needs" ? "pri" : "ghost"}`} aria-pressed={lane === "needs"} onClick={() => setLane("needs")}>Needs you</button>
            <button className={`btn sm ${lane === "all" ? "pri" : "ghost"}`} aria-pressed={lane === "all"} onClick={() => setLane("all")}>Everyone</button>
          </div>
          <label className="relative">
            <span className="sr-only">Find someone</span>
            <input className="input !min-h-[36px] !w-[220px] !pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find someone" />
            <span className="pointer-events-none absolute left-[10px] top-[9px] text-[#7a888c]"><Icon name="search" size={16} /></span>
          </label>
        </div>
        {lane !== "needs" && lane !== "all" && !term ? (
          <p className="muted -mt-1 text-[13.5px]">{STAGE[lane].what} <span className="faint">Run by {STAGE[lane].owner}{stageDaysOf(state, lane) ? ` · stuck after ${stageDaysOf(state, lane)} ${stageDaysOf(state, lane) === 1 ? "day" : "days"}` : ""}.</span></p>
        ) : null}
        {list.length ? (
          <ul className="flex flex-col">
            {list.map((r) => <Row key={r.personId} r={r} today={today} />)}
          </ul>
        ) : (
          <Empty title={lane === "needs" && !term ? "Nobody is waiting on you" : "No one here"}>{lane === "needs" && !term ? "Everyone on the way in is moving along. Choose a stage to see them." : "Add someone, or share the application link."}</Empty>
        )}
      </section>

      <details className="card !p-0">
        <summary className="cursor-pointer list-none px-5 py-4 text-[15px] font-bold">Member Application link <span className="faint text-[13px] font-semibold">· send it by email or text</span></summary>
        <div className="border-t border-[var(--line)] p-5"><ApplicationLink /></div>
      </details>
      <p className="faint text-[12.5px]">CoBunk doesn&apos;t ask for or store diagnoses, medical records, religion or ethnicity. If someone needs a ground-floor room or another accommodation, note only that.</p>
      {toast.node}
    </div>
  );
}

function Supply({ n, label, tone }: { n: number; label: string; tone: "open" | "turn" | "setup" | "lit" }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`win ${tone}`} style={{ width: 18 }} aria-hidden />
      <b className="text-[22px] leading-none">{n}</b>
      <span className="muted text-[13.5px]">{label}</span>
    </div>
  );
}

function Row({ r, today }: { r: MemberRow; today: string }) {
  const { state } = useStore();
  const p = r.placementId ? state.placements.find((x) => x.id === r.placementId) : undefined;
  const cw = state.people.find((x) => x.id === r.caseworkerId);
  const h = state.houses.find((x) => x.id === r.houseId);
  const b = h?.rooms.flatMap((x) => x.beds).find((x) => x.id === r.bedId);
  const def = STAGE[r.stage];
  const when = r.stage === "living" ? (r.firstMonth ? "First month" : `Since ${fmtDate(r.since.slice(0, 10))}`) : r.stage === "leaving" ? `Moves out ${r.moveOutOn ? fmtDate(r.moveOutOn) : ""}` : r.days === 0 ? "Today" : `${r.days} ${r.days === 1 ? "day" : "days"} here`;
  const wants = p?.fields.wantsBy && def.part === "joining" ? (p.fields.wantsBy < today ? `Wanted ${fmtDate(p.fields.wantsBy)}` : `Wants ${fmtDate(p.fields.wantsBy)}`) : null;
  return (
    <li className="border-t border-[#eef2f0] first:border-t-0">
      <Link href={r.href} className="grid grid-cols-[14px_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 rounded-[12px] px-2 py-3 no-underline hover:bg-[#f6faf8] md:grid-cols-[14px_minmax(0,1.3fr)_minmax(0,1.6fr)_minmax(0,1fr)_150px]">
        <span className="col-start-1 row-start-1 mt-[6px] h-[12px] w-[12px] rounded-full" style={{ background: STAGE_COLOR[r.stage] }} aria-hidden />
        <span className="col-start-2 row-start-1 min-w-0">
          <b className="block truncate text-[15px] text-[#0e2a30]">{r.name}</b>
          <span className="faint block truncate text-[12.5px]">{p ? (p.source === "referral" && cw ? `${cw.company ?? "Referral"} · ${cw.name}` : SOURCE_APPLICANT[p.source]) : "Member"}{wants ? ` · ${wants}` : ""}</span>
        </span>
        <span className="col-span-2 col-start-2 row-start-2 min-w-0 text-[13px] md:col-span-1 md:col-start-3 md:row-start-1">
          {r.waitingOn.length ? (
            <span className="muted block"><span className="faint">Waiting on </span>{r.waitingOn.slice(0, 2).join(" · ")}{r.waitingOn.length > 2 ? ` +${r.waitingOn.length - 2}` : ""}</span>
          ) : <span className="faint">{def.part === "joining" ? "Ready for the next step" : def.what.split(".")[0]}</span>}
        </span>
        <span className="hidden text-[13px] md:col-start-4 md:row-start-1 md:block">{b ? bedName(h, b) : <span className="faint">No bed yet</span>}</span>
        <span className="col-start-3 row-start-1 flex flex-col items-end gap-1 md:col-start-5">
          <span className={`chip ${def.tone}`}>{def.status}</span>
          <span className={`text-[12px] font-semibold ${r.stuck ? "text-[#b42318]" : "text-[#7a888c]"}`}>{r.stuck ? `Stuck · ${when}` : when}</span>
        </span>
      </Link>
    </li>
  );
}
