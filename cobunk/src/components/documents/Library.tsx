"use client";

// Documents › the library: every document the company has, on shelves by who they're for (anything
// nobody signs has its own shelf), right on the Documents page. All of them work the same way:
// Preview, Edit, Send, Duplicate and Delete. The ones CoBunk comes with are saved as the company's
// own the first time they're edited or sent (library.ts). Several ready documents can go out
// together as a packet.

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { BUILT_INS, type BuiltIn } from "@/lib/esign-library";
import { brandOf, readiness, rolesOf, sourcePages } from "@/lib/esign";
import { ROLE_COLOR, ROLE_LABEL, SHELF_LABEL, SHELVES, shelfOf, type DocShelf, type DocSource, type SignerRole, type SourcePdf } from "@/lib/esign-types";
import { builtInNew, builtInOf, isBuiltInRow } from "@/lib/library";
import { addSource, duplicateSource } from "@/lib/ops-docs";
import { attachFile, storagePath } from "@/lib/attach";
import { fileUrl, saveFile } from "@/lib/files";
import { pdfBody, pdfPageCount, sha256Bytes } from "@/lib/esign-pdf";
import { uid } from "@/lib/ops";
import { formOrigin } from "@/lib/web-form-store";
import { applyLink } from "@/lib/member-application";
import type { AppState } from "@/lib/types";
import { Modal } from "./Modal";
import { PagesView, usePageBgs, type PdfSource } from "./DocPages";
import { PacketArt, PaperArt } from "./DocArt";
import { ShareDialog } from "./ShareDialog";

const TONE: Record<DocShelf, string> = { members: "var(--acc)", landlords: "#2f6fd6", unsigned: "#7a6ee0", other: "#b7791f" };
const ownShelf = (x: DocSource) => shelfOf(x.category, rolesOf(x));
/** A library PDF nobody has opened in the editor yet: it has no fields until someone places them. */
const unplacedPdf = (x: DocSource) => !x.pdf && !!builtInOf(x)?.pdfOnly;
const problemsOf = (x: DocSource) => (unplacedPdf(x) ? ["Place the fields on the PDF: open it with Edit."] : readiness(x));
/** Where it sits on its shelf: in the library's own order, with the company's other documents first. */
const rank = (x: DocSource) => { const t = builtInOf(x); return t ? BUILT_INS.indexOf(t) : -1; };

function Signers({ roles }: { roles: SignerRole[] }) {
  if (!roles.length) return <span className="faint text-[12px]">No signature</span>;
  return (
    <span className="dc-signdots" title={`Signed by ${roles.map((r) => ROLE_LABEL[r].toLowerCase()).join(", then ")}`}>
      {roles.map((r, i) => <span key={r} className="flex items-center gap-1">{i ? <span className="dc-arrowlet" aria-hidden="true" /> : null}<span className="h-2.5 w-2.5 rounded-full" style={{ background: ROLE_COLOR[r] }} />{ROLE_LABEL[r].split(" ")[0]}</span>)}
    </span>
  );
}

/** A shelf: a heading with its own little picture, then the cards. */
function Shelf({ cat, title, note, count, children }: { cat: DocShelf; title: string; note?: React.ReactNode; count: number; children: React.ReactNode }) {
  return (
    <section className="dc-shelf" aria-label={title}>
      <div className="dc-shelf-head">
        <PaperArt size={26} tone={TONE[cat]} />
        <div className="min-w-0 flex-1"><h4 className="text-[15px] font-extrabold">{title} <span className="faint text-[12.5px] font-semibold">{count}</span></h4>{note ? <p className="faint text-[12.5px]">{note}</p> : null}</div>
      </div>
      <div className="dc-cards">{children}</div>
    </section>
  );
}

/** Saves one of the library's documents as the company's: to edit or send it (it takes the library one's
 *  place), or as a copy. A PDF is saved with the company's files first. Returns the new document. */
