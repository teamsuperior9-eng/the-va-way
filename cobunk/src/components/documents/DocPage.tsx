"use client";

// One letter-size page of a document with its fields on top. Written pages are drawn from the
// layout (doc-layout.ts) in units of the page's own width (cqw), so every line, blank and signature
// block sits in the same place at any screen size, in print and in the signed PDF. Page 1 carries
// the company's letterhead; later pages a small running header; every page a footer. Uploaded PDF
// pages show the page image as it is. Field positions are percentages of the page.

import { Fragment, useEffect, useRef, useState } from "react";
import type { DocBrand, DocField, FieldType } from "@/lib/esign-types";
import { FIELD_META, ROLE_COLOR } from "@/lib/esign-types";
import { FOOTER_Y, LETTERHEAD_H, LETTERHEAD_TOP, MARGIN, CONTENT_W, PAGE_H, PAGE_W, RUNNING_Y, baselines, type LaidPage, type Run } from "@/lib/doc-layout";
import type { Profile } from "@/lib/company-profile";
import { Letterhead } from "@/components/Letterhead";

/** What goes around the text: the company's letterhead and header, and the page's footer. */
export type Chrome = { brand: DocBrand; title: string; n: number; total: number; noLetterhead?: boolean };
export type PageBg =
  | { kind: "text"; page: LaidPage | null; chrome: Chrome }
  | { kind: "pdf"; src: string; aspect: number; chrome?: Chrome; letterhead?: boolean };

/** Printing: each page on its own US Letter sheet, edge to edge (the page has its own margins). */
export const PAGE_PRINT_CSS = `@media print {
  @page { size: letter; margin: 0; }
  .esign-print-page { width: 8.5in; break-after: page; break-inside: avoid; }
  .esign-print-page .esign-page { width: 8.5in; height: 11in; aspect-ratio: auto; }
  .esign-lh > div { transform: none !important; visibility: visible !important; }
  .esign-print > section, .esign-after { padding: 0.75in 1in; }
}`;

/** cqw per point: the page is PAGE_W points wide. */
const K = 100 / PAGE_W;
const cq = (pt: number) => `${(pt * K).toFixed(3)}cqw`;
/** Arial has Helvetica's letter widths, so lines measured for Helvetica fit the same on screen. */
const FONT = "Helvetica, Arial, 'Liberation Sans', sans-serif";
const INK = "#111b1f";

/** Text in a field, sized from its height (at most the body's 10.5 pt). */
export const fieldFont = (f: Pick<DocField, "h">, aspect = 8.5 / 11) => `${Math.min(1.716, f.h * (1 / aspect) * 0.72).toFixed(3)}cqw`;

export const asProfile = (b: DocBrand): Profile => ({
  ...b, street: "", unit: "", city: "", state: "", zip: "", address: b.addressLines.join(", "),
  signerName: "", signerTitle: "", applicationLink: "", payLink: "", tourLink: "",
});

/** The letterhead component is sized in points; this scales it to the page on screen (1:1 in print at 8.5in). */
function ScaledLetterhead({ brand }: { brand: DocBrand }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const set = () => setScale(el.getBoundingClientRect().width / ((CONTENT_W * 96) / 72));
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="esign-lh pointer-events-none absolute overflow-hidden" style={{ left: cq(MARGIN), top: cq(LETTERHEAD_TOP), width: cq(CONTENT_W), height: cq(LETTERHEAD_H) }}>
      <div style={{ width: `${CONTENT_W}pt`, transform: `scale(${scale})`, transformOrigin: "top left", visibility: scale ? "visible" : "hidden", fontFamily: FONT }}>
        <Letterhead p={asProfile(brand)} />
      </div>
    </div>
  );
}

