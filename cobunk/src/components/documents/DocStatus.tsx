"use client";

// Where a sent document stands, as pictures: the progress track (Sent → Opened → Signed by them →
// Signed by you → Copies sent), a small one for lists, the audit trail as a timeline, and "Verify
// this copy". Used on the document's own page, in the viewer, and on the person, deal and
// application records (DocsFor, PersonDocs).

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { fileUrl } from "@/lib/files";
import { auditTrail } from "@/lib/esign";
import { sha256Bytes } from "@/lib/esign-pdf";
import { fingerprint } from "@/lib/signing";
import { ROLE_COLOR } from "@/lib/esign-types";
import { auditKind, docTrack, docsFor, isFingerprint, packetDocs, packetState, verifyCopy, waitingWords, type AuditKind, type TrackStep } from "@/lib/doc-flow";
import type { Doc } from "@/lib/types";
import { PacketArt, PaperArt, PrintArt } from "./DocArt";

const today = () => dayString(new Date());
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const whenLong = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });

const DOT: Record<TrackStep["state"], string> = { done: "✓", now: "", next: "", stop: "✕" };

/** The big track: each step with when it happened and who. */
export function DocTrack({ d }: { d: Doc }) {
  const t = docTrack(d, today());
  const wait = waitingWords(t);
  return (
    <div className="dc-trackwrap">
      <ol className="dc-track" aria-label="Where it stands">
        {t.steps.map((x) => (
          <li key={x.key} className={`dc-st ${x.state}`} aria-current={x.state === "now" ? "step" : undefined}>
            <span className="dc-dot" aria-hidden="true">{DOT[x.state]}</span>
            <span className="dc-lb">{x.state === "stop" && t.end ? t.end.label : x.label}</span>
            <span className="dc-at">{x.at && x.state === "done" ? when(x.at) : x.state === "now" ? "Up next" : ""}</span>
            {x.who && x.state === "done" ? <span className="dc-who">{x.who}</span> : null}
          </li>
        ))}
      </ol>
      {wait ? <p className="dc-wait"><span className="dc-pulse" aria-hidden="true" />{wait}</p> : null}
      {t.end ? <p className={`dc-wait ${t.end.tone === "r" ? "r" : ""}`}>{t.end.label}</p> : null}
    </div>
  );
}

/** The small track for a list: a dot per step. */
export function MiniTrack({ d }: { d: Doc }) {
  const t = docTrack(d, today());
  const label = t.steps.map((x) => `${x.label}: ${x.state === "done" ? "done" : x.state === "now" ? "up next" : x.state === "stop" ? "stopped" : "not yet"}`).join(", ");
  return (
    <span className="dc-mini" role="img" aria-label={label} title={label}>
      {t.steps.map((x) => <span key={x.key} className={`dc-md ${x.state}`} />)}
    </span>
  );
}

const AUDIT_ICON: Record<AuditKind, string> = { created: "✎", sent: "➤", opened: "◉", signed: "✍", declined: "✕", voided: "⊘", reminded: "↻", file: "⎙", copies: "✉", done: "★", other: "•" };

