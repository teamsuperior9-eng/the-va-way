"use client";

// Documents › Create new document: start blank, from one of CoBunk's templates, from one of the
// company's own templates, or bring in a new template (pasted text, a .txt/.md/.html file, or a PDF).
// The company's templates are its own source documents, kept with its records and nobody else's.

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { uid } from "@/lib/ops";
import { checkAd } from "@/lib/listing";
import { saveFile } from "@/lib/files";
import { attachFile, storagePath } from "@/lib/attach";
import { formOrigin } from "@/lib/web-form-store";
import { BUILT_INS, builtInBody, type BuiltIn } from "@/lib/esign-library";
import { LP_SOURCE_LINE } from "@/lib/launch-pack-docs";
import { CATEGORY_LABEL, ROLES, ROLE_LABEL, type DocCategory, type SignerRole, type SourcePdf } from "@/lib/esign-types";
import { IMPORT_TYPES, MAX_IMPORT_BYTES, MAX_TEXT, cleanImport, importKind, pageCount, wordingFlags } from "@/lib/esign";
import { pdfBody, pdfPageCount, sha256Bytes } from "@/lib/esign-pdf";
import { addSource, duplicateSource } from "@/lib/ops-docs";
import { fileOrder, templateOrder } from "@/lib/esign-import";
import type { AppState } from "@/lib/types";
import { Modal } from "./Modal";

type Step = "pick" | "template" | "import";