function PageChrome({ c }: { c: Chrome }) {
  const b = c.brand;
  return (
    <>
      {c.n === 1 && c.noLetterhead ? null : c.n === 1 ? <ScaledLetterhead brand={b} /> : (
        <div className="pointer-events-none absolute flex items-center" style={{ left: cq(MARGIN), width: cq(CONTENT_W), top: cq(RUNNING_Y - 14), height: cq(18), gap: cq(6), borderBottom: `${cq(0.6)} solid ${b.accent}55`, fontFamily: FONT }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the company's logo, a small data URL */}
          {b.logo ? <img src={b.logo.dataUrl} alt="" style={{ height: cq(13), width: "auto", maxWidth: cq(90), objectFit: "contain" }} /> : null}
          <span style={{ fontSize: cq(8.5), fontWeight: 700, color: b.accent, whiteSpace: "nowrap" }}>{b.displayName}</span>
        </div>
      )}
      <div className="pointer-events-none absolute flex justify-between" style={{ left: cq(MARGIN), width: cq(CONTENT_W), top: cq(FOOTER_Y - 7.5), fontSize: cq(7.5), color: "#5d6c70", fontFamily: FONT, lineHeight: 1 }}>
        <span className="truncate" style={{ maxWidth: "70%" }}>{c.title}</span>
        <span>Page {c.n} of {c.total}</span>
      </div>
    </>
  );
}

function LaidText({ page, accent, onLine }: { page: LaidPage; accent: string; onLine?: (line: number) => void }) {
  return (
    <div className="pointer-events-none absolute inset-0" style={{ fontFamily: FONT, fontKerning: "none", color: INK }} data-bg="1">
      {page.rules.map((r, i) => r.kind === "box" ? (
        <div key={`r${i}`} className="absolute" style={{ left: cq(r.x), top: cq(r.y), width: cq(r.w), height: cq(r.w), border: `max(1px, ${cq(0.7)}) solid #1b2a30` }} />
      ) : (
        <div key={`r${i}`} className="absolute" style={{
          left: cq(r.x), top: cq(r.y), width: cq(r.w),
          height: r.kind === "accent" ? cq(1.5) : `max(1px, ${cq(0.7)})`,
          background: r.kind === "accent" ? accent : r.kind === "table" ? "#c9d3cf" : "#1b2a30",
        }} />
      ))}
      {page.runs.map((r, i) => (
        <span
          key={i}
          className={`absolute whitespace-pre ${onLine && r.line !== undefined ? "pointer-events-auto cursor-text rounded-[2px] hover:bg-[#e7f6ef] hover:outline hover:outline-1 hover:outline-[#9fd8c2]" : ""}`}
          title={onLine && r.line !== undefined ? "Click to change this text" : undefined}
          onClick={onLine && r.line !== undefined ? (e) => { e.stopPropagation(); onLine(r.line!); } : undefined}
          style={{
          left: cq(r.x), top: cq(r.y - r.size * 0.8465), fontSize: cq(r.size), lineHeight: 1,
          fontWeight: r.bold ? 700 : 400, letterSpacing: r.tracking ? cq(r.tracking) : undefined,
          color: r.accent ? accent : r.grey ? "#5d6c70" : INK,
        }}>{r.text}</span>
      ))}
    </div>
  );
}

type EditProps = {
  /** The tool picked in the toolbox: the next click on the page places it. */
  armed?: FieldType | null;
  selected?: string[];
  /** `add`: shift-click, to select several. */
  onSelect?: (id: string | null, add?: boolean) => void;
  onPlace?: (type: FieldType, x: number, y: number) => void;
  onMove?: (id: string, at: { x?: number; y?: number; w?: number; h?: number }) => void;
  onRemove?: (id: string) => void;
  /** Written pages: the text of a line, and saving it changed (clicking the text opens it here). */
  text?: { lineOf: (line: number) => string; onSave: (line: number, text: string) => void };
};

/** The box around the runs set from one line of the text, on this page (points). */
function lineBox(runs: Run[], line: number) {
  const mine = runs.filter((r) => r.line === line);
  if (!mine.length) return null;
  const top = Math.min(...mine.map((r) => r.y - r.size));
  const bottom = Math.max(...mine.map((r) => r.y + r.size * 0.35));
  const center = mine.some((r) => r.center);
  return { left: center ? MARGIN : Math.min(...mine.map((r) => r.x)), top, height: bottom - top, size: mine[mine.length - 1].size, center, bold: mine.every((r) => r.bold) };
}

/** Changing one line of the text right on the page: Enter saves, Shift+Enter starts a new paragraph, Esc puts it back. */
function LineEditor({ box, value, onSave, onCancel }: { box: NonNullable<ReturnType<typeof lineBox>>; value: string; onSave: (v: string) => void; onCancel: () => void }) {
  const [v, setV] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  // Grows with the text.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [v]);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    if (save && v !== value) onSave(v); else onCancel();
  };
  return (
    <div className="absolute z-[6]" style={{ left: cq(box.left - 4), top: cq(box.top - 4), width: cq(MARGIN + CONTENT_W - box.left + 8) }} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <textarea
        ref={ref}
        aria-label="Change this text"
        className="block w-full resize-none overflow-hidden rounded-[4px] border-2 border-[var(--acc)] bg-white px-[3px] py-[2px] text-[#111b1f] shadow-[0_6px_18px_-8px_rgba(16,40,46,0.45)] outline-none"
        style={{ fontFamily: FONT, fontSize: cq(box.size), lineHeight: 1.45, fontWeight: box.bold ? 700 : 400, textAlign: box.center ? "center" : "left", minHeight: cq(box.height + 8) }}
        value={v}
        rows={1}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); }
          else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); finish(true); }
        }}
      />
      <p className="mt-1 inline-block rounded-[4px] bg-white/95 px-1.5 py-0.5 text-[11px] text-[#5d6c70] shadow-sm">Enter saves · Shift+Enter starts a new paragraph · Esc leaves it as it was</p>
    </div>
  );
}