export function useAdopt() {
  const { state, act, mode } = useStore();
  return async (t: BuiltIn, copy = false): Promise<DocSource> => {
    let made: DocSource | undefined;
    const keep = (fn: (s: AppState, now: string) => { state: AppState; id: string }) =>
      act((s, now) => { const r = fn(s, now); made = r.state.docSources.find((x) => x.id === r.id); return r.state; });
    if (t.pdfOnly && t.pdf) {
      const res = await fetch(t.pdf);
      if (!res.ok) throw new Error("The PDF couldn't be loaded. Try again.");
      const bytes = new Uint8Array(await res.arrayBuffer());
      const [pages, sha] = await Promise.all([pdfPageCount(bytes), sha256Bytes(bytes)]);
      const name = `${t.title}.pdf`;
      const id = uid("file");
      const path = storagePath(state.org.id, "team", id, name);
      try {
        await saveFile(mode, path, new Blob([bytes as BlobPart], { type: "application/pdf" }));
      } catch (e) {
        throw new Error((e as { code?: string })?.code === "storage/unauthorized" ? "That file wasn't saved: your account can't add files for this company. Ask the owner to check your spot in Settings › Team." : "That didn't save. Try again.");
      }
      const pdf: SourcePdf = { fileId: id, path, name, size: bytes.length, pages, sha };
      keep((s, now) => addSource(attachFile(s, { id, name, kind: "Template", path, type: "application/pdf", size: bytes.length, access: "team" }, now), {
        title: copy ? `${t.title} (copy)` : t.title, body: pdfBody(t.title, name, sha), template: t.key, category: t.category, roles: t.roles, pdf, letterheadOnPdf: true, ...(copy ? {} : { builtIn: t.key }),
      }, now));
    } else {
      keep((s, now) => addSource(s, builtInNew(s, t, applyLink(s, formOrigin()), copy), now));
    }
    if (!made) throw new Error("That didn't save. Try again.");
    return made;
  };
}

export type LibraryActions = {
  onSend: (x: DocSource) => void;
  onDelete: (x: DocSource) => void;
  onReviewed: (x: DocSource) => void;
  onDone: (message: string) => void;
  flags: (x: DocSource) => number;
  sample: (x: DocSource) => boolean;
  sentFrom: (id: string) => number;
};