export function CreateDocument({ onClose, onBulk, start = "pick" }: { onClose: () => void; onBulk?: () => void; start?: Step }) {
  const { state, act } = useStore();
  const router = useRouter();
  const [step, setStep] = useState<Step>(start);
  const [tpl, setTpl] = useState<BuiltIn | null>(null);
  const mine = state.docSources.filter((x) => x.imported).sort(templateOrder);

  const open = (fn: (s: AppState, now: string) => { state: AppState; id: string }) => {
    let id = "";
    act((s, now) => { const r = fn(s, now); id = r.id; return r.state; });
    onClose();
    if (id) router.push(`/documents/${id}`);
  };

  if (step === "template" && tpl) return <FromTemplate tpl={tpl} onBack={() => setStep("pick")} onClose={onClose} onCreate={open} />;
  if (step === "import") return <ImportTemplate onBack={start === "import" ? undefined : () => setStep("pick")} onClose={onClose} onCreate={open} />;

  return (
    <Modal title="Create new document" onClose={onClose} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        <button className="card flat flex flex-col items-start gap-1 border-2 border-dashed !border-[#cbd6d2] text-left hover:!border-[var(--acc)]" onClick={() => open((s, now) => addSource(s, { title: "Untitled document", body: "# Untitled document\n\nWrite or paste the text here.", roles: ["member"] }, now))}>
          <b className="text-[15px]">Start blank</b><span className="muted text-[13px]">Write the text, then place fields on its pages.</span>
        </button>
        <button className="card flat flex flex-col items-start gap-1 border-2 border-dashed !border-[#cbd6d2] text-left hover:!border-[var(--acc)]" onClick={() => setStep("import")}>
          <b className="text-[15px]">New template of your own</b><span className="muted text-[13px]">Paste text, or upload a PDF, .txt, .md or .html file. Only your company sees it.</span>
        </button>
      </div>

      <section className="flex flex-col gap-1">
        <div className="flex items-center gap-2"><h3 className="faint mr-auto text-[12px] font-bold uppercase tracking-[0.08em]">Your templates</h3>{onBulk ? <button className="btn sm ghost" onClick={onBulk}>Import many</button> : null}</div>
        {mine.length ? mine.map((m) => (
          <div key={m.id} className="flex flex-wrap items-center gap-2 border-b border-[#f0f2f1] py-2.5 text-[14px] last:border-0">
            {m.file?.order !== undefined ? <span className="muted w-7 text-right text-[13px]">{m.file.order}</span> : null}
            <span className="mr-auto min-w-0 flex-1"><b>{m.title}</b><span className="muted block text-[12.5px]">{m.pdf ? `PDF · ${m.pdf.pages} pages` : `${pageCount(m.body, m.extraPages)} pages of text`} · {m.fields.length} fields · {CATEGORY_LABEL[m.category]}</span></span>
            <button className="btn sm" onClick={() => { onClose(); router.push(`/documents/${m.id}`); }}>Edit</button>
            <button className="btn sm pri" onClick={() => open((s, now) => duplicateSource(s, m.id, now))}>Start from it</button>
          </div>
        )) : <p className="muted py-2 text-[13.5px]">None yet. Bring in your own with “New template of your own”.</p>}
      </section>

      {(["members", "landlords"] as const).map((g) => (
        <section key={g} className="flex flex-col gap-1">
          <h3 className="faint text-[12px] font-bold uppercase tracking-[0.08em]">CoBunk templates · {CATEGORY_LABEL[g]}</h3>
          {BUILT_INS.filter((t) => t.category === g && t.from !== "pack").map((t) => (
            <div key={t.key} className="flex flex-wrap items-center gap-2 border-b border-[#f0f2f1] py-2.5 text-[14px] last:border-0">
              <span className="mr-auto min-w-0 flex-1"><b>{t.title}</b><span className="muted block text-[12.5px]">{t.what}</span></span>
              <span className={`chip ${t.status === "lawyer" ? "y" : "g"}`}>{t.status === "lawyer" ? "Have a lawyer review" : "Ready"}</span>
              {!t.roles.length ? <span className="chip">No signature</span> : null}
              <button className="btn sm" onClick={() => { setTpl(t); setStep("template"); }}>Use</button>
            </div>
          ))}
        </section>
      ))}
      <section className="flex flex-col gap-1" aria-labelledby="lp-head">
        <h3 id="lp-head" className="faint text-[12px] font-bold uppercase tracking-[0.08em]">Launch Pack</h3>
        <p className="muted text-[12.5px]">{LP_SOURCE_LINE}. Her words, laid out with your letterhead.</p>
        {BUILT_INS.filter((t) => t.from === "pack").map((t) => (
          <div key={t.key} className="flex flex-wrap items-center gap-2 border-b border-[#f0f2f1] py-2.5 text-[14px] last:border-0">
            <span className="mr-auto min-w-0 flex-1"><b>{t.title}</b>{t.note ? <span className="muted block text-[12.5px]">{t.note}</span> : null}</span>
            <span className="chip">{t.pdfOnly ? "PDF" : t.kind === "guide" ? "Guide" : "Document"}</span>
            {t.checkWording ? <span className="chip y">Check wording</span> : null}
            {t.roles.length ? <span className="chip y">Have a lawyer review</span> : <span className="chip">No signature</span>}
            {t.pdf ? <a className="btn sm ghost" href={t.pdf} target="_blank" rel="noreferrer">Original PDF</a> : null}
            <button className="btn sm" onClick={() => { setTpl(t); setStep("template"); }}>Use</button>
          </div>
        ))}
      </section>
      <p className="faint text-[12.5px]">These are starting points, not legal advice. Laws on room rentals, deposits and fees differ by state and city.</p>
    </Modal>
  );
}

