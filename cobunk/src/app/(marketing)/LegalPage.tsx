// A legal page on the public site: night header with the logo, the document in a readable column,
// and a short footer. Uses the landing's own styles (landing.css), never the app's.
/* eslint-disable @next/next/no-html-link-for-pages -- links between the public pages load fresh pages on purpose, like the landing. */

import { Logo } from "@/components/Icon";
import type { LegalDoc } from "./legal-data";

export default function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <div className="lp" style={{ minHeight: "100vh", background: "var(--paper)", color: "var(--ink)" }}>
      <header style={{ background: "#0B2229", borderBottom: "1px solid rgba(255,255,255,.06)" }}>
        <div className="lp-wrap" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: "72px", gap: "16px" }}>
          <a href="/" style={{ display: "flex", alignItems: "center", gap: "11px", textDecoration: "none", color: "#fff" }}>
            <Logo size={36} onDark />
            <span className="lp-h" style={{ fontSize: "21px", letterSpacing: "-0.04em" }}>CoBunk</span>
          </a>
          <a href="/" style={{ color: "#D5E2E1", fontWeight: 600, fontSize: "15px", textDecoration: "none" }}>
            ← Back to cobunk.com
          </a>
        </div>
      </header>

      <main className="lp-wrap" style={{ paddingTop: "72px", paddingBottom: "96px" }}>
        <article style={{ maxWidth: "70ch", margin: "0 auto" }}>
          <p className="lp-eyebrow">Last updated {doc.updated}</p>
          <h1 className="lp-h" style={{ fontSize: "clamp(38px, 5vw, 56px)", marginTop: "12px" }}>{doc.title}</h1>
          <p className="lp-lead" style={{ fontSize: "18px", margin: "22px 0 0" }}>{doc.intro}</p>
          {doc.sections.map((s, i) => (
            <section key={s.h} style={{ marginTop: "44px" }}>
              <h2 className="lp-h" style={{ fontSize: "24px", display: "flex", alignItems: "baseline", gap: "12px" }}>
                <span style={{ fontSize: "13px", color: "var(--acc)", letterSpacing: 0 }}>{String(i + 1).padStart(2, "0")}</span>
                {s.h}
              </h2>
              {s.body.map((b, j) =>
                typeof b === "string" ? (
                  <p key={j} className="lp-lead" style={{ margin: "14px 0 0" }}>{b}</p>
                ) : (
                  <ul key={j} className="lp-lead" style={{ margin: "14px 0 0", paddingLeft: "22px", display: "grid", gap: "8px" }}>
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

      <footer style={{ borderTop: "1px solid var(--line)", padding: "28px 0", fontSize: "14px", color: "var(--muted)" }}>
        <div className="lp-wrap" style={{ display: "flex", justifyContent: "space-between", gap: "16px", flexWrap: "wrap" }}>
          <span>© 2026 CoBunk · Fortwell Living, LLC</span>
          <span style={{ display: "flex", gap: "20px" }}>
            <a href="/privacy" style={{ color: "var(--muted)" }}>Privacy Policy</a>
            <a href="/terms" style={{ color: "var(--muted)" }}>Terms of Service</a>
          </span>
        </div>
      </footer>
    </div>
  );
}
