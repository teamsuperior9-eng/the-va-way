"use client";

// The partner portal's own pieces: the client tracker (six steps on a line), client cards and a
// bottom sheet. Everything else comes from the member app's kit (member/kit.tsx).

import Link from "next/link";
import { useEffect, useRef } from "react";
import { CLIENT_STEPS, shortDay, type PartnerClient, type StepState } from "@/lib/partner-clients";
import { MIcon, Pill, type MIconName } from "@/components/member/kit";

export const STEP_ICON: MIconName[] = ["send", "file", "list", "shield", "pen", "key"];

const STATE_WORD: Record<StepState, string> = { done: "done", now: "in progress", next: "still to come", stopped: "stopped here" };

/** Six steps on a line that fills up to where the client is. `sm` for list cards. */
export function ClientTracker({ c, sm = false }: { c: Pick<PartnerClient, "track" | "step" | "stage">; sm?: boolean }) {
  if (!c.track.length) return null;
  const last = c.track.length - 1;
  const at = c.track.findIndex((s) => s === "now" || s === "stopped");
  const upTo = at < 0 ? (c.track.every((s) => s === "done") ? last : 0) : at;
  const label = `Steps: ${CLIENT_STEPS.map((s, i) => `${s.label} ${STATE_WORD[c.track[i]]}`).join(", ")}.`;
  return (
    <div className={`pp-track ${sm ? "sm" : ""}`} role="img" aria-label={label}>
      <div className="pp-track-line" aria-hidden="true"><i style={{ right: `${100 - (upTo / last) * 100}%` }} /></div>
      {CLIENT_STEPS.map((s, i) => {
        const st = c.track[i];
        return (
          <div key={s.key} className="pp-node" aria-hidden="true">
            <span className={`pp-dot ${st} ${st === "done" ? "mp-pop" : ""}`} style={{ ["--i" as string]: i }}>
              {st === "done" ? <MIcon name="check" size={sm ? 13 : 17} stroke={3} /> : st === "stopped" ? <MIcon name="plus" size={sm ? 12 : 15} stroke={3} className="rotate-45" /> : <MIcon name={STEP_ICON[i]} size={sm ? 12 : 15} stroke={2.2} />}
            </span>
            {sm ? null : <b className={st === "now" || st === "stopped" ? "on" : ""}><span className="sm:hidden">{s.short}</span><span className="hidden sm:inline">{s.label}</span></b>}
          </div>
        );
      })}
    </div>
  );
}

/** The same steps, top to bottom, with what each one means. */
export function VerticalTracker({ c }: { c: PartnerClient }) {
  return (
    <ol className="flex flex-col">
      {CLIENT_STEPS.map((s, i) => {
        const st = c.track[i] ?? "next";
        return (
          <li key={s.key} className={`pp-vstep mp-rise ${st}`} style={{ ["--i" as string]: i }}>
            <span className={`pp-dot ${st}`} aria-hidden="true">
              {st === "done" ? <MIcon name="check" size={17} stroke={3} /> : st === "stopped" ? <MIcon name="plus" size={15} stroke={3} className="rotate-45" /> : <MIcon name={STEP_ICON[i]} size={15} stroke={2.2} />}
            </span>
            <div className="min-w-0 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-[15px]">{s.label}</b>
                {st === "now" ? <Pill tone="g" live>Now</Pill> : st === "done" ? <span className="text-[12px] font-bold text-[var(--acc-ink)]">Done</span> : st === "stopped" ? <Pill tone="r">{c.stage === "withdrew" ? "Withdrew" : "Not approved"}</Pill> : null}
              </div>
              <p className="mt-0.5 text-[13px] text-[var(--muted)]">{s.what}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** One client as a card: name, status, a small tracker and what's next. */
export function ClientCard({ c, i = 0 }: { c: PartnerClient; i?: number }) {
  const next = c.stage === "active" ? (c.needs[0] ? `Still needed: ${c.needs[0]}` : `${CLIENT_STEPS[Math.min(c.step, 5)].label} with the team`) : c.stage === "housed" ? `Moved in${c.movedInOn ? ` ${shortDay(c.movedInOn)}` : ""}${c.near ? ` · ${c.near}` : ""}` : c.status;
  const owed = c.pay.filter((p) => !p.paidAt).length;
  return (
    <Link href={`/partner/clients/${c.id}`} className="mp-card mp-lift mp-rise flex flex-col gap-3 p-4 no-underline" style={{ ["--i" as string]: i }}>
      <div className="flex items-center gap-3">
        <span className={`flex h-11 w-11 flex-none items-center justify-center rounded-full text-[14px] font-extrabold ${c.stage === "housed" ? "bg-[var(--ink)] text-[var(--gold)]" : c.stage === "active" ? "bg-[var(--mint)] text-[var(--acc-ink)]" : "bg-[#eef2f0] text-[#5b6b70]"}`}>{initials(c.name)}</span>
        <div className="min-w-0 flex-1">
          <b className="block truncate text-[15.5px]">{c.name}</b>
          <span className="block truncate text-[12.5px] text-[var(--muted)]">Referred {shortDay(c.sentOn)}{c.moveIn && c.stage === "active" ? ` · move-in ${shortDay(c.moveIn)}` : ""}</span>
        </div>
        <span className={`chip ${c.tone}`}>{c.status}</span>
      </div>
      <ClientTracker c={c} sm />
      <div className="flex items-center gap-2 text-[13px]">
        <MIcon name={c.stage === "active" && c.needs.length ? "info" : c.stage === "housed" ? "key" : "right"} size={15} className={c.stage === "active" && c.needs.length ? "text-[var(--blue-ink)]" : "text-[var(--acc-ink)]"} />
        <span className="min-w-0 flex-1 truncate font-semibold">{next}</span>
        {owed ? <span className="chip y">{owed} to pay</span> : null}
        <MIcon name="right" size={16} className="text-[var(--faint)]" />
      </div>
    </Link>
  );
}

export const initials = (name: string) => name.replace(/^(Ms\.|Mrs\.|Mr\.|Dr\.)\s*/, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/** A bottom sheet on phones, a centred card on bigger screens. Escape or the backdrop closes it. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[200] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-[rgba(11,34,41,.45)] backdrop-blur-[2px]" onClick={onClose} />
      <div ref={box} tabIndex={-1} className="mp-rise relative max-h-[88vh] w-full max-w-[520px] overflow-y-auto rounded-t-[28px] bg-[var(--paper)] p-5 pb-[max(env(safe-area-inset-bottom),20px)] outline-none sm:rounded-[28px]">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#d6deda] sm:hidden" aria-hidden="true" />
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="mp-title text-[20px]">{title}</h2>
          <button type="button" onClick={onClose} className="mp-tap flex h-9 w-9 items-center justify-center rounded-full bg-white text-[var(--muted)] shadow-sm" aria-label="Close"><MIcon name="plus" size={18} className="rotate-45" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
