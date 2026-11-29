"use client";

// Documents › Your templates › Import many: bring in a set of templates at once (PDFs, .txt, .md,
// .html), in the order their file names give. Each becomes the company's own template, kept with its
// records and files. Every file ends with an outcome: imported, already there, or couldn't be read.

import { useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { uid } from "@/lib/ops";
import { checkAd } from "@/lib/listing";
import { saveFile } from "@/lib/files";
import { attachFile, storagePath } from "@/lib/attach";
import { CATEGORY_LABEL, ROLES, ROLE_LABEL, type DocCategory, type SignerRole } from "@/lib/esign-types";
import { IMPORT_TYPES, MAX_IMPORT_BYTES, cleanImport, wordingFlags } from "@/lib/esign";
import { pdfBody, sha256Bytes } from "@/lib/esign-pdf";
import { planImports, type PlannedImport } from "@/lib/esign-import";
import { addSource } from "@/lib/ops-docs";
import { Modal } from "./Modal";
import { pdfText } from "./pdf-view";

type Outcome = { state: "waiting" | "working" | "imported" | "already" | "failed"; why?: string; flags?: number; pages?: number };
type Row = PlannedImport<File> & { outcome: Outcome };

const MAX_PDF = 15 * 1024 * 1024;
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function BulkImport({ onClose }: { onClose: (msg?: string) => void }) {
  const { state, act, mode } = useStore();
  const [category, setCategory] = useState<DocCategory>("members");
  const [roles, setRoles] = useState<SignerRole[]>(["member"]);
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const choose = (list: FileList | File[] | null) => {
    if (!list || running) return;
    // Before importing, more files join the same list (and everything is checked again). After, a new batch starts.
    const files = [...(finished ? [] : rows.map((r) => r.file)), ...Array.from(list)];
    setFinished(false);
    setRows(planImports(files, state.docSources).map((p) => ({
      ...p,
      outcome: p.duplicate === "existing" ? { state: "already", why: "A template with this name and size is already in Your templates." }
        : p.duplicate === "batch" ? { state: "already", why: "The same file is in this batch twice." }
        : !p.kind ? { state: "failed", why: "Not a PDF, .txt, .md or .html file." }
        : { state: "waiting" },
    })));
  };

  const set = (i: number, o: Outcome) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, outcome: o } : r)));

  /** Reads one file and saves it as a template. Throws with the reason it couldn't. */
  const importOne = async (r: Row): Promise<Outcome> => {
    const f = r.file;
    const fileInfo = { name: f.name, size: f.size, ...(r.order !== undefined ? { order: r.order } : {}) };
    const base = { title: r.title, category, roles, imported: true, starter: false, file: fileInfo };
    if (r.kind === "pdf") {
      if (f.size > MAX_PDF) throw new Error("Bigger than 15 MB.");
      const bytes = new Uint8Array(await f.arrayBuffer());
      const read = await pdfText(bytes).catch(() => { throw new Error("The PDF couldn't be opened. If it has a password, save a copy without one."); });
      if (read.pages > 60) throw new Error(`${read.pages} pages: keep PDFs to 60 or fewer.`);
      const found = read.text.trim() ? wordingFlags(read.text, checkAd) : [];
      const flags = found.length;
      const sha = await sha256Bytes(bytes);
      const id = uid("file");
      const path = storagePath(state.org.id, "team", id, f.name);
      await saveFile(mode, path, new Blob([bytes as BlobPart], { type: "application/pdf" }));
      act((s, now) => addSource(
        attachFile(s, { id, name: f.name, kind: "Template", path, type: "application/pdf", size: f.size, access: "team" }, now),
        { ...base, body: pdfBody(r.title, f.name, sha), pdf: { fileId: id, path, name: f.name, size: f.size, pages: read.pages, sha }, wordingFlags: found },
        now,
      ).state);
      return { state: "imported", flags, pages: read.pages, why: read.text.trim() ? undefined : "No text to check (a scanned PDF?)." };
    }
    if (f.size > MAX_IMPORT_BYTES) throw new Error("Too big for a text template (2 MB at most).");
    const clean = cleanImport(await f.text(), r.kind!);
    if (clean.text.trim().length < 20) throw new Error("No text found in it.");
    const flags = wordingFlags(clean.text, checkAd).length;
    act((s, now) => addSource(s, { ...base, body: clean.text, starter: true }, now).state);
    return { state: "imported", flags, why: clean.cut ? "Very long: only the first 60,000 characters were kept." : undefined };
  };

  const run = async () => {
    setRunning(true);
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].outcome.state !== "waiting") continue;
      set(i, { state: "working" });
      try {
        set(i, await importOne(rows[i]));
      } catch (e) {
        const code = (e as { code?: string })?.code;
        set(i, { state: "failed", why: code === "storage/unauthorized" || code === "permission-denied" ? "Not saved: your plan may not allow changes right now (Settings › Billing)." : (e as Error)?.message || "Couldn't be read." });
      }
    }
    setRunning(false);
    setFinished(true);
  };

  const count = (st: Outcome["state"]) => rows.filter((r) => r.outcome.state === st).length;
  const waiting = count("waiting");
  const checks = rows.filter((r) => r.outcome.state === "imported" && r.outcome.flags).length;
  const summary = `${count("imported")} imported · ${count("already")} already there · ${count("failed")} couldn't be read`;

  return (
    <Modal title="Import many templates" onClose={() => { if (!running) onClose(finished ? summary : undefined); }} wide footer={<>
      <button className="btn" disabled={running} onClick={() => onClose(finished ? summary : undefined)}>{finished ? "Done" : "Cancel"}</button>
      {!finished || waiting ? <button className="btn pri" disabled={running || !waiting} onClick={run}>{running ? `Importing… ${rows.length - waiting - count("already") - count("failed")} of ${rows.length}` : `Import ${waiting} ${waiting === 1 ? "file" : "files"}`}</button> : null}
    </>}>
      <p className="muted text-[13.5px]">They go in by the number each file name starts with (“01 - …”, “02 - …”), then alphabetically, and keep that order in Your templates. The title comes from the file name. Only your team can see them.</p>
      <div className="grid gap-3 md:grid-cols-[180px_1fr]">
        <label className="field">For<select className="input" value={category} disabled={running} onChange={(e) => setCategory(e.target.value as DocCategory)}>{(Object.keys(CATEGORY_LABEL) as DocCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></label>
        <fieldset className="flex flex-wrap items-center gap-3 text-[13.5px]">
          <legend className="field mb-1.5">Who signs (change each one later in the editor)</legend>
          {ROLES.map((r) => (
            <label key={r} className="flex items-center gap-1.5"><input type="checkbox" disabled={running} className="h-4 w-4 accent-[var(--acc)]" checked={roles.includes(r)} onChange={(e) => setRoles(e.target.checked ? [...roles, r] : roles.filter((x) => x !== r))} />{ROLE_LABEL[r]}</label>
          ))}
        </fieldset>
      </div>
      <div
        role="button" tabIndex={0} aria-label="Choose files to import"
        onClick={() => input.current?.click()} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files); }}
        className={`flex cursor-pointer flex-col items-center gap-1 rounded-[14px] border-2 border-dashed p-6 text-center text-[14px] ${over ? "border-[var(--acc)] bg-[var(--acc-l,#eaf6f1)]" : "border-[#cbd6d2]"}`}
      >
        <b>Drop files here, or click to choose</b>
        <span className="muted text-[12.5px]">PDFs (up to 15 MB and 60 pages each, shown exactly as they are), .txt, .md or .html</span>
        <input ref={input} className="hidden" type="file" multiple accept={`application/pdf,.pdf,${IMPORT_TYPES}`} onChange={(e) => { choose(e.target.files); e.target.value = ""; }} />
      </div>
      {rows.length ? (
        <>
          <p className="text-[13px] font-semibold" role="status">{rows.length} {rows.length === 1 ? "file" : "files"} · {summary}{checks ? ` · ${checks} to check for wording` : ""}</p>
          <div className="max-h-[46vh] overflow-auto rounded-[12px] border border-[var(--line)]">
            <table className="tbl text-[13px]">
              <thead className="sticky top-0 bg-white"><tr><th className="w-[44px]">#</th><th>Title</th><th>File</th><th>Result</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.file.name}-${i}`}>
                    <td className="muted">{r.order ?? "—"}</td>
                    <td className="font-semibold">{r.title}</td>
                    <td className="muted break-all">{r.file.name}<span className="faint block text-[11.5px]">{kb(r.file.size)}</span></td>
                    <td>
                      <span className={`chip ${r.outcome.state === "imported" ? "g" : r.outcome.state === "failed" ? "r" : r.outcome.state === "already" ? "" : r.outcome.state === "working" ? "b" : ""}`}>
                        {{ waiting: "Waiting", working: "Importing…", imported: "Imported", already: "Already there", failed: "Couldn't read" }[r.outcome.state]}
                      </span>
                      {r.outcome.flags ? <span className="chip y ml-1">Check wording</span> : null}
                      {r.outcome.pages ? <span className="faint ml-1 text-[11.5px]">{r.outcome.pages} pp.</span> : null}
                      {r.outcome.why ? <span className="muted block text-[12px]">{r.outcome.why}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {checks ? <p className="faint text-[12.5px]">“Check wording” means the fair housing word check found something to look at. It&apos;s a warning, not a block: open the template, fix the text if needed, then use Mark reviewed.</p> : null}
        </>
      ) : null}
    </Modal>
  );
}
