// The Launch Pack's documents and guides as CoBunk templates. Brandi Jones's words stay exactly as
// she wrote them; only the layout changes. Her text (from launch-pack-data.ts, never the PDF image)
// is marked up for the house style (doc-layout.ts): a title, section headings, numbered clauses
// and lists, tick boxes, "Label: value" lines, tables and signature blocks.
//
// What's taken out: the Google Docs instructions ("File → Make a copy", "KEEP SCROLLING", the
// Google share links), the old PDF page numbers ("Page 3 of 13") and emoji, which the print fonts
// can't draw. What's turned into fields: her blanks (____) and tick boxes, and her [Placeholders]
// become merge fields where CoBunk knows the value (the company's details fill in from its profile).
// Placeholders CoBunk doesn't know stay in brackets, and the document can't be sent until they're
// replaced. Tests: launch-pack-docs.test.ts checks every document's words against her text.

import type { LpFile } from "./launch-pack";
import { LAUNCH_PACK, LP_BRACKETS, LP_CHECK_WORDING, LP_NOTES } from "./launch-pack";
import type { DocCategory, DocField, FieldType, SignerRole } from "./esign-types";
import { FIELD_META } from "./esign-types";
import { bracketsLeft, layoutFor, newField, starterFields } from "./esign";
import { toPctX, toPctY } from "./doc-layout";

export const LP_SOURCE_LINE = "From the Everything Done-for-You Launch Pack by Brandi Jones";

/** Pages that only link to another file in the pack (33 → 33-1, 34 → 34-1, 39 → 39-1). */
const LINK_PAGES = new Set(["33", "34", "39"]);
/** Spreadsheets, as CSV text: shown as tables. */
const CSV = new Set(["37", "34-1"]);
/** Who fills in the blanks when nobody's named on the line: the company fills in a lease's terms. */
const COMPANY_FILLS = new Set(["10-1"]);
/** Signers of the files that are only a PDF. */
const PDF_ROLES: Record<string, SignerRole[]> = { "10-7": ["member", "company"], "39-1": ["member", "company"], "33-1": [] };

export type LpTemplate = {
  key: string;
  file: LpFile;
  title: string;
  category: DocCategory;
  roles: SignerRole[];
  /** Fields go to this signer when a blank's line doesn't say whose it is. */
  filler: SignerRole;
  /** No text: the original PDF is the document. */
  pdfOnly: boolean;
  note?: string;
  checkWording: boolean;
};

export const lpKey = (id: string) => `lp-${id}`;
export const lpFileOfKey = (key: string | undefined) => (key?.startsWith("lp-") ? LAUNCH_PACK.find((f) => lpKey(f.id) === key) : undefined);

/** The names the business uses for these documents, where the course file is named differently. */
const TITLES: Record<string, string> = { "31": "Member Application" };

/** "1 Member Agreement" → "Member Agreement": the course counts how many of each it gives you. */
const cleanTitle = (t: string) => t.replace(/^1\s+(?=[A-Z])/, "").trim();

let made: LpTemplate[] | undefined;
export function lpTemplates(): LpTemplate[] {
  return (made ??= LAUNCH_PACK
    .filter((f) => (f.kind === "document" || f.kind === "guide") && !LINK_PAGES.has(f.id))
    .sort((a, b) => a.order - b.order)
    .map((f) => {
      const pdfOnly = !f.text?.trim();
      const roles = pdfOnly ? PDF_ROLES[f.id] ?? [] : f.kind === "guide" || CSV.has(f.id) ? [] : rolesOf(lpMarkup(f));
      return {
        key: lpKey(f.id), file: f, title: TITLES[f.id] ?? cleanTitle(f.title), category: f.kind === "guide" ? "other" : "members",
        roles, filler: COMPANY_FILLS.has(f.id) ? "company" : roles[0] ?? "member", pdfOnly,
        ...(LP_NOTES[f.id] ? { note: LP_NOTES[f.id] } : {}), checkWording: LP_CHECK_WORDING.has(f.id),
      };
    }));
}

// ---------- cleaning her text ----------