/** The audit trail as a timeline, with the fingerprint, the template version and Verify this copy. */
export function AuditTimeline({ d }: { d: Doc }) {
  const trail = auditTrail(d);
  const e = d.esign;
  return (
    <section className="flex flex-col gap-3" aria-label="Audit trail">
      <h3>Audit trail</h3>
      <ol className="dc-audit">
        {trail.map((t, i) => {
          const k = auditKind(t.what);
          return (
            <li key={i} className={`dc-ev ${k}`}>
              <span className="dc-ei" aria-hidden="true">{AUDIT_ICON[k]}</span>
              <span className="min-w-0">
                <b className="block text-[13.5px]">{t.what}</b>
                <span className="faint block text-[12px]">{whenLong(t.at)}{t.who ? ` · ${t.who}` : ""}{t.from ? ` · ${t.from}` : ""}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {e ? (
        <ul className="dc-signers" aria-label="How each person signed">
          {e.signers.map((sg) => (
            <li key={sg.id}>
              <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: ROLE_COLOR[sg.role] }} />
              <b>{sg.name}</b>
              <span className="faint">{sg.email ?? ""}</span>
              <span className="muted ml-auto text-right">{sg.signedAt ? `${sg.method === "drawn" ? "Drawn" : "Typed"} signature · ${whenLong(sg.signedAt)}` : sg.declinedAt ? `Declined ${whenLong(sg.declinedAt)}` : sg.openedAt ? `Opened ${whenLong(sg.openedAt)}` : "Not opened yet"}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <VerifyCopy d={d} />
      <p className="faint text-[12px]">Signers&apos; times, browsers and IP addresses are as the signing server saw them. Each signer agreed to sign electronically.</p>
    </section>
  );
}

/** Works the fingerprint out again from the copy kept here and compares; the signed PDF too, when there is one. */
export function VerifyCopy({ d }: { d: Doc }) {
  const { mode } = useStore();
  const [res, setRes] = useState<null | "busy" | { ok: boolean; actual: string; pdf?: boolean | null }>(null);
  const e = d.esign;
  if (!isFingerprint(d.hash)) {
    return <div className="dc-print"><PrintArt state="idle" /><p className="muted text-[13px]">{d.hash ? "Sample document: it has no fingerprint." : "Sent on paper: there's no fingerprint. The signed copy is with the files."}</p></div>;
  }
  const run = async () => {
    setRes("busy");
    const v = await verifyCopy(d, fingerprint);
    let pdf: boolean | null | undefined;
    if (e?.signedFile) {
      try {
        const buf = await (await fetch(await fileUrl(mode, e.signedFile.path))).arrayBuffer();
        pdf = (await sha256Bytes(buf)) === e.signedFile.sha;
      } catch {
        pdf = null;
      }
    }
    setRes({ ok: v.ok, actual: v.actual, ...(pdf !== undefined ? { pdf } : {}) });
  };
  const state = res && res !== "busy" ? (res.ok && res.pdf !== false ? "ok" : "bad") : "idle";
  return (
    <div className={`dc-print ${state}`}>
      <PrintArt state={state} label="Fingerprint" />
      <div className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <b className="text-[13.5px]">Fingerprint (SHA-256)</b>
          {e?.version ? <span className="chip !text-[11.5px]" title={`Template fingerprint ${e.version.sha}`}>Template version {e.version.n}</span> : null}
          {e?.packet ? <span className="chip b !text-[11.5px]">Packet · {e.packet.n} of {e.packet.of}</span> : null}
        </span>
        <code className="block break-all text-[11.5px] text-[var(--muted)]">{d.hash}</code>
        {e?.pdf ? <code className="faint block break-all text-[11px]">Original PDF: {e.pdf.sha}</code> : null}
        {e?.signedFile ? <code className="faint block break-all text-[11px]">Signed PDF: {e.signedFile.sha}</code> : null}
        {res && res !== "busy" ? (
          <p role="status" className={`mt-1 text-[13px] font-semibold ${state === "ok" ? "text-[var(--acc-ink)]" : "text-[#b42318]"}`}>
            {res.ok ? "This copy matches what was sent, character for character." : "This copy doesn't match its fingerprint. Don't rely on it: open the signers' links or the signed PDF."}
            {res.pdf === true ? " The signed PDF matches too." : res.pdf === false ? " The signed PDF doesn't match its fingerprint." : res.pdf === null ? " The signed PDF couldn't be opened to check." : ""}
          </p>
        ) : null}
      </div>
      <button className="btn sm" disabled={res === "busy"} onClick={run}>{res === "busy" ? "Checking…" : "Verify this copy"}</button>
    </div>
  );
}

/** One document in a list: its page, the small track, who it's waiting on. */
function DocItem({ d }: { d: Doc }) {
  const t = docTrack(d, today());
  const done = t.steps.every((x) => x.state === "done") || (!d.esign && (d.status === "signed" || d.status === "signed_both"));
  const wait = waitingWords(t);
  return (
    <li>
      <Link className="dc-item" href={`/documents/${d.id}`}>
        <PaperArt size={30} signed={done} tone={t.end ? "#d14343" : "var(--acc)"} />
        <span className="min-w-0 flex-1">
          <b className="block truncate text-[13.5px]">{d.title}</b>
          <span className="faint block text-[12px]">{t.end ? t.end.label : done ? "Signed" : wait || "Sent"}{d.sentOn ? ` · sent ${new Date(`${d.sentOn}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}</span>
        </span>
        <MiniTrack d={d} />
      </Link>
    </li>
  );
}

/** Documents, with a packet's documents together under its name. */
export function DocList({ docs }: { docs: Doc[] }) {
  const { state } = useStore();
  const seen = new Set<string>();
  const out: React.ReactNode[] = [];
  for (const d of docs) {
    const pk = d.esign?.packet;
    if (!pk) { out.push(<DocItem key={d.id} d={d} />); continue; }
    if (seen.has(pk.id)) continue;
    seen.add(pk.id);
    const all = packetDocs(state, pk.id);
    const st = packetState(all, today());
    out.push(
      <li key={pk.id} className="dc-packet">
        <div className="flex items-center gap-2.5">
          <PacketArt size={34} />
          <span className="min-w-0 flex-1"><b className="block truncate text-[13.5px]">{pk.title}</b><span className="faint block text-[12px]">Packet of {all.length}{st.waiting.length ? ` · waiting on ${st.waiting.map((w) => (w === "you" ? "you" : w.split(" ")[0])).join(", ")}` : ""}</span></span>
          <span className={`chip ${st.tone}`}>{st.label}</span>
        </div>
        <ol className="flex flex-col">{all.map((x) => <DocItem key={x.id} d={x} />)}</ol>
      </li>,
    );
  }
  return <ul className="dc-list">{out}</ul>;
}

/** A deal's or an application's documents, with where each one stands. */
export function DocsFor({ dealId, placementId }: { dealId?: string; placementId?: string }) {
  const { state } = useStore();
  const docs = docsFor(state, { dealId, placementId });
  return (
    <section className="card flex flex-col gap-3" aria-label="Documents">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto">Documents</h3>
        <Link className="btn sm" href="/documents">Send a document</Link>
      </div>
      {docs.length ? <DocList docs={docs} /> : (
        <div className="dc-empty"><PaperArt size={34} /><p className="muted text-[13.5px]">Nothing sent yet. {dealId ? "The lease and the permission letter go from Documents, and show here as they're opened and signed." : "The membership agreement and house rules go from Documents, and show here as they're opened and signed."}</p></div>
      )}
    </section>
  );
}
