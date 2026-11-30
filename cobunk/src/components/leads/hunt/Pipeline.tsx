"use client";

import { useStore } from "@/lib/store";
import { STAGES, outreachToday, type LeadRow, type Stage } from "@/lib/leads";
import { outreachFunnel, outreachStreak, FUNNEL_DAYS } from "@/lib/scoreboard";
import { GoalPicker } from "./GoalPicker";
import { dueFollowUps } from "@/lib/follow-ups";
import { fmtDate } from "@/components/ui";

const MAIN: Stage[] = ["found", "contact", "waiting", "interested", "deal"];
const pct = (n: number, of: number) => (of ? ` (${Math.round((n / of) * 100)}%)` : "");

/** Leads, top: the stages as one band that narrows toward a deal. Each stage is a filter. */
export function Pipeline({ rows, now, stage, onStage }: { rows: LeadRow[]; now: string | null; stage: Stage | "all"; onStage: (s: Stage | "all") => void }) {
  const { state } = useStore();
  const count = (k: Stage) => rows.filter((r) => r.stage === k).length;
  const counts = MAIN.map(count);
  const max = Math.max(1, ...counts);
  const today = now ? outreachToday(state, now) : null;
  const due = now ? dueFollowUps(state, now).length : 0;
  const funnel = now ? outreachFunnel(state, now) : null;
  const t = funnel?.total;

  // The band: thick where there are many, thin where few, smoothed between stages.
  const W = 1000, H = 150, cy = 75, seg = W / MAIN.length;
  const half = counts.map((c) => 10 + 56 * Math.sqrt(c / max));
  const xs = MAIN.map((_, i) => (i + 0.5) * seg);
  const curve = (sign: 1) => {
    let d = `M0 ${cy - sign * half[0]}`;
    xs.forEach((x, i) => {
      const prevX = i ? xs[i - 1] : 0, prevH = i ? half[i - 1] : half[0];
      const mid = (prevX + x) / 2;
      d += ` C${mid} ${cy - sign * prevH} ${mid} ${cy - sign * half[i]} ${x} ${cy - sign * half[i]}`;
    });
    return `${d} L${W} ${cy - sign * half[MAIN.length - 1]}`;
  };
  const top = curve(1);
  // The bottom edge runs back from right to left: rebuild it reversed.
  const bottomPts = [`L${W} ${cy + half[MAIN.length - 1]}`];
  for (let i = MAIN.length - 1; i >= 0; i--) {
    const nextX = i ? xs[i - 1] : 0, nextH = i ? half[i - 1] : half[0];
    const mid = (xs[i] + nextX) / 2;
    bottomPts.push(`L${xs[i]} ${cy + half[i]}`, `C${mid} ${cy + half[i]} ${mid} ${cy + nextH} ${nextX} ${cy + nextH}`);
  }
  const band = `${top} ${bottomPts.join(" ")} Z`;
  const sel = MAIN.indexOf(stage as Stage);

  const notes: Record<string, string> = {
    found: "to look at",
    contact: !today ? "to reach out to" : !today.goal ? `${today.count} reached today` : today.count >= today.goal ? "Goal hit today" : `${today.goal - today.count} owners left today`,
    waiting: due ? `${due} ${due === 1 ? "nudge" : "nudges"} due` : "waiting on owners",
    interested: "said yes: start the deal",
    deal: "tours, offers and leases",
  };

  return (
    <section className="hn-flow" aria-label="Your leads by stage">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="hn-fl" x1="0" x2="1"><stop offset="0" stopColor="#9fdcc3" /><stop offset=".55" stopColor="#19b884" /><stop offset="1" stopColor="#0b5d43" /></linearGradient>
          <clipPath id="hn-band"><path d={band} /></clipPath>
        </defs>
        <path d={band} fill="url(#hn-fl)" />
        {sel >= 0 ? <rect x={sel * seg} y="0" width={seg} height={H} fill="#ffd45e" opacity=".55" clipPath="url(#hn-band)" /> : null}
        <g stroke="var(--paper, #f4f6f3)" strokeWidth="3">{MAIN.slice(1).map((_, i) => <path key={i} d={`M${(i + 1) * seg} 0v${H}`} />)}</g>
      </svg>
      <div className="hn-flow-l">
        {MAIN.map((k, i) => {
          const st = STAGES.find((s) => s.key === k)!;
          return (
            <button key={k} type="button" aria-pressed={stage === k} onClick={() => onStage(stage === k ? "all" : k)}>
              <b>{counts[i]}</b><span>{st.label}</span><small>{notes[k]}</small>
            </button>
          );
        })}
      </div>
      <div className="hn-side">
        <span>Also: <button type="button" aria-pressed={stage === "standby"} onClick={() => onStage(stage === "standby" ? "all" : "standby")}>{count("standby")} on standby</button> (houses coming free)</span>
        <span><button type="button" aria-pressed={stage === "closed"} onClick={() => onStage(stage === "closed" ? "all" : "closed")}>{count("closed")} not a fit</button></span>
        {stage !== "all" ? <span><button type="button" onClick={() => onStage("all")}>Show every stage</button></span> : null}
        {funnel && t ? (
          <details>
            <summary>Last {FUNNEL_DAYS} days: <b>{t.contacted} contacted · {t.replied} replied · {t.saw} saw the house · {t.signed} signed</b></summary>
            {funnel.rows.length ? (
              <table>
                <caption className="sr-only">Owners contacted since {fmtDate(funnel.from)}, by city</caption>
                <thead><tr><th scope="col">City</th><th scope="col">Contacted</th><th scope="col">Replied</th><th scope="col">Saw it</th><th scope="col">Signed</th></tr></thead>
                <tbody>
                  {[...funnel.rows, ...(funnel.rows.length > 1 ? [t] : [])].map((r) => (
                    <tr key={r.area} style={r === t ? { fontWeight: 800 } : undefined}>
                      <td>{r === t ? "All cities" : r.area}</td><td>{r.contacted}</td><td>{r.replied}{pct(r.replied, r.contacted)}</td><td>{r.saw}</td><td>{r.signed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="faint mt-1 text-[12.5px]">No owners contacted in the last {FUNNEL_DAYS} days yet.</p>}
          </details>
        ) : null}
      </div>
    </section>
  );
}

/** Owners reached today: toward your daily goal, or with no limit toward your best day, and the streak. */
export function TodayLine({ now }: { now: string | null }) {
  const { state } = useStore();
  if (!now) return null;
  const { count, goal } = outreachToday(state, now);
  const streak = outreachStreak(state, now, goal);
  // The bar's end: your goal, or with no limit your best day (at least 20, and past today's count).
  const end = goal || Math.max(20, streak.bestDay, count + 1);
  const label = goal ? `${count} of ${goal} owners` : `${count} ${count === 1 ? "owner" : "owners"}`;
  return (
    <section className="hn-todayline" aria-label="Owners contacted today">
      <div>
        <p className="hn-eyebrow">Owners reached · today</p>
        <b>{label}</b>
        <GoalPicker />
      </div>
      {end <= 30 ? (
        <div className="hn-ticks" style={{ gridTemplateColumns: `repeat(${end}, minmax(0, 1fr))` }} role="progressbar" aria-valuemin={0} aria-valuemax={end} aria-valuenow={count} aria-label="Owners contacted today">
          {Array.from({ length: end }, (_, i) => <i key={i} className={i < count ? "on" : i === count ? "now" : ""} />)}
        </div>
      ) : (
        <div className="hn-meter" role="progressbar" aria-valuemin={0} aria-valuemax={end} aria-valuenow={count} aria-label="Owners contacted today">
          <i style={{ width: `${Math.min(100, (count / end) * 100)}%` }} />
        </div>
      )}
      <span className="hn-streak" title={streak.best > streak.days ? `Best: ${streak.best} days` : undefined}>
        {streak.days ? `${streak.days}-day streak${streak.hitToday ? "" : ": keep it going"}`
          : !goal && streak.bestDay ? `Best day: ${streak.bestDay} owners`
          : goal ? `Message ${goal} owners today` : "Message as many owners as you can"}
      </span>
    </section>
  );
}
