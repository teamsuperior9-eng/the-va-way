"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Bed, House, HouseStatus, LeadSource, LeadStatus, Person, PersonRole } from "@/lib/types";
import { dayString, OUTCOME_LABEL } from "@/lib/ops";

export { money } from "@/lib/deal-math";

/** "2 hours ago", "yesterday", "Nov 20". */
export function ago(iso?: string, now = Date.now()) {
  if (!iso) return "never";
  const t = new Date(iso).getTime();
  const s = Math.round((now - t) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} hours ago`;
  if (s < 172800) return "yesterday";
  if (s < 7 * 86400) return `${Math.round(s / 86400)} days ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export { dayString } from "@/lib/ops";

/** "Dec 20" from yyyy-mm-dd (local date, no time-zone slip). */
export function fmtDate(d?: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d ?? "");
  if (!m) return d ?? "";
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12).toLocaleDateString("en-US", opts);
}

export function dueLabel(due?: string, today = dayString(new Date())) {
  if (!due) return { text: "No date", tone: "" };
  if (due < today) return { text: "Overdue", tone: "r" };
  if (due === today) return { text: "Today", tone: "y" };
  const d = new Date(due + "T12:00:00Z");
  return { text: d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }), tone: "" };
}

export const HOUSE_STATUS: Record<HouseStatus, { label: string; tone: string }> = {
  lead: { label: "Lead", tone: "" },
  deal: { label: "In a deal", tone: "b" },
  launching: { label: "Launching", tone: "y" },
  open: { label: "Open beds", tone: "g" },
  full: { label: "Full", tone: "dark" },
};

export const LEAD_TONE: Record<LeadStatus, string> = {
  new: "",
  no_answer: "",
  voicemail: "",
  call_back: "y",
  interested: "g",
  not_interested: "r",
  deal: "b",
};

export const SOURCE_LABEL: Record<LeadSource, string> = {
  listing: "Rental listing",
  facebook: "Facebook",
  mailer: "Mailer reply",
  records: "County records",
  referral: "Referral",
  other: "Other",
};

export const ROLE_LABEL: Record<PersonRole, string> = {
  owner_lead: "Owner lead",
  landlord: "Landlord",
  member: "Member",
  applicant: "Applicant",
  caseworker: "Caseworker",
  team: "Team",
};

export function LeadChip({ status }: { status: LeadStatus }) {
  return <span className={`chip ${LEAD_TONE[status]}`}>{OUTCOME_LABEL[status]}</span>;
}

export function HouseChip({ status }: { status: HouseStatus }) {
  const s = HOUSE_STATUS[status];
  return <span className={`chip ${s.tone}`}>{s.label}</span>;
}

export function PersonLink({ p }: { p?: Person }) {
  if (!p) return <span className="faint">No one yet</span>;
  return (
    <Link href={`/people/${p.id}`} className="font-semibold underline decoration-[#cfe0d8] underline-offset-4 hover:decoration-[var(--acc)]">
      {p.name}
    </Link>
  );
}

export function HouseLink({ h }: { h?: House }) {
  if (!h) return <span className="faint">No house</span>;
  return (
    <Link href={`/houses/${h.id}`} className="font-semibold underline decoration-[#cfe0d8] underline-offset-4 hover:decoration-[var(--acc)]">
      {h.address}
    </Link>
  );
}

/** One window per bed: lit when filled, pulsing when open. */
export function Windows({ beds, size = 14, light = false }: { beds: Bed[]; size?: number; light?: boolean }) {
  if (!beds.length) return <span className="faint text-sm">No beds yet</span>;
  return (
    <span className="inline-flex flex-wrap gap-[5px]" aria-label={`${beds.filter((b) => b.status === "filled").length} of ${beds.length} beds filled`}>
      {beds.map((b) => (
        <span
          key={b.id}
          title={`Bed ${b.label}: ${b.status === "filled" ? "filled" : b.matchedId ? "matched, moving in" : b.status === "setup" ? "not open yet" : b.status === "turnover" ? "turning over" : "open"}${b.late ? ", rent late" : ""}`}
          className={`win ${b.status === "filled" ? "lit" : b.status === "open" ? "open" : b.status === "setup" ? "setup" : "turn"} ${b.late ? "late" : ""} ${light && b.status === "turnover" ? "lightbg" : ""}`}
          style={{ width: size }}
        />
      ))}
    </span>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "g" | "y" | "r" }) {
  const color = tone === "g" ? "var(--acc-ink)" : tone === "r" ? "#9b1c1c" : tone === "y" ? "var(--gold-ink)" : "var(--ink)";
  return (
    <div className="card flex flex-col gap-1 !p-4">
      <div className="text-[11.5px] font-bold uppercase tracking-[.08em] text-[#7a888c]">{label}</div>
      <div className="h text-[24px] sm:text-[28px]" style={{ color }}>{value}</div>
      {sub ? <div className="muted text-[13px]">{sub}</div> : null}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-[18px] border border-dashed border-[#cfdad5] p-8 text-center">
      <span className="win open" style={{ width: 22 }} aria-hidden="true" />
      <div className="h text-[16px]">{title}</div>
      {children ? <div className="muted max-w-[46ch] text-sm">{children}</div> : null}
    </div>
  );
}

/** Small toast that disappears on its own. */
export function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((m: string) => {
    setMsg(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 3600);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const node = msg ? (
    <div className="toast" role="status" aria-live="polite">
      {msg}
    </div>
  ) : null;
  return { show, node };
}

/** Number input that keeps typing smooth and reports numbers. */
export function NumberField({ label, value, onChange, prefix, suffix, step, min = 0, hint }: { label: string; value: number; onChange: (n: number) => void; prefix?: string; suffix?: string; step?: number; min?: number; hint?: string }) {
  return (
    <label className="field">
      {label}
      <span className="relative flex items-center">
        {prefix ? <span className="pointer-events-none absolute left-3 text-sm font-semibold text-[#7a888c]">{prefix}</span> : null}
        <input
          className="input"
          type="number"
          inputMode="decimal"
          min={min}
          step={step ?? 1}
          value={Number.isFinite(value) ? value : 0}
          onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
          style={{ paddingLeft: prefix ? 24 : undefined, paddingRight: suffix ? 44 : undefined }}
        />
        {suffix ? <span className="pointer-events-none absolute right-3 text-sm font-semibold text-[#7a888c]">{suffix}</span> : null}
      </span>
      {hint ? <span className="text-[12px] font-medium text-[#7a888c]">{hint}</span> : null}
    </label>
  );
}

export function TextField({ label, value, onChange, placeholder, type = "text", hint, required }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; hint?: string; required?: boolean }) {
  return (
    <label className="field">
      <span>
        {label}
        {required ? <span className="text-[var(--acc)]"> *</span> : null}
      </span>
      <input className="input" type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} required={required} />
      {hint ? <span className="text-[12px] font-medium text-[#7a888c]">{hint}</span> : null}
    </label>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T | ""; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset className="field border-0 p-0">
      <legend className="mb-[6px]">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={`btn sm ${value === o.value ? "pri" : ""}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
