// Documents › bringing in many templates at once ("Your templates"). Pure functions with tests
// (esign-import.test.ts): the order files go in, their titles, and which ones are already there.

import type { DocSource } from "./esign-types";
import { importKind, wordingFlags, type ImportKind, type WordFlag } from "./esign";

export type ImportFile = { name: string; size: number; type?: string };
export type FileKind = ImportKind | "pdf";

/** "01 - Room rental agreement.pdf" → order 1, title "Room rental agreement". Up to 3 digits counts as a number. */
export function fileOrder(name: string): { order?: number; title: string } {
  const base = name.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]{1,8}$/i, "");
  const tidy = (t: string) => t.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  const m = base.match(/^\s*(\d{1,3})(?!\d)\s*[-–—_.):\]]*\s*(.*)$/);
  if (m && tidy(m[2])) return { order: Number(m[1]), title: tidy(m[2]) };
  return { title: tidy(base) || "Untitled document" };
}

export const fileKind = (f: ImportFile): FileKind | null =>
  f.type === "application/pdf" || /\.pdf$/i.test(f.name) ? "pdf" : importKind(f.name);

const key = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const byTitle = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

/** Numbered files first, by their number; then the rest. Ties go alphabetically by title. */
export function compareImports(a: { order?: number; title: string }, b: { order?: number; title: string }): number {
  const ao = a.order ?? Number.POSITIVE_INFINITY;
  const bo = b.order ?? Number.POSITIVE_INFINITY;
  return ao !== bo ? ao - bo : byTitle(a.title, b.title);
}

export type PlannedImport<T extends ImportFile> = {
  file: T;
  title: string;
  order?: number;
  kind: FileKind | null;
  /** "existing": a template with this title and size is already imported. "batch": the same file twice in this batch. */
  duplicate?: "existing" | "batch";
};

/** The files in the order they go in, each with its title and whether it's already there. */
export function planImports<T extends ImportFile>(files: T[], existing: DocSource[]): PlannedImport<T>[] {
  const have = new Set(existing.filter((x) => x.imported && x.file).map((x) => `${key(x.title)}|${x.file!.size}`));
  const seen = new Set<string>();
  return files
    .map((file) => ({ file, ...fileOrder(file.name), kind: fileKind(file) }))
    .sort(compareImports)
    .map((p) => {
      const k = `${key(p.title)}|${p.file.size}`;
      const out: PlannedImport<T> = { ...p };
      if (have.has(k)) out.duplicate = "existing";
      else if (seen.has(k)) out.duplicate = "batch";
      seen.add(k);
      return out;
    });
}

/** Your templates in their order: by the number they were brought in with, then by title. */
export const templateOrder = (a: DocSource, b: DocSource) => compareImports({ order: a.file?.order, title: a.title }, { order: b.file?.order, title: b.title });

/** How many wording flags a template still has for someone to look at. 0 once it's marked reviewed. */
export function wordingToCheck(src: DocSource, check: (t: string) => WordFlag[]): number {
  if (src.reviewedAt) return 0;
  if (src.pdf) return src.wordingFlags?.length ?? 0;
  return wordingFlags(src.body, check).length;
}