/** Every document, on its shelf, each with Preview, Edit, Send, Duplicate and Delete. */
export function LibraryShelves({ rows, act }: { rows: DocSource[]; act: LibraryActions }) {
  const { act: change } = useStore();
  const router = useRouter();
  const adopt = useAdopt();
  const [busy, setBusy] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<DocSource | null>(null);
  const [sharing, setSharing] = useState<DocSource | null>(null);
  /** Nobody signs it: Send emails it as a PDF instead of making signing links. */
  const handout = (x: DocSource) => !rolesOf(x).length;

  /** The document as the company's own: a library one is saved first. */
  const own = async (x: DocSource): Promise<DocSource> => {
    const t = isBuiltInRow(x) ? builtInOf(x) : undefined;
    return t ? adopt(t) : x;
  };
  const run = async (x: DocSource, what: string, fn: () => Promise<void>) => {
    setBusy(`${x.id}:${what}`);
    try { await fn(); } catch (e) { act.onDone((e as Error).message || "That didn't work. Try again."); } finally { setBusy(null); }
  };
  const edit = (x: DocSource) => run(x, "edit", async () => { const d = await own(x); router.push(`/documents/${d.id}`); });
  const send = (x: DocSource) => run(x, "send", async () => {
    if (handout(x)) return setSharing(x);
    const d = await own(x);
    if (readiness(d).length) router.push(`/documents/${d.id}`);
    else act.onSend(d);
  });
  const duplicate = (x: DocSource) => run(x, "dup", async () => {
    const t = isBuiltInRow(x) ? builtInOf(x) : undefined;
    let id = "";
    if (t) id = (await adopt(t, true)).id;
    else change((s, now) => { const r = duplicateSource(s, x.id, now); id = r.id; return r.state; });
    act.onDone(`Copied “${x.title}”.`);
    if (id) router.push(`/documents/${id}`);
  });

  return (
    <>
      {SHELVES.map((cat) => {
        const mine = rows.filter((x) => ownShelf(x) === cat).sort((a, b) => rank(a) - rank(b));
        if (!mine.length) return null;
        return (
          <Shelf key={cat} cat={cat} title={SHELF_LABEL[cat]} count={mine.length} note={cat === "unsigned" ? "Guides, checklists, flyers and trackers: nobody signs these." : undefined}>
            {mine.map((x) => {
              const problems = problemsOf(x);
              const flags = act.flags(x);
              const n = act.sentFrom(x.id);
              const t = builtInOf(x);
              const pages = unplacedPdf(x) ? null : sourcePages(x);
              const working = (what: string) => busy === `${x.id}:${what}`;
              return (
                <article key={x.id} className="dc-card">
                  <button className="dc-card-top text-left" onClick={() => setPreviewing(x)}>
                    <PaperArt size={34} tone={TONE[ownShelf(x)]} signed={!problems.length} />
                    <span className="min-w-0 flex-1">
                      <b className="block text-[14px] leading-tight">{x.file?.order !== undefined ? `${x.file.order}. ` : ""}{x.title}</b>
                      <span className="faint block text-[12px]">{pages === null ? "PDF" : `${pages} ${pages === 1 ? "page" : "pages"} · ${x.fields.length} fields`}{n ? ` · sent ${n}×` : ""}</span>
                    </span>
                  </button>
                  <span className="flex flex-wrap gap-1">
                    {handout(x) ? null : problems.length ? <span className="chip y !text-[11.5px]" title={problems.join(" ")}>Needs work</span> : <span className="chip g !text-[11.5px]">Ready</span>}
                    {t?.status === "lawyer" ? <span className="chip y !text-[11.5px]">Have a lawyer review</span> : null}
                    {x.imported ? <span className="chip b !text-[11.5px]">Uploaded</span> : null}
                    {x.pdf || t?.pdfOnly ? <span className="chip !text-[11.5px]">PDF</span> : null}
                    {!x.pdf && x.noLetterhead ? <span className="chip !text-[11.5px]">No letterhead</span> : null}
                    {flags || (isBuiltInRow(x) && t?.checkWording) ? <span className="chip y !text-[11.5px]" title="The fair housing word check found wording to look at. Open it to see what.">Check wording</span> : null}
                    {act.sample(x) ? <span className="chip !text-[11.5px]">Sample</span> : null}
                  </span>
                  {rolesOf(x).length ? <Signers roles={rolesOf(x)} /> : null}
                  <div className="dc-card-act">
                    <button className="btn sm" onClick={() => setPreviewing(x)}>Preview</button>
                    <button className="btn sm" disabled={!!busy} onClick={() => edit(x)}>{working("edit") ? "Opening…" : "Edit"}</button>
                    <button className="btn sm pri" disabled={!!busy || (!!problems.length && !unplacedPdf(x) && !handout(x))} title={problems[0]} onClick={() => send(x)}>{working("send") ? "Opening…" : "Send"}</button>
                    {flags ? <button className="btn sm ghost" onClick={() => act.onReviewed(x)}>Mark reviewed</button> : null}
                    <button className="btn sm ghost" disabled={!!busy} onClick={() => duplicate(x)}>{working("dup") ? "Copying…" : "Duplicate"}</button>
                    <button className="btn sm ghost" aria-label={`Delete ${x.title}`} onClick={() => act.onDelete(x)}>Delete</button>
                  </div>
                </article>
              );
            })}
          </Shelf>
        );
      })}
      {!rows.length ? <div className="dc-empty"><PaperArt size={34} /><p className="muted text-[13.5px]">Nothing matches.</p></div> : null}
      {previewing ? (
        <SourcePreview src={previewing} onClose={() => setPreviewing(null)}
          onEdit={() => { const x = previewing; setPreviewing(null); void edit(x); }}
          onSend={problemsOf(previewing).length && !handout(previewing) ? undefined : () => { const x = previewing; setPreviewing(null); void send(x); }} />
      ) : null}
      {sharing ? <ShareDialog src={sharing} onClose={(m) => { setSharing(null); if (m) act.onDone(m); }} /> : null}
    </>
  );
}

