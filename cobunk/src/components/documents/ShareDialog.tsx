"use client";

// Send for a document nobody signs (a guide, checklist, flyer or tracker): it's made into a PDF with
// the company's letterhead (unless that's turned off), and emailed to a person as a link to that PDF,
// or downloaded to print and hand out. The email is kept in the Message center like any other.

import { useMemo, useState } from "react";
import { getDownloadURL, ref } from "firebase/storage";
import { useStore } from "@/lib/store";
import { useMail } from "@/lib/mail";
import { firebase } from "@/lib/cloud/firebase";
import { saveFile, fileUrl } from "@/lib/files";
import { brandOf, layoutFor, sourcePages } from "@/lib/esign";
import { renderTextPdf, signingPdfPath } from "@/lib/esign-pdf";
import { newToken } from "@/lib/signing";
import { builtInOf } from "@/lib/library";
import type { DocSource } from "@/lib/esign-types";
import { Modal } from "./Modal";
import { PaperArt } from "./DocArt";

const firstName = (name: string) => name.split(" ")[0] || "there";

export function ShareDialog({ src, onClose }: { src: DocSource; onClose: (message?: string) => void }) {
  const { state, mode } = useStore();
  const mail = useMail();
  const people = useMemo(() => state.people.filter((p) => p.email && !p.unsubscribed).sort((a, b) => a.name.localeCompare(b.name)), [state.people]);
  const [personId, setPersonId] = useState("");
  const person = people.find((p) => p.id === personId);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<null | "send" | "download">(null);
  const [error, setError] = useState<string | null>(null);
  const defaultNote = (name: string) => `Hi ${firstName(name)}, here's the ${src.title} from ${state.org.name}.`;

  /** The document as a PDF: the uploaded file, or the written one drawn page by page. */
  const pdf = async (): Promise<Uint8Array> => {
    const t = builtInOf(src);
    if (src.pdf) return new Uint8Array(await (await fetch(await fileUrl(mode, src.pdf.path))).arrayBuffer());
    if (!src.pdf && t?.pdfOnly && t.pdf) return new Uint8Array(await (await fetch(t.pdf)).arrayBuffer());
    const brand = brandOf(state);
    return renderTextPdf(layoutFor(src.body, [], brand.legalName), brand, src.title, sourcePages(src), !!src.noLetterhead);
  };

  const download = async () => {
    setBusy("download");
    setError(null);
    try {
      const url = URL.createObjectURL(new Blob([(await pdf()) as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${src.title}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (e) {
      setError((e as Error).message || "The PDF couldn't be made. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const send = async () => {
    if (!person) return;
    setBusy("send");
    setError(null);
    try {
      const bytes = await pdf();
      const path = signingPdfPath(state.org.id, newToken());
      await saveFile(mode, path, new Blob([bytes as BlobPart], { type: "application/pdf" }));
      // With accounts on, a link that opens the PDF; the sample company has nowhere to put one.
      const link = mode === "cloud" ? await getDownloadURL(ref(firebase().storage, path)) : "(Sample: the link to the PDF goes here.)";
      const words = (note.trim() || defaultNote(person.name)).trim();
      await mail.email(person, src.title, `${words}\n\n${link}\n\n${state.org.name}`, {});
      onClose(`${src.title} emailed to ${person.name.replace(/\.$/, "")}.`);
    } catch (e) {
      setError((e as Error).message || "That didn't send. Try again.");
      setBusy(null);
    }
  };

  return (
    <Modal title={`Send “${src.title}”`} onClose={() => onClose()} footer={<>
      <button className="btn ghost" onClick={() => onClose()}>Cancel</button>
      <button className="btn" disabled={!!busy} onClick={download}>{busy === "download" ? "Making the PDF…" : "Download PDF"}</button>
      <button className="btn pri" disabled={!person || !!busy} onClick={send}>{busy === "send" ? "Sending…" : person ? `Email it to ${firstName(person.name)}` : "Pick someone"}</button>
    </>}>
      <div className="flex items-center gap-3">
        <PaperArt size={40} />
        <p className="muted text-[13.5px]">Nobody signs this one. Email it as a PDF, or download it to print and hand out.</p>
      </div>
      <label className="field">To
        <select className="input" value={personId} onChange={(e) => { setPersonId(e.target.value); setNote(""); }}>
          <option value="">Choose a contact…</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.email}</option>)}
        </select>
      </label>
      {person ? (
        <label className="field">Your note
          <textarea className="input min-h-[90px]" value={note || defaultNote(person.name)} onChange={(e) => setNote(e.target.value)} />
          <span className="faint text-[12px]">The link to the PDF goes under your note.</span>
        </label>
      ) : null}
      {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
    </Modal>
  );
}
