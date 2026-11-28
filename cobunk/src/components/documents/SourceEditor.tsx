"use client";

// Documents › edit a source document: its text (or uploaded PDF), the fields on its pages, who
// signs and in what order. Like Cycle Leads' document editor: pages in the middle, thumbnails on
// the left, the field toolbox and a field's properties on the right.

import Link from "next/link";
import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { uid } from "@/lib/ops";
import { checkAd } from "@/lib/listing";
import { blanksIn } from "@/lib/doc-drafts";
import { fileUrl } from "@/lib/files";
import {
  BINDINGS, CATEGORY_LABEL, FIELD_META, FIELD_ORDER, ROLES, ROLE_COLOR, ROLE_LABEL,
  type DocCategory, type DocField, type DocSource, type FieldType, type SignerRole,
} from "@/lib/esign-types";
import { LP_SOURCE_LINE, lpTemplates } from "@/lib/launch-pack-docs";
import { MAX_TEXT, TOKEN_BINDING, brandOf, newField, readiness, readinessWarnings, rolesOf, sourcePages, tokensIn, wordingFlags } from "@/lib/esign";
import { addField, alignFields, duplicateField, initialsEveryPage, markReviewed, moveRole, removeField, removeRole, updateField, updateSource, type Align } from "@/lib/ops-docs";
import { Empty, useToast } from "@/components/ui";
import { DocPage } from "./DocPage";
import { Thumbs, usePageBgs } from "./DocPages";
import { SendDialog } from "./SendDialog";

