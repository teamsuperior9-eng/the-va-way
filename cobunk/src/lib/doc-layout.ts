// How a written document is laid out on letter-size pages: one layout for the editor, the signing
// page, print and the signed PDF, so text, blanks and placed fields line up the same everywhere.
// Pure functions with tests (doc-layout.test.ts).
//
// The house style: US Letter, 1-inch margins, Helvetica (Arial on screen: the same letter widths)
// at 10.5 pt with 1.45 line spacing. The title is centred, uppercase and letter-spaced over a short
// rule in the company's colour; section headings are bold in that colour. Numbered and bulleted
// paragraphs hang, so wrapped lines sit under the text, not the number. Blanks ("__________")
// become underlines of one width. "Label: value" lines line up in two columns. The signature lines
// at the end become signature blocks, side by side, that never split across pages. A heading is
// never the last thing on a page, and a table keeps its header with its first row.
//
// Units are points from the page's top-left corner. Page 1 leaves room for the letterhead; the
// other pages have a small running header in the top margin. Every page has a footer.

export const PAGE_W = 612;
export const PAGE_H = 792;
export const MARGIN = 72;
export const CONTENT_W = PAGE_W - 2 * MARGIN;
export const BODY_PT = 10.5;
export const LEAD = 15.2;
/** Letterhead on page 1: from the top edge, and how tall. */
export const LETTERHEAD_TOP = 34;
export const LETTERHEAD_H = 66;
/** Where the text starts: under the letterhead on page 1, at the margin after that. */
export const FIRST_TOP = LETTERHEAD_TOP + LETTERHEAD_H + 22;
export const NEXT_TOP = MARGIN;
export const BOTTOM = PAGE_H - MARGIN;
/** Running header (pages 2 on) and footer baselines. */
export const RUNNING_Y = 40;
export const FOOTER_Y = PAGE_H - 34;
const TITLE_PT = 14;
const HEAD_PT = 11;
const SMALL_PT = 8;
const INLINE_BLANK = 96;
const HANG = 20;
const PARA_GAP = 6;
/** A tick box in the text ("[ ]"): a square the size of a capital letter, sitting on the line. */
const BOX = 9;
const boxAt = (x: number, baseline: number): Rule => ({ x, y: baseline - 8, w: 8, kind: "box" });

export const BLANK_RE = /_{4,}/;

// ---------- measuring (Helvetica's letter widths, per 1000 pt) ----------

const REG = "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584".split(" ").map(Number);
const BOLD = "278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584".split(" ").map(Number);
const EXTRA: Record<string, [number, number]> = {
  "‘": [222, 278], "’": [222, 278], "“": [333, 500], "”": [333, 500], "–": [556, 556], "—": [1000, 1000],
  "•": [350, 350], "…": [1000, 1000], "©": [737, 737], "·": [278, 278], "é": [556, 556], "½": [834, 834], "§": [556, 556], "°": [400, 400],
};

export function charWidth(ch: string, bold = false): number {
  const c = ch.charCodeAt(0);
  if (c >= 32 && c <= 126) return (bold ? BOLD : REG)[c - 32];
  const e = EXTRA[ch];
  return e ? e[bold ? 1 : 0] : 556;
}

/** The width of some text in points. */
export function textWidth(text: string, size: number, bold = false, tracking = 0): number {
  let w = 0;
  for (const ch of text) w += charWidth(ch, bold);
  return (w / 1000) * size + tracking * Math.max(0, [...text].length - 1);
}

// ---------- the laid-out page ----------

