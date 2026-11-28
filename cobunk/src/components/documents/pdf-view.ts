"use client";

// Draws an uploaded PDF's pages as images for the editor, the signing page and the viewer.
// pdfjs-dist is loaded only here, the first time a PDF is shown, so other pages don't carry it.

import { useEffect, useState } from "react";

export type PdfPageImage = { src: string; aspect: number };

type Pdfjs = typeof import("pdfjs-dist");
let lib: Promise<Pdfjs> | null = null;

function pdfjs(): Promise<Pdfjs> {
  if (!lib) {
    lib = import("pdfjs-dist").then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      return m;
    });
    lib.catch(() => { lib = null; });
  }
  return lib;
}

const cache = new Map<string, Promise<PdfPageImage[]>>();

/** Renders every page to a PNG (about 1100 px wide), once per file per tab. */
export function renderPdf(key: string, load: () => Promise<ArrayBuffer>): Promise<PdfPageImage[]> {
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const m = await pdfjs();
      const data = new Uint8Array(await load());
      const doc = await m.getDocument({ data }).promise;
      const out: PdfPageImage[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 1100 / base.width });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvas, viewport }).promise;
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
        out.push({ src: blob ? URL.createObjectURL(blob) : canvas.toDataURL("image/png"), aspect: base.width / base.height });
        page.cleanup();
      }
      await doc.loadingTask.destroy();
      return out;
    })();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** A PDF's page count and the text it carries (for the wording check). Scanned pages have none. */
export async function pdfText(bytes: Uint8Array): Promise<{ pages: number; text: string }> {
  const m = await pdfjs();
  const task = m.getDocument({ data: bytes.slice() });
  try {
    const doc = await task.promise;
    const parts: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const c = await page.getTextContent();
      parts.push(c.items.map((x) => ("str" in x ? x.str : "")).join(" "));
      page.cleanup();
    }
    return { pages: doc.numPages, text: parts.join("\n\n").replace(/[ \t]+/g, " ") };
  } finally {
    await task.destroy();
  }
}

/** The pages of a PDF, or an error to show. `key` null: nothing to load. */
export function usePdfPages(key: string | null, load: () => Promise<ArrayBuffer>) {
  const [pages, setPages] = useState<PdfPageImage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    renderPdf(key, load)
      .then((p) => { if (live) { setPages(p); setError(null); } })
      .catch((e: Error) => { if (live) setError(e?.message || "This PDF couldn't be opened."); });
    return () => { live = false; };
    // `load` is a new function each render; the key says when the file changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { pages: key ? pages : null, error };
}