const GOOGLE_LINK = /^\s*(\(?\s*)?https?:\/\/(docs|drive)\.google\.com\/\S+\s*\)?\s*$/i;
/** Google Docs instructions and old page numbers: not part of the document. */
export function droppedLine(l: string): boolean {
  const t = l.trim();
  return /make\s+a?\s*copy/i.test(t) || /^KEEP SCROLLING$/i.test(t) || GOOGLE_LINK.test(t) || /^Page \d+ of \d+$/i.test(t);
}

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{FE0E}\u{20E3}\u{200D}\u{1F3FB}-\u{1F3FF}]/gu;
/** Emoji out (the print fonts can't draw them), tick boxes and blanks made one shape. */
export function plainLine(l: string): string {
  return l
    .replace(EMOJI, "")
    .replace(/☐|\[\s\]/g, "[ ]")
    .replace(/_{3,}/g, "__________")
    .replace(/[ \t]+$/g, "");
}

const PH = /\[([A-Za-z][^[\]\n]{0,59})\]/g;
/** Her placeholders CoBunk fills in, as merge fields. The rest stay as she wrote them. */
const DOC_BRACKETS: Record<string, string> = {
  "your name/company name": "{company_legal_name}",
  "your name / company name": "{company_legal_name}",
  "your company": "{company}",
  "company name": "{company}",
  "your company name": "{company}",
  "business name": "{company}",
  "your business name": "{company}",
  "your name": "{signer_name}",
  "your phone": "{phone}",
  "phone": "{phone}",
  "phone number": "{phone}",
  "your phone number": "{phone}",
  "your phone & email": "{phone} · {company_email}",
  "your email": "{company_email}",
  "property address": "{house_address}",
  "address": "{house_address}",
  "member’s full name": "{member_name}",
  "member's full name": "{member_name}",
  "earliest move-in date": "{move_in_date}",
};
export function placeholderToken(inner: string): string | undefined {
  const k = inner.trim().toLowerCase().replace(/^insert\s+/, "");
  if (DOC_BRACKETS[k]) return DOC_BRACKETS[k];
  const f = LP_BRACKETS[k];
  // Messages fill in the person's first name; on a document they're named in full.
  if (f === "first_name") return "{member_name}";
  return f ? `{${f}}` : undefined;
}
const withTokens = (l: string) => l.replace(PH, (all, inner: string) => placeholderToken(inner) ?? all);

/** The [Placeholders] left in a document's text for the sender to replace. */
export const placeholdersLeft = (body: string): string[] => bracketsLeft(body);

// ---------- the trailing signature lines ----------

const PAIR = /([^:]{1,60}):\s*_{4,}/g;
const pairLine = (l: string) => /^\s*([^:]{1,60}:\s*_{4,}\s*)+$/.test(l);
const COMPANY_WORDS = /host|manager|landlord|company|owner/i;

type Party = { prefix: string; company: boolean; kinds: Set<string> };