/** `line`: the line of the text (0-based, after "
" becomes "
") a run was set from, so the editor can open it. */
export type Run = { x: number; y: number; w: number; text: string; size: number; bold?: boolean; accent?: boolean; grey?: boolean; tracking?: number; center?: boolean; line?: number };
/** A line drawn on the page: a blank to write on, the title rule, or a signature line. */
export type Rule = { x: number; y: number; w: number; kind: "blank" | "accent" | "sign" | "table" | "box" };
export type LaidPage = { runs: Run[]; rules: Rule[] };
export type SlotKind = "signature" | "name" | "title" | "date";
/** Where a signature block wants a field, in points. `party` is its place in the signing order. */
export type Slot = { party: number; kind: SlotKind; page: number; x: number; y: number; w: number; h: number };
/** A signing party's block. `role` is its place in `LayoutOptions.roles`, when it has one. */
export type Party = { heading: string; title: boolean; company: boolean; role?: number };
export type Layout = { pages: LaidPage[]; slots: Slot[]; parties: Party[] };

// ---------- reading the text ----------

type Token = { kind: "word"; text: string; bold: boolean } | { kind: "blank" } | { kind: "box" };
type Block =
  | { k: "title"; text: string; line: number }
  | { k: "heading"; text: string; line: number }
  | { k: "para"; text: string; marker?: string; line: number }
  | { k: "grid"; rows: { label: string; value: string; line: number }[] }
  | { k: "table"; rows: string[][]; lines: number[] }
  | { k: "gap" };

const letters = (s: string) => s.replace(/\{[a-z_]+\}/g, "").replace(/[^A-Za-z]/g, "");
const isCaps = (s: string) => { const l = letters(s); return l.length >= 3 && l.replace(/[^A-Z]/g, "").length / l.length >= 0.85; };
const endsSentence = (s: string) => /[.!?;:,]$/.test(s.trim());
const PAIR_RE = /([^:]{1,40}?):\s*(_{4,})/g;
const LABEL_RE = /^([A-Z][^:]{0,47}):\s*(.*)$/;
/** "Label: value" with a short label and a short value: lined up in two columns. */
const labelLine = (t: string) => { const m = t.match(LABEL_RE); return m && !/\.\s/.test(m[1]) && m[2].length <= 80 && !/https?$/i.test(m[1]) && !isSignoffLine(t) ? m : null; };

/** A line that's only "Label: ______" pairs, the first one about signing ("Signature", "For …"). */
export function isSignoffLine(line: string): boolean {
  const t = line.trim();
  if (!t || !/^([^:]{1,60}:\s*_{4,}\s*)+$/.test(t)) return false;
  const first = t.split(":")[0].trim();
  return /signature|^signed|^for\b|^sign\b/i.test(first);
}

function tokens(text: string): Token[] {
  const out: Token[] = [];
  let bold = false;
  for (const part of text.split(/(\*\*|_{4,}|\[ \]|\s+)/)) {
    if (!part) continue;
    if (part === "**") { bold = !bold; continue; }
    if (part === "[ ]") { out.push({ kind: "box" }); continue; }
    if (BLANK_RE.test(part) && /^_+$/.test(part)) { out.push({ kind: "blank" }); continue; }
    if (/^\s+$/.test(part)) continue;
    out.push({ kind: "word", text: part, bold });
  }
  return out;
}

