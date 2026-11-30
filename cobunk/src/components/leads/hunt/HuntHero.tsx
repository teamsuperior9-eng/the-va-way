"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { leadRows, outreachToday, type LeadRow } from "@/lib/leads";
import { outreachStreak } from "@/lib/scoreboard";
import { dueFollowUps } from "@/lib/follow-ups";
import { addDays, dayString } from "@/lib/ops";
import { areaName, siteSearchOf } from "@/lib/site-search";
import { money } from "@/components/ui";
import { hashOf, useMinute } from "./parts";
import { freshRows } from "./FreshFinds";
import { GoalPicker } from "./GoalPicker";

const FLOW = ["Search the sites", "Save a listing", "Run the deal check", "Private owners only", "Message owners every day"];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Find leads, top: today's new finds, the owners-reached ring (toward your daily goal, or your best day), and the search areas as a radar with the new finds on it. */
export function HuntHero() {
  const { state } = useStore();
  const now = useMinute();
  const search = siteSearchOf(state);
  const today = now ? dayString(new Date(now)) : "";
  const waiting = freshRows(leadRows(state), now);
  const dayOf = (at: string) => (at.length === 10 ? at : dayString(new Date(at)));
  const fresh = now ? waiting.filter((r) => dayOf(r.at) >= addDays(today, -1)) : [];
  const shown = fresh.length ? fresh : waiting;
  const whoOf = (r: LeadRow) => r.post?.who ?? (r.house?.listing?.contactKind ? "agent" : r.lead ? "owner" : undefined);
  const works = shown.filter((r) => r.check.tone === "g" && whoOf(r) !== "agent");
  const owners = shown.filter((r) => whoOf(r) === "owner").length;
  const { count, goal } = now ? outreachToday(state, now) : { count: 0, goal: 0 };
  const streak = now ? outreachStreak(state, now, goal) : null;
  const due = now ? dueFollowUps(state, now).length : 0;
  const left = Math.max(0, goal - count);
  // With no limit the ring fills toward your best day so far.
  const best = streak?.bestDay ?? 0;
  const fill = goal ? count / goal : count ? count / Math.max(best, count) : 0;
  const headline = goal
    ? left ? `${plural(left, "more owner")} today` : `${plural(count, "owner")} today. Goal hit!`
    : !count ? "No owners messaged yet today"
    : best && count < best ? `${plural(count, "owner")} today. ${best - count + 1} more beats your best day.`
    : best && count > best ? `${plural(count, "owner")} today. Your best day yet!`
    : `${plural(count, "owner")} today`;
  const C = 2 * Math.PI * 50;
  const where = search.areas.slice(0, 2).map(areaName).join(" & ");

  const title = fresh.length
    ? `${plural(fresh.length, "new house", "new houses")} since yesterday.`
    : waiting.length ? `${plural(waiting.length, "new house", "new houses")} waiting for you.`
    : search.areas.length ? "Your search is set. Let's find houses." : "Set your search, then find houses.";
  const steps = [search.areas.length > 0, state.posts.length + state.leads.length > 0, works.length > 0 || state.leads.length > 0, owners > 0 || state.leads.length > 0, count > 0];

  return (
    <section className="hn-hunt" aria-label="Today's hunt">
      <div className="hn-hunt-in">
        <div>
          <p className="hn-eyebrow" style={{ color: "#4fd1a1" }}>Today&apos;s hunt{where ? ` · ${where}` : ""}</p>
          <h2>{title}</h2>
          <p className="hn-lede">
            {shown.length ? (
              <><b>{plural(works.length, "passes", "pass")}</b> the deal check{owners ? <>, and <b>{plural(owners, "is", "are")} from a private owner</b></> : null}. Look at each one, then message the owner.</>
            ) : search.areas.length ? (
              <>Open your search on Zillow or Facebook from <Link className="underline" href="/leads/search">What to look for</Link>. The CoBunk helper saves each listing here with one click.</>
            ) : (
              <>Add the cities you lease in under <Link className="underline" href="/leads/search">What to look for</Link>. Each site then opens already set to the book&apos;s search.</>
            )}
          </p>
          <div className="hn-today">
            <div className="hn-ring">
              <svg width="116" height="116" aria-hidden="true">
                <defs><linearGradient id="hn-rg"><stop offset="0" stopColor="#ffd45e" /><stop offset="1" stopColor="#4fd1a1" /></linearGradient></defs>
                <circle cx="58" cy="58" r="50" fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="10" />
                <circle cx="58" cy="58" r="50" fill="none" stroke="url(#hn-rg)" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - Math.min(1, fill))} />
              </svg>
              <div className="hn-ring-n" role="img" aria-label={goal ? `${count} of ${goal} owners contacted today` : `${count} owners contacted today`}><b>{count}</b><span>{goal ? `of ${goal} owners` : count === 1 ? "owner today" : "owners today"}</span></div>
            </div>
            <div className="hn-today-t">
              <b>{headline}</b>
              <p>Reach as many owners as you can. About 9 in 10 say no or never reply, so every message is another shot at a yes.</p>
              <div className="hn-pills">
                <GoalPicker dark />
                {streak?.days ? <span className="hn-pill">{streak.days}-day streak</span> : null}
                {due ? <Link className="hn-pill" href="/leads?stage=waiting">{plural(due, "nudge")} due</Link> : null}
                <Link className="btn gold sm" href="/leads?stage=contact">Message the next owner</Link>
              </div>
            </div>
          </div>
        </div>
        <Radar areas={search.areas.map(areaName)} pins={shown.slice(0, 9).map((r) => ({ id: r.key, label: `${r.title}${r.rent ? ` · ${money(r.rent)}` : ""}`, tone: whoOf(r) === "agent" ? "grey" : r.check.tone === "g" ? "gold" : "new" }))} />
      </div>
      <ol className="hn-rail" aria-label="The book's steps">
        {FLOW.map((t, i) => <li key={t} className={steps[i] ? "done" : ""}>{t}</li>)}
      </ol>
    </section>
  );
}

