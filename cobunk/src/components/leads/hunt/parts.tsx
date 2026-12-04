"use client";

// Small shared parts of Find leads and Leads: the clock, a house drawing for listings without
// photos, and a few counts.

import { useId, useState, useSyncExternalStore } from "react";
import type { AppState } from "@/lib/types";
import { addDays, dayString } from "@/lib/ops";

/** The time to the minute, in the browser only (the server has no time zone), so counts roll over at midnight. */
const minuteNow = () => new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
function everyMinute(cb: () => void) {
  const t = setInterval(cb, 60_000);
  return () => clearInterval(t);
}
export const useMinute = () => useSyncExternalStore(everyMinute, minuteNow, () => null);

export function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const SKIES = [["#f7c27a", "#e98c6b"], ["#9fd3e6", "#5b9bb3"], ["#c9b8e8", "#7d6aa8"], ["#f2d6a8", "#d39a5e"], ["#bfe0d2", "#5fa58c"], ["#f4b6a6", "#c9727a"]];
const ROOFS = ["#7a3f2e", "#3e5560", "#3b3f5c", "#5b4636", "#2f5d55", "#6b3a4a"];
const WALLS = ["#fdf6ea", "#f5efe4", "#fbf4ec", "#fff8f0"];

/** A drawn house, its colors picked from `seed` so each listing keeps its own. Decoration only. */
export function HouseArt({ seed, dim = false }: { seed: string; dim?: boolean }) {
  const id = useId().replace(/:/g, "");
  const h = hashOf(seed);
  const [a, b] = SKIES[h % SKIES.length];
  const roof = ROOFS[(h >> 3) % ROOFS.length];
  const wall = WALLS[(h >> 6) % WALLS.length];
  const wide = (h >> 9) % 2 === 0;
  const sun = (h >> 11) % 3 !== 0;
  return (
    <svg viewBox="0 0 300 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" style={dim ? { filter: "grayscale(.7)" } : undefined}>
      <defs><linearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={a} /><stop offset=".75" stopColor={b} /></linearGradient></defs>
      <rect width="300" height="300" fill={`url(#s${id})`} />
      {sun ? <circle cx={200 + (h % 60)} cy={58 + ((h >> 4) % 30)} r="26" fill="#ffe7a8" opacity=".85" /> : null}
      <path d="M0 205 Q80 182 150 200 T300 192 V300 H0Z" fill="#2e5b4f" />
      <path d="M0 232 Q110 214 200 230 T300 226 V300 H0Z" fill="#244b42" opacity=".8" />
      {wide ? (
        <g transform="translate(62 96)">
          <rect x="0" y="44" width="176" height="96" fill={wall} />
          <path d="M-10 50 L88 -4 L186 50" fill={roof} />
          <rect x="18" y="68" width="36" height="30" rx="3" fill="#ffd45e" />
          <rect x="122" y="68" width="36" height="30" rx="3" fill="#ffd45e" />
          <rect x="72" y="88" width="32" height="52" rx="3" fill={roof} />
        </g>
      ) : (
        <g transform="translate(78 84)">
          <path d="M0 64 L72 10 L144 64 V152 H0Z" fill={wall} />
          <path d="M-10 70 L72 2 L154 70" fill="none" stroke={roof} strokeWidth="12" strokeLinejoin="round" />
          <rect x="18" y="86" width="28" height="26" rx="3" fill="#ffd45e" />
          <rect x="98" y="86" width="28" height="26" rx="3" fill="#ffd45e" />
          <rect x="58" y="100" width="28" height="52" rx="3" fill={roof} />
        </g>
      )}
    </svg>
  );
}

/** The listing's main photo the helper saved (House.photo / FbPost.photo), if any. */
export const photoOf = (...from: (object | undefined)[]): string | undefined => {
  for (const o of from) {
    const p = (o as { photo?: unknown } | undefined)?.photo;
    if (typeof p === "string" && p.startsWith("https://")) return p;
  }
  return undefined;
};

/** The listing's own photo, or the drawn house when there's none (or it won't load). */
export function Picture({ seed, photo, alt = "", dim }: { seed: string; photo?: string; alt?: string; dim?: boolean }) {
  const [broken, setBroken] = useState(false);
  if (!photo || broken) return <HouseArt seed={seed} dim={dim} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={photo} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: dim ? "grayscale(.7)" : undefined }} />;
}

/** Saved this week from a site, day by day (oldest first), from listings and posts that came from it. */
export function savedByDay(s: AppState, now: string, match: (url?: string, site?: string) => boolean, days = 7): number[] {
  const today = dayString(new Date(now));
  const keys = Array.from({ length: days }, (_, i) => addDays(today, i - days + 1));
  const out = keys.map(() => 0);
  const bump = (day: string) => { const i = keys.indexOf(day); if (i >= 0) out[i]++; };
  for (const h of s.houses) if (match(h.listingUrl)) bump(dayString(new Date(h.createdAt)));
  // A post with no site is a Facebook post.
  for (const p of s.posts) if (!p.leadId && match(p.url, p.site ?? "facebook")) bump(p.foundOn.slice(0, 10));
  return out;
}

/** A small line of the last days' counts. */
export function Spark({ data }: { data: number[] }) {
  const max = Math.max(1, ...data);
  const pts = data.map((v, i) => `${(i / Math.max(1, data.length - 1)) * 118 + 1},${24 - (v / max) * 20}`).join(" ");
  return <svg width="120" height="26" viewBox="0 0 120 26" aria-hidden="true"><polyline points={pts} fill="none" stroke="#119a6c" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
