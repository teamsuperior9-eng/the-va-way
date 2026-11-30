"use client";

// Open & fill houses › Step 4, Move in: everyone approved with a bed held, on three stops: the agreement and
// house rules signed, the deposit in, then move-in day (keys and the walk-through photos). Each row opens the
// member's record, where the steps are done.

import Link from "next/link";
import type { MemberRow } from "@/lib/lifecycle";
import { useStore } from "@/lib/store";
import { bedName } from "@/lib/placement-steps";
import { fmtDate } from "@/components/ui";

export function MovingIn({ rows }: { rows: MemberRow[] }) {
  const { state } = useStore();
  const today = new Date().toISOString().slice(0, 10);
  const list = rows
    .filter((r) => r.stage === "ready" || r.stage === "moving_in")
    .map((r) => ({ r, p: state.placements.find((x) => x.id === r.placementId) }))
    .sort((a, b) => (a.p?.fields.moveIn || "9").localeCompare(b.p?.fields.moveIn || "9"));

  return (
    <section className="card flex flex-col gap-3" aria-label="Moving in">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-[20px]">Moving in <span className="faint text-[15px] font-semibold">· {list.length}</span></h2>
          <p className="muted text-[13.5px]">Approved with a bed held. Three stops each: the agreement, the deposit, then move-in day.</p>
        </div>
        <Link href="/members?stage=decision" className="text-[13.5px] font-bold text-[var(--acc-ink)] no-underline hover:underline">← Waiting on a decision (step 3)</Link>
      </div>
      {list.length ? (
        <ul className="flex flex-col">
          {list.map(({ r, p }) => {
            const h = state.houses.find((x) => x.id === r.houseId);
            const b = h?.rooms.flatMap((x) => x.beds).find((x) => x.id === r.bedId);
            const day = p?.fields.moveIn;
            const stops = [
              { t: "Agreement signed", ok: !!p?.checks.agreement },
              { t: "Deposit paid", ok: !!p?.checks.deposit },
              { t: day ? `Move-in ${fmtDate(day)}` : "Move-in day", ok: !!p?.checks.keys && !!p?.checks.walkthrough, late: !!day && day < today },
            ];
            const at = stops.findIndex((s) => !s.ok);
            return (
              <li key={r.personId} className="border-t border-[#eef2f0] first:border-t-0">
                <Link href={r.href} className="grid items-center gap-x-4 gap-y-2 rounded-[12px] px-2 py-3 no-underline hover:bg-[#f6faf8] md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
                  <span className="min-w-0">
                    <b className="block truncate text-[15px] text-[var(--ink)]">{r.name}</b>
                    <span className="faint block truncate text-[12.5px]">{b ? bedName(h, b) : "No bed held yet"}</span>
                  </span>
                  <ol className="flex items-center" aria-label={`${r.name}: move-in stops`}>
                    {stops.map((s, i) => {
                      const now = i === at;
                      return (
                        <li key={s.t} className="flex min-w-0 flex-1 items-center">
                          <span className="flex min-w-0 flex-col items-center gap-1 text-center">
                            <span
                              className="flex h-7 w-7 items-center justify-center rounded-full border-2 text-[12px] font-extrabold"
                              style={s.ok ? { background: "var(--acc)", borderColor: "var(--acc)", color: "#fff" } : now ? { background: "var(--gold)", borderColor: "var(--ink)", color: "#4a3300" } : { background: "#fff", borderColor: "#cfdad6", color: "#7a888c" }}
                            >
                              {s.ok ? "✓" : i + 1}
                            </span>
                            <span className={`text-[11.5px] leading-tight ${s.ok ? "text-[var(--acc-ink)]" : now ? (s.late ? "font-bold text-[#b42318]" : "font-bold text-[var(--ink)]") : "text-[#7a888c]"}`}>{s.t}</span>
                          </span>
                          {i < stops.length - 1 ? <span aria-hidden="true" className="mx-1 mb-5 h-[3px] flex-1 rounded-full" style={{ background: s.ok ? "var(--acc)" : "var(--line)" }} /> : null}
                        </li>
                      );
                    })}
                  </ol>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="faint text-[13.5px]">No one is moving in right now. When step 3 approves someone and holds a bed, they show here.</p>
      )}
    </section>
  );
}