type Guides = { x?: number; y?: number };
const SNAP_X = 0.9;
const SNAP_Y = 0.55;

/** Snaps a moved or resized field to the other fields' edges and sizes, then to the text's lines. */
function snap(f: DocField, at: Partial<DocField>, others: DocField[], kind: "move" | "size", lines: number[]): { at: Partial<DocField>; guides: Guides } {
  const g: Guides = {};
  const out = { ...at };
  const near = (a: number, b: number, d: number) => Math.abs(a - b) <= d;
  if (kind === "move") {
    const x = out.x ?? f.x, y = out.y ?? f.y, h = f.h;
    const left = others.find((o) => near(o.x, x, SNAP_X));
    if (left) { out.x = left.x; g.x = left.x; }
    const top = others.find((o) => near(o.y, y, SNAP_Y) || near(o.y + o.h, y + h, SNAP_Y));
    if (top) { out.y = near(top.y, y, SNAP_Y) ? top.y : top.y + top.h - h; g.y = near(top.y, y, SNAP_Y) ? top.y : top.y + top.h; }
    else {
      // The field's bottom on a line of text, as if written on it.
      const bottom = y + h;
      const line = lines.find((b) => near(b + 0.3, bottom, SNAP_Y));
      if (line !== undefined) { out.y = Math.round((line + 0.3 - h) * 100) / 100; g.y = line + 0.3; }
    }
  } else {
    const w = out.w ?? f.w, h = out.h ?? f.h;
    const sameW = others.find((o) => near(o.w, w, 1));
    if (sameW) { out.w = sameW.w; g.x = f.x + sameW.w; }
    const sameH = others.find((o) => near(o.h, h, 0.4));
    if (sameH) { out.h = sameH.h; g.y = f.y + sameH.h; }
  }
  return { at: out, guides: g };
}

