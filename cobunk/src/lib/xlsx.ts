// Reads the cells of an Excel workbook (.xlsx), such as a Google Sheet downloaded with
// File › Download › Microsoft Excel. No library: an .xlsx is a zip of XML files, and the browser
// unzips with DecompressionStream. Formulas come back as their saved results.

export type Cell = string | number;
/** One tab: its name and its cells by address ("B3"). */
export type Sheet = { name: string; cells: Record<string, Cell> };

/** The biggest workbook CoBunk opens. */
export const XLSX_MAX = 5 * 1024 * 1024;

const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The files in a zip, by name. Only the ones `want` says yes to are unpacked. */
export async function unzip(b: Uint8Array, want: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) {
    if (u32(b, i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error("This isn't an Excel file (.xlsx).");
  const count = u16(b, end + 10);
  let p = u32(b, end + 16);
  const out = new Map<string, Uint8Array>();
  for (let n = 0; n < count && p + 46 <= b.length; n++) {
    if (u32(b, p) !== 0x02014b50) throw new Error("This Excel file looks damaged.");
    const method = u16(b, p + 10);
    const size = u32(b, p + 20);
    const nameLen = u16(b, p + 28);
    const skip = nameLen + u16(b, p + 30) + u16(b, p + 32);
    const local = u32(b, p + 42);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen));
    p += 46 + skip;
    if (!want(name)) continue;
    if (u32(b, local) !== 0x04034b50) throw new Error("This Excel file looks damaged.");
    const start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
    const raw = b.subarray(start, start + size);
    if (method === 0) out.set(name, raw);
    else if (method === 8) out.set(name, await inflate(raw));
  }
  return out;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (t: string) =>
  t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? all));
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
/** All the text runs inside a piece of XML (<t>…</t>), joined. */
const texts = (xml: string) => Array.from(xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g), (m) => unescape(m[1])).join("");

function sheetCells(xml: string, shared: string[]): Record<string, Cell> {
  const cells: Record<string, Cell> = {};
  for (const m of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const ref = attr(m[1], "r");
    const inner = m[2] ?? "";
    if (!ref || !inner) continue;
    const type = attr(m[1], "t");
    const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
    let value: Cell | undefined;
    if (type === "s") value = v === undefined ? undefined : shared[Number(v)];
    else if (type === "inlineStr") value = texts(inner);
    else if (type === "str" || type === "e") value = v === undefined ? undefined : unescape(v);
    else if (type === "b") value = v === "1" ? "TRUE" : "FALSE";
    else if (v !== undefined && v.trim() !== "") value = Number.isFinite(Number(v)) ? Number(v) : unescape(v);
    if (value !== undefined && value !== "") cells[ref] = value;
  }
  return cells;
}

/** Every tab of a workbook with its cells, in the workbook's order. */
export async function readXlsx(bytes: Uint8Array): Promise<Sheet[]> {
  if (bytes.length > XLSX_MAX) throw new Error("That file is bigger than 5 MB. Remove the tabs you don't need and try again.");
  const files = await unzip(bytes, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  const text = (n: string) => (files.has(n) ? new TextDecoder().decode(files.get(n)) : "");
  const book = text("xl/workbook.xml");
  if (!book) throw new Error("This isn't an Excel file (.xlsx).");
  const shared = Array.from(text("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g), (m) => texts(m[1]));
  const rels = new Map<string, string>();
  for (const m of text("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id");
    const target = attr(m[0], "Target");
    if (id && target) rels.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  }
  const sheets: Sheet[] = [];
  for (const m of book.matchAll(/<sheet\b[^>]*>/g)) {
    const path = rels.get(attr(m[0], "r:id") ?? "");
    const name = unescape(attr(m[0], "name") ?? "");
    if (!path || !files.has(path)) continue;
    sheets.push({ name, cells: sheetCells(text(path), shared) });
  }
  return sheets;
}

/** A spreadsheet date (days since Dec 30, 1899) as yyyy-mm-dd. */
export function serialDate(n: number): string | null {
  if (!Number.isFinite(n) || n < 30000 || n > 80000) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000).toISOString().slice(0, 10);
}

/** "B12" → { col: 2, row: 12 }. */
export function cellRef(ref: string): { col: number; row: number } {
  const m = ref.match(/^([A-Z]+)(\d+)$/)!;
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { col, row: Number(m[2]) };
}
