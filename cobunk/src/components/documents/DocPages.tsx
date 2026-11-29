"use client";

// All the pages of a document, with a rail of page thumbnails beside them: text pages made from
// the body, or an uploaded PDF's pages. Used by the editor, the signing page and the viewer.

import type { DocBrand, DocField, SignerRole } from "@/lib/esign-types";
import { ROLE_COLOR } from "@/lib/esign-types";
import { layoutFor } from "@/lib/esign";
import { signedDay } from "@/lib/esign-pdf";
import type { DocSigner } from "@/lib/esign-types";
import { DocPage, type PageBg } from "./DocPage";
import { usePdfPages } from "./pdf-view";

export type PdfSource = { key: string; load: () => Promise<ArrayBuffer> };
export type PageLook = { brand: DocBrand; title: string; roles?: SignerRole[]; pdfLetterhead?: boolean; noLetterhead?: boolean };

/** The pages to show: the laid-out text plus blank ones, or the PDF's pages once drawn, each with
 *  the company's letterhead (page 1), running header and footer. */
export function usePageBgs(body: string, total: number, pdf: PdfSource | null | undefined, look: PageLook) {
  const text = layoutFor(body, look.roles ?? [], look.brand.legalName).pages;
  const { pages, error } = usePdfPages(pdf?.key ?? null, pdf?.load ?? (async () => new ArrayBuffer(0)));
  const n = pdf ? pages?.length ?? 0 : Math.max(total, text.length);
  const chrome = (i: number) => ({ brand: look.brand, title: look.title, n: i + 1, total: n, ...(look.noLetterhead ? { noLetterhead: true } : {}) });
  const bgs: PageBg[] | null = pdf
    ? pages?.map((p, i) => ({ kind: "pdf" as const, src: p.src, aspect: p.aspect, chrome: chrome(i), letterhead: !!look.pdfLetterhead })) ?? null
    : Array.from({ length: n }, (_, i) => ({ kind: "text" as const, page: text[i] ?? null, chrome: chrome(i) }));
  return { bgs, error };
}

export function scrollToPage(n: number) {
  document.querySelector(`[data-page="${n}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function Thumbs({ bgs, fields, onPick, extra }: { bgs: PageBg[]; fields: DocField[]; onPick?: (n: number) => void; extra?: React.ReactNode }) {
  return (
    <nav aria-label="Pages" className="flex flex-col gap-3">
      {bgs.map((bg, i) => (
        <button key={i} type="button" className="flex flex-col items-center gap-1 rounded-[8px] p-1 text-[11.5px] font-semibold text-[#5d6c70] hover:bg-[#eef2f0]" onClick={() => (onPick ?? scrollToPage)(i + 1)} aria-label={`Go to page ${i + 1}`}>
          <div className="pointer-events-none w-full">
            <DocPage n={i + 1} bg={bg} fields={fields.filter((f) => f.page === i + 1)} mode="fill" renderField={(f) => <div className="h-full w-full rounded-[0.5cqw]" style={{ background: `${ROLE_COLOR[f.role]}55` }} />} label={`Page ${i + 1} thumbnail`} />
          </div>
          {i + 1}
        </button>
      ))}
      {extra}
    </nav>
  );
}

/** A filled-in field on a signed or partly signed copy. */
export function FieldValue({ f, signers }: { f: DocField; signers: DocSigner[] }) {
  const sg = signers.find((x) => x.role === f.role);
  const v = sg?.values?.[f.id] ?? f.value ?? "";
  const box = "flex h-full w-full items-center overflow-hidden px-[0.5cqw]";
  if (f.type === "signature") {
    if (!sg?.signedAt) return <div className={`${box} rounded-[0.4cqw] border-[0.15cqw] border-dashed border-[#c9d3cf] text-[#9aa7ab]`}>{f.label}</div>;
    // eslint-disable-next-line @next/next/no-img-element
    if (sg.method === "drawn" && sg.signature) return <img src={sg.signature} alt={`Signature of ${sg.signedName ?? sg.name}`} className="h-full w-auto max-w-full object-contain object-left" />;
    return <div className={`${box} font-[cursive]`} style={{ fontSize: "2.4cqw" }}>{sg.signedName ?? sg.name}</div>;
  }
  if (f.type === "date_signed") return <div className={box}>{sg?.signedAt ? signedDay(sg.signedAt) : <span className="text-[#9aa7ab]">Date signed</span>}</div>;
  if (f.type === "checkbox") return (
    <div className="flex h-full w-full items-center justify-center rounded-[0.3cqw] border-[0.15cqw] border-[#14252e] font-bold" title={f.label} aria-label={`${f.label}: ${v === "yes" ? "ticked" : "not ticked"}`}>
      {v === "yes" ? "✓" : ""}
    </div>
  );
  if (f.type === "initials") return <div className={`${box} font-[cursive]`}>{v || <span className="text-[#9aa7ab]">Initials</span>}</div>;
  return <div className={`${box} ${f.type === "long_text" ? "items-start whitespace-pre-wrap" : "whitespace-nowrap"}`}>{v || <span className="text-[#9aa7ab]">{sg?.signedAt ? "" : f.label}</span>}</div>;
}

export function PagesView({ bgs, fields, signers }: { bgs: PageBg[]; fields: DocField[]; signers: DocSigner[] }) {
  return (
    <div className="flex flex-col gap-5">
      {bgs.map((bg, i) => (
        <div key={i} className="esign-print-page">
          <DocPage n={i + 1} bg={bg} fields={fields.filter((f) => f.page === i + 1)} mode="fill" renderField={(f) => <FieldValue f={f} signers={signers} />} />
        </div>
      ))}
    </div>
  );
}
