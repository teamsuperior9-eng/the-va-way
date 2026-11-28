"use client";

// Documents › View: a sent document as it stands — each signer's progress, the pages with what's
// been filled in, the audit trail and its fingerprint. Completed uploaded PDFs also get a signed
// copy with an audit certificate page, made in the team's app (useSignedPdfs) and kept with the
// company's files.

import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { fileUrl, saveFile } from "@/lib/files";
import { storagePath } from "@/lib/attach";
import { uid } from "@/lib/ops";
import { auditTrail, brandOf, layoutFor, plainBrand, signedText, stageOf, STAGE_LABEL } from "@/lib/esign";
import { renderTextPdf, sha256Bytes, stampSignedPdf } from "@/lib/esign-pdf";
import { fingerprint } from "@/lib/signing";
import { ROLE_COLOR, ROLE_LABEL } from "@/lib/esign-types";
import { recordSignedPdf } from "@/lib/ops-docs";
import { dayString } from "@/lib/ops";
import type { AppState, Doc } from "@/lib/types";
import { Modal } from "./Modal";
import { PagesView, usePageBgs } from "./DocPages";
import { PAGE_PRINT_CSS } from "./DocPage";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

const PRINT_CSS = `@media print {
  body * { visibility: hidden !important; }
  .esign-print, .esign-print * { visibility: visible !important; }
  .esign-print { position: absolute; inset: 0 auto auto 0; width: 100%; }
}
${PAGE_PRINT_CSS}`;

/** Makes the signed PDF once everyone has signed (an uploaded PDF stamped, or a written document
 *  drawn page by page with its letterhead), then saves it with the files. */
async function makeSignedPdf(state: AppState, d: Doc, mode: "local" | "cloud") {
  const e = d.esign!;
  const brand = e.brand ?? plainBrand(state.org.name);
  const base = {
    id: d.id, title: d.title, orgName: brand.legalName, fields: e.fields, signers: e.signers, events: e.events,
    sentAt: e.events[0]?.at ?? d.createdAt, brand,
  };
  let out: Uint8Array;
  if (e.pdf) {
    const buf = new Uint8Array(await (await fetch(await fileUrl(mode, e.pdf.path))).arrayBuffer());
    if ((await sha256Bytes(buf)) !== e.pdf.sha) throw new Error("The PDF that was sent no longer matches its fingerprint.");
    out = await stampSignedPdf(buf, { ...base, sha: e.pdf.sha, pdfName: e.pdf.name, letterhead: !!e.pdfLetterhead });
  } else {
    const body = d.body ?? "";
    if ((await fingerprint(signedText(body, e.fields, e.pages))) !== d.hash) throw new Error("The document's text no longer matches its fingerprint.");
    const roles = e.roles ?? e.signers.map((x) => x.role);
    const pages = await renderTextPdf(layoutFor(body, roles, brand.legalName), brand, d.title, e.pages);
    out = await stampSignedPdf(pages, { ...base, sha: d.hash!, written: true });
  }
  const sha = await sha256Bytes(out);
  const id = uid("file");
  const name = `${d.title} (signed).pdf`;
  const path = storagePath(state.org.id, "team", id, name);
  const blob = new Blob([out as BlobPart], { type: "application/pdf" });
  await saveFile(mode, path, blob);
  return { upload: { id, name, kind: "Signed", path, type: "application/pdf", size: blob.size, access: "team" as const, houseId: d.houseId, personId: d.personId }, sha };
}

/** While Documents is open: makes the signed copy of each fully signed uploaded PDF, once. */
export function useSignedPdfs() {
  const { state, act, mode, billing } = useStore();
  const started = useRef(new Set<string>());
  const [failed, setFailed] = useState<Record<string, string>>({});
  const due = state.docs.filter((d) => d.esign && !d.esign.voidedAt && d.status === "signed" && !d.esign.signedFile && (d.esign.pdf || d.hash));
  const key = due.map((d) => d.id).join(",");
  const writable = !!billing?.writable;
  useEffect(() => {
    if (!writable) return;
    for (const d of state.docs.filter((x) => key.split(",").includes(x.id))) {
      if (started.current.has(d.id)) continue;
      started.current.add(d.id);
      makeSignedPdf(state, d, mode)
        .then(({ upload, sha }) => act((s, now) => recordSignedPdf(s, d.id, upload, sha, now)))
        .catch((e: Error) => setFailed((f) => ({ ...f, [d.id]: e.message || "The signed PDF couldn't be made." })));
    }
    // Runs when the list of documents waiting for a signed copy changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, writable]);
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
  const { bgs, error } = usePageBgs(d.body ?? "", e?.pages ?? 1, pdf, { brand: e?.brand ?? brandOf(state), title: d.title, roles: e ? e.roles ?? e.signers.map((x) => x.role) : [], pdfLetterhead: e?.pdfLetterhead });
  const [downloading, setDownloading] = useState(false);
  const trail = auditTrail(d);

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

      {e ? (
        <ol className="grid gap-2 sm:grid-cols-2 print:hidden">
          {e.signers.map((sg) => (
            <li key={sg.id} className="flex items-start gap-2 rounded-[12px] border border-[var(--line)] p-2.5 text-[13.5px]">
              <span className="mt-1 h-3 w-3 flex-none rounded-full" style={{ background: ROLE_COLOR[sg.role] }} />
              <span className="min-w-0 flex-1"><b>{e.inOrder ? `${sg.order}. ` : ""}{sg.name}</b> <span className="muted">· {ROLE_LABEL[sg.role]}</span>
                <span className="muted block text-[12.5px]">{sg.signedAt ? `Signed ${when(sg.signedAt)}` : sg.declinedAt ? `Declined ${when(sg.declinedAt)}${sg.declineReason ? `: “${sg.declineReason}”` : ""}` : sg.openedAt ? `Opened ${when(sg.openedAt)}, not signed` : "Not opened yet"}</span>
              </span>
            </li>
          ))}
        </ol>
      ) : null}

      <div className="esign-print flex flex-col gap-5">
        {e ? (
          error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p>
            : bgs ? <div className="mx-auto w-full max-w-[820px]"><PagesView bgs={bgs} fields={e.fields} signers={e.signers} /></div>
            : <p className="muted text-center text-[14px]" role="status">Opening the document…</p>
        ) : (
          <section className="whitespace-pre-wrap rounded-[12px] border border-[var(--line)] p-4 text-[14px] leading-[1.6]">{d.body ?? "This document was sent on paper. Its signed copy is with the house's files."}</section>
        )}
        <section className="flex flex-col gap-2 print:break-before-page" aria-label="Audit trail">
          <h3>Audit trail</h3>
          <table className="tbl text-[13px]">
            <thead><tr><th>When</th><th>What</th><th>Who</th></tr></thead>
            <tbody>{trail.map((t, i) => <tr key={i}><td className="whitespace-nowrap">{when(t.at)}</td><td>{t.what}</td><td>{t.who ?? ""}</td></tr>)}</tbody>
          </table>
          {d.hash ? <p className="faint break-all text-[11.5px]">Document fingerprint (SHA-256): {d.hash}{e?.pdf ? ` · original PDF: ${e.pdf.sha}` : ""}{e?.signedFile ? ` · signed PDF: ${e.signedFile.sha}` : ""}</p> : null}
          <p className="faint text-[12px]">Signers&apos; times are the signing server&apos;s clock. Each signer agreed to sign electronically.</p>
        </section>
      </div>
    </Modal>
  );
}