function parse(body: string): { blocks: Block[]; signoff: string[] } {
  const lines = body.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/\s+$/, ""));
  // The sign-off: the run of signature lines (and blank lines) at the very end.
  const extraLine = (l: string) => /^\s*((date|title|printed name|name)\s*:\s*_{4,}\s*)+$/i.test(l);
  let start = lines.length;
  let sawSign = false;
  for (let j = lines.length - 1; j >= 0; j--) {
    const l = lines[j];
    if (!l.trim()) continue;
    if (isSignoffLine(l)) { sawSign = true; start = j; continue; }
    if (extraLine(l)) { start = j; continue; }
    break;
  }
  if (!sawSign) start = lines.length;
  while (start > 0 && !lines[start - 1].trim()) start--;
  const signoff = lines.slice(start).filter((l) => l.trim());
  const blocks: Block[] = [];
  let titled = false;
  const nextReal = (i: number) => { for (let j = i + 1; j < start; j++) if (lines[j].trim()) return lines[j].trim(); return ""; };
  for (let i = 0; i < start; i++) {
    const raw = lines[i];
    const t = raw.trim();
    if (!t) {
      // A blank line between two "Label: value" lines doesn't break their columns.
      if (blocks[blocks.length - 1]?.k === "grid" && labelLine(nextReal(i))) continue;
      if (blocks.length && blocks[blocks.length - 1].k !== "gap") blocks.push({ k: "gap" });
      continue;
    }
    const md = t.match(/^(#{1,3})\s+(.*)$/);
    if (md) {
      if (md[1] === "#" && !titled) { titled = true; blocks.push({ k: "title", text: md[2], line: i }); } else blocks.push({ k: "heading", text: md[2], line: i });
      continue;
    }
    if (!titled && !blocks.some((b) => b.k !== "gap")) {
      if (t.length <= 90 && !endsSentence(t) && !BLANK_RE.test(t)) { titled = true; blocks.push({ k: "title", text: t, line: i }); continue; }
    }
    titled = true;
    if (t.startsWith("|") && t.endsWith("|")) {
      const cells = t.slice(1, -1).split("|").map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      const last = blocks[blocks.length - 1];
      if (last?.k === "table") { last.rows.push(cells); last.lines.push(i); } else blocks.push({ k: "table", rows: [cells], lines: [i] });
      continue;
    }
    if (isCaps(t) && t.length <= 60 && !BLANK_RE.test(t) && !t.includes(":")) { blocks.push({ k: "heading", text: t, line: i }); continue; }
    // Clause numbers: "1.", "a.", "a.)", and sub-clauses "i.", "ii.", "1)" (set in one more step).
    const num = t.match(/^(\d{1,2}[.)]|[a-z]{1,2}\.\)|[ivx]{1,4}\.|[a-z][.)])\s+(.*)$/);
    if (num && num[1].match(/^\d/) && num[2].length <= 40 && !endsSentence(num[2]) && !BLANK_RE.test(num[2]) && nextReal(i) && !/^\d{1,2}[.)]\s/.test(nextReal(i))) {
      blocks.push({ k: "heading", text: t, line: i });
      continue;
    }
    if (num) { blocks.push({ k: "para", text: num[2], marker: num[1], line: i }); continue; }
    const bul = t.match(/^[•\-*]\s+(.*)$/);
    if (bul) { blocks.push({ k: "para", text: bul[1], marker: "•", line: i }); continue; }
    const box = t.match(/^\[ \]\s+(.*)$/);
    if (box) { blocks.push({ k: "para", text: box[1], marker: "[ ]", line: i }); continue; }
    const lab = labelLine(t);
    if (lab) {
      const last = blocks[blocks.length - 1];
      const row = { label: lab[1], value: lab[2], line: i };
      if (last?.k === "grid") last.rows.push(row); else blocks.push({ k: "grid", rows: [row] });
      continue;
    }
    blocks.push({ k: "para", text: t, line: i });
  }
  while (blocks.length && blocks[blocks.length - 1].k === "gap") blocks.pop();
  return { blocks, signoff };
}

/** The signing parties the closing lines describe, in order: "For Acme LLC: ___ Title: ___" is the company. */
function partiesFrom(signoff: string[]): { label: string; title: boolean; company: boolean }[] {
  const out: { label: string; title: boolean; company: boolean }[] = [];
  for (const line of signoff) {
    const pairs = [...line.matchAll(PAIR_RE)].map((m) => m[1].trim());
    if (!pairs.length) continue;
    if (isSignoffLine(line)) out.push({ label: pairs[0], title: pairs.some((p) => /title/i.test(p)), company: /^for\b/i.test(pairs[0]) });
    else if (out.length && pairs.some((p) => /title/i.test(p))) out[out.length - 1].title = true;
  }
  return out;
}

// ---------- laying it out ----------

export type LayoutOptions = {
  /** The signers, in signing order: they get signature blocks when the text has no closing signature lines. */
  roles?: { heading: string; company: boolean }[];
};

