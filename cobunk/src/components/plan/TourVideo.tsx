"use client";

// The house's two-minute tour video (book 3.4): film one walkthrough, upload it as Unlisted, save the link,
// and send it to everyone who asks to see the house (4.2). The messages that send it are templates in
// the Message center ("Send the video tour", "Two Minute Tour Script"): {tour_link} and
// [Insert Google Drive or Dropbox link here] fill in with this house's video.

import { useState } from "react";
import Link from "next/link";
import type { House } from "@/lib/types";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { planOf, setTour, tourProblem, tourRecipients } from "@/lib/house-plan";
import { factsFor, fill } from "@/lib/workflows";
import { snippetFor } from "@/lib/template-library";
import { LP_FILES } from "@/lib/launch-pack-data";
import { fmtDate, useToast } from "@/components/ui";

const TEMPLATES = ["video-tour", "lp-08-1"];
const PRO_TIP = (() => {
  const t = LP_FILES.find((f) => f.id === "08")?.text ?? "";
  const i = t.indexOf("Pro Tip");
  return i < 0 ? [] : t.slice(i + "Pro Tip".length).split("\n").map((x) => x.trim()).filter(Boolean);
})();

/** The tour video as its own card, for the launch. */
export function TourVideoCard({ h }: { h: House }) {
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="mr-auto">Two-minute tour video</h3>
        <Link className="text-[12.5px] font-semibold" href={`/houses/${h.id}#plan`}>Plan &amp; fund</Link>
      </div>
      <TourVideo h={h} compact />
    </section>
  );
}

export function TourVideo({ h, compact = false }: { h: House; compact?: boolean }) {
  const { state, act } = useStore();
  const toast = useToast();
  const tour = planOf(h).tour;
  const [edit, setEdit] = useState(!tour);
  const [raw, setRaw] = useState(tour?.url ?? "");
  const problem = raw.trim() ? tourProblem(raw) : null;
  const today = dayString(new Date());
  const who = tourRecipients(state, h.id).slice(0, compact ? 4 : 8);

  const copy = (key: string) => {
    const x = snippetFor(state, key);
    if (!x) return;
    navigator.clipboard?.writeText(fill(x.body, state, factsFor(state, { houseId: h.id })));
    toast.show("Copied the message with this house's tour link.");
  };

  return (
    <div className="flex flex-col gap-3">
      {tour && !edit ? (
        <div className="flex flex-wrap items-center gap-2">
          <a className="min-w-0 flex-1 truncate font-semibold text-[var(--acc-ink)] underline" href={tour.url} target="_blank" rel="noreferrer">{tour.url}</a>
          <span className="faint text-[12.5px]">Saved {fmtDate(tour.savedOn)}</span>
          <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(tour.url); toast.show("Link copied."); }}>Copy link</button>
          <button className="btn sm" onClick={() => { setRaw(tour.url); setEdit(true); }}>Change</button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-end gap-2">
            <label className="field min-w-[240px] flex-1">
              Link to the two-minute tour
              <input className="input" value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="Google Drive, Dropbox or YouTube (Unlisted)" />
            </label>
            <button className="btn pri" disabled={!raw.trim() || !!problem} onClick={() => { act((s) => setTour(s, h.id, raw, today)); setEdit(false); toast.show("Tour video saved."); }}>Save</button>
            {tour ? <button className="btn" onClick={() => setEdit(false)}>Cancel</button> : null}
            {tour ? <button className="btn" onClick={() => { act((s) => setTour(s, h.id, null, today)); setRaw(""); toast.show("Tour video removed."); }}>Remove</button> : null}
          </div>
          {problem ? <span role="alert" className="text-[12.5px] font-semibold text-[#b42318]">{problem}</span> : null}
          {!compact && PRO_TIP.length ? (
            <ul className="muted list-disc pl-5 text-[13px]">{PRO_TIP.map((x) => <li key={x}>{x}</li>)}</ul>
          ) : null}
        </div>
      )}

      {tour ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="muted">Copy a message with the link:</span>
            {TEMPLATES.map((k) => snippetFor(state, k) ? <button key={k} className="btn sm" onClick={() => copy(k)}>{snippetFor(state, k)!.title}</button> : null)}
            <Link className="font-semibold text-[var(--acc-ink)]" href="/inbox/templates">Templates</Link>
          </div>
          {who.length ? (
            <div className="flex flex-col gap-1">
              <span className="muted text-[13px]">Send it from the Message center:</span>
              <ul className="flex flex-wrap gap-1.5">
                {who.map((w) => (
                  <li key={w.person.id}>
                    <Link className="chip no-underline hover:underline" href={`/inbox?p=${w.person.id}`} title={w.why}>{w.person.name}<span className="font-medium opacity-70">· {w.why}</span></Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      {toast.node}
    </div>
  );
}