export function DocPage({ n, bg, fields, mode, renderField, edit, label }: {
  n: number;
  bg: PageBg;
  fields: DocField[];
  mode: "edit" | "fill";
  renderField?: (f: DocField) => React.ReactNode;
  edit?: EditProps;
  label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; kind: "move" | "size"; sx: number; sy: number; f: DocField; at: Partial<DocField>; guides: Guides } | null>(null);
  const [line, setLine] = useState<number | null>(null);
  // A click on a field focuses it too: that focus mustn't undo a shift-click's "add to the selection".
  const byPointer = useRef(false);
  const aspect = bg.kind === "pdf" ? bg.aspect : PAGE_W / PAGE_H;
  const chrome = bg.chrome;

  const pct = (clientX: number, clientY: number) => {
    const r = box.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * 100, y: ((clientY - r.top) / r.height) * 100 };
  };

  const onPageClick = (e: React.MouseEvent) => {
    if (mode !== "edit" || !edit) return;
    if (edit.armed) {
      const p = pct(e.clientX, e.clientY);
      edit.onPlace?.(edit.armed, p.x, p.y);
    } else if (e.target === e.currentTarget || (e.target as HTMLElement).closest("[data-bg]")) edit.onSelect?.(null);
  };

  const start = (e: React.PointerEvent, f: DocField, kind: "move" | "size") => {
    if (mode !== "edit" || !edit) return;
    e.stopPropagation();
    byPointer.current = true;
    setTimeout(() => { byPointer.current = false; }, 0);
    if (e.shiftKey) { edit.onSelect?.(f.id, true); return; }
    if (!edit.selected?.includes(f.id) || kind === "size") edit.onSelect?.(f.id);
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const p = pct(e.clientX, e.clientY);
    setDrag({ id: f.id, kind, sx: p.x, sy: p.y, f, at: {}, guides: {} });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = pct(e.clientX, e.clientY);
    const dx = p.x - drag.sx;
    const dy = p.y - drag.sy;
    const raw = drag.kind === "move"
      ? { x: Math.max(0, Math.min(100 - drag.f.w, drag.f.x + dx)), y: Math.max(0, Math.min(100 - drag.f.h, drag.f.y + dy)) }
      : { w: Math.max(2, Math.min(100 - drag.f.x, drag.f.w + dx)), h: Math.max(1.5, Math.min(100 - drag.f.y, drag.f.h + dy)) };
    const lines = bg.kind === "text" ? baselines(n) : [];
    const s = e.altKey ? { at: raw, guides: {} } : snap(drag.f, raw, fields.filter((x) => x.id !== drag.id), drag.kind, lines);
    setDrag({ ...drag, at: s.at, guides: s.guides });
  };
  const end = () => {
    if (!drag) return;
    const moved = Object.keys(drag.at).length > 0;
    if (moved) edit?.onMove?.(drag.id, drag.at);
    setDrag(null);
  };

  return (
    <div
      ref={box}
      data-page={n}
      aria-label={label ?? `Page ${n}`}
      className={`esign-page relative w-full overflow-hidden rounded-[6px] bg-white shadow-[0_1px_3px_rgba(16,40,46,0.12),0_8px_24px_-12px_rgba(16,40,46,0.25)] print:rounded-none print:shadow-none ${edit?.armed ? "cursor-crosshair" : ""}`}
      style={{ aspectRatio: `${aspect}`, containerType: "inline-size" }}
      onClick={onPageClick}
      onDragOver={(e) => { if (mode === "edit" && e.dataTransfer.types.includes("text/x-cobunk-field")) e.preventDefault(); }}
      onDrop={(e) => {
        const t = e.dataTransfer.getData("text/x-cobunk-field") as FieldType;
        if (!t || mode !== "edit" || !edit?.onPlace) return;
        e.preventDefault();
        const p = pct(e.clientX, e.clientY);
        edit.onPlace(t, p.x, p.y);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={() => setDrag(null)}
    >
      {bg.kind === "pdf" ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img data-bg="1" src={bg.src} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full select-none" />
          {bg.letterhead && chrome && n === 1 ? (
            <>
              <div className="pointer-events-none absolute inset-x-0 top-0 bg-white" style={{ height: cq(LETTERHEAD_TOP + LETTERHEAD_H + 6) }} />
              <ScaledLetterhead brand={chrome.brand} />
            </>
          ) : null}
        </>
      ) : (
        <>
          {bg.page ? <LaidText page={bg.page} accent={bg.chrome.brand.accent} onLine={mode === "edit" && edit?.text && !edit.armed ? setLine : undefined} /> : null}
          <PageChrome c={bg.chrome} />
        </>
      )}
      {line !== null && bg.kind === "text" && bg.page && edit?.text ? (() => {
        const b = lineBox(bg.page.runs, line);
        if (!b) return null;
        const raw = edit.text.lineOf(line);
        const head = raw.match(/^\s*#{1,3}\s+/)?.[0] ?? "";
        return <LineEditor key={line} box={b} value={raw.slice(head.length)} onCancel={() => setLine(null)} onSave={(v) => { setLine(null); edit.text!.onSave(line, head && v.trim() ? head + v : v); }} />;
      })() : null}
      {drag?.guides.x !== undefined ? <div className="pointer-events-none absolute inset-y-0 z-[4] w-px bg-[#e5484d]" style={{ left: `${drag.guides.x}%` }} /> : null}
      {drag?.guides.y !== undefined ? <div className="pointer-events-none absolute inset-x-0 z-[4] h-px bg-[#e5484d]" style={{ top: `${drag.guides.y}%` }} /> : null}
      {fields.map((f0) => {
        const f = drag?.id === f0.id ? { ...f0, ...drag.at } : f0;
        const color = ROLE_COLOR[f.role];
        const sel = !!edit?.selected?.includes(f.id);
        return (
          <Fragment key={f.id}>
          <div
            data-field={f.id}
            className={`absolute ${mode === "edit" ? "cursor-move touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)] focus-visible:ring-offset-1" : ""}`}
            style={{ left: `${f.x}%`, top: `${f.y}%`, width: `${f.w}%`, height: `${f.h}%`, fontSize: fieldFont(f, aspect), zIndex: sel ? 3 : 2, fontFamily: FONT }}
            onPointerDown={(e) => start(e, f0, "move")}
            onClick={(e) => e.stopPropagation()}
            {...(mode === "edit" && edit ? {
              tabIndex: 0,
              role: "button",
              "aria-pressed": sel,
              "aria-label": `${f.label}${f.required ? ", required" : ""}: ${FIELD_META[f.type].label.toLowerCase()} field. Arrow keys move it, Delete removes it.`,
              onFocus: () => { if (byPointer.current) { byPointer.current = false; return; } if (!sel) edit.onSelect?.(f.id); },
              onKeyDown: (e: React.KeyboardEvent) => { if ((e.key === "Enter" || e.key === " ") && !sel) { e.preventDefault(); edit.onSelect?.(f.id); } },
            } : {})}
          >
            {mode === "edit" ? (
              <div
                className="flex h-full w-full items-center gap-[0.6cqw] overflow-hidden rounded-[0.4cqw] px-[0.5cqw] font-semibold"
                style={{ background: `${color}1f`, border: `0.18cqw ${sel ? "solid" : "dashed"} ${color}`, color, boxShadow: sel ? `0 0 0 0.35cqw ${color}40` : undefined }}
                title={`${f.label}${f.required ? " (required)" : ""}`}
              >
                {f.type === "checkbox" ? null : <span aria-hidden className="flex-none">{FIELD_META[f.type].glyph}</span>}
                {f.type === "checkbox" ? null : <span className="truncate">{f.label}{f.required ? " *" : ""}</span>}
              </div>
            ) : renderField?.(f)}
            {mode === "edit" && sel && edit?.selected?.length === 1 ? (
              <span
                aria-hidden
                title="Drag to resize"
                className="absolute -bottom-[12px] -right-[12px] flex h-[24px] w-[24px] cursor-nwse-resize touch-none items-center justify-center"
                onPointerDown={(e) => start(e, f0, "size")}
              >
                <span className="pointer-events-none h-[12px] w-[12px] rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.15)]" style={{ background: color }} />
              </span>
            ) : null}
          </div>
          {mode === "edit" && sel && edit?.onRemove ? (
            <button
              type="button"
              aria-label={`Remove ${f.label}`}
              title="Remove this field (Delete)"
              className="absolute z-[5] flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-white bg-[#b42318] text-[13px] font-bold leading-none text-white shadow-[0_1px_3px_rgba(0,0,0,0.3)] hover:bg-[#8f1c13]"
              style={{ left: `calc(${Math.min(f.x + f.w, 100)}% - 13px)`, top: `max(0px, calc(${f.y}% - 11px))` }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); edit.onRemove?.(f.id); }}
            >×</button>
          ) : null}
          </Fragment>
        );
      })}
    </div>
  );
}