class Pager {
  pages: LaidPage[] = [{ runs: [], rules: [] }];
  y = FIRST_TOP;
  get page() { return this.pages[this.pages.length - 1]; }
  get n() { return this.pages.length; }
  top() { return this.n === 1 ? FIRST_TOP : NEXT_TOP; }
  room() { return BOTTOM - this.y; }
  atTop() { return this.y <= this.top() + 0.01; }
  newPage() { this.pages.push({ runs: [], rules: [] }); this.y = NEXT_TOP; }
  need(h: number) { if (h > this.room() && !this.atTop()) this.newPage(); }
}

/** Splits tokens into lines that fit `width`. A blank is one fixed-width underline. */
function wrap(toks: Token[], width: number, size: number): Token[][] {
  const lines: Token[][] = [[]];
  let w = 0;
  const space = textWidth(" ", size);
  for (const t of toks) {
    const tw = t.kind === "blank" ? INLINE_BLANK : t.kind === "box" ? BOX : textWidth(t.text, size, t.bold);
    const cur = lines[lines.length - 1];
    const add = (cur.length ? space : 0) + tw;
    if (cur.length && w + add > width) { lines.push([t]); w = tw; } else { cur.push(t); w += add; }
  }
  return lines;
}

/** Draws one wrapped line at (x, baseline y). */
function drawLine(pg: LaidPage, line: Token[], x: number, y: number, size: number, extra: Partial<Run> = {}) {
  const space = textWidth(" ", size);
  let cx = x;
  let buf: { text: string; bold: boolean; x: number } | null = null;
  const flush = () => { if (buf) { pg.runs.push({ x: buf.x, y, w: textWidth(buf.text, size, buf.bold), text: buf.text, size, ...(buf.bold ? { bold: true } : {}), ...extra }); buf = null; } };
  line.forEach((t, i) => {
    if (i) cx += space;
    if (t.kind === "blank") { flush(); pg.rules.push({ x: cx, y: y + 2, w: INLINE_BLANK, kind: "blank" }); cx += INLINE_BLANK; return; }
    if (t.kind === "box") { flush(); pg.rules.push(boxAt(cx, y)); cx += BOX; return; }
    if (buf && buf.bold === t.bold) buf.text += ` ${t.text}`;
    else { flush(); buf = { text: t.text, bold: t.bold, x: cx }; }
    cx += textWidth(t.text, size, t.bold);
  });
  flush();
}

function paragraph(p: Pager, text: string, x: number, width: number, marker: string | undefined, src: number) {
  const lines = wrap(tokens(text), width - (marker ? HANG : 0), BODY_PT);
  lines.forEach((line, i) => {
    p.need(LEAD);
    const base = p.y + BODY_PT;
    if (i === 0 && marker === "[ ]") p.page.rules.push(boxAt(x, base));
    else if (i === 0 && marker) p.page.runs.push({ x, y: base, w: textWidth(marker, BODY_PT), text: marker, size: BODY_PT, line: src });
    drawLine(p.page, line, x + (marker ? HANG : 0), base, BODY_PT, { line: src });
    p.y += LEAD;
  });
}