/** The run of "Name: ____ / Signature: ____ / Date: ____" lines that ends a document, if it has one. */
export function trailingSignoff(lines: string[]): { start: number; parties: Party[] } | null {
  let start = lines.length;
  for (let j = lines.length - 1; j >= 0; j--) {
    if (!lines[j].trim()) continue;
    if (pairLine(lines[j])) { start = j; continue; }
    break;
  }
  const block = lines.slice(start).filter((l) => l.trim());
  if (!block.some((l) => /signature/i.test(l))) return null;
  const parties: Party[] = [];
  let cur: Party | null = null;
  for (const l of block) {
    for (const m of l.matchAll(PAIR)) {
      const label = m[1].trim();
      const km = label.match(/^(.*?)(?:['’]s)?\s*(signature|print(?:ed)? name|name|date|title)$/i);
      const prefix = (km?.[1] ?? "").trim();
      const kind = (km?.[2] ?? label).toLowerCase().replace(/print(ed)? /, "");
      const fresh = !cur || (prefix && prefix !== cur.prefix && (cur.kinds.has(kind) || kind === "signature" || kind === "name")) || (!prefix && cur.kinds.has(kind));
      if (fresh) { const was = cur as Party | null; cur = { prefix: prefix || was?.prefix || "", company: COMPANY_WORDS.test(prefix), kinds: new Set() }; parties.push(cur); }
      cur?.kinds.add(kind);
    }
  }
  return { start, parties };
}

/** The signers a document's closing signature lines name, in order. */
function rolesOf(markup: string): SignerRole[] {
  const out: SignerRole[] = [];
  const lines = markup.split("\n");
  for (const l of lines) {
    // The signature blocks lpMarkup writes at the end.
    if (!/^.+ signature: _{10} {3}Date: _{10}$/.test(l) && !/^For \{company_legal_name\}:/.test(l)) continue;
    const r: SignerRole = /^For /.test(l) ? "company" : "member";
    if (!out.includes(r)) out.push(r);
  }
  if (out.length) return out;
  // Signature lines inside the text (a lease): whoever they name.
  const body = lines.join("\n");
  const company = body.search(/(landlord|host\/manager)['’]?s?\s+signature/i);
  const member = body.search(/(tenant|member)['’]?s?\s+signature/i);
  if (company >= 0) out.push("company");
  if (member >= 0) out.splice(company >= 0 && member < company ? 0 : out.length, 0, "member");
  return out;
}

// ---------- marking up her text ----------

const isCaps = (s: string) => { const l = s.replace(/\{[a-z_]+\}|\[[^\]]*\]/g, "").replace(/[^A-Za-z]/g, ""); return l.length >= 3 && l.replace(/[^A-Z]/g, "").length / l.length >= 0.85; };
const endsSentence = (s: string) => /[.!?;:,)"”]$/.test(s.trim());
const hasBlank = (s: string) => /_{4,}/.test(s);
const isLabel = (s: string) => /^[A-Z][^:]{0,47}:\s*\S/.test(s);
const structural = (s: string) => /^(#|•|\[ \]|-\s|\d{1,2}[.:)]|[a-z]\.\)|\u0001)/.test(s) || hasBlank(s) || isLabel(s);
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const shortLine = (s: string) => s.length <= 48 && words(s) <= 8 && !endsSentence(s) && !hasBlank(s) && !/^\[ \]/.test(s) && !/^•/.test(s) && !isLabel(s);
/** A line that stops mid-phrase ("…returned to Host or"): the PDF broke it, so the next line carries on. */
const MID = /\b(a|an|and|or|nor|the|of|to|in|on|at|by|for|with|from|as|be|is|are|was|any|all|every|each|that|which|who|their|his|her|its|this|these|those|not|no|than|said)$/;
/** A list item: short, and not a sentence or a "Label: value" line. */
const itemLine = (s: string) => !!s && s.length <= 90 && !/[.!?:]$/.test(s) && !hasBlank(s) && !isLabel(s) && !/^(\d{1,2}[.:)]|#|\u0001|\[ \]|•|[ivx]{1,4}\.\s|[a-z]{1,2}\.\))/.test(s);
/** She starts her section headings with an emoji (✅ What’s Included, 1️⃣ Get Clear…): kept as a mark. */
const HEAD_MARK = "\u0001";
const markEmojiHead = (l: string) => l.replace(/^\s*(?:(\d)️?⃣|\p{Extended_Pictographic})[\p{Extended_Pictographic}️‍⃣\s]*/u, (_, digit?: string) => `${HEAD_MARK}${digit ? `${digit} ` : ""}`);

/** Her text, marked up for the layout, before any merge field is filled in. */
export function lpMarkup(f: LpFile): string {
  if (CSV.has(f.id)) return csvMarkup(f.text ?? "");
  let lines = (f.text ?? "").replace(/\r\n?/g, "\n").split("\n").filter((l) => !droppedLine(l)).map((l) => plainLine(markEmojiHead(l)));
  // Bullets the PDF ran together onto one line.
  lines = lines.flatMap((l) => (/ • /.test(l) ? l.split(/ (?=• )/) : [l])).map((l) => l.trim());
  // Clauses and options the PDF ran together onto one line: "… below: a.) Abandonment.", "Other: ____ 15.APPLIANCES.",
  // "(check one) [ ] - No Fee.", "____ Tenant" (a heading).
  lines = lines.flatMap((l) => l
    .replace(/(?<=[.;:]) (?=(?:[a-z]\.\)|[ivx]{2,4}\.|v\.|vi\.) [A-Z])/g, "\n")
    .replace(/(?<=:) (?=i\. [A-Z])/g, "\n")
    .replace(/(?<=_{10}) (?=\d{1,2}\.\s?[A-Z]{3,})/g, "\n")
    .replace(/(?<=\S) (?=\[ \] - )/g, "\n")
    .replace(/(?<=_{10}) (Tenant|Landlord)$/, "\n$1")
    .split("\n"));
  // "10.ACCEPTABLE PAYMENT METHODS" → "10. ACCEPTABLE…"
  lines = lines.map((l) => l.replace(/^(\d{1,2})\.(?=[A-Z])/, "$1. "));

  // Lines the PDF broke in the middle of a sentence: joined back up.
  const joined: string[] = [];
  for (const l of lines) {
    if (!l) { joined.push(l); continue; }
    let k = joined.length - 1;
    while (k >= 0 && !joined[k]) k--;
    const prev = k >= 0 ? joined[k] : "";
    const gap = joined.length - 1 - k;
    const open = !/[.!?;:)"”]$/.test(prev) && !hasBlank(prev) && !isCaps(prev) && !/ {3,}/.test(prev);
    const canJoin = prev && gap <= 1 && open && !structural(l) && !/ {3,}/.test(l)
      && (/^[a-z]/.test(l) || (!/,$/.test(prev) && prev.length >= 40 && MID.test(prev)));
    if (canJoin) { joined.length = k + 1; joined[k] = `${prev} ${l}`; } else joined.push(l);
  }
  lines = fixMarkers(joined);

  // The closing signature lines become signature blocks, one per person who signs.
  const so = trailingSignoff(lines);
  let tail: string[] = [];
  if (so) {
    tail = so.parties.map((p) => (p.company ? "For {company_legal_name}: __________   Title: __________" : `${p.prefix || "Member"} signature: __________   Date: __________`));
    lines = lines.slice(0, so.start);
  }

  const out: string[] = [];
  const next = (i: number) => { for (let j = i + 1; j < lines.length; j++) if (lines[j]) return lines[j]; return ""; };
  const prevLine = (i: number) => { for (let j = i - 1; j >= 0; j--) if (lines[j]) return lines[j]; return ""; };
  let titled = false;
  let listing = false;
  const tables: string[][] = [];
  const flushTable = () => {
    if (!tables.length) return;
    const cols = Math.max(...tables.map((r) => r.length));
    tables.forEach((r, i) => {
      out.push(`| ${Array.from({ length: cols }, (_, c) => r[c] ?? "").join(" | ")} |`);
      if (i === 0) out.push(`|${" --- |".repeat(cols)}`);
    });
    tables.length = 0;
  };
  for (let i = 0; i < lines.length; i++) {
    const marked = lines[i].startsWith(HEAD_MARK);
    const t = withTokens(lines[i].replace(HEAD_MARK, "").trim());
    if (!t) { if (!tables.length) out.push(""); continue; }
    if (marked && titled && t.length <= 90 && !/^\[ \]/.test(t)) { flushTable(); out.push(`## ${t}`); listing = itemLine(next(i)); continue; }
    // A row of columns set apart with runs of spaces: a table.
    if (/\S {3,}\S/.test(lines[i]) && !hasBlank(lines[i])) {
      tables.push(t.split(/ {3,}|\t+/).map((c) => c.trim()));
      continue;
    }
    flushTable();
    if (!titled) { titled = true; out.push(`# ${t}`); continue; }
    const n = next(i);
    const num = t.match(/^(\d{1,2})[.:)]\s*(.+)$/);
    if (num && !hasBlank(t) && num[2].length <= 48 && (isCaps(num[2]) || (!endsSentence(num[2]) || /:$/.test(num[2])) && n && !/^\d{1,2}[.:)]/.test(n) && (n.length > 45 || isLabel(n)))) {
      out.push(`## ${t}`); listing = false; continue;
    }
    if (/^SECTION\b/i.test(t) && t.length <= 70) { out.push(`## ${t}`); listing = false; continue; }
    // "DAY 1: Get the Room Ready" over a checklist: a heading, not a "Label: value" line.
    if (isLabel(t) && t.length <= 60 && !hasBlank(t) && /^(\[ \]|•)/.test(n)) { out.push(`## ${t}`); listing = false; continue; }
    if (isCaps(t) && t.length <= 70 && !hasBlank(t) && !/^\[ \]/.test(t) && !/^•/.test(t) && !/^[A-Z][^:]{0,47}:\s*\S/.test(t)) { out.push(`## ${t}`); listing = false; continue; }
    // A lead-in ("It does NOT:", "including:") followed by short lines: a list.
    if (/:$/.test(t) && !hasBlank(t)) {
      if (n && itemLine(n) && itemLine(next(i + 1 + lines.slice(i + 1).findIndex((x) => !!x)))) { out.push(t); listing = true; continue; }
      if (t.length <= 40 && words(t) <= 6) { out.push(`## ${t}`); listing = false; continue; }
      out.push(t); continue;
    }
    if (listing && itemLine(t)) { out.push(`• ${t}`); continue; }
    listing = false;
    // A short line on its own, followed by text: a section heading. A run of short lines: a list.
    if (shortLine(t) && /^[A-Z{]/.test(t) && n) {
      const after = next(i + lines.slice(i + 1).findIndex((x) => !!x) + 1);
      if (!shortLine(n) || hasBlank(n) || /^\[ \]/.test(n) || /^•/.test(n) || /^\d/.test(n)) { out.push(`## ${t}`); continue; }
      if (shortLine(n) && (prevLine(i) === "" || endsSentence(prevLine(i)) || /^#/.test(out[out.length - 1] ?? "")) && after && shortLine(after)) {
        // A heading over a list ("What’s Included" / "Private furnished room" / …).
        out.push(`## ${t}`); listing = true; continue;
      }
    }
    out.push(t);
  }
  flushTable();
  while (out.length && !out[out.length - 1]) out.pop();
  if (tail.length) out.push("", ...tail);
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

const LONE = /^(?:[a-z]{1,2}|[ivx]{1,4})\.\)$/;
const DEF_HEAD = /(?:^|(?<=[.!?”"] ))[A-Z][A-Za-z’'&/ -]{1,40}\.(?= [A-Z“"])/g;
/**
 * The PDF sometimes pulled a clause's letter ("p.)") away from its clause, onto a line of its own
 * or the end of the line before. This puts each one back in front of the clause it belongs to.
 */
function fixMarkers(lines: string[]): string[] {
  const out = [...lines];
  for (let i = 0; i < out.length; i++) {
    const trailing = out[i].match(/^(.+[.!?”"]) ((?:[a-z]{1,2})\.\))$/);
    if (trailing && out[i + 1]) { out[i] = trailing[1]; out[i + 1] = `${trailing[2]} ${out[i + 1]}`; continue; }
    if (!LONE.test(out[i].trim())) continue;
    const m = out[i].trim();
    let p = i - 1;
    while (p >= 0 && !out[p]) p--;
    let n = i + 1;
    while (n < out.length && !out[n]) n++;
    if (n >= out.length) continue;
    const prev = p >= 0 ? out[p] : "";
    if (!prev || /[.!?”"]$/.test(prev)) { out[n] = `${m} ${out[n]}`; out.splice(i, 1); i--; continue; }
    // The clause started in the line before: from its last heading ("Party or Parties.") on.
    const heads = [...prev.matchAll(DEF_HEAD)];
    const at = heads.length ? heads[heads.length - 1].index! : 0;
    const before = prev.slice(0, at).trim();
    const clause = `${m} ${prev.slice(at).trim()} ${out[n]}`;
    out.splice(n, 1);
    out.splice(i, 1);
    if (before) { out[p] = before; out.splice(p + 1, 0, clause); } else out[p] = clause;
    i = p;
  }
  return out;
}

/** A spreadsheet's rows: one cell is a line of text (or a heading), several are a table row. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => plainLine(c.replace(/\s+/g, " ").trim())).filter((c) => c && !droppedLine(c)));
}

function csvMarkup(text: string): string {
  const out: string[] = [];
  let titled = false;
  let inTable = false;
  for (const r of csvRows(text)) {
    if (!r.length) { if (out[out.length - 1] !== "") out.push(""); inTable = false; continue; }
    const cells = r.map((c) => c.replace(/\|/g, "/"));
    if (cells.length === 1) {
      const t = cells[0];
      inTable = false;
      if (!titled) { titled = true; out.push(`# ${t}`); continue; }
      out.push(isCaps(t) && t.length <= 70 ? `## ${t}` : t, "");
      continue;
    }
    if (!titled) { titled = true; out.push(`# ${cells[0]}`); cells.shift(); if (cells.length === 1) { out.push(cells[0], ""); continue; } }
    if (!inTable) { out.push(`| ${cells.join(" | ")} |`, `|${" --- |".repeat(cells.length)}`); inTable = true; continue; }
    out.push(`| ${cells.join(" | ")} |`);
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

// ---------- checking the words ----------

/** Her words with the allowed changes made, for comparing: no spaces, blanks and placeholders as one mark. */
export function comparable(text: string): string {
  return text
    // Clause letters ("p.)") can move back in front of their clause; the words can't.
    .replace(/(^|\s)(?:[a-z]{1,2}|[ivx]{1,4})\.\)(?=\s|$)/g, "$1")
    .replace(/\{[a-z_]+\}( · \{[a-z_]+\})?|\[[A-Za-z][^[\]\n]{0,59}\]/g, "◊")
    .replace(/_{3,}/g, "▁")
    .replace(/\[ \]/g, "☐")
    .replace(/[•\s]+/g, "");
}

/** Her text as it should read in the document: the removals made, the closing signature lines out. */
export function sourceWords(f: LpFile): string {
  if (CSV.has(f.id)) return comparable(csvRows(f.text ?? "").flat().join(" "));
  let lines = (f.text ?? "").split("\n").filter((l) => !droppedLine(l)).map(plainLine);
  const so = trailingSignoff(lines.map((l) => l.trim()));
  if (so) lines = lines.slice(0, so.start);
  return comparable(lines.join("\n").replace(/^\s*•\s?/gm, ""));
}

/** The words of the marked-up text, its markup and signature lines taken out. */
export function markupWords(markup: string, csv = false): string {
  const lines = markup.split("\n");
  let end = lines.length;
  while (end > 0 && (!lines[end - 1].trim() || /^(For \{company_legal_name\}|.* signature): _{4,}/.test(lines[end - 1]))) end--;
  const text = lines.slice(0, end)
    .filter((l) => !/^\|( --- \|)+$/.test(l))
    .map((l) => l.replace(/^#{1,2} /, "").replace(/^• /, "").replace(/^\| | \|$/g, "").replace(/ \| /g, csv ? " " : "  "))
    .join("\n");
  return comparable(text);
}

export const isCsv = (id: string) => CSV.has(id);

// ---------- fields ----------

/** A source document's fields can't go past this (the signing rules' limit). */
const MAX_FIELDS = 150;
const words6 = (s: string) => s.split(/\s+/).filter(Boolean).slice(-6).join(" ");

/** What a blank is for, from the words in front of it ("Date of Birth:", "Tenant’s Signature:"). */
function blankType(label: string, line: string): FieldType {
  if (/signature/i.test(label)) return "signature";
  if (/print(ed)? name|full name|^name$/i.test(label)) return "full_name";
  if (/^date$/i.test(label) && /signature/i.test(line)) return "date_signed";
  if (/date/i.test(label)) return "date";
  if (/phone/i.test(label)) return "phone";
  if (/e-?mail/i.test(label)) return "email";
  return "text";
}

/**
 * Fields for a Launch Pack document, placed from its layout: the signature blocks, a fill-in field
 * on each of her blanks and a tick box on each of her boxes. A blank's signer is whoever its line
 * names ("Tenant’s Signature", "Landlord’s Name"), or the one who fills the document in.
 */
export function lpFields(body: string, t: Pick<LpTemplate, "roles" | "filler"> & { ownerSigns?: boolean }, id: () => string): DocField[] {
  if (!t.roles.length) return [];
  const l = layoutFor(body, t.roles);
  const out = starterFields(body, t.roles, 0, () => id());
  const signed = new Set(out.filter((f) => f.type === "signature").map((f) => f.role));
  const roleOf = (text: string): SignerRole | undefined => {
    // In her documents the landlord is the operator; in CoBunk's own (ownerSigns) it's the house's owner.
    const r: SignerRole | undefined = /tenant|member/i.test(text) ? "member"
      : t.ownerSigns && /landlord|owner/i.test(text) ? "landlord"
      : /landlord|host|manager|company/i.test(text) ? "company" : undefined;
    return r && t.roles.includes(r) ? r : undefined;
  };
  const pct = (x: number, y: number, w: number, h: number) => ({ x: round(toPctX(x)), y: round(toPctY(y)), w: round(toPctX(w)), h: round(toPctY(h)) });
  const blanks: DocField[] = [];
  const boxes: DocField[] = [];
  l.pages.forEach((pg, pi) => {
    const skipLines = new Set<number>();
    for (const r of pg.rules) {
      if (r.kind !== "blank" && r.kind !== "box") continue;
      const base = r.kind === "blank" ? r.y - 2 : r.y + 8;
      const line = pg.runs.filter((x) => Math.abs(x.y - base) < 1).sort((a, b) => a.x - b.x);
      const text = line.map((x) => x.text).join(" ");
      if (r.kind === "box") {
        const after = line.find((x) => x.x >= r.x + r.w - 0.5);
        // The line's question ("Residence Type:", "Do you smoke?"), not its bullet.
        const first = line.find((x) => !/^[•\-–]$/.test(x.text.trim()));
        const head = first && first.x < r.x ? words6(first.text.replace(/^[-–]\s*/, "").replace(/[:?$\s]+$/, "")) : "";
        const what = (after?.text ?? "").split(/\s+/).slice(0, 5).join(" ").replace(/^-\s*/, "");
        const label = (head && what && head !== what ? `${head}: ${what}` : what || head || "Tick box").slice(0, 80);
        const m = FIELD_META.checkbox;
        boxes.push({ ...newField(id(), "checkbox", roleOf(text) ?? t.filler, pi + 1, 0, 0), x: round(toPctX(r.x + r.w / 2) - m.w / 2), y: round(toPctY(r.y + r.w / 2) - m.h / 2), label, required: false });
        continue;
      }
      if (skipLines.has(base)) continue;
      // The words between the previous blank or box on this line and this one ("Bathroom(s):", not "Bedroom(s): … Bathroom(s):").
      const from = Math.max(0, ...pg.rules.filter((q) => q !== r && (q.kind === "blank" ? q.y - 2 : q.kind === "box" ? q.y + 8 : NaN) === base && q.x + q.w <= r.x + 0.5).map((q) => q.x + q.w));
      const before = line.filter((x) => x.x + x.w <= r.x + 0.5 && x.x >= from - 0.5).map((x) => x.text).join(" ");
      const label = (words6(before.replace(/\(?[^)]*$/, (m) => (m.length < before.length ? m : before))).replace(/[:$\s]+$/, "").replace(/^[•\-\s]+/, "") || "Fill in").slice(0, 80);
      const type = blankType(label, text);
      const role = roleOf(label) ?? roleOf(text) ?? t.filler;
      if (type === "signature") {
        // One signature each: a second signer line for the same person stays a line to sign on paper.
        if (signed.has(role)) { skipLines.add(base); continue; }
        signed.add(role);
      }
      const h = 13;
      blanks.push({
        ...newField(id(), type, role, pi + 1, 0, 0), ...pct(r.x, r.y - h, Math.max(r.w, 40), h),
        label, required: type === "signature" || type === "date_signed" || type === "full_name",
        ...(type === "full_name" && role === "company" ? { binding: "company.signer" as const } : {}),
      });
    }
  });
  return [...out, ...blanks, ...boxes].slice(0, MAX_FIELDS);
}
const round = (n: number) => Math.round(n * 100) / 100;
