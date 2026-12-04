"use client";

// Scripts on screen while you call: Brandi's script for who you're calling and where they are,
// word for word, with a switcher for any other script, and a notes box beside it that saves to the
// call log. CallButton opens it as a panel beside the page; ScriptView sits inside a call form.

import { useEffect, useId, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { logMessage, markThreadRead } from "@/lib/ops-run";
import { CALL_SCRIPTS, SCRIPT_GROUP_LABEL, SITUATIONS, scriptById, scriptsFor, situationFor, type CallCtx, type ScriptGroup } from "@/lib/call-scripts";
import { tourLinkFor } from "@/lib/house-plan";
import type { Person } from "@/lib/types";
import { Icon } from "@/components/Icon";

/** The script, and a way to switch to another one. */
export function ScriptView({ ctx, compact }: { ctx: CallCtx; compact?: boolean }) {
  const { state } = useStore();
  const sit = situationFor(state, ctx);
  const fits = useMemo(() => scriptsFor(sit), [sit]);
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [sit, ctx.personId]);
  const current = pick ? scriptById(pick) : fits[0];
  // Her tour script leaves a blank for the video: fill it with this house's tour link when there is one.
  const tour = tourLinkFor(state, ctx.houseId ?? state.placements.find((p) => p.id === ctx.placementId || p.personId === ctx.personId)?.houseId);
  const body = current && tour ? current.body.replace(/\[Insert Google Drive or Dropbox link here\]/gi, tour) : current?.body;
  const selId = useId();
  const groups = Object.keys(SCRIPT_GROUP_LABEL) as ScriptGroup[];

  return (
    <section className="flex min-w-0 flex-col gap-2" aria-label="Script">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-[14px]">Script</b>
        {sit ? <span className="chip g">{SITUATIONS[sit].label}</span> : null}
      </div>
      {fits.length > 1 ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Scripts for this call">
          {fits.map((x) => (
            <button key={x.id} type="button" className={`btn sm ${current?.id === x.id ? "pri" : ""}`} aria-pressed={current?.id === x.id} onClick={() => setPick(x.id)}>
              {x.title}
            </button>
          ))}
        </div>
      ) : null}
      <label className="field text-[12px]" htmlFor={selId}>Switch to another script</label>
      <select id={selId} className="select" value={current?.id ?? ""} onChange={(e) => setPick(e.target.value || null)}>
        {!current ? <option value="">No script for this call. Pick one…</option> : null}
        {groups.map((g) => (
          <optgroup key={g} label={SCRIPT_GROUP_LABEL[g]}>
            {CALL_SCRIPTS.filter((x) => x.group === g).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
          </optgroup>
        ))}
      </select>
      {current ? (
        <article className={`overflow-y-auto rounded-[12px] border border-[var(--line)] bg-white p-3 ${compact ? "max-h-[260px]" : "max-h-[calc(100vh-260px)] min-h-[200px]"}`} aria-label={current.title}>
          <h4 className="mb-2 text-[14px] font-extrabold">{current.title}</h4>
          <div className="whitespace-pre-wrap text-[14px] leading-relaxed">{body}</div>
        </article>
      ) : (
        <p className="faint text-[13px]">There&apos;s no script for this call.</p>
      )}
    </section>
  );
}

/** Notes while you talk; saved to the call log on their record. */
export function CallNotesBox({ person, ctx, onSaved }: { person: Person; ctx: CallCtx; onSaved: (m: string) => void }) {
  const { act } = useStore();
  const [notes, setNotes] = useState("");
  const [minutes, setMinutes] = useState("");
  const first = person.name.split(" ")[0];
  const save = () => {
    const sec = Math.round(parseFloat(minutes || "0") * 60);
    act((s, now) =>
      markThreadRead(
        logMessage(s, { personId: person.id, channel: "call", dir: "out", at: now, body: notes.trim() || "Talked on the phone.", houseId: ctx.houseId, dealId: ctx.dealId, placementId: ctx.placementId, via: "logged", seconds: sec || undefined }),
        person.id,
      ),
    );
    setNotes("");
    setMinutes("");
    onSaved(`Call with ${first} saved to the call log.`);
  };
  return (
    <section className="flex min-w-0 flex-col gap-2" aria-label="Call notes">
      <b className="text-[14px]">Notes</b>
      <label className="field">What they said
        <textarea className="textarea min-h-[180px]" value={notes} maxLength={4000} onChange={(e) => setNotes(e.target.value)} placeholder="Type as you talk…" />
      </label>
      <label className="field">Minutes
        <input className="input" type="number" min={0} inputMode="decimal" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </label>
      <button type="button" className="btn pri self-start" onClick={save}>Save to the call log</button>
    </section>
  );
}

/** A Call button that opens the Script panel beside the page, with the notes box. */
export function CallButton({ person, ctx, label, small = true, onSaved }: { person?: Person; ctx: Omit<CallCtx, "personId">; label?: string; small?: boolean; onSaved?: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  if (!person) return null;
  return (
    <>
      <button type="button" className={`btn ${small ? "sm" : ""}`} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Icon name="phone" size={14} /> {label ?? "Call"}
      </button>
      {open ? (
        <CallDrawer person={person} ctx={{ ...ctx, personId: person.id }} saved={saved} onClose={() => { setOpen(false); setSaved(null); }} onSaved={(m) => { setSaved(m); onSaved?.(m); }} />
      ) : null}
    </>
  );
}

function CallDrawer({ person, ctx, saved, onClose, onSaved }: { person: Person; ctx: CallCtx; saved: string | null; onClose: () => void; onSaved: (m: string) => void }) {
  const tel = person.phone?.replace(/[^\d+]/g, "");
  const titleId = useId();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="false" aria-labelledby={titleId} className="fixed inset-y-0 right-0 z-[60] flex w-full max-w-[860px] flex-col gap-3 overflow-y-auto border-l border-[var(--line)] bg-[#f6f8f7] p-4 shadow-[-12px_0_40px_-20px_rgba(20,37,46,.45)]">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={titleId} className="mr-auto">Call {person.name}</h3>
        {tel ? <a className="btn sm pri" href={`tel:${tel}`}><Icon name="phone" size={14} /> {person.phone}</a> : <span className="faint text-[13px]">No phone number on file</span>}
        <button type="button" className="btn sm ghost" onClick={onClose} aria-label="Close the script panel"><Icon name="close" size={16} /></button>
      </div>
      {saved ? <p role="status" className="text-[13px] font-semibold text-[#0b7a55]">{saved}</p> : null}
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_280px]">
        <ScriptView ctx={ctx} />
        <CallNotesBox person={person} ctx={ctx} onSaved={onSaved} />
      </div>
    </div>
  );
}