export function SourceEditor({ id }: { id: string }) {
  const { state, act, mode } = useStore();
  const toast = useToast();
  const src = state.docSources.find((x) => x.id === id);
  const [selected, setSel] = useState<string[]>([]);
  const setSelected = (fid: string | null, add?: boolean) =>
    setSel((cur) => (fid === null ? [] : add ? (cur.includes(fid) ? cur.filter((x) => x !== fid) : [...cur, fid]) : [fid]));
  const [armed, setArmed] = useState<FieldType | null>(null);
  const [role, setRole] = useState<SignerRole | null>(null);
  const [editingText, setEditingText] = useState(false);
  const [sending, setSending] = useState(false);

  const pdfPath = src?.pdf?.path;
  // usePageBgs keys on `key`, so a new object each render doesn't reload the PDF.
  const pdf = pdfPath ? { key: `${mode}:${pdfPath}`, load: async () => (await fetch(await fileUrl(mode, pdfPath))).arrayBuffer() } : null;
  const total = src ? sourcePages(src) : 1;
  const roles = src ? rolesOf(src) : [];
  const { bgs, error } = usePageBgs(src?.body ?? "", total, pdf, { brand: brandOf(state), title: src?.title ?? "", roles, pdfLetterhead: src?.letterheadOnPdf });

  const field = selected.length === 1 ? src?.fields.find((f) => f.id === selected[0]) ?? null : null;
  const placing: SignerRole = role && roles.includes(role) ? role : roles[0] ?? "member";

  const remove = (fid: string | string[]) => { act((s, at) => removeField(s, id, fid, at)); setSel([]); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "Escape") { setArmed(null); setSel([]); }
      if ((e.key === "Delete" || e.key === "Backspace") && selected.length) { e.preventDefault(); act((s, at) => removeField(s, id, selected, at)); setSel([]); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [selected, act, id]);

  if (!src) return <Empty title="We couldn't find that document"><Link className="underline" href="/documents">Back to Documents</Link></Empty>;

  const problems = readiness(src);
  const pack = src.template?.startsWith("lp-") ? lpTemplates().find((t) => t.key === src.template) : undefined;
  const place = (type: FieldType, x: number, y: number, page: number) => {
    const f = newField(uid("fld"), type, placing, page, x, y);
    act((s, at) => addField(s, id, f, at));
    setSelected(f.id);
    setArmed(null);
  };
  const patch = (p: Partial<DocField>) => field && act((s, at) => updateField(s, id, field.id, p, at));

  return (
    <div className="flex flex-col gap-4">
      <div className="card flex flex-wrap items-center gap-2 !py-3">
        <Link className="btn sm ghost" href="/documents">← Documents</Link>
        <TitleInput key={src.id} value={src.title} onSave={(title) => act((s, at) => updateSource(s, id, { title }, at))} />
        <select className="input !min-h-[34px] !w-auto !py-0 text-[13px]" aria-label="Category" value={src.category} onChange={(e) => act((s, at) => updateSource(s, id, { category: e.target.value as DocCategory }, at))}>
          {(Object.keys(CATEGORY_LABEL) as DocCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
        </select>
        {src.imported ? <span className="chip b">Your template</span> : null}
        {src.pdf ? <span className="chip">PDF · {src.pdf.pages} {src.pdf.pages === 1 ? "page" : "pages"}</span> : null}
        <span className={`chip ${problems.length ? "y" : "g"}`}>{problems.length ? `${problems.length} to fix before sending` : "Ready to send"}</span>
        <span className="mr-auto" />
        {!src.pdf ? <button className={`btn sm ${editingText ? "pri" : ""}`} aria-pressed={editingText} onClick={() => setEditingText(!editingText)}>{editingText ? "Done editing text" : "Edit text"}</button> : null}
        <button className="btn sm pri" disabled={!!problems.length} title={problems[0]} onClick={() => setSending(true)}>Send for signing</button>
      </div>
      {pack ? (
        <div className="card flat flex flex-wrap items-center gap-2 !py-2.5 text-[13.5px]">
          <span className="chip b">Launch Pack</span>
          <span className="muted mr-auto min-w-0 flex-1">{LP_SOURCE_LINE}.{pack.note ? <span className="block text-[var(--ink)]">{pack.note}</span> : null}</span>
          {pack.checkWording ? <span className="chip y" title="Read it over before you use it">Check wording</span> : null}
          {pack.file.pdf ? <a className="btn sm ghost" href={pack.file.pdf} target="_blank" rel="noreferrer">View the original PDF</a> : null}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[150px_minmax(0,1fr)_310px]">
        <aside className="hidden max-h-[calc(100vh-150px)] overflow-y-auto lg:sticky lg:top-4 lg:block">
          {bgs ? (
            <Thumbs bgs={bgs} fields={src.fields} extra={!src.pdf ? (
              <div className="flex flex-col gap-1.5">
                <button className="btn sm" onClick={() => act((s, at) => updateSource(s, id, { extraPages: src.extraPages + 1 }, at))}>Add a blank page</button>
                {src.extraPages > 0 ? <button className="btn sm ghost" onClick={() => act((s, at) => updateSource(s, id, { extraPages: src.extraPages - 1 }, at))}>Remove last blank page</button> : null}
              </div>
            ) : null} />
          ) : null}
        </aside>

        <main className="flex min-w-0 flex-col gap-5">
          {editingText && !src.pdf ? (
            <TextEditor src={src} onSave={(body) => { act((s, at) => updateSource(s, id, { body }, at)); toast.show("Text saved."); }} />
          ) : error ? (
            <p role="alert" className="card text-[14px] font-semibold text-[#b42318]">{error}</p>
          ) : !bgs ? (
            <p className="card muted text-center text-[14px]" role="status">Opening the PDF…</p>
          ) : (
            <>
              {armed ? <p className="chip y self-start" role="status">Click on a page to place “{FIELD_META[armed].label}” for {ROLE_LABEL[placing].toLowerCase()}. Esc to stop.</p> : null}
              {bgs.map((bg, i) => (
                <DocPage
                  key={i}
                  n={i + 1}
                  bg={bg}
                  mode="edit"
                  fields={src.fields.filter((f) => f.page === i + 1)}
                  edit={{
                    armed, selected,
                    onSelect: setSelected,
                    onPlace: (t, x, y) => place(t, x, y, i + 1),
                    onMove: (fid, at) => act((s, t) => updateField(s, id, fid, at, t)),
                  }}
                />
              ))}
            </>
          )}
        </main>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-150px)] lg:self-start lg:overflow-y-auto">
          {field ? (
            <FieldProps
              f={field}
              pages={total}
              roles={roles}
              onChange={patch}
              onDuplicate={() => { let nid = ""; act((s, at) => { const r = duplicateField(s, id, field.id, at); nid = r.id; return r.state; }); if (nid) setSelected(nid); }}
              onRemove={() => remove(field.id)}
              onClose={() => setSel([])}
            />
          ) : selected.length > 1 ? (
            <section className="card flex flex-col gap-2.5" aria-label="Line up fields">
              <div className="flex items-center gap-2"><h3 className="mr-auto">{selected.length} fields</h3><button className="btn sm ghost" onClick={() => setSel([])}>Done</button></div>
              <p className="muted text-[12.5px]">Lined up with the first one you picked.</p>
              <div className="flex flex-wrap gap-1.5">
                {([["left", "Align left"], ["top", "Align tops"], ["size", "Same size"]] as [Align, string][]).map(([how, label]) => (
                  <button key={how} className="btn sm" onClick={() => act((s, at) => alignFields(s, id, selected, how, at))}>{label}</button>
                ))}
              </div>
              <button className="btn sm danger self-start" onClick={() => remove(selected)}>Remove {selected.length} fields</button>
            </section>
          ) : (
            <>
              <Signers src={src} placing={placing} onPlacing={setRole} />
              <Toolbox placing={placing} armed={armed} onArm={setArmed} onInitials={() => { act((s, at) => initialsEveryPage(s, id, placing, at)); toast.show(`Initials on every page for ${ROLE_LABEL[placing].toLowerCase()}.`); }} />
              {src.pdf ? (
                <label className="card flex items-start gap-2 text-[13.5px]">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--acc)]" checked={!!src.letterheadOnPdf} onChange={(e) => act((s, at) => updateSource(s, id, { letterheadOnPdf: e.target.checked }, at))} />
                  <span><b>Add our letterhead</b><br /><span className="muted text-[12.5px]">Covers the top of page 1 with your logo and details. Leave it off if the PDF has its own.</span></span>
                </label>
              ) : null}
            </>
          )}
          <Checks src={src} problems={problems} />
        </aside>
      </div>
      {sending ? <SendDialog source={src} onClose={(m) => { setSending(false); if (m) toast.show(m); }} /> : null}
      {toast.node}
    </div>
  );
}

