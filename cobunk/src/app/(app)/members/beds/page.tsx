"use client";

// Open & fill houses › Step 4, Move in: who is moving in (agreement, deposit, move-in day), then every house
// and bed as a window, the other side of the member flow (bed-flow.ts). A bed's state is read from the person
// in it; an open bed offers the same "who's next" ranking as step 3, and ending a stay runs the real notice
// and move-out.

import Link from "next/link";
import { MovingIn } from "@/components/members/MovingIn";
import { useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { bedReady } from "@/lib/ops-launch";
import { holdBed } from "@/lib/ops-fill";
import { memberRows } from "@/lib/lifecycle";
import { STAGE } from "@/lib/stages";
import { nextForBed } from "@/lib/joining";
import { BED_STATE, bedCounts, bedRows, findBed, opensOn, type BedRow } from "@/lib/bed-flow";
import type { House } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { EndMembership } from "@/components/EndMembership";
import { fmtDate, money, useToast } from "@/components/ui";

type Filter = "all" | "direct" | "padsplit";
const ini = (n: string) => n.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();

export default function MembersBeds() {
  const { state } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState<{ houseId: string; bedId: string } | null>(null);
  const panel = useRef<HTMLElement>(null);
  const now = useMemo(() => new Date().toISOString(), []);
  const rows = useMemo(() => memberRows(state, now), [state, now]);
  const beds = useMemo(() => bedRows(state, now, rows), [state, now, rows]);
  const c = bedCounts(beds);
  const live = beds.filter((b) => b.state !== "setup" && b.house.status !== "launching");
  const lit = live.filter((b) => b.state === "filled" || b.state === "leaving").length;
  const onTheWay = rows.filter((r) => STAGE[r.stage].part === "joining" && !r.bedId).length;
  // Below the two-column layout the bed's panel sits under every house, so bring it into view.
  const pick = (houseId: string, bedId: string) => {
    setSel({ houseId, bedId });
    if (window.matchMedia("(max-width: 1279px)").matches) requestAnimationFrame(() => panel.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }));
  };
  const houses = [...new Map(beds.map((b) => [b.house.id, b.house])).values()].filter((h) => filter === "all" || (h.channel ?? "direct") === filter);
  const picked = sel ? findBed(beds, sel.houseId, sel.bedId) : undefined;

  return (
    <div className="flex flex-col gap-5">
      <section className="card dusk flex flex-wrap items-center gap-5 !border-0">
        <div className="min-w-0 flex-1 basis-[380px]">
          <div className="text-[13px] font-bold text-[#8fb3b0]">Every light is a bed</div>
          <h2 className="mt-1 text-[26px] text-white">{lit} of {live.length} beds filled</h2>
          <p className="mt-1 text-[14px] text-[#bcd2cf]">{c.open} open · {c.held + c.moving_in} held for someone moving in · {c.leaving + c.turnover} opening soon · {onTheWay} {onTheWay === 1 ? "person" : "people"} on the way in without a bed</p>
        </div>
        <ul className="flex flex-wrap gap-4 text-[13px] font-semibold text-[#d7e4e3]" aria-label="Legend">
          <li className="flex items-center gap-2"><span className="win lit" style={{ width: 14 }} aria-hidden="true" />Filled</li>
          <li className="flex items-center gap-2"><span className="win open" style={{ width: 14 }} aria-hidden="true" />Open</li>
          <li className="flex items-center gap-2"><span className="win setup" style={{ width: 14 }} aria-hidden="true" />Held or not open yet</li>
          <li className="flex items-center gap-2"><span className="win turn" style={{ width: 14 }} aria-hidden="true" />Turning over</li>
          <li className="flex items-center gap-2"><span className="win lit late" style={{ width: 14 }} aria-hidden="true" />Rent late</li>
        </ul>
      </section>

      <MovingIn rows={rows} />

      <h2 className="-mb-2 text-[20px]">Every bed</h2>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Which houses">
        {(["all", "direct", "padsplit"] as Filter[]).map((f) => (
          <button key={f} className={`btn sm ${filter === f ? "pri" : ""}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "all" ? "All houses" : f === "direct" ? "Direct" : "PadSplit"}</button>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-5">
          {houses.map((h) => <HouseCard key={h.id} h={h} beds={beds.filter((b) => b.house.id === h.id)} sel={sel} onPick={(bedId) => pick(h.id, bedId)} waiting={onTheWay} />)}
          {!houses.length ? <p className="muted">No houses here yet. A house shows here once its launch starts.</p> : null}
        </div>
        <aside ref={panel} className="scroll-mt-16 xl:sticky xl:top-6 xl:self-start">
          {picked ? <BedPanel b={picked} onClose={() => setSel(null)} /> : (
            <div className="card flex flex-col gap-2">
              <h3>Pick a bed</h3>
              <p className="muted text-[14px]">See who&apos;s in it and where they are on the way in or out. On an open bed, see who&apos;s next for it.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function HouseCard({ h, beds, sel, onPick, waiting }: { h: House; beds: BedRow[]; sel: { houseId: string; bedId: string } | null; onPick: (bedId: string) => void; waiting: number }) {
  const { state } = useStore();
  const filled = beds.filter((b) => b.state === "filled" || b.state === "leaving").length;
  const deal = state.deals.find((d) => d.id === h.dealId);
  const launch = state.launches.find((l) => l.houseId === h.id);
  return (
    <section className="card flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/houses/${h.id}`} className="h text-[19px] no-underline hover:underline">{h.address}</Link>
        <span className="muted text-[13px]">{deal?.mode === "buy" ? "Owned" : "Leased"} · {h.channel === "padsplit" ? "PadSplit" : "Direct"}</span>
        {h.status === "launching" ? <Link className="chip y no-underline" href={launch ? `/launch/${launch.id}` : "/launch"}>Launching · opens {fmtDate(launch?.fields.openDate)}</Link> : null}
        <span className="ml-auto text-[13px] font-bold">{filled} / {beds.length} beds</span>
      </div>
      <div className="bar" aria-hidden="true"><span style={{ width: `${beds.length ? (filled / beds.length) * 100 : 0}%` }} /></div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {h.rooms.map((r) => {
          const mine = beds.filter((b) => b.room.id === r.id);
          const on = mine.some((b) => b.state === "filled" || b.state === "leaving");
          return (
            <li key={r.id} className="rounded-[16px] p-3" style={{ background: on ? "radial-gradient(120% 90% at 50% 0%, #FFF3CF 0%, #F9D98A 70%, #EFC266 100%)" : "#22363B", boxShadow: on ? "0 0 22px rgba(255,205,80,.35)" : "inset 0 0 0 1px rgba(79,209,161,.35)" }}>
              <div className="mb-2 flex items-center justify-between text-[12.5px] font-bold" style={{ color: on ? "#4A3300" : "#CFE7E0" }}>
                <span>{r.name}</span><span>{money(r.beds[0]?.price ?? 0)}{r.beds.length > 1 ? " / bed" : ""}</span>
              </div>
              <div className="flex flex-col gap-2">
                {mine.map((b) => <BedTile key={b.bed.id} b={b} on={sel?.bedId === b.bed.id} onClick={() => onPick(b.bed.id)} waiting={waiting} />)}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function BedTile({ b, on, onClick, waiting }: { b: BedRow; on: boolean; onClick: () => void; waiting: number }) {
  const ring = on ? "ring-2 ring-[var(--acc)] ring-offset-2" : "";
  const who = b.house.channel === "padsplit" && b.bed.memberId ? "Via PadSplit" : b.person?.name ?? "";
  const base = `flex items-center gap-2 rounded-[11px] p-2 text-left ${ring}`;
  const label = `${b.room.name} bed ${b.bed.label}: ${BED_STATE[b.state].label}${who ? `, ${who}` : ""}`;
  if (b.state === "filled" || b.state === "leaving") {
    return (
      <button onClick={onClick} aria-pressed={on} aria-label={label} className={`${base} bg-white/90 ${b.late ? "border-2 border-[#e5484d]" : "border border-white"}`}>
        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[var(--gold)] text-[11px] font-extrabold text-[#4a3300]">{ini(who)}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#14252e]">{who}</span>
        {b.state === "leaving" ? <span className="chip y !py-0 !text-[11px]">Out {fmtDate(b.on)}</span> : b.late ? <span className="chip r !py-0 !text-[11px]">Late</span> : null}
      </button>
    );
  }
  if (b.state === "open") {
    return (
      <button onClick={onClick} aria-pressed={on} aria-label={label} className={`${base} border-2 border-dashed border-[#4fd1a1] bg-[rgba(79,209,161,.18)] [animation:cbOpen_1.8s_ease-in-out_infinite]`}>
        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[#4fd1a1] text-[14px] font-extrabold text-[#06291d]">+</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#e9fff6]">Open bed</span>
        {waiting ? <span className="chip g !py-0 !text-[11px]">{waiting} waiting</span> : null}
      </button>
    );
  }
  if (b.state === "held" || b.state === "moving_in") {
    return (
      <button onClick={onClick} aria-pressed={on} aria-label={label} className={`${base} border-2 border-[#4fd1a1] bg-[#1a2c31]`}>
        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[#4fd1a1] text-[11px] font-extrabold text-[#06291d]">{ini(who)}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#e9fff6]">{who}</span>
        <span className="chip g !py-0 !text-[11px]">{b.state === "moving_in" ? "Moving in" : "Held"}{b.on ? ` · ${fmtDate(b.on)}` : ""}</span>
      </button>
    );
  }
  if (b.state === "turnover") {
    return (
      <button onClick={onClick} aria-pressed={on} aria-label={label} className={`${base} border border-[#f5d27a] bg-[repeating-linear-gradient(135deg,rgba(255,241,191,.95)_0_8px,rgba(255,226,140,.95)_8px_16px)]`}>
        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-white text-[14px] font-extrabold text-[#6c4a00]">~</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#4a3300]">Turning over</span>
        <span className="chip y !py-0 !text-[11px]">Ready {fmtDate(b.on) || "soon"}</span>
      </button>
    );
  }
  return (
    <button onClick={onClick} aria-pressed={on} aria-label={label} className={`${base} border border-dashed border-[#6f8b8c] bg-[#1a2c31]`}>
      <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[#2b4348] text-[12px] font-extrabold text-[#c3d2d3]">{b.bed.label}</span>
      <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#c3d2d3]">Not open yet</span>
    </button>
  );
}

function BedPanel({ b, onClose }: { b: BedRow; onClose: () => void }) {
  const { state, act } = useStore();
  const toast = useToast();
  const now = useMemo(() => new Date().toISOString(), []);
  const today = dayString(new Date());
  const { house: h, bed } = b;
  const padsplit = h.channel === "padsplit";
  const launch = state.launches.find((l) => l.houseId === h.id);
  const free = opensOn(b, today) ?? (b.state === "setup" ? launch?.fields.openDate || today : undefined);
  const ranked = free ? nextForBed(state, now, free).slice(0, 6) : [];
  const canMatch = b.state === "open" || b.state === "setup" || b.state === "turnover";
  const stage = b.row ? STAGE[b.row.stage] : undefined;

  return (
    <div className="card flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[12px] font-bold uppercase tracking-[.1em] text-[#7a888c]">{h.address}</div>
          <h3 className="mt-1 text-[20px]">{b.room.name} · bed {bed.label}</h3>
          <div className="muted text-[13.5px]">{money(bed.price)} a month · {BED_STATE[b.state].label}{b.on ? ` · ${b.state === "turnover" ? "ready" : b.state === "leaving" ? "opens" : "moves in"} ${fmtDate(b.on)}` : ""}</div>
        </div>
        <button className="btn sm ghost !px-2" onClick={onClose} aria-label="Close bed details"><Icon name="close" size={16} /></button>
      </div>

      {b.person && !padsplit ? (
        <Link href={`/members/${b.person.id}`} className="flex items-center gap-3 rounded-[14px] border border-[var(--line)] p-3 no-underline hover:border-[var(--acc)]">
          <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[var(--gold)] text-[12px] font-extrabold text-[#4a3300]">{ini(b.person.name)}</span>
          <span className="min-w-0 flex-1">
            <b className="block truncate text-[14.5px] text-[#0e2a30]">{b.person.name}</b>
            <span className="faint block text-[12.5px]">{stage ? `${stage.label}${b.row?.waitingOn[0] ? ` · waiting on ${b.row.waitingOn[0].toLowerCase()}` : ""}` : "Member"}</span>
          </span>
          {stage ? <span className={`chip ${stage.tone}`}>{stage.status}</span> : null}
        </Link>
      ) : null}
      {padsplit && bed.memberId ? <p className="text-[14px] font-semibold">Booked through PadSplit</p> : null}

      {b.late ? (
        <Link className="flex items-center justify-between rounded-[12px] bg-[#fdecea] px-3 py-2 text-[13.5px] font-semibold text-[#b42318] no-underline" href="/money">Rent is late (from Rent &amp; bills) <span aria-hidden>→</span></Link>
      ) : null}

      {(b.state === "filled" || b.state === "leaving") && b.person && !padsplit ? <EndMembership p={b.person} /> : null}

      {b.state === "turnover" ? (
        <div className="flex flex-col gap-2">
          <p className="muted text-[14px]">Being cleaned and checked{b.on ? `, ready ${fmtDate(b.on)}` : ""}.</p>
          <button className="btn pri" onClick={() => { act((s, n) => bedReady(s, h.id, bed.id, n)); toast.show(`Bed ${bed.label} is open.`); }}>Bed is ready: open it</button>
        </div>
      ) : null}

      {free && !bed.matchedId ? (
        <div className="flex flex-col gap-2">
          {b.state === "setup" ? <p className="muted text-[13.5px]">This house is still launching{launch?.fields.openDate ? `, opening ${fmtDate(launch.fields.openDate)}` : ""}. Hold it for someone now so they&apos;re ready on open day.</p> : null}
          <b className="text-[14px]">Who&apos;s next for it</b>
          <p className="faint -mt-1 text-[12.5px]">The same order as on Flow: when they need a room, serious or not, documents in and time waiting.</p>
          {ranked.length ? (
            <ol className="flex flex-col gap-2">
              {ranked.map((r, i) => (
                <li key={r.personId} className="flex items-center gap-2 rounded-[12px] border border-[var(--line)] p-2 text-[13.5px]">
                  <span className="w-4 text-center font-extrabold text-[#7a888c]">{i + 1}</span>
                  <Link className="min-w-0 flex-1 no-underline" href={r.href}>
                    <b className="block truncate">{r.name}</b>
                    <span className="faint block truncate text-[12px]">{STAGE[r.stage].label}{r.why.length ? ` · ${r.why.join(" · ")}` : ""}</span>
                  </Link>
                  {canMatch ? <button className="btn sm pri" onClick={() => { act((s, n) => holdBed(s, r.placementId!, h.id, bed.id, n)); toast.show(`Bed ${bed.label} held for ${r.name}. Their steps continue in Members.`); }}>Hold it</button> : null}
                </li>
              ))}
            </ol>
          ) : <p className="muted text-[13.5px]">No one on the way in needs a bed right now.</p>}
          {!canMatch ? <p className="faint text-[12.5px]">You can hold it for someone once {b.person?.name.split(" ")[0] ?? "they"} has moved out.</p> : null}
        </div>
      ) : null}
      {toast.node}
    </div>
  );
}
