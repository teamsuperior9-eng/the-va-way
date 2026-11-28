// The company's letterhead, at the top of every document page, the signing page and printouts.
// Logo (or the company's name set as a wordmark) on the left, contact details on the right,
// and a thin rule in the brand colour underneath. Sizes are in pt so print and screen match.

import type { Profile } from "@/lib/company-profile";

export function Letterhead({ p, compact }: { p: Profile; compact?: boolean }) {
  const contact = [p.phone, p.email, p.website.replace(/^https?:\/\//, "")].filter(Boolean);
  return (
    <header className="letterhead" style={{ borderBottom: `1.5pt solid ${p.accent}`, paddingBottom: compact ? "8pt" : "12pt", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "18pt" }}>
      <div style={{ minWidth: 0, display: "flex", alignItems: "center" }}>
        {p.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- a small data URL from the company profile
          <img src={p.logo.dataUrl} alt={p.displayName} style={{ maxHeight: compact ? "30pt" : "44pt", maxWidth: "170pt", objectFit: "contain", display: "block" }} />
        ) : (
          <span style={{ fontSize: compact ? "13pt" : "17pt", fontWeight: 800, letterSpacing: "-0.01em", color: p.accent, lineHeight: 1.1, whiteSpace: "nowrap" }}>{p.displayName}</span>
        )}
      </div>
      <div style={{ textAlign: "right", fontSize: compact ? "7.5pt" : "8.5pt", lineHeight: 1.45, color: "#3e4f54" }}>
        {p.logo ? <div style={{ fontWeight: 700, color: "#14252e", fontSize: compact ? "8.5pt" : "9.5pt" }}>{p.legalName}</div> : p.legalName !== p.displayName ? <div style={{ fontWeight: 700, color: "#14252e" }}>{p.legalName}</div> : null}
        {p.addressLines.map((l) => <div key={l}>{l}</div>)}
        {contact.length ? <div>{contact.join("  ·  ")}</div> : null}
      </div>
    </header>
  );
}
