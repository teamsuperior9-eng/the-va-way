"use client";

// The member app's building blocks: icons, the progress ring, page and section titles, empty
// states, the segmented control and date tiles. Styles live in app/(member)/member.css.

import { useEffect, useState } from "react";

const PATHS = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  wallet: "M4 7a2 2 0 0 1 2-2h11v4M4 7v11a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H6a2 2 0 0 1-2-2zM16 14.5h.01",
  wrench: "M14.7 6.3a4 4 0 0 0-5.4 5.2L3.6 17.2a1.9 1.9 0 0 0 2.7 2.7L12 14.2a4 4 0 0 0 5.2-5.4l-2.4 2.4-2.3-.4-.4-2.3z",
  chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12zM8.5 12h.01M12 12h.01M15.5 12h.01",
  house: "M3 11 12 4l9 7M5 9.5V20h14V9.5M10 20v-5h4v5",
  file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4",
  pen: "M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17zM14 7l3 3",
  key: "M15 7a4 4 0 1 1-3.9 4.9L4 19v2h3v-2h2v-2h2l1.1-1.1A4 4 0 0 1 15 7zM16 8.5h.01",
  truck: "M3 6h11v10H3zM14 9h4l3 3v4h-7M7.5 18.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM18.5 18.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z",
  broom: "M14 4l-4.5 8M7 13h7l2 7H5zM9 17v3M12 17v3",
  check: "M5 12.5l4.5 4.5L19 7.5",
  checkCircle: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM8 12.5l2.7 2.7L16 9.8",
  right: "M9 6l6 6-6 6",
  left: "M15 6l-6 6 6 6",
  phone: "M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z",
  alert: "M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  send: "M4 12 20 4l-4 16-4-7zM12 13l8-9",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  calendar: "M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4",
  list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  out: "M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3",
  menu: "M4 7h16M4 12h16M4 17h16",
  plus: "M12 5v14M5 12h14",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01",
  bank: "M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18",
  card: "M3 6h18v12H3zM3 10h18M7 15h3",
  cash: "M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6 10v.01M18 14v.01",
  box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
} as const;

export type MIconName = keyof typeof PATHS;

export function MIcon({ name, size = 20, stroke = 2, className }: { name: MIconName; size?: number; stroke?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={PATHS[name]} />
    </svg>
  );
}

/** True one frame after mount, so CSS transitions can run from their start state. */
export function useMounted() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(t);
  }, []);
  return on;
}

/** A progress ring that sweeps in. `light` for dark backgrounds. */
export function Ring({ value, size = 72, stroke = 7, color = "var(--acc)", track = "#e6eeea", glow, children, label }: {
  value: number; size?: number; stroke?: number; color?: string; track?: string; glow?: boolean; children?: React.ReactNode; label?: string;
}) {
  const on = useMounted();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative flex-none" style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90 overflow-visible" aria-hidden="true" style={glow ? { filter: `drop-shadow(0 0 6px ${color === "#ffffff" ? "rgba(255,255,255,.55)" : color})` } : undefined}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          className="mp-ring-arc" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={on ? c * (1 - v) : c}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-none">{children}</div>
    </div>
  );
}

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mp-rise flex items-end justify-between gap-3 pt-1">
      <div className="min-w-0">
        <h1 className="mp-title text-[28px] lg:text-[32px]">{title}</h1>
        {subtitle ? <p className="mt-1 text-[14px] text-[var(--muted)]">{subtitle}</p> : null}
      </div>
      {right}
    </div>
  );
}

export function SectionTitle({ children, action, id }: { children: React.ReactNode; action?: React.ReactNode; id?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-0.5" id={id}>
      <h2 className="mp-section">{children}</h2>
      {action}
    </div>
  );
}

/** An empty state: the icon floats inside two slowly turning orbits. */
export function EmptyState({ icon, title, text, action, tone = "g" }: { icon: MIconName; title: string; text: React.ReactNode; action?: React.ReactNode; tone?: "g" | "y" | "b" }) {
  const color = tone === "y" ? "#c9971a" : tone === "b" ? "#2b45a8" : "#119a6c";
  return (
    <div className="mp-card mp-rise flex flex-col items-center px-6 py-9 text-center">
      <div className="relative mb-2 flex h-24 w-24 items-center justify-center" aria-hidden="true">
        <svg viewBox="0 0 96 96" className="mp-spin absolute inset-0" style={{ color, opacity: 0.3 }}>
          <circle cx="48" cy="48" r="44" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 7" />
          <circle cx="48" cy="4" r="3.2" fill="currentColor" />
        </svg>
        <svg viewBox="0 0 96 96" className="mp-spin rev absolute inset-3" style={{ color, opacity: 0.22 }}>
          <circle cx="48" cy="48" r="44" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 9" />
          <circle cx="92" cy="48" r="3" fill="currentColor" />
        </svg>
        <div className={`mp-float mp-ico ${tone} h-14 w-14 !rounded-[18px] shadow-[0_12px_24px_-14px_rgba(11,93,67,0.7)]`}><MIcon name={icon} size={26} /></div>
      </div>
      <h3 className="text-[16px]">{title}</h3>
      <p className="mt-1 max-w-[300px] text-[13.5px] text-[var(--muted)]">{text}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** Two to four options with a sliding pill. */
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { id: T; label: string; count?: number }[]; label: string }) {
  const i = Math.max(0, options.findIndex((o) => o.id === value));
  return (
    <div className="mp-seg" role="group" aria-label={label}>
      <span className="mp-seg-pill" style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${i * 100}%)` }} aria-hidden="true" />
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)} className="mp-tap">
          {o.label}
          {typeof o.count === "number" ? <span className={`mp-num rounded-full px-1.5 text-[11px] ${o.id === value ? "bg-[var(--mint)] text-[var(--acc-ink)]" : "bg-white/70"}`}>{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A calendar tile: "DEC / 1". */
export function DateTile({ day, tone }: { day: string; tone?: "g" | "r" | "y" }) {
  const bg = tone === "g" ? "bg-[var(--acc)] text-white border-[var(--acc)]" : tone === "r" ? "bg-[var(--red)] text-white border-[var(--red)]" : tone === "y" ? "bg-[var(--gold-l)] border-[#f0d878]" : "bg-[#f3f7f5] border-[#e3e9e6]";
  return (
    <div className={`w-12 flex-none rounded-[16px] border py-1.5 text-center ${bg}`} aria-hidden="true">
      <div className="text-[10px] font-bold uppercase tracking-[.06em] opacity-80">{MON[Number(day.slice(5, 7)) - 1]}</div>
      <div className="mp-num text-[18px] font-extrabold leading-tight">{Number(day.slice(8, 10))}</div>
    </div>
  );
}

/** A small status pill with a dot; `live` makes the dot pulse. */
export function Pill({ children, tone = "", live }: { children: React.ReactNode; tone?: string; live?: boolean }) {
  return (
    <span className={`chip ${tone}`}>
      <span className={`mp-dot ${live ? "live" : ""}`} aria-hidden="true"><i /><i /></span>
      {children}
    </span>
  );
}

/** Whole dollars, or cents when there are some. */
export const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