function TitleInput({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return (
    <input
      className="input !min-h-[36px] min-w-[220px] flex-1 !py-1 text-[16px] font-bold sm:max-w-[420px]"
      aria-label="Document name"
      value={v}
      maxLength={200}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { if (v.trim() && v !== value) onSave(v.trim()); else setV(value); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
    />
  );
}

function TextEditor({ src, onSave }: { src: DocSource; onSave: (body: string) => void }) {
  const [body, setBody] = useState(src.body);
  const tokens = tokensIn(body);
  const changed = body !== src.body;
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto">The document&apos;s text</h3>
        <span className="faint text-[12.5px]">{body.length.toLocaleString("en-US")} of {MAX_TEXT.toLocaleString("en-US")} characters</span>
        <button className="btn sm pri" disabled={!changed || body.length > MAX_TEXT} onClick={() => onSave(body)}>Save text</button>
      </div>
      <textarea className="textarea min-h-[60vh] font-mono text-[13px] leading-[1.55]" value={body} onChange={(e) => setBody(e.target.value)} onBlur={() => { if (changed && body.length <= MAX_TEXT) onSave(body); }} aria-label="Document text" />
      <p className="faint text-[12.5px]">
        Start a line with <code># </code> for a heading or <code>## </code> for a smaller one. Leave a blank line between paragraphs. Lines like <code>__________</code> stay as blanks: put a text field over one for the signer to fill in.
        {blanksIn(body) ? ` ${blanksIn(body)} blanks in the text.` : ""}
      </p>
      {tokens.length ? (
        <p className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
          <span className="faint">Filled in when you send it:</span>
          {tokens.map((t) => <span key={t} className={`chip ${TOKEN_BINDING[t] ? "g" : "y"}`} title={TOKEN_BINDING[t] ? BINDINGS.find((b) => b.value === TOKEN_BINDING[t])?.label : "Not in your records: becomes a blank"}>{`{${t}}`}</span>)}
        </p>
      ) : null}
    </section>
  );
}

function Signers({ src, placing, onPlacing }: { src: DocSource; placing: SignerRole; onPlacing: (r: SignerRole) => void }) {
  const { act } = useStore();
  const roles = rolesOf(src);
  const free = ROLES.filter((r) => !roles.includes(r));
  return (
    <section className="card flex flex-col gap-2.5">
      <div className="flex items-center justify-between"><h3>Who signs</h3>
        <label className="flex items-center gap-1.5 text-[12.5px] font-semibold"><input type="checkbox" className="h-4 w-4 accent-[var(--acc)]" checked={src.inOrder} onChange={(e) => act((s, at) => updateSource(s, src.id, { inOrder: e.target.checked }, at))} />In order</label>
      </div>
      {!roles.length ? <p className="muted text-[13px]">Nobody yet. Add a signer to send it for signing, or keep it to print and hand out.</p> : null}
      <ol className="flex flex-col gap-1.5">
        {roles.map((r, i) => (
          <li key={r} className={`flex items-center gap-1.5 rounded-[10px] border px-2 py-1.5 text-[13.5px] ${placing === r ? "border-[var(--acc)] bg-[#f3faf7]" : "border-[var(--line)]"}`}>
            <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => onPlacing(r)} aria-pressed={placing === r} title="Place fields for this signer">
              <span className="h-3 w-3 flex-none rounded-full" style={{ background: ROLE_COLOR[r] }} />
              <span className="truncate font-semibold">{src.inOrder ? `${i + 1}. ` : ""}{ROLE_LABEL[r]}</span>
              <span className="faint text-[12px]">{src.fields.filter((f) => f.role === r).length}</span>
            </button>
            {src.inOrder ? <>
              <button className="btn sm ghost !min-h-[26px] !px-1.5" disabled={i === 0} aria-label={`Move ${ROLE_LABEL[r]} earlier`} onClick={() => act((s, at) => moveRole(s, src.id, r, -1, at))}>↑</button>
              <button className="btn sm ghost !min-h-[26px] !px-1.5" disabled={i === roles.length - 1} aria-label={`Move ${ROLE_LABEL[r]} later`} onClick={() => act((s, at) => moveRole(s, src.id, r, 1, at))}>↓</button>
            </> : null}
            <button className="btn sm ghost !min-h-[26px] !px-1.5" aria-label={`Remove ${ROLE_LABEL[r]} and their fields`} onClick={() => act((s, at) => removeRole(s, src.id, r, at))}>×</button>
          </li>
        ))}
      </ol>
      {free.length ? (
        <select className="input !min-h-[34px] !py-0 text-[13px]" value="" aria-label="Add a signer" onChange={(e) => { const r = e.target.value as SignerRole; if (r) { act((s, at) => updateSource(s, src.id, { roles: [...src.roles, r] }, at)); onPlacing(r); } }}>
          <option value="">+ Add a signer…</option>
          {free.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      ) : null}
    </section>
  );
}

function Toolbox({ placing, armed, onArm, onInitials }: { placing: SignerRole; armed: FieldType | null; onArm: (t: FieldType | null) => void; onInitials: () => void }) {
  return (
    <section className="card flex flex-col gap-2.5">
      <h3>Fields</h3>
      <p className="muted text-[12.5px]">For <b style={{ color: ROLE_COLOR[placing] }}>{ROLE_LABEL[placing]}</b>. Drag one onto a page, or click it and then click the page.</p>
      <div className="grid grid-cols-2 gap-1.5">
        {FIELD_ORDER.map((t) => (
          <button
            key={t}
            draggable
            onDragStart={(e) => { e.dataTransfer.setData("text/x-cobunk-field", t); e.dataTransfer.effectAllowed = "copy"; }}
            className={`flex items-center gap-2 rounded-[10px] border px-2 py-2 text-left text-[13px] font-semibold ${armed === t ? "border-[var(--acc)] bg-[#e7f6ef]" : "border-[var(--line)] bg-white hover:border-[#b9c6c1]"}`}
            aria-pressed={armed === t}
            title={FIELD_META[t].hint}
            onClick={() => onArm(armed === t ? null : t)}
          >
            <span aria-hidden className="w-5 flex-none text-center" style={{ color: ROLE_COLOR[placing] }}>{FIELD_META[t].glyph}</span>{FIELD_META[t].label}
          </button>
        ))}
      </div>
      <button className="btn sm self-start" onClick={onInitials} title="An initials box in the right margin of each page">Initials on every page</button>
      <p className="faint text-[12px]">Fields snap to the lines of text and to each other. Hold Alt to place freely, Shift-click to pick several.</p>
    </section>
  );
}

function FieldProps({ f, pages, roles, onChange, onDuplicate, onRemove, onClose }: {
  f: DocField; pages: number; roles: SignerRole[];
  onChange: (p: Partial<DocField>) => void; onDuplicate: () => void; onRemove: () => void; onClose: () => void;
}) {
  const [opts, setOpts] = useState((f.options ?? []).join("\n"));
  const fill = f.type !== "signature" && f.type !== "initials" && f.type !== "date_signed" && f.type !== "checkbox";
  const groups = [...new Set(BINDINGS.map((b) => b.group))];
  return (
    <section className="card flex flex-col gap-3" aria-label="Field properties">
      <div className="flex items-center gap-2">
        <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-[8px] text-[13px] font-bold text-white" style={{ background: ROLE_COLOR[f.role] }}>{FIELD_META[f.type].glyph}</span>
        <h3 className="mr-auto">{FIELD_META[f.type].label}</h3>
        <button className="btn sm ghost" onClick={onClose}>Done</button>
      </div>
      <label className="field">Label<input key={`l-${f.id}`} className="input" defaultValue={f.label} maxLength={80} onBlur={(e) => { if (e.target.value.trim() !== f.label) onChange({ label: e.target.value.trim() }); }} /></label>
      <label className="field">Who fills it in
        <select className="input" value={f.role} onChange={(e) => onChange({ role: e.target.value as SignerRole })}>
          {[...new Set([...roles, ...ROLES])].map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2 text-[13.5px] font-semibold"><input type="checkbox" className="h-4 w-4 accent-[var(--acc)]" checked={f.required} onChange={(e) => onChange({ required: e.target.checked })} />Required</label>
      {fill ? (
        <>
          <label className="field">Fill in from your records
            <select className="input" value={f.binding} onChange={(e) => onChange({ binding: e.target.value as DocField["binding"] })}>
              {groups.map((g) => (
                g ? <optgroup key={g} label={g}>{BINDINGS.filter((b) => b.group === g).map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</optgroup>
                  : BINDINGS.filter((b) => !b.group).map((b) => <option key={b.value} value={b.value}>{b.label}</option>)
              ))}
            </select>
          </label>
          {f.binding !== "none" ? (
            <label className="field">When it&apos;s filled in
              <select className="input" value={f.prefill} onChange={(e) => onChange({ prefill: e.target.value as DocField["prefill"] })}>
                <option value="editable">They can change it</option>
                <option value="locked">Locked: they see it but can&apos;t change it</option>
              </select>
            </label>
          ) : null}
        </>
      ) : null}
      {f.type === "dropdown" ? (
        <label className="field">Choices, one per line
          <textarea className="textarea !min-h-[84px]" value={opts} onChange={(e) => setOpts(e.target.value)} onBlur={() => onChange({ options: opts.split("\n").map((o) => o.trim()).filter(Boolean).slice(0, 30) })} />
        </label>
      ) : null}
      <div className="grid grid-cols-3 gap-2">
        <label className="field">Page<select className="input" value={f.page} onChange={(e) => onChange({ page: Number(e.target.value) })}>{Array.from({ length: pages }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
        <label className="field">Width %<input type="number" className="input" min={2} max={100} step={0.5} value={f.w} onChange={(e) => onChange({ w: Number(e.target.value) || f.w })} /></label>
        <label className="field">Height %<input type="number" className="input" min={1.5} max={60} step={0.5} value={f.h} onChange={(e) => onChange({ h: Number(e.target.value) || f.h })} /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn sm" onClick={onDuplicate}>Duplicate</button>
        <button className="btn sm danger" onClick={onRemove}>Remove field</button>
      </div>
      <p className="faint text-[12px]">Drag the field to move it, or its corner to resize. Delete removes it.</p>
    </section>
  );
}

function Checks({ src, problems }: { src: DocSource; problems: string[] }) {
  const { act } = useStore();
  const flags = src.reviewedAt ? [] : wordingFlags(src.body, checkAd);
  const warnings = readinessWarnings(src);
  const pdfFlags = src.pdf && !src.reviewedAt ? src.wordingFlags ?? [] : [];
  if (!problems.length && !flags.length && !pdfFlags.length && !warnings.length) return null;
  return (
    <section className="card flex flex-col gap-2.5">
      {problems.length ? (
        <>
          <h3>Before you send it</h3>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[13.5px]">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </>
      ) : null}
      {warnings.length ? (
        <>
          <h3>Worth a look</h3>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] text-[#5d6c70]">{warnings.map((p) => <li key={p}>{p}</li>)}</ul>
        </>
      ) : null}
      {flags.length ? (
        <div className="flex flex-col gap-1.5 rounded-[12px] bg-[var(--gold-l)] p-2.5 text-[13px] text-[var(--gold-ink)]">
          <b>Wording to look at (fair housing)</b>
          {flags.map((f) => <span key={f.text}>“{f.text}”: {f.why} {f.fix}</span>)}
          <span className="text-[12px]">This is a word check, not legal advice. It won&apos;t stop you sending.</span>
          {src.imported ? <button className="btn sm self-start" onClick={() => act((s, now) => markReviewed(s, src.id, now))}>Mark reviewed</button> : null}
        </div>
      ) : null}
      {pdfFlags.length ? (
        <div className="flex flex-col gap-1.5 rounded-[12px] bg-[var(--gold-l)] p-2.5 text-[13px] text-[var(--gold-ink)]">
          <b>Check wording (fair housing)</b>
          {pdfFlags.map((f) => <span key={f.text}>“{f.text}”: {f.why} {f.fix}</span>)}
          <span>Found in this PDF&apos;s text. If it needs changes, fix the original and bring it in again.</span>
          <span className="text-[12px]">A word check, not legal advice. It won&apos;t stop you sending.</span>
          <button className="btn sm self-start" onClick={() => act((s, now) => markReviewed(s, src.id, now))}>Mark reviewed</button>
        </div>
      ) : null}
    </section>
  );
}