function signatureBlocks(p: Pager, parties: Party[]): Slot[] {
  const slots: Slot[] = [];
  const colGap = 36;
  const colW = (CONTENT_W - colGap) / 2;
  const LINE_GAP = 34;
  for (let r = 0; r < parties.length; r += 2) {
    const row = parties.slice(r, r + 2);
    const rows = Math.max(...row.map((x) => 3 + (x.title ? 1 : 0)));
    const height = 16 + rows * LINE_GAP + 6;
    p.y += r === 0 ? 14 : 10;
    p.need(height);
    const top = p.y;
    row.forEach((party, c) => {
      const x = MARGIN + c * (colW + colGap);
      const pg = p.page;
      const head = textWidth(party.heading, 9.5, true) > colW ? `${party.heading.slice(0, 44)}…` : party.heading;
      pg.runs.push({ x, y: top + 9.5, w: textWidth(head, 9.5, true), text: head, size: 9.5, bold: true });
      const kinds: SlotKind[] = ["signature", "name", ...(party.title ? (["title"] as SlotKind[]) : []), "date"];
      const caption: Record<SlotKind, string> = { signature: "Signature", name: "Printed name", title: "Title", date: "Date" };
      kinds.forEach((k, j) => {
        const ly = top + 16 + (j + 1) * LINE_GAP - 8;
        const w = k === "date" ? colW * 0.6 : colW;
        pg.rules.push({ x, y: ly, w, kind: "sign" });
        pg.runs.push({ x, y: ly + 9, w: textWidth(caption[k], SMALL_PT), text: caption[k], size: SMALL_PT, grey: true });
        const h = k === "signature" ? 26 : 14;
        slots.push({ party: r + c, kind: k, page: p.n, x, y: ly - h - 1, w: k === "signature" ? Math.min(w, 200) : w, h });
      });
    });
    p.y = top + height;
  }
  return slots;
}

