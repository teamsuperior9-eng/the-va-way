// Small drawings for Documents: a page with a signature line, a stack of pages (a packet), a signed
// seal and a fingerprint. Drawn in the house colours; each is decorative unless given a label.

type Art = { size?: number; className?: string; label?: string };

const a11y = (label?: string) => (label ? { role: "img", "aria-label": label } : { "aria-hidden": true });

/** A page with lines of text and a signature. `tone` colours the signature. */
export function PaperArt({ size = 48, className, label, tone = "var(--acc)", signed = false }: Art & { tone?: string; signed?: boolean }) {
  return (
    <svg width={size} height={size * 1.2} viewBox="0 0 40 48" className={className} {...a11y(label)}>
      <path d="M5 3h21l9 9v31a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" fill="#fff" stroke="#c9d6d1" strokeWidth="1.5" />
      <path d="M26 3v7a2 2 0 0 0 2 2h7" fill="#eef5f1" stroke="#c9d6d1" strokeWidth="1.5" />
      <rect x="8" y="9" width="13" height="2.6" rx="1.3" fill={tone} opacity=".85" />
      {[16, 20.5, 25].map((y, i) => <rect key={y} x="8" y={y} width={i === 2 ? 16 : 24} height="1.8" rx=".9" fill="#d9e3df" />)}
      <path d="M8 38h24" stroke="#b8c7c1" strokeWidth="1.2" strokeDasharray="2 1.6" />
      <path d={signed ? "M9 36c2-4 3.5-4 4 0s2.5 1 3.5-2 2-1 2.5 1.5 2 .5 3-1" : "M9 36h0"} fill="none" stroke={tone} strokeWidth="1.6" strokeLinecap="round" />
      {signed ? <circle cx="31" cy="36" r="4.5" fill={tone} /> : null}
      {signed ? <path d="M29 36l1.5 1.5 2.8-3" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /> : null}
    </svg>
  );
}

/** Three pages fanned out: a packet. */
export function PacketArt({ size = 56, className, label }: Art) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" className={className} {...a11y(label)}>
      <g transform="rotate(-10 20 40)"><rect x="8" y="10" width="26" height="34" rx="3" fill="#fff4cc" stroke="#e3cf86" strokeWidth="1.4" /></g>
      <g transform="rotate(6 36 40)"><rect x="22" y="9" width="26" height="34" rx="3" fill="#e4e9fb" stroke="#b9c3ea" strokeWidth="1.4" /></g>
      <rect x="15" y="12" width="26" height="34" rx="3" fill="#fff" stroke="#c9d6d1" strokeWidth="1.4" />
      <rect x="19" y="17" width="11" height="2.4" rx="1.2" fill="var(--acc)" />
      {[23, 27, 31].map((y) => <rect key={y} x="19" y={y} width="18" height="1.6" rx=".8" fill="#d9e3df" />)}
      <path d="M19 40c1.6-3 2.8-3 3.2 0s2 .8 2.8-1.6" fill="none" stroke="var(--acc)" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="44" cy="44" r="8" fill="var(--acc)" />
      <text x="44" y="47.5" textAnchor="middle" fontSize="9" fontWeight="800" fill="#fff">1·2·3</text>
    </svg>
  );
}

/** A round seal with a tick: signed by everyone. */
export function SealArt({ size = 64, className, label }: Art) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} {...a11y(label)}>
      <circle cx="32" cy="32" r="29" fill="var(--mint)" />
      <circle cx="32" cy="32" r="21" fill="var(--acc)" />
      {Array.from({ length: 12 }, (_, i) => {
        const t = (i / 12) * Math.PI * 2;
        return <circle key={i} cx={32 + Math.cos(t) * 25.5} cy={32 + Math.sin(t) * 25.5} r="1.6" fill="var(--acc)" opacity=".5" />;
      })}
      <path d="M22 33l7 7 13-15" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Fingerprint ridges: the document's SHA-256. `state` colours it. */
export function PrintArt({ size = 40, className, label, state = "idle" }: Art & { state?: "idle" | "ok" | "bad" }) {
  const c = state === "ok" ? "var(--acc)" : state === "bad" ? "#d14343" : "#7f9690";
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className={className} {...a11y(label)}>
      <circle cx="20" cy="20" r="19" fill={state === "ok" ? "var(--mint)" : state === "bad" ? "var(--red-l)" : "#eef2f0"} />
      <g fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round">
        <path d="M12 16a9 9 0 0 1 16 0" />
        <path d="M10.5 21a9.5 9.5 0 0 1 1-6" />
        <path d="M14 27c-1.5-2-2-4-2-6a8 8 0 0 1 16 0c0 2-.3 3.5-.8 5" />
        <path d="M17 29c-1.6-2.4-2-5-2-8a5 5 0 0 1 10 0c0 2.6-.5 5-1.6 7" />
        <path d="M20 21c0 3 .6 5.6 2 8" />
      </g>
    </svg>
  );
}

/** A phone with a page and a big Next button: signing on a phone. */
export function PhoneArt({ size = 44, className, label }: Art) {
  return (
    <svg width={size} height={size * 1.4} viewBox="0 0 32 44" className={className} {...a11y(label)}>
      <rect x="2" y="1.5" width="28" height="41" rx="5" fill="#14252e" />
      <rect x="4.5" y="5" width="23" height="31" rx="2" fill="#fff" />
      <rect x="7" y="8" width="10" height="2" rx="1" fill="var(--acc)" />
      {[13, 16.5, 20].map((y) => <rect key={y} x="7" y={y} width="18" height="1.4" rx=".7" fill="#d9e3df" />)}
      <rect x="7" y="27" width="18" height="6" rx="3" fill="var(--acc)" />
      <path d="M14.5 30h3.5m-1.4-1.4L18 30l-1.4 1.4" stroke="#fff" strokeWidth="1" fill="none" strokeLinecap="round" />
      <rect x="13" y="38.5" width="6" height="1.4" rx=".7" fill="#4b5d63" />
    </svg>
  );
}