function FromTemplate({ tpl, onBack, onClose, onCreate }: { tpl: BuiltIn; onBack: () => void; onClose: () => void; onCreate: (fn: (s: AppState, now: string) => { state: AppState; id: string }) => void }) {
  const { state, mode } = useStore();
  const [personId, setPersonId] = useState("");
  const [houseId, setHouseId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A Launch Pack file that's only a PDF: it comes in as an uploaded PDF, with your letterhead on top.
  const createPdf = async () => {
    if (!tpl.pdf) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(tpl.pdf);
      if (!res.ok) throw new Error("The PDF couldn't be loaded. Try again.");
      const bytes = new Uint8Array(await res.arrayBuffer());
      const pages = await pdfPageCount(bytes);
      const sha = await sha256Bytes(bytes);
      const name = `${tpl.title}.pdf`;
      const id = uid("file");
      const path = storagePath(state.org.id, "team", id, name);
      await saveFile(mode, path, new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const pdf: SourcePdf = { fileId: id, path, name, size: bytes.length, pages, sha };
      onCreate((s, now) => addSource(attachFile(s, { id, name, kind: "Template", path, type: "application/pdf", size: bytes.length, access: "team" }, now), {
        title: tpl.title, body: pdfBody(tpl.title, name, sha), template: tpl.key, category: tpl.category, roles: tpl.roles, pdf, letterheadOnPdf: true,
      }, now));
    } catch (e) {
      setError((e as { code?: string })?.code === "storage/unauthorized" ? "That wasn't saved. Your plan may not allow changes right now: see Settings › Billing." : (e as Error).message || "That didn't save. Try again.");
      setBusy(false);
    }
  };
  const wants = tpl.category === "landlords" ? ["landlord", "owner_lead"] : ["member", "applicant"];
  const people = state.people.filter((p) => p.roles.some((r) => wants.includes(r)));
  const create = () => {
    if (tpl.pdfOnly) return void createPdf();
    const p = state.people.find((x) => x.id === personId);
    const h = state.houses.find((x) => x.id === houseId);
    const body = builtInBody(state, tpl.key, { applicationLink: `${formOrigin()}/form/${state.org.id}` }, p, h);
    onCreate((s, now) => addSource(s, { title: tpl.title, body, template: tpl.key, category: tpl.category, roles: tpl.roles, starter: tpl.roles.length > 0 }, now));
  };
  return (
    <Modal title={tpl.title} onClose={onClose} footer={<><button className="btn ghost" onClick={onBack}>Back</button><button className="btn pri" disabled={busy} onClick={create}>{busy ? "Saving…" : "Create and edit"}</button></>}>
      {tpl.from === "pack" ? (
        <div className="flex flex-col gap-1.5">
          <p className="muted text-[13px]">{LP_SOURCE_LINE}.</p>
          {tpl.note ? <p className="text-[14px]">{tpl.note}</p> : null}
          <div className="flex flex-wrap items-center gap-2">
            {tpl.checkWording ? <span className="chip y">Check wording</span> : null}
            {tpl.pdf ? <a className="btn sm ghost" href={tpl.pdf} target="_blank" rel="noreferrer">View the original PDF</a> : null}
          </div>
        </div>
      ) : <p className="text-[14px]">{tpl.what}</p>}
      {tpl.status === "lawyer" && !(tpl.from === "pack" && /lawyer/i.test(tpl.note ?? "")) ? <p className="chip y self-start">Have a lawyer in your state review this before the first time you use it.</p> : null}
      {tpl.from === "draft" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field">Fill in from (optional)<select className="input" value={personId} onChange={(e) => setPersonId(e.target.value)}><option value="">Nobody: keep it general</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="field">House (optional)<select className="input" value={houseId} onChange={(e) => setHouseId(e.target.value)}><option value="">None</option>{state.houses.map((h) => <option key={h.id} value={h.id}>{h.address}</option>)}</select></label>
        </div>
      ) : tpl.from === "pack" ? (
        <p className="muted text-[13.5px]">{tpl.pdfOnly ? "This one is a PDF: it's added as an uploaded PDF with your letterhead across the top of page 1 (you can turn that off). Place the fields on it in the editor." : "Her wording stays as she wrote it. Your company's details are filled in now; the member's name, the house and the dates fill in when you send it. Her blanks and tick boxes already have fields on them. Any [placeholder] left in brackets needs replacing before you send it."}</p>
      ) : (
        <p className="muted text-[13.5px]">Your company&apos;s name and apply link are filled in now. The house, room price and name fill in when you send it; anything your records don&apos;t have stays a blank to fill in.</p>
      )}
      {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
      <p className="muted text-[13.5px]">{tpl.roles.length ? `Signed by ${tpl.roles.map((r) => ROLE_LABEL[r].toLowerCase()).join(", then ")}. It starts with a name, signature and date for each; move them or add more in the editor.` : "No signatures: print it or hand it out. You can add a signer in the editor."}</p>
    </Modal>
  );
}

type Loaded = { kind: "text"; text: string; cut: boolean; from: string; size: number } | { kind: "pdf"; file: File; bytes: Uint8Array; pages: number; sha: string };

function ImportTemplate({ onBack, onClose, onCreate }: { onBack?: () => void; onClose: () => void; onCreate: (fn: (s: AppState, now: string) => { state: AppState; id: string }) => void }) {
  const { state, mode } = useStore();
  const [how, setHow] = useState<"paste" | "file">("paste");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<DocCategory>("members");
  const [roles, setRoles] = useState<SignerRole[]>(["member"]);
  const [paste, setPaste] = useState("");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const text = how === "paste" ? cleanImport(paste, /<\/?(p|div|h\d|br|li)\b/i.test(paste) ? "html" : "txt") : loaded?.kind === "text" ? { text: loaded.text, cut: loaded.cut } : null;
  const flags = text ? wordingFlags(text.text, checkAd) : [];
  const ready = title.trim().length > 0 && ((how === "paste" && (text?.text.length ?? 0) >= 20) || (how === "file" && !!loaded && (loaded.kind === "pdf" || loaded.text.length >= 20)));

  const pick = async (f: File | undefined) => {
    setError(null);
    setLoaded(null);
    if (!f) return;
    if (!title.trim()) setTitle(fileOrder(f.name).title);
    try {
      if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) {
        if (f.size > 15 * 1024 * 1024) throw new Error("Keep PDFs under 15 MB.");
        const bytes = new Uint8Array(await f.arrayBuffer());
        const pages = await pdfPageCount(bytes).catch(() => { throw new Error("That PDF couldn't be read. If it has a password, save a copy without one."); });
        if (pages > 60) throw new Error("Keep PDFs to 60 pages or fewer.");
        setLoaded({ kind: "pdf", file: f, bytes, pages, sha: await sha256Bytes(bytes) });
        return;
      }
      const kind = importKind(f.name);
      if (!kind) throw new Error("Upload a PDF, .txt, .md or .html file.");
      if (f.size > MAX_IMPORT_BYTES) throw new Error("That file is too big. Split it into a few documents.");
      const r = cleanImport(await f.text(), kind);
      setLoaded({ kind: "text", text: r.text, cut: r.cut, from: f.name, size: f.size });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const picked = how === "file" ? (loaded?.kind === "pdf" ? { name: loaded.file.name, size: loaded.file.size } : loaded?.kind === "text" ? { name: loaded.from, size: loaded.size } : undefined) : undefined;
      const order = picked ? fileOrder(picked.name).order : undefined;
      const base = { title: title.trim(), category, roles, imported: true, starter: false, ...(picked ? { file: { ...picked, ...(order !== undefined ? { order } : {}) } } : {}) };
      if (how === "file" && loaded?.kind === "pdf") {
        const id = uid("file");
        const path = storagePath(state.org.id, "team", id, loaded.file.name);
        await saveFile(mode, path, new Blob([loaded.bytes as BlobPart], { type: "application/pdf" }));
        const pdf: SourcePdf = { fileId: id, path, name: loaded.file.name, size: loaded.file.size, pages: loaded.pages, sha: loaded.sha };
        onCreate((s, now) => addSource(attachFile(s, { id, name: loaded.file.name, kind: "Template", path, type: "application/pdf", size: loaded.file.size, access: "team" }, now), { ...base, body: pdfBody(base.title, loaded.file.name, loaded.sha), pdf }, now));
      } else if (text) {
        onCreate((s, now) => addSource(s, { ...base, body: text.text }, now));
      }
    } catch (e) {
      setError((e as { code?: string })?.code === "storage/unauthorized" ? "That wasn't saved. Your plan may not allow changes right now: see Settings › Billing." : (e as Error).message || "That didn't save. Try again.");
      setBusy(false);
    }
  };

  return (
    <Modal title="New template of your own" onClose={onClose} wide footer={<>
      {onBack ? <button className="btn ghost" onClick={onBack}>Back</button> : null}
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn pri" disabled={!ready || busy} onClick={create}>{busy ? "Saving…" : "Save and place fields"}</button>
    </>}>
      <p className="muted text-[13.5px]">It&apos;s saved with your company&apos;s records under Your templates, and only your team can see it. Then place fields and send it like any other document.</p>
      <div className="grid gap-3 md:grid-cols-[1fr_180px]">
        <label className="field">Name<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Room rental agreement" /></label>
        <label className="field">For<select className="input" value={category} onChange={(e) => setCategory(e.target.value as DocCategory)}>{(Object.keys(CATEGORY_LABEL) as DocCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></label>
      </div>
      <fieldset className="flex flex-wrap items-center gap-3 text-[13.5px]">
        <legend className="field mb-1.5">Who signs (you can change it later)</legend>
        {ROLES.map((r) => (
          <label key={r} className="flex items-center gap-1.5"><input type="checkbox" className="h-4 w-4 accent-[var(--acc)]" checked={roles.includes(r)} onChange={(e) => setRoles(e.target.checked ? [...roles, r] : roles.filter((x) => x !== r))} />{ROLE_LABEL[r]}</label>
        ))}
      </fieldset>
      <div className="flex gap-1.5" role="group" aria-label="How to bring it in">
        <button className={`btn sm ${how === "paste" ? "pri" : ""}`} aria-pressed={how === "paste"} onClick={() => setHow("paste")}>Paste text</button>
        <button className={`btn sm ${how === "file" ? "pri" : ""}`} aria-pressed={how === "file"} onClick={() => setHow("file")}>Upload a file</button>
      </div>
      {how === "paste" ? (
        <label className="field">The text
          <textarea className="textarea min-h-[280px] font-mono text-[13px] leading-[1.55]" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"# Title\n\nParagraphs, with a blank line between them.\n\nName: __________"} />
        </label>
      ) : (
        <label className="field">PDF, .txt, .md or .html
          <input className="input" type="file" accept={`application/pdf,.pdf,${IMPORT_TYPES}`} onChange={(e) => pick(e.target.files?.[0])} />
          <span className="faint text-[12.5px] font-normal">Read in this browser. Text files become plain text with headings kept; a PDF keeps its own pages, up to 15 MB.</span>
        </label>
      )}
      {loaded?.kind === "pdf" ? <p className="chip g self-start">{loaded.file.name} · {loaded.pages} {loaded.pages === 1 ? "page" : "pages"}</p> : null}
      {text && text.text ? (
        <p className="muted text-[13px]">{text.text.length.toLocaleString("en-US")} characters · about {pageCount(text.text, 0)} {pageCount(text.text, 0) === 1 ? "page" : "pages"}{(text.text.match(/_{4,}/g) ?? []).length ? ` · ${(text.text.match(/_{4,}/g) ?? []).length} blanks to fill in` : ""}</p>
      ) : null}
      {text?.cut ? <p className="chip y self-start">Long file: the first {MAX_TEXT.toLocaleString("en-US")} characters were kept. Bring the rest in as a second document.</p> : null}
      {flags.length ? (
        <div className="flex flex-col gap-1 rounded-[12px] bg-[var(--gold-l)] p-2.5 text-[13px] text-[var(--gold-ink)]">
          <b>Wording to look at (fair housing)</b>
          {flags.map((f) => <span key={f.text}>“{f.text}”: {f.why} {f.fix}</span>)}
          <span className="text-[12px]">A word check, not legal advice. You can still save it and change the text in the editor.</span>
        </div>
      ) : null}
      {error ? <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">{error}</p> : null}
    </Modal>
  );
}