/** Lays the text out on pages, with the signature blocks at the end. */
export function layoutDoc(body: string, opts: LayoutOptions = {}): Layout {
  const { blocks, signoff } = parse(body);
  const p = new Pager();
  let i = 0;
  const keep = (b: Block | undefined) => (!b ? 0 : b.k === "para" ? LEAD * 2 : b.k === "grid" ? LEAD * Math.min(2, b.rows.length) : b.k === "table" ? LEAD * 2 + 8 : LEAD);
  for (const b of blocks) {
    const next = blocks.slice(i + 1).find((x) => x.k !== "gap");
    i++;
    if (b.k === "gap") { if (!p.atTop()) p.y += PARA_GAP; continue; }
    if (b.k === "title") {
      const text = b.text.toUpperCase();
      const lines = wrap(tokens(text), CONTENT_W - 40, TITLE_PT);
      for (const line of lines) {
        const t = line.map((x) => (x.kind === "word" ? x.text : "")).join(" ");
        const w = textWidth(t, TITLE_PT, true, 1.2);
        p.page.runs.push({ x: MARGIN + (CONTENT_W - w) / 2, y: p.y + TITLE_PT, w, text: t, size: TITLE_PT, bold: true, tracking: 1.2, center: true, line: b.line });
        p.y += TITLE_PT * 1.35;
      }
      p.page.rules.push({ x: MARGIN + CONTENT_W / 2 - 30, y: p.y + 4, w: 60, kind: "accent" });
      p.y += 20;
      continue;
    }
    if (b.k === "heading") {
      if (!p.atTop()) p.y += 8;
      const lines = wrap(tokens(b.text), CONTENT_W, HEAD_PT);
      p.need(lines.length * (HEAD_PT * 1.4) + 4 + keep(next));
      for (const line of lines) {
        drawLine(p.page, line.map((t) => (t.kind === "word" ? { ...t, bold: true } : t)), MARGIN, p.y + HEAD_PT, HEAD_PT, { accent: true, line: b.line });
        p.y += HEAD_PT * 1.4;
      }
      p.y += 4;
      continue;
    }
    if (b.k === "para") {
      const sub = !!b.marker && (/^[ivx]{1,4}\.$/.test(b.marker) || /^\d\)$/.test(b.marker));
      paragraph(p, b.text, MARGIN + (sub ? HANG : 0), CONTENT_W - (sub ? HANG : 0), b.marker, b.line);
      continue;
    }
    if (b.k === "grid") {
      const labelW = Math.min(200, Math.max(...b.rows.map((r) => textWidth(`${r.label}:`, BODY_PT, true))) + 12);
      for (const r of b.rows) {
        const valueW = CONTENT_W - labelW;
        const onlyBlank = /^_{4,}$/.test(r.value.trim());
        const lines = onlyBlank ? [[]] : wrap(tokens(r.value), valueW, BODY_PT);
        const labelLines = wrap(tokens(`${r.label}:`).map((t) => (t.kind === "word" ? { ...t, bold: true } : t)), labelW - 8, BODY_PT);
        const n = Math.max(lines.length, labelLines.length);
        p.need(n * LEAD);
        const base = p.y + BODY_PT;
        labelLines.forEach((l, j) => drawLine(p.page, l, MARGIN, base + j * LEAD, BODY_PT, { line: r.line }));
        if (onlyBlank) p.page.rules.push({ x: MARGIN + labelW, y: base + 2, w: valueW, kind: "blank" });
        else lines.forEach((l, j) => drawLine(p.page, l, MARGIN + labelW, base + j * LEAD, BODY_PT, { line: r.line }));
        p.y += n * LEAD;
      }
      continue;
    }
    if (b.k === "table") {
      const cols = Math.max(...b.rows.map((r) => r.length));
      const cw = CONTENT_W / cols;
      const rowLines = b.rows.map((r) => Array.from({ length: cols }, (_, c) => wrap(tokens(r[c] ?? ""), cw - 10, BODY_PT)));
      const hOf = (k: number) => Math.max(1, ...rowLines[k].map((l) => l.length)) * LEAD + 6;
      // The header row never ends a page on its own.
      p.need(hOf(0) + (rowLines.length > 1 ? hOf(1) : 0));
      rowLines.forEach((cells, k) => {
        const h = hOf(k);
        if (k > 0) p.need(h);
        const top = p.y;
        cells.forEach((lines, c) => lines.forEach((l, j) => drawLine(p.page, k === 0 ? l.map((t) => (t.kind === "word" ? { ...t, bold: true } : t)) : l, MARGIN + c * cw + 4, top + 3 + BODY_PT + j * LEAD, BODY_PT, { line: b.lines[k] })));
        p.page.rules.push({ x: MARGIN, y: top + h, w: CONTENT_W, kind: "table" });
        p.y = top + h;
      });
      continue;
    }
  }
  // Signature blocks: from the closing signature lines, or one per signer.
  const found = partiesFrom(signoff);
  const roles = opts.roles ?? [];
  let parties: Party[];
  if (found.length) {
    const people = roles.map((r, i) => ({ ...r, i })).filter((r) => !r.company);
    const company = roles.findIndex((r) => r.company);
    let k = 0;
    parties = found.map((f): Party => {
      if (f.company) return { heading: company >= 0 ? roles[company].heading : f.label, title: true, company: true, ...(company >= 0 ? { role: company } : {}) };
      const who = people[k++];
      return { heading: who?.heading ?? (f.label.replace(/\s*signature\s*/i, "").trim() || "Signature"), title: f.title, company: false, ...(who ? { role: who.i } : {}) };
    });
  } else {
    parties = roles.map((r, i) => ({ heading: r.heading, title: r.company, company: r.company, role: i }));
  }
  const slots = parties.length ? signatureBlocks(p, parties) : [];
  return { pages: p.pages, slots, parties };
}

/** The text's own bounding boxes on a page (not blanks or signature lines), for overlap checks. */
export function textBoxes(pg: LaidPage): { x: number; y: number; w: number; h: number }[] {
  return pg.runs.map((r) => ({ x: r.x, y: r.y - r.size * 0.75, w: r.w, h: r.size * 0.95 }));
}

export const toPctX = (pt: number) => (pt / PAGE_W) * 100;
export const toPctY = (pt: number) => (pt / PAGE_H) * 100;

/** Baselines on a page, as a percent from the top, for snapping fields to the text's grid. */
export function baselines(page: number): number[] {
  const top = page === 1 ? FIRST_TOP : NEXT_TOP;
  const out: number[] = [];
  for (let y = top + BODY_PT + 2; y <= BOTTOM + 2; y += LEAD) out.push(toPctY(y));
  return out;
}
