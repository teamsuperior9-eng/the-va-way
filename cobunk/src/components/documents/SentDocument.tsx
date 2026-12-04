"use client";

// Documents › one sent document, on its own page: where it stands (the track), its packet, the
// pages as filled in so far, and the audit trail with its fingerprint and "Verify this copy".

import Link from "next/link";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { dayString } from "@/lib/ops";
import { fileUrl } from "@/lib/files";
import { brandOf, stageOf, STAGE_LABEL, waitingOn } from "@/lib/esign";
import { signingLink } from "@/lib/signing";
import { ROLE_COLOR, ROLE_LABEL } from "@/lib/esign-types";
import { docTrack, packetDocs, packetState } from "@/lib/doc-flow";
import { PersonLink, HouseLink, useToast } from "@/components/ui";
import { PagesView, usePageBgs } from "./DocPages";
import { PAGE_PRINT_CSS } from "./DocPage";
import { AuditTimeline, DocTrack } from "./DocStatus";
import { CopiesButton, useSignedPdfs } from "./DocViewer";
import { Links } from "./SendDialog";
import { PacketArt, PaperArt, SealArt } from "./DocArt";

const origin = () => (typeof window === "undefined" ? "" : window.location.origin);

// The uploaded PDF behind a document's pages, loaded once per file.
function usePdfSource(mode: Parameters<typeof fileUrl>[0], pdfPath: string | undefined) {
  return useMemo(() => (pdfPath ? { key: `${mode}:${pdfPath}`, load: async () => (await fetch(await fileUrl(mode, pdfPath))).arrayBuffer() } : null), [pdfPath, mode]);
}

