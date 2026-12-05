"use client";

// Message center › Templates: the Launch Pack's scripts for calls, voicemails, tours and DMs, in
// course order and in Brandi Jones's own words. Her emails and texts are templates in the same
// library above, so a plan's draft step can use them. Leases, forms and checklists are in Documents.

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { draftFlags, automationSettings, flatSteps } from "@/lib/workflows";
import { LAUNCH_PACK, LP_CHECK_WORDING, LP_KIND_LABEL, LP_NOTES, LP_SOURCE, bracketsIn, type LpFile, type LpKind } from "@/lib/launch-pack";

const ALL_KINDS: LpKind[] = ["email", "text", "script"];
const CHIP: Record<LpKind, string> = { email: "", text: "b", script: "y", document: "", guide: "" };
const ONE: Record<LpKind, string> = { email: "Email", text: "Text", script: "Script", document: "Document", guide: "Guide" };

export function LaunchPackContent({ kinds: KINDS = ALL_KINDS }: { kinds?: LpKind[] } = {}) {
  const { state } = useStore();
  const set = automationSettings(state);
  const [kind, setKind] = useState<LpKind | "all">("all");
  const [open, setOpen] = useState<string | null>(null);
  const files = LAUNCH_PACK.filter((f) => KINDS.includes(f.kind) && (kind === "all" || f.kind === kind));
  const used = (id: string) => state.workflows.filter((w) => w.status !== "archived" && flatSteps(w.published?.steps ?? w.steps).some((x) => x.config.snippet?.startsWith(`lp-${id}-`))).length;
  const count = (k: LpKind) => LAUNCH_PACK.filter((f) => f.kind === k).length;
  const docs = LAUNCH_PACK.filter((f) => f.kind === "document" || f.kind === "guide").length;

  return (
    <section className="card flex flex-col gap-3" id="launch-pack">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="mr-auto">{KINDS.length === 1 && KINDS[0] === "script" ? "Launch Pack scripts" : "Launch Pack"}</h3>
        <span className="muted text-[12.5px]">{LP_SOURCE}, in her own words</span>
      </div>
      <p className="muted text-[13px]">
        {KINDS.includes("email") ? <>Every email, text and script from the pack, in course order. Use an email or text in a plan&apos;s draft step: [First Name], [Your Name] and your company fill in for you, and Send waits until any other [brackets] are filled.</> : <>Her scripts to read or say on calls, voicemails, tours and DMs, in course order. Her emails and texts are templates above.</>} Its {docs} leases, forms, checklists and guides are in <Link href="/documents" className="font-semibold text-[var(--acc-ink)]">Documents</Link>.
      </p>
      {KINDS.length > 1 ? <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Show">
        <button role="tab" aria-selected={kind === "all"} className={`chip ${kind === "all" ? "dark" : ""}`} onClick={() => setKind("all")}>All {KINDS.reduce((n, k) => n + count(k), 0)}</button>
        {KINDS.map((k) => (
          <button key={k} role="tab" aria-selected={kind === k} className={`chip ${kind === k ? "dark" : ""}`} onClick={() => setKind(k)}>{LP_KIND_LABEL[k]} {count(k)}</button>
        ))}
      </div> : null}
      <div>
        {files.map((f) => <FileRow key={f.id} f={f} isOpen={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} n={used(f.id)} flagged={LP_CHECK_WORDING.has(f.id) || (f.pieces ?? []).some((p) => draftFlags(`${p.subject ?? ""}\n${p.body}`, set).length > 0)} />)}
      </div>
    </section>
  );
}

function FileRow({ f, isOpen, onToggle, n, flagged }: { f: LpFile; isOpen: boolean; onToggle: () => void; n: number; flagged: boolean }) {
  const pieces = f.pieces ?? [];
  const note = LP_NOTES[f.id];
  return (
    <div className="au-row flex-col !items-stretch">
      <button className="flex w-full items-start gap-3 text-left" aria-expanded={isOpen} onClick={onToggle}>
        <span className="mt-0.5 w-[42px] flex-none text-[12px] font-bold tabular-nums text-[var(--faint)]">{String(f.lesson).padStart(2, "0")}</span>
        <span className="min-w-0 flex-1">
          <b>{f.title}</b> <span className={`chip ${CHIP[f.kind]}`}>{pieces.length > 1 ? `${pieces.length} ${LP_KIND_LABEL[f.kind].toLowerCase()}` : ONE[f.kind]}</span>
          {note ? <><br /><span className="text-[12.5px] text-[var(--muted)]">{note}</span></> : null}
        </span>
        <span className="flex-none text-[12.5px] text-[var(--muted)]">{flagged ? <span className="chip r">Check wording</span> : n ? `In ${n} workflow${n === 1 ? "" : "s"}` : ""}</span>
      </button>
      {isOpen ? (
        <div className="mt-2 flex flex-col gap-3 pl-[54px]">
          {pieces.map((p, i) => (
            <div key={i} className="rounded-[12px] bg-[var(--bg)] p-3 text-[13px]">
              {pieces.length > 1 && p.title ? <p className="mb-1 font-bold">{p.title}</p> : null}
              {p.when ? <p className="faint mb-2 text-[12px]">When: {p.when}</p> : null}
              {p.subject ? <p className="mb-2"><b>Subject:</b> {p.subject}</p> : null}
              <p className="whitespace-pre-wrap">{p.body}</p>
              {bracketsIn(`${p.subject ?? ""}\n${p.body}`).length ? (
                <p className="mt-2 flex flex-wrap gap-1">{bracketsIn(`${p.subject ?? ""}\n${p.body}`).map((b) => <span key={b} className="au-tok">{b}</span>)}</p>
              ) : null}
              {p.text.trim() !== p.body.trim() && p.text.length > p.body.length + 40 ? (
                <details className="mt-2 text-[12.5px]"><summary className="cursor-pointer font-semibold text-[var(--acc-ink)]">Her notes and tips</summary><p className="mt-1 whitespace-pre-wrap text-[var(--muted)]">{p.text}</p></details>
              ) : null}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {f.pdf ? <a className="btn sm ghost" href={f.pdf} target="_blank" rel="noreferrer">Open the original PDF</a> : null}
            {f.kind !== "script" ? <span className="faint self-center text-[12px]">In a draft {f.kind} step, pick it under its group: Members, Caseworkers and partners, House owners, or People asking about a room.</span> : <span className="faint self-center text-[12px]">A script to read or say. CoBunk never sends it.</span>}
          </div>
        </div>
      ) : null}
    </div>
  );
}
