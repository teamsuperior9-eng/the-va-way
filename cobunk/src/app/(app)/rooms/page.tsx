"use client";

import Link from "next/link";
import { useState, useRef } from "react";
import { useStore } from "@/lib/store";
import { addDays, dayString } from "@/lib/ops";
import { bedReady, setLate, startTurnover } from "@/lib/ops-launch";
import { holdBed } from "@/lib/ops-fill";
import { placementLabel } from "@/lib/placement-steps";
import type { Bed, House } from "@/lib/types";
import { Icon } from "@/components/Icon";
import { fmtDate, money, PersonLink, TextField, useToast } from "@/components/ui";

type Filter = "all" | "direct" | "padsplit";
const ini = (n: string) => n.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();

export default function RoomBoard() {
  const { state } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState<{ houseId: string; bedId: string } | null>(null);
  const panel = useRef<HTMLElement>(null);
  // Below the two-column layout the bed's panel sits under every house, so bring it into view.
  const pick = (houseId: string, bedId: string) => {
    setSel({ houseId, bedId });
    if (window.matchMedia("(max-width: 1279px)").matches) requestAnimationFrame(() => panel.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }));
  };
  const houses = state.houses
    .filter((h) => ["open", "full", "launching"].includes(h.status))
    .filter((h) => filter === "all" || (h.channel ?? "direct") === filter);
  const live = state.houses.filter((h) => h.status === "open" || h.status === "full").flatMap((h) => h.rooms.flatMap((r) => r.beds));
  const filled = live.filter((b) => b.status === "filled").length;
  const waiting = state.placements.filter((p) => p.status === "active" && !p.bedId);
  const selHouse = sel && state.houses.find((h) => h.id === sel.houseId);
  const selBed = selHouse?.rooms.flatMap((r) => r.beds).find((b) => b.id === sel?.bedId);

  return (
    <div className="flex flex-col gap-5">
      <section className="card dusk flex flex-wrap items-center gap-5 !border-0">
        <div className="flex-1">
          <div className="text-[13px] font-bold text-[#8fb3b0]">Every light is a bed</div>
          <h2 className="mt-1 text-[26px] text-white">{filled} of {live.length} beds filled</h2>
          <p className="mt-1 text-[14px] text-[#bcd2cf]">{waiting.length} {waiting.length === 1 ? "person is" : "people are"} on the waitlist without a bed.</p>
        </div>
        <ul className="flex flex-wrap gap-4 text-[13px] font-semibold text-[#d7e4e3]" aria-label="Legend">
          <li className="flex items-center gap-2"><span className="win lit" style={{ width: 14 }} aria-hidden="true" />Filled</li>
          <li className="flex items-center gap-2"><span className="win open" style={{ width: 14 }} aria-hidden="true" />Open</li>
          <li className="flex items-center gap-2"><span className="win turn" style={{ width: 14 }} aria-hidden="true" />Turning over</li>
          <li className="flex items-center gap-2"><span className="win setup" style={{ width: 14 }} aria-hidden="true" />Not open yet</li>
          <li className="flex items-center gap-2"><span className="win lit late" style={{ width: 14 }} aria-hidden="true" />Rent late</li>
        </ul>
      </section>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Which houses">
        {(["all", "direct", "padsplit"] as Filter[]).map((f) => (
          <button key={f} className={`btn sm ${filter === f ? "pri" : ""}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "all" ? "All houses" : f === "direct" ? "Direct" : "PadSplit"}</button>
        ))}
        <Link className="btn sm ml-auto" href="/placements">Waitlist &amp; applicants</Link>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-5">
          {houses.map((h) => <HouseCard key={h.id} h={h} sel={sel} onPick={(bedId) => pick(h.id, bedId)} waiting={waiting.length} />)}
          {!houses.length ? <p className="muted">No houses here yet.</p> : null}
        </div>
        <aside ref={panel} className="scroll-mt-16 xl:sticky xl:top-6 xl:self-start">
          {selHouse && selBed ? <BedPanel h={selHouse} b={selBed} onClose={() => setSel(null)} /> : (
            <div className="card flex flex-col gap-2">
              <h3>Pick a bed</h3>
              <p className="muted text-[14px]">Pick any bed to see who&apos;s in it, match someone from the waitlist, mark rent late, or start a turnover.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function HouseCard({ h, sel, onPick, waiting }: { h: House; sel: { houseId: string; bedId: string } | null; onPick: (bedId: string) => void; waiting: number }) {
  const { state } = useStore();
  const beds = h.rooms.flatMap((r) => r.beds);
  const filled = beds.filter((b) => b.status === "filled").length;
  const deal = state.deals.find((d) => d.id === h.dealId);
  const padsplit = h.channel === "padsplit";
  const launch = state.launches.find((l) => l.houseId === h.id);
  const name = (id?: string) => state.people.find((p) => p.id === id)?.name ?? "Member";

  return (
    <section className="card flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/houses/${h.id}`} className="h text-[19px] no-underline hover:underline">{h.address}</Link>
        <span className="muted text-[13px]">{deal?.mode === "buy" ? "Owned" : "Leased"} · {padsplit ? "PadSplit" : "Direct"}</span>
        {h.status === "launching" ? <Link className="chip y no-underline" href={launch ? `/launch/${launch.id}` : "/launch"}>Launching · opens {fmtDate(launch?.fields.openDate)}</Link> : null}
        <span className="ml-auto text-[13px] font-bold">{filled} / {beds.length} beds</span>
      </div>
      <div className="bar" aria-hidden="true"><span style={{ width: `${beds.length ? (filled / beds.length) * 100 : 0}%` }} /></div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {h.rooms.map((r) => {
          const lit = r.beds.some((b) => b.status === "filled");
          return (
            <li key={r.id} className="rounded-[16px] p-3" style={{ background: lit ? "radial-gradient(120% 90% at 50% 0%, #FFF3CF 0%, #F9D98A 70%, #EFC266 100%)" : "#22363B", boxShadow: lit ? "0 0 22px rgba(255,205,80,.35)" : "inset 0 0 0 1px rgba(79,209,161,.35)" }}>
              <div className="mb-2 flex items-center justify-between text-[12.5px] font-bold" style={{ color: lit ? "#4A3300" : "#CFE7E0" }}>
                <span>{r.name}</span><span>{money(r.beds[0]?.price ?? 0)}{r.beds.length > 1 ? " / bed" : ""}</span>
              </div>
              <div className="flex flex-col gap-2">
                {r.beds.map((b) => <BedTile key={b.id} b={b} on={sel?.bedId === b.id} onClick={() => onPick(b.id)} who={b.memberId ? (padsplit ? "Via PadSplit" : name(b.memberId)) : b.matchedId ? name(b.matchedId) : ""} waiting={waiting} />)}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function BedTile({ b, on, onClick, who, waiting }: { b: Bed; on: boolean; onClick: () => void; who: string; waiting: number }) {
  const ring = on ? "ring-2 ring-[var(--acc)] ring-offset-2" : "";
  if (b.status === "filled") {
    return (
      <button onClick={onClick} aria-pressed={on} className={`flex items-center gap-2 rounded-[11px] bg-white/90 p-2 text-left ${b.late ? "border-2 border-[#e5484d]" : "border border-white"} ${ring}`}>
        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[var(--gold)] text-[11px] font-extrabold text-[#4a3300]">{ini(who)}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#14252e]">{who}</span>
        <span className={`chip !py-0 !text-[11px] ${b.late ? "r" : ""}`}>{b.late ? "Late" : "Paid"}</span>
      </button>
    );
  }
  if (b.status === "open") {
    return (
      <button onClick={onClick} aria-pressed={on} className={`flex items-center gap-2 rounded-[11px] border-2 border-dashed border-[#4fd1a1] bg-[rgba(79,209,161,.18)] p-2 text-left ${b.matchedId ? "" : "[animation:cbOpen_1.8s_ease-in-out_infinite]"} ${ring}`}>
        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[#4fd1a1] text-[14px] font-extrabold text-[#06291d]">{b.matchedId ? ini(who) : "+"}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#e9fff6]">{b.matchedId ? `${who} · matched` : "Open bed"}</span>
        {!b.matchedId && waiting ? <span className="chip g !py-0 !text-[11px]">{waiting} waiting</span> : null}
      </button>
    );
  }
  if (b.status === "turnover") {
    return (
      <button onClick={onClick} aria-pressed={on} className={`flex items-center gap-2 rounded-[11px] border border-[#f5d27a] bg-[repeating-linear-gradient(135deg,rgba(255,241,191,.95)_0_8px,rgba(255,226,140,.95)_8px_16px)] p-2 text-left ${ring}`}>
        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-white text-[14px] font-extrabold text-[#6c4a00]">~</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#4a3300]">Turning over</span>
        <span className="chip y !py-0 !text-[11px]">Ready {fmtDate(b.readyOn) || "soon"}</span>
      </button>
    );
  }
  return (
    <button onClick={onClick} aria-pressed={on} className={`flex items-center gap-2 rounded-[11px] border border-dashed border-[#6f8b8c] bg-[#1a2c31] p-2 text-left ${ring}`}>
      <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[#2b4348] text-[12px] font-extrabold text-[#c3d2d3]">{b.matchedId ? ini(who) : b.label}</span>
      <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#c3d2d3]">{b.matchedId ? `${who} · matched` : "Not open yet"}</span>
    </button>
  );
}

function BedPanel({ h, b, onClose }: { h: House; b: Bed; onClose: () => void }) {
  const { state, act } = useStore();
  const toast = useToast();
  const [ready, setReady] = useState(addDays(dayString(new Date()), 7));
  const room = h.rooms.find((r) => r.beds.some((x) => x.id === b.id));
  const member = state.people.find((p) => p.id === b.memberId);
  const matched = state.people.find((p) => p.id === b.matchedId);
  const matchedPl = state.placements.find((p) => p.personId === b.matchedId && p.status === "active");
  const launch = state.launches.find((l) => l.houseId === h.id);
  const candidates = state.placements.filter((p) => p.status === "active" && !p.bedId).sort((a, z) => z.step - a.step);
  const padsplit = h.channel === "padsplit";

  return (
    <div className="card flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[12px] font-bold uppercase tracking-[.1em] text-[#7a888c]">{h.address}</div>
          <h3 className="mt-1 text-[20px]">{room?.name} · bed {b.label}</h3>
          <div className="muted text-[13.5px]">{money(b.price)} a month</div>
        </div>
        <button className="btn sm ghost !px-2" onClick={onClose} aria-label="Close bed details"><Icon name="close" size={16} /></button>
      </div>

      {b.status === "filled" ? (
        <>
          <div className="text-[14px]">Member: {padsplit ? <span className="font-semibold">Booked through PadSplit</span> : <PersonLink p={member} />}</div>
          {!padsplit ? (
            <button className={`btn ${b.late ? "" : "danger"}`} onClick={() => { act((s, now) => setLate(s, h.id, b.id, !b.late, now)); toast.show(b.late ? "Marked as caught up." : "Marked late. The bookkeeper has a reminder task."); }}>
              {b.late ? "Rent caught up" : "Mark rent late"}
            </button>
          ) : null}
          <div className="flex flex-col gap-2 rounded-[14px] bg-[#f4f8f6] p-3">
            <b className="text-[14px]">Moving out?</b>
            <TextField label="Bed ready again on" type="date" value={ready} onChange={setReady} />
            <button className="btn" onClick={() => { if (confirm(`Start a turnover for bed ${b.label}? ${member?.name ?? "The member"} will be marked as moved out.`)) { act((s, now) => startTurnover(s, h.id, b.id, ready, now)); toast.show("Turnover started. The house manager has the cleaning task."); } }}>Start turnover</button>
          </div>
        </>
      ) : null}

      {b.status === "open" || b.status === "setup" ? (
        matched ? (
          <div className="flex flex-col gap-2">
            <div className="text-[14px]">Matched: <PersonLink p={matched} /></div>
            {matchedPl ? <Link className="btn pri" href={`/placements/${matchedPl.id}`}>Open {matched.name}&apos;s placement</Link> : null}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {b.status === "setup" ? <p className="muted text-[13.5px]">This house is still launching{launch ? `, opening ${fmtDate(launch.fields.openDate)}` : ""}. You can match someone now so they&apos;re ready on open day.</p> : null}
            <b className="text-[14px]">Match from the waitlist</b>
            {candidates.length ? (
              <ul className="flex flex-col gap-2">
                {candidates.slice(0, 6).map((p) => {
                  const who = state.people.find((x) => x.id === p.personId);
                  const lab = placementLabel(p);
                  return (
                    <li key={p.id} className="flex items-center gap-2 rounded-[12px] border border-[var(--line)] p-2 text-[13.5px]">
                      <span className="min-w-0 flex-1 truncate font-semibold">{who?.name}</span>
                      <span className={`chip ${lab.tone} !text-[11px]`}>{lab.text}</span>
                      <button className="btn sm pri" onClick={() => { act((s, now) => holdBed(s, p.id, h.id, b.id, now)); toast.show(`${who?.name} matched to bed ${b.label}. Their placement steps continue.`); }}>Match</button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="muted text-[13.5px]">No one on the waitlist needs a bed right now.</p>}
          </div>
        )
      ) : null}

      {b.status === "turnover" ? (
        <div className="flex flex-col gap-2">
          <p className="muted text-[14px]">Being cleaned and checked{b.readyOn ? `, ready ${fmtDate(b.readyOn)}` : ""}.</p>
          <button className="btn pri" onClick={() => { act((s, now) => bedReady(s, h.id, b.id, now)); toast.show(`Bed ${b.label} is open.`); }}>Bed is ready: open it</button>
        </div>
      ) : null}
      {toast.node}
    </div>
  );
}