export function SentDocument({ id }: { id: string }) {
  const { state, mode } = useStore();
  const toast = useToast();
  const signed = useSignedPdfs();
  const [links, setLinks] = useState(false);
  const d = state.docs.find((x) => x.id === id)!;
  const e = d.esign;
  const on = dayString(new Date());
  const stage = stageOf(d, on);
  const track = docTrack(d, on);
  const person = state.people.find((p) => p.id === d.personId);
  const house = state.houses.find((h) => h.id === d.houseId);
  const pdfPath = e?.pdf?.path;
  const pdf = usePdfSource(mode, pdfPath);
  const { bgs, error } = usePageBgs(d.body ?? "", e?.pages ?? 1, pdf, { brand: e?.brand ?? brandOf(state), title: d.title, roles: e ? e.roles ?? e.signers.map((x) => x.role) : [], pdfLetterhead: e?.pdfLetterhead, noLetterhead: e?.noLetterhead });
  const packet = e?.packet ? packetDocs(state, e.packet.id) : [];
  const pst = packet.length ? packetState(packet, on) : null;
  const live = stage === "sent" || stage === "opened" || stage === "waiting_for_others";
  const next = waitingOn(d)[0];
  const done = stage === "completed";

  const download = async () => {
    if (!e?.signedFile) return;
    const a = document.createElement("a");
    a.href = await fileUrl(mode, e.signedFile.path);
    a.download = `${d.title} (signed).pdf`;
    a.click();
  };

  return (
    <div className="flex flex-col gap-5">
      <style>{PAGE_PRINT_CSS}</style>
      <Link className="faint text-[13px] font-semibold print:hidden" href="/documents">← Documents</Link>
      <section className="card dc-hero">
        <div className="dc-hero-art">{done ? <SealArt size={72} label="Signed by everyone" /> : <PaperArt size={60} tone={track.end ? "#d14343" : "var(--acc)"} />}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[24px]">{d.title}</h2>
            <span className={`chip ${STAGE_LABEL[stage].tone}`}>{STAGE_LABEL[stage].text}</span>
            {e?.version ? <span className="chip">Version {e.version.n}</span> : null}
          </div>
          <p className="muted mt-1 text-[13.5px]">
            {person ? <>For <PersonLink p={person} /></> : null}{house ? <> · <HouseLink h={house} /></> : null}
            {d.sentOn ? ` · sent ${new Date(`${d.sentOn}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric" })}` : ""}
            {e?.expiresOn && live ? ` · links work until ${new Date(`${e.expiresOn}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-2 print:hidden">
            {live && e ? <button className="btn sm" onClick={() => setLinks(true)}>Signing links</button> : null}
            {live && next ? <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(signingLink(origin(), next.token)); toast.show(`${next.name}'s link copied.`); }}>Copy {next.role === "company" ? "your" : `${next.name.split(" ")[0]}'s`} link</button> : null}
            {next?.role === "company" ? <a className="btn sm pri" href={signingLink(origin(), next.token)} target="_blank" rel="noreferrer">Sign it now</a> : null}
            {e?.signedFile ? <button className="btn sm pri" onClick={download}>Download signed PDF</button> : null}
            {done && e?.signedFile && !e.copies ? <CopiesButton d={d} /> : null}
            <button className="btn sm ghost" onClick={() => window.print()}>Print</button>
          </div>
          {done && e && !e.signedFile ? <p className="faint mt-2 text-[12.5px]">{signed.failed[d.id] ? `The signed PDF wasn't made: ${signed.failed[d.id]}` : "Making the signed PDF. Everyone gets their copy by email once it's saved."}</p> : null}
        </div>
      </section>

      <section className="card flex flex-col gap-3 print:hidden" aria-label="Where it stands">
        <h3>Where it stands</h3>
        <DocTrack d={d} />
        {e ? (
          <ol className="dc-who-row">
            {e.signers.map((sg) => (
              <li key={sg.id} className={sg.status}>
                <span className="dc-av" style={{ background: ROLE_COLOR[sg.role] }}>{sg.name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</span>
                <span className="min-w-0"><b className="block truncate text-[13px]">{e.inOrder && e.signers.length > 1 ? `${sg.order}. ` : ""}{sg.name}</b><span className="faint block text-[11.5px]">{ROLE_LABEL[sg.role]} · {sg.status === "sent" ? "not opened" : sg.status}</span></span>
              </li>
            ))}
          </ol>
        ) : null}
      </section>

      {packet.length && pst ? (
        <section className="card flex flex-col gap-3 print:hidden" aria-label="Packet">
          <div className="flex flex-wrap items-center gap-3">
            <PacketArt size={44} />
            <div className="mr-auto"><h3>{e!.packet!.title}</h3><p className="faint text-[12.5px]">Sent together: one email and one link each, signed in this order.</p></div>
            <span className={`chip ${pst.tone}`}>{pst.label}</span>
          </div>
          <ol className="dc-packet-row">
            {packet.map((x) => {
              const st = stageOf(x, on);
              return (
                <li key={x.id} className={`${x.id === d.id ? "here" : ""} ${st === "completed" ? "done" : ""}`}>
                  <Link href={`/documents/${x.id}`}><span className="dc-pn">{st === "completed" ? "✓" : x.esign!.packet!.n}</span><span className="min-w-0 truncate">{x.title}</span></Link>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="card esign-print flex flex-col gap-3" aria-label="The document">
          {e ? (
            error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p>
              : bgs ? <div className="mx-auto w-full max-w-[820px]"><PagesView bgs={bgs} fields={e.fields} signers={e.signers} /></div>
              : <p className="muted text-center text-[14px]" role="status">Opening the document…</p>
          ) : <div className="whitespace-pre-wrap text-[14px] leading-[1.6]">{d.body ?? "This document was sent on paper. Its signed copy is with the house's files."}</div>}
        </section>
        <aside className="card flex flex-col gap-3 self-start"><AuditTimeline d={d} /></aside>
      </div>
      {links ? <Links doc={d} onClose={() => setLinks(false)} /> : null}
      {toast.node}
    </div>
  );
}
