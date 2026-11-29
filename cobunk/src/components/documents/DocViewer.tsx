"use client";

// Documents › View: a sent document as it stands — each signer's progress, the pages with what's
// been filled in, the audit trail and its fingerprint. Completed documents also get a signed copy
// with an audit certificate page, kept with the company's files and emailed to each signer. With
// accounts on, the server does that the moment the last person signs (functions/src/esign.ts);
// an open team app only steps in if the server hasn't after a few minutes (useSignedPdfs).

import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { fileUrl, saveFile } from "@/lib/files";
import { storagePath } from "@/lib/attach";
import { uid } from "@/lib/ops";
import Link from "next/link";
import { brandOf, stageOf, STAGE_LABEL } from "@/lib/esign";
import { signingPdfPath } from "@/lib/esign-pdf";
import { completedAt, pdfDue, signedName, signedPdf } from "@/lib/esign-copy";
import { newToken } from "@/lib/signing";
import { recordCopies, recordSignedPdf, setCopyKey } from "@/lib/ops-docs";
import { copiesDue, copyLink, copyMessage, copyRecipients } from "@/lib/doc-flow";
import { useMail } from "@/lib/mail";
import { dayString } from "@/lib/ops";
import type { AppState, Doc } from "@/lib/types";
import { Modal } from "./Modal";
import { PagesView, usePageBgs } from "./DocPages";
import { PAGE_PRINT_CSS } from "./DocPage";
import { AuditTimeline, DocTrack } from "./DocStatus";

const origin = () => (typeof window === "undefined" ? "" : window.location.origin);

const PRINT_CSS = `@media print {
  body * { visibility: hidden !important; }
  .esign-print, .esign-print * { visibility: visible !important; }
  .esign-print { position: absolute; inset: 0 auto auto 0; width: 100%; }
}
${PAGE_PRINT_CSS}`;

/** Makes the signed PDF once everyone has signed (an uploaded PDF stamped, or a written document
 *  drawn page by page with its letterhead), then saves it with the files. */
async function makeSignedPdf(state: AppState, d: Doc, mode: "local" | "cloud") {
  const { bytes: out, sha } = await signedPdf(state, d, async (path) => new Uint8Array(await (await fetch(await fileUrl(mode, path))).arrayBuffer()));
  const id = uid("file");
  const name = signedName(d);
  const path = storagePath(state.org.id, "team", id, name);
  const blob = new Blob([out as BlobPart], { type: "application/pdf" });
  await saveFile(mode, path, blob);
  // The signers' copy: readable with its long random key, which goes in their copy link.
  const copyKey = await saveSignersCopy(state.org.id, blob, mode).catch(() => undefined);
  return { upload: { id, name, kind: "Signed", path, type: "application/pdf", size: blob.size, access: "team" as const, houseId: d.houseId, personId: d.personId }, sha, copyKey };
}

/** Saves a copy of the signed PDF where the signers' copy links can open it (signingFiles/…, like a sent PDF). */
async function saveSignersCopy(orgId: string, blob: Blob, mode: "local" | "cloud"): Promise<string> {
  const key = newToken();
  await saveFile(mode, signingPdfPath(orgId, key), blob);
  return key;
}

/** Emails each signer the link to their signed copy, and notes it on the document. Once. */
export function useSendCopies() {
  const { state, act, mode } = useStore();
  const mail = useMail();
  return async (d: Doc) => {
    const e = d.esign;
    if (!e?.signedFile || e.copies) return;
    let key = e.signedFile.copyKey;
    if (!key) {
      // Signed before copies were emailed: make the signers' copy from the saved PDF first.
      const blob = await (await fetch(await fileUrl(mode, e.signedFile.path))).blob();
      key = await saveSignersCopy(state.org.id, new Blob([blob], { type: "application/pdf" }), mode);
      const k = key;
      act((s) => setCopyKey(s, d.id, k));
    }
    const to = copyRecipients(state, d);
    // Marked first, so another open team app doesn't email them too.
    act((s, now) => recordCopies(s, d.id, to.map((x) => x.signer.name), now));
    for (const r of to) {
      const p = state.people.find((x) => x.id === r.personId);
      if (!p) continue;
      const m = copyMessage(state, d, r.signer.name, copyLink(origin(), r.signer.token, key));
      await mail.email(p, m.subject, m.text, { houseId: d.houseId, dealId: d.dealId, placementId: d.placementId }).catch((err: Error) => console.warn("Signed copy:", err.message));
    }
  };
}

/** How long the team app leaves a signed document to the server before doing it itself. */
const SERVER_FIRST_MS = 4 * 60_000;
const savedAt = (d: Doc) => d.esign?.events.filter((x) => /^Signed PDF saved/.test(x.what)).map((x) => x.at).pop() ?? "";
const waited = (at: string, now: number) => !at || now - Date.parse(at) > SERVER_FIRST_MS;

/** While Documents is open: makes the signed copy of each fully signed document and emails it, once.
 *  With accounts on that's the server's job, so only what it hasn't done after a few minutes. */