/** A document's pages as they'll look, with its fields, then Edit or Send. */
function SourcePreview({ src, onClose, onEdit, onSend }: { src: DocSource; onClose: () => void; onEdit: () => void; onSend?: () => void }) {
  const { state, mode } = useStore();
  const t = builtInOf(src);
  const pdfPath = src.pdf?.path;
  const libraryPdf = !src.pdf && t?.pdfOnly ? t.pdf : undefined;
  const pdf = useMemo<PdfSource | null>(() => (pdfPath
    ? { key: `${mode}:${pdfPath}`, load: async () => (await fetch(await fileUrl(mode, pdfPath))).arrayBuffer() }
    : libraryPdf ? { key: `lib:${libraryPdf}`, load: async () => (await fetch(libraryPdf)).arrayBuffer() } : null), [pdfPath, libraryPdf, mode]);
  const roles = rolesOf(src);
  const { bgs, error } = usePageBgs(src.body, sourcePages(src), pdf, { brand: brandOf(state), title: src.title, roles, pdfLetterhead: src.pdf ? src.letterheadOnPdf : !!libraryPdf, noLetterhead: src.noLetterhead });
  const note = t && isBuiltInRow(src) ? (t.from === "pack" ? t.note ?? t.what : t.what) : undefined;
  return (
    <Modal title={src.title} onClose={onClose} wide footer={<>
      {t?.pdf ? <a className="btn ghost" href={t.pdf} target="_blank" rel="noreferrer">Original PDF</a> : null}
      <button className="btn" onClick={onClose}>Close</button>
      <button className="btn" onClick={onEdit}>Edit</button>
      {onSend ? <button className="btn pri" onClick={onSend}>Send</button> : null}
    </>}>
      <div className="dc-preview-head">
        <PaperArt size={40} tone={TONE[ownShelf(src)]} />
        <div className="min-w-0 flex-1">
          {note ? <p className="text-[14px]">{note}</p> : null}
          <p className="faint text-[12.5px]">{SHELF_LABEL[ownShelf(src)]} · <Signers roles={roles} /></p>
        </div>
      </div>
      {t?.status === "lawyer" ? <p className="chip y self-start">Have a lawyer in your state review this before the first time you use it.</p> : null}
      {roles.length ? (
        <ol className="dc-steps3" aria-label="How it works">
          <li><b>1</b>Edit the text and the fields, if you need to</li>
          <li><b>2</b>Send it: names, the house and dates fill themselves</li>
          <li><b>3</b>They sign on their phone, and everyone gets the signed copy</li>
        </ol>
      ) : null}
      {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">The pages couldn&apos;t be shown. Try again.</p>
        : bgs ? <div className="mx-auto w-full max-w-[720px]"><PagesView bgs={bgs} fields={src.fields} signers={[]} /></div>
        : <p className="muted text-center text-[14px]" role="status">Laying out the pages…</p>}
      <p className="faint text-[12.5px]">These are starting points, not legal advice. Laws on room rentals, deposits and fees differ by state and city.</p>
    </Modal>
  );
}

/** Pick ready documents, in the order they're signed, to send as one packet. Library documents are saved as the company's when picked. */
export function PacketPicker({ rows, onPick, onClose }: { rows: DocSource[]; onPick: (xs: DocSource[]) => void; onClose: () => void }) {
  const adopt = useAdopt();
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = rows.filter((x) => !problemsOf(x).length && rolesOf(x).length).sort((a, b) => a.title.localeCompare(b.title));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 10 ? p : [...p, id]));
  const chosen = picked.map((id) => ready.find((x) => x.id === id)!).filter(Boolean);
  const next = async () => {
    setBusy(true);
    setError(null);
    try {
      const out: DocSource[] = [];
      for (const x of chosen) { const t = isBuiltInRow(x) ? builtInOf(x) : undefined; out.push(t ? await adopt(t) : x); }
      onPick(out);
    } catch (e) {
      setError((e as Error).message || "That didn't work. Try again.");
      setBusy(false);
    }
  };
  return (
    <Modal title="Send a packet" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn pri" disabled={chosen.length < 2 || busy} onClick={next}>{chosen.length < 2 ? "Pick at least 2" : `Next: send ${chosen.length} together`}</button>
    </>}>
      <div className="flex items-center gap-3"><PacketArt size={48} /><p className="muted text-[13.5px]">Several documents in one email and one link, like a membership agreement, the house rules and a consent. They sign them in the order you tick them.</p></div>
      {chosen.length ? <ol className="dc-packet-row">{chosen.map((x, i) => <li key={x.id}><span><span className="dc-pn">{i + 1}</span><span className="min-w-0 truncate">{x.title}</span></span></li>)}</ol> : null}
      {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
      <ul className="flex flex-col gap-1">
        {ready.map((x) => {
          const i = picked.indexOf(x.id);
          return (
            <li key={x.id}>
              <label className={`dc-pick ${i >= 0 ? "on" : ""}`}>
                <input type="checkbox" className="h-5 w-5 accent-[var(--acc)]" checked={i >= 0} onChange={() => toggle(x.id)} />
                <span className="min-w-0 flex-1"><b className="block text-[14px]">{x.title}</b><span className="faint text-[12px]">{SHELF_LABEL[ownShelf(x)]} · <Signers roles={rolesOf(x)} /></span></span>
                {i >= 0 ? <span className="dc-pn">{i + 1}</span> : null}
              </label>
            </li>
          );
        })}
        {!ready.length ? <li className="muted text-[13.5px]">No documents are ready to send yet. Open one that needs work and finish it.</li> : null}
      </ul>
    </Modal>
  );
}