/** The search areas as rings, and each new find as a pin (placed by its id, so it stays put). */
function Radar({ areas, pins }: { areas: string[]; pins: { id: string; label: string; tone: "gold" | "new" | "grey" }[] }) {
  const cx = 230, cy = 165;
  const spots = pins.map((p, i) => {
    const h = hashOf(p.id);
    const a = ((h % 360) * Math.PI) / 180;
    const r = 38 + ((h >> 9) % 105);
    return { ...p, x: cx + Math.cos(a) * r * 1.25, y: cy + Math.sin(a) * r * 0.9, i };
  });
  const labels = new Set(spots.filter((s) => s.tone === "gold").slice(0, 2).concat(spots.filter((s) => s.tone !== "gold").slice(0, 1)).map((s) => s.id));
  const fill = { gold: "#ffd45e", new: "#4fd1a1", grey: "#8aa6a3" };
  const AREA_AT = [[cx - 34, cy + 4], [cx + 90, cy + 128], [cx - 160, cy - 110], [cx + 96, cy - 118]];
  return (
    <div className="hn-radar" aria-hidden="true">
      <svg viewBox="0 0 460 340">
        <defs><linearGradient id="hn-sw" x1="0" x2="1"><stop offset="0" stopColor="#4fd1a1" stopOpacity="0" /><stop offset="1" stopColor="#4fd1a1" stopOpacity=".5" /></linearGradient></defs>
        <g fill="none" stroke="rgba(255,255,255,.12)">
          <circle cx={cx} cy={cy} r="50" /><circle cx={cx} cy={cy} r="100" /><circle cx={cx} cy={cy} r="150" strokeDasharray="3 6" />
          <path d={`M${cx - 170} ${cy}h340M${cx} ${cy - 150}v300`} strokeDasharray="2 8" />
        </g>
        <g className="hn-sweep"><path d={`M${cx} ${cy} L${cx + 150} ${cy} A150 150 0 0 0 ${cx + 106} ${cy - 106} Z`} fill="url(#hn-sw)" opacity=".55" /></g>
        <g fontFamily="var(--font-head)" fontWeight="800" fontSize="12" fill="rgba(255,255,255,.5)" letterSpacing="1.5">
          {areas.slice(0, 4).map((a, i) => <text key={a} x={AREA_AT[i][0]} y={AREA_AT[i][1]}>{a.split(",")[0].toUpperCase()}</text>)}
        </g>
        <g fontFamily="var(--font-body)" fontSize="11" fontWeight="700">
          {spots.map((s) => (
            <g key={s.id}>
              {s.tone === "gold" ? <g className="hn-blink" style={{ animationDelay: `${s.i * 0.4}s` }}><circle cx={s.x} cy={s.y} r="15" fill="#ffd45e" opacity=".18" /></g> : null}
              <circle cx={s.x} cy={s.y} r={s.tone === "gold" ? 7 : 5} fill={fill[s.tone]} />
              {labels.has(s.id) ? <text x={s.x + (s.x > cx + 80 ? -12 : 12)} y={s.y - 10} textAnchor={s.x > cx + 80 ? "end" : "start"} fill={s.tone === "gold" ? "#fff" : "#b9d3cf"}>{s.label.length > 30 ? `${s.label.slice(0, 29)}…` : s.label}</text> : null}
            </g>
          ))}
        </g>
        <g fontFamily="var(--font-body)" fontSize="11" fill="#a9c7c2">
          <circle cx="40" cy="322" r="5" fill="#ffd45e" /><text x="52" y="326">Works on the deal check</text>
          <circle cx="210" cy="322" r="5" fill="#4fd1a1" /><text x="222" y="326">New</text>
          <circle cx="268" cy="322" r="5" fill="#8aa6a3" /><text x="280" y="326">Listed by an agent</text>
        </g>
      </svg>
    </div>
  );
}