export function useSignedPdfs() {
  const { state, act, mode, billing } = useStore();
  const started = useRef(new Set<string>());
  const sendCopies = useSendCopies();
  const copying = useRef(new Set<string>());
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [now, setNow] = useState(() => Date.now());
  const ours = (at: string) => mode === "local" || waited(at, now);
  const due = state.docs.filter(pdfDue);
  const key = due.filter((d) => ours(completedAt(d))).map((d) => d.id).join(",");
  const waiting = mode === "cloud" && (due.length > 0 || state.docs.some(copiesDue));
  const writable = !!billing?.writable;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [waiting]);
  useEffect(() => {
    if (!writable || !key) return;
    for (const d of state.docs.filter((x) => key.split(",").includes(x.id))) {
      if (started.current.has(d.id)) continue;
      started.current.add(d.id);
      makeSignedPdf(state, d, mode)
        .then(({ upload, sha, copyKey }) => act((s, now) => recordSignedPdf(s, d.id, upload, sha, now, copyKey)))
        .catch((e: Error) => setFailed((f) => ({ ...f, [d.id]: e.message || "The signed PDF couldn't be made." })));
    }
    // Runs when the list of documents waiting for a signed copy changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, writable]);
  // Once the signed PDF and the signers' copy are saved: each signer gets theirs by email.
  const copiesKey = state.docs.filter((d) => copiesDue(d) && ours(savedAt(d))).map((d) => d.id).join(",");
  useEffect(() => {
    if (!writable || !copiesKey) return;
    for (const d of state.docs.filter((x) => copiesKey.split(",").includes(x.id))) {
      if (copying.current.has(d.id)) continue;
      copying.current.add(d.id);
      sendCopies(d).catch((e: Error) => console.warn("Signed copies:", e.message));
    }
    // Runs when the list of documents due their copies changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copiesKey, writable]);
  const retry = (id: string) => { started.current.delete(id); setFailed(({ [id]: _, ...rest }) => { void _; return rest; }); };
  return { failed, retry };
}

export function DocViewer({ doc, onClose, failed, onRetry }: { doc: Doc; onClose: () => void; failed?: string; onRetry?: () => void }) {
  const { state, mode } = useStore();
  const d = state.docs.find((x) => x.id === doc.id) ?? doc;
  const e = d.esign;
  const today = dayString(new Date());
  const stage = stageOf(d, today);
  const pdfPath = e?.pdf?.path;
  const pdf = useMemo(() => (pdfPath ? { key: `${mode}:${pdfPath}`, load: async () => (await fetch(await fileUrl(mode, pdfPath))).arrayBuffer() } : null), [pdfPath, mode]);
  const { bgs, error } = usePageBgs(d.body ?? "", e?.pages ?? 1, pdf, { brand: e?.brand ?? brandOf(state), title: d.title, roles: e ? e.roles ?? e.signers.map((x) => x.role) : [], pdfLetterhead: e?.pdfLetterhead, noLetterhead: e?.noLetterhead });
  const [downloading, setDownloading] = useState(false);

  const download = async () => {
    if (!e?.signedFile) return;
    setDownloading(true);
    try {
      const url = await fileUrl(mode, e.signedFile.path);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${d.title} (signed).pdf`;
      a.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Modal title={d.title} onClose={onClose} wide footer={<>
      {e?.signedFile ? <button className="btn pri" disabled={downloading} onClick={download}>Download signed PDF</button> : null}
      <button className="btn" onClick={() => window.print()}>Print or save as PDF</button>
      <button className="btn ghost" onClick={onClose}>Close</button>
    </>}>
      <style>{PRINT_CSS}</style>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <span className={`chip ${STAGE_LABEL[stage].tone}`}>{STAGE_LABEL[stage].text}</span>
        {d.sentOn ? <span className="muted text-[13px]">Sent {new Date(`${d.sentOn}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span> : null}
        {e?.expiresOn && stage !== "completed" ? <span className="muted text-[13px]">· Links work until {new Date(`${e.expiresOn}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span> : null}
        {e && stage === "completed" && !e.signedFile ? <span className="chip y">{failed ? "Signed PDF not made" : "Making the signed PDF…"}</span> : null}
        {failed ? <button className="btn sm" onClick={onRetry}>Try again</button> : null}
      </div>
      {failed ? <p role="alert" className="text-[13px] font-semibold text-[#b42318] print:hidden">{failed}</p> : null}

      <div className="print:hidden"><DocTrack d={d} /></div>
      {e && stage === "completed" && e.signedFile && !e.copies ? <CopiesButton d={d} /> : null}
      <Link className="faint self-start text-[12.5px] font-semibold underline print:hidden" href={`/documents/${d.id}`}>Open its own page</Link>

      <div className="esign-print flex flex-col gap-5">
        {e ? (
          error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p>
            : bgs ? <div className="mx-auto w-full max-w-[820px]"><PagesView bgs={bgs} fields={e.fields} signers={e.signers} /></div>
            : <p className="muted text-center text-[14px]" role="status">Opening the document…</p>
        ) : (
          <section className="whitespace-pre-wrap rounded-[12px] border border-[var(--line)] p-4 text-[14px] leading-[1.6]">{d.body ?? "This document was sent on paper. Its signed copy is with the house's files."}</section>
        )}
        <div className="print:break-before-page"><AuditTimeline d={d} /></div>
      </div>
    </Modal>
  );
}

/** Emails the signed copies by hand: a document signed before copies went out by themselves. */
export function CopiesButton({ d }: { d: Doc }) {
  const send = useSendCopies();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <button className="btn sm pri" disabled={busy} onClick={async () => { setBusy(true); setError(null); try { await send(d); } catch (e) { setError((e as Error).message || "That didn't send. Try again."); } finally { setBusy(false); } }}>{busy ? "Sending…" : "Email everyone their signed copy"}</button>
      {error ? <span role="alert" className="text-[13px] font-semibold text-[#b42318]">{error}</span> : null}
    </div>
  );
}
