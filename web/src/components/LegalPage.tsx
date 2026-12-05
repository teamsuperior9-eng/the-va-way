import Link from "next/link";
import { WordmarkMockup } from "@/components/brand";
import { BRAND } from "@/content/site";
import type { LegalDoc } from "@/content/legal";

/** A legal page: plain header, the document in a readable column, and a short footer. */
export default function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b border-line bg-white/80 backdrop-blur-md">
        <div className="wrap flex h-[72px] items-center justify-between">
          <Link href="/" aria-label={`${BRAND.name} home`}>
            <WordmarkMockup size={34} />
          </Link>
          <Link href="/" className="text-sm font-semibold text-ink/70 hover:text-ink">
            ← Back to the site
          </Link>
        </div>
      </header>

      <main className="wrap py-16 sm:py-24">
        <article className="mx-auto max-w-[70ch]">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted">Last updated {doc.updated}</p>
          <h1 className="mt-3 text-4xl font-bold tracking-[-0.04em] sm:text-5xl">{doc.title}</h1>
          <p className="mt-6 text-lg leading-relaxed text-ink/80">{doc.intro}</p>
          {doc.sections.map((s, i) => (
            <section key={s.h} className="mt-12">
              <h2 className="flex items-baseline gap-3 text-2xl font-bold tracking-[-0.03em]">
                <span className="font-mono text-sm text-terra">{String(i + 1).padStart(2, "0")}</span>
                {s.h}
              </h2>
              {s.body.map((b, j) =>
                typeof b === "string" ? (
                  <p key={j} className="mt-4 leading-relaxed text-ink/80">
                    {b}
                  </p>
                ) : (
                  <ul key={j} className="mt-4 list-disc space-y-2 pl-6 leading-relaxed text-ink/80 marker:text-terra">
                    {b.map((li) => (
                      <li key={li}>{li}</li>
                    ))}
                  </ul>
                ),
              )}
            </section>
          ))}
        </article>
      </main>

      <footer className="border-t border-line">
        <div className="wrap flex flex-wrap items-center justify-between gap-4 py-8 text-sm text-muted">
          <span>© 2026 {BRAND.legalName}</span>
          <nav className="flex gap-6" aria-label="Legal">
            <Link href="/privacy" className="hover:text-ink">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-ink">Terms of Service</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
