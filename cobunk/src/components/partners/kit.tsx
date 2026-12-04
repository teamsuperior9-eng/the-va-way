"use client";

// Referral network: the shared pieces of its three screens (partners, agency calls, caseworker portal).
// The styles live in app/(app)/partners/referral.css (pp-*).

import { useEffect, useRef } from "react";
import { addDays, dayString } from "@/lib/ops";
import type { Agency, AgencyCall, AgencyKind, AppState, Person } from "@/lib/types";
import { Icon } from "@/components/Icon";

export const KIND: Record<AgencyKind, { label: string; color: string; soft: string }> = {
  government: { label: "Government", color: "#3b6fe0", soft: "#e4ebfc" },
  health: { label: "Hospital", color: "#e0566a", soft: "#fde4e7" },
  nonprofit: { label: "Nonprofit", color: "#119a6c", soft: "#ddf1e8" },
  jobs: { label: "Job center", color: "#d99a12", soft: "#fff1cc" },
  faith: { label: "Faith group", color: "#8a5cf0", soft: "#eee6fe" },
};
/** Government agencies first: they refer more often, and their clients usually have steady income. */
export const KIND_ORDER: AgencyKind[] = ["government", "health", "nonprofit", "jobs", "faith"];

export const LIST: Record<Agency["providerList"], string> = { not_asked: "Not asked yet", applied: "Applied", approved: "Approved" };
export const LIST_ORDER: Agency["providerList"][] = ["not_asked", "applied", "approved"];

/** The road from an agency you haven't called to one that refers people, and where each call outcome sits on it. */
export const PATH = [
  { key: "new", label: "Not called" },
  { key: "reached", label: "Reached out" },
  { key: "talked", label: "Talked" },
  { key: "meeting", label: "Meeting" },
  { key: "partner", label: "Partner" },
] as const;
const STEP: Record<AgencyCall, number> = { not_called: 0, voicemail: 1, call_back: 1, talked: 2, meeting: 3, partner: 4, not_now: -1 };
/** 0 to 4 along PATH, or -1 for "not now". */
export const pathStep = (c: AgencyCall) => STEP[c];

export function initials(name: string) {
  const words = name.split(/\s+/).filter((w) => /^[A-Za-z0-9]/.test(w) && !/^(of|the|and|for|at|in)$/i.test(w));
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

const FACE = ["#119a6c", "#3b6fe0", "#d99a12", "#e0566a", "#8a5cf0", "#0f8fa8", "#c2671b"];
export function faceColor(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return FACE[h % FACE.length];
}

/** Beds that are open, or open within two weeks (a turnover that's ready, or a house launching), with no one matched yet. */
export function bedsSoon(state: AppState) {
  const soon = addDays(dayString(new Date()), 14);
  return state.houses.flatMap((h) => {
    const l = state.launches.find((x) => x.houseId === h.id && x.status === "active");
    return h.rooms.flatMap((r) => r.beds.filter((b) => !b.matchedId && (b.status === "open" || (b.status === "turnover" && (b.readyOn ?? "") <= soon) || (b.status === "setup" && (l?.fields.openDate ?? "9") <= soon))).map((b) => ({ h, b })));
  });
}

/** An agency's mark: its initials inside a ring that fills as the relationship grows. */
export function AgencyMark({ a, size = 46 }: { a: Pick<Agency, "name" | "kind" | "call">; size?: number }) {
  const k = KIND[a.kind];
  const step = pathStep(a.call);
  const r = 21;
  const c = 2 * Math.PI * r;
  const frac = step < 0 ? 0 : step / 4;
  return (
    <svg className="pp-mark" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="17" fill={k.soft} />
      <circle cx="24" cy="24" r={r} fill="none" stroke="#e4ebe7" strokeWidth="3" />
      {frac > 0 ? <circle cx="24" cy="24" r={r} fill="none" stroke={k.color} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${c * frac} ${c}`} transform="rotate(-90 24 24)" /> : null}
      <text x="24" y="28.4" textAnchor="middle" fontSize="13" fontWeight="800" fill={k.color} fontFamily="var(--font-head)">{initials(a.name)}</text>
    </svg>
  );
}

/** Overlapping initials for a few caseworkers. */
export function Faces({ people, max = 4 }: { people: Pick<Person, "id" | "name">[]; max?: number }) {
  if (!people.length) return <span className="pp-faces none">No caseworkers yet</span>;
  return (
    <span className="pp-faces" title={people.map((p) => p.name).join(", ")}>
      {people.slice(0, max).map((p) => <span key={p.id} className="pp-face" style={{ background: faceColor(p.name) }} aria-hidden="true">{initials(p.name)}</span>)}
      {people.length > max ? <span className="pp-face more" aria-hidden="true">+{people.length - max}</span> : null}
      <span className="sr-only">{people.length} {people.length === 1 ? "caseworker" : "caseworkers"}</span>
    </span>
  );
}

/** Five small dots: how far along the road an agency is. */
export function PathDots({ call, color }: { call: AgencyCall; color: string }) {
  const s = pathStep(call);
  return (
    <span className="pp-dots" aria-hidden="true">
      {PATH.map((p, i) => <i key={p.key} className={i <= s ? "on" : ""} style={i <= s ? { background: color } : undefined} />)}
    </span>
  );
}

/** A panel that slides in from the right (from the bottom on phones). Escape or the shade closes it. */
export function Drawer({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    ref.current?.scrollTo({ top: 0 });
    ref.current?.focus({ preventScroll: true });
    return () => { window.removeEventListener("keydown", key); back?.focus?.(); };
  }, [open, onClose]);
  return (
    <>
      <div className={`pp-shade ${open ? "on" : ""}`} onClick={onClose} aria-hidden="true" />
      <aside ref={ref} className={`pp-drawer ${open ? "on" : ""}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} inert={!open}>
        <button className="pp-x" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
        {children}
      </aside>
    </>
  );
}
