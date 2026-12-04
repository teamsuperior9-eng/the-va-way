"use client";

// Drawings for the member app, in CoBunk's "lit windows" look: a filled bed is a lit window,
// and the member's own window glows. Decorative; every one is aria-hidden.

const GOLD = "url(#mpGold)";

/** Gradients and the glow filter the drawings share. Rendered once, by the member app's frame. */
export function ArtDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="mpGold" cx="50%" cy="35%" r="70%">
        <stop offset="0%" stopColor="#fff6cf" />
        <stop offset="55%" stopColor="#ffd45e" />
        <stop offset="100%" stopColor="#f5b533" />
      </radialGradient>
      <linearGradient id="mpRoof" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#2c5357" />
        <stop offset="100%" stopColor="#1d3d42" />
      </linearGradient>
      <linearGradient id="mpWall" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#f4efe4" />
        <stop offset="100%" stopColor="#e3dccb" />
      </linearGradient>
      <linearGradient id="mpHill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#1f5148" />
        <stop offset="100%" stopColor="#123630" />
      </linearGradient>
      <filter id="mpBlur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" /></filter>
    </defs>
    </svg>
  );
}

function Win({ x, y, w = 9, h = 10, lit, mine }: { x: number; y: number; w?: number; h?: number; lit?: boolean; mine?: boolean }) {
  return (
    <g>
      {mine ? <rect className="mp-glow" x={x - 4} y={y - 4} width={w + 8} height={h + 8} rx="4" fill="#ffd45e" filter="url(#mpBlur)" /> : null}
      <rect x={x} y={y} width={w} height={h} rx="1.5" fill={lit ? GOLD : "#22363b"} stroke={mine ? "#fff4c2" : "none"} strokeWidth={mine ? 1 : 0} />
      <path d={`M${x + w / 2} ${y}v${h}M${x} ${y + h / 2}h${w}`} stroke={lit ? "rgba(140,90,10,.35)" : "rgba(255,255,255,.06)"} strokeWidth=".8" />
    </g>
  );
}

/** The bottom of the home screen's night sky: a street of houses, yours in the middle with your window lit. */
export function NightStreet({ className }: { className?: string }) {
  const stars = [[22, 14], [64, 30], [104, 10], [150, 24], [212, 12], [262, 30], [300, 14], [330, 36], [182, 40], [40, 44]];
  return (
    <svg viewBox="0 0 360 130" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true">
      {stars.map(([x, y], i) => <circle key={i} className="mp-twinkle" style={{ ["--i" as string]: i }} cx={x} cy={y} r={i % 3 ? 0.9 : 1.4} fill="#fff" />)}
      <circle cx="318" cy="26" r="11" fill="#fff4cf" opacity=".9" />
      <circle cx="323" cy="22" r="10" fill="#17393f" />
      <path d="M0 112 C60 96 110 104 170 98 S290 90 360 102 V130 H0Z" fill="url(#mpHill)" />
      {/* left neighbour */}
      <g>
        <path d="M40 88 L70 66 L100 88Z" fill="#284a4e" />
        <rect x="46" y="86" width="48" height="28" fill="#1c3a3f" />
        <Win x={52} y={93} lit />
        <Win x={78} y={93} />
      </g>
      {/* your house */}
      <g>
        <rect x="196" y="44" width="9" height="16" fill="#1c3a3f" />
        <circle className="mp-smoke" style={{ ["--i" as string]: 0 }} cx="200" cy="40" r="4" fill="#cfe3df" />
        <circle className="mp-smoke" style={{ ["--i" as string]: 1 }} cx="200" cy="40" r="4" fill="#cfe3df" />
        <circle className="mp-smoke" style={{ ["--i" as string]: 2 }} cx="200" cy="40" r="4" fill="#cfe3df" />
        <path d="M128 76 L172 42 L216 76Z" fill="url(#mpRoof)" />
        <rect x="136" y="74" width="72" height="42" fill="#234448" />
        <Win x={144} y={82} lit />
        <Win x={160} y={82} lit mine />
        <Win x={176} y={82} lit />
        <Win x={192} y={82} />
        <Win x={144} y={100} lit />
        <rect x="166" y="98" width="12" height="18" rx="2" fill="#ffd45e" opacity=".9" />
        <Win x={192} y={100} lit />
      </g>
      {/* right neighbour */}
      <g>
        <path d="M252 90 L276 72 L300 90Z" fill="#284a4e" />
        <rect x="257" y="88" width="38" height="26" fill="#1c3a3f" />
        <Win x={263} y={95} />
        <Win x={280} y={95} lit />
      </g>
      <path d="M0 118 C80 110 150 116 220 112 S320 108 360 114 V130 H0Z" fill="#0f2e29" />
    </svg>
  );
}

/** The house page's picture: your house, with one window per bed and yours glowing. */
export function HouseArt({ beds = 6, className }: { beds?: number; className?: string }) {
  const n = Math.max(2, Math.min(8, beds));
  const cols = Math.ceil(n / 2);
  const w = 12;
  const gap = 8;
  const width = cols * w + (cols - 1) * gap;
  const x0 = 180 - width / 2;
  const wins = Array.from({ length: n }, (_, i) => ({ x: x0 + (i % cols) * (w + gap), y: i < cols ? 96 : 122, lit: i !== n - 1, mine: i === 1 }));
  return (
    <svg viewBox="0 0 360 190" preserveAspectRatio="xMidYMax meet" className={className} aria-hidden="true">
      <circle cx="292" cy="44" r="18" fill="#ffe9a3" opacity=".85" />
      <circle className="mp-float" cx="292" cy="44" r="26" fill="#ffe9a3" opacity=".18" />
      <path d="M40 44 h30 M52 36 h22" stroke="#cfe3df" strokeWidth="5" strokeLinecap="round" opacity=".55" />
      <path d="M0 168 C80 150 140 158 200 154 S320 146 360 156 V190 H0Z" fill="#bfe3d3" />
      <rect x={x0 + width - 4} y="52" width="11" height="24" fill="#2c5357" />
      <circle className="mp-smoke" style={{ ["--i" as string]: 0 }} cx={x0 + width + 1} cy="46" r="5" fill="#ffffff" />
      <circle className="mp-smoke" style={{ ["--i" as string]: 1 }} cx={x0 + width + 1} cy="46" r="5" fill="#ffffff" />
      <path d={`M${x0 - 34} 88 L180 40 L${x0 + width + 34} 88Z`} fill="url(#mpRoof)" />
      <rect x={x0 - 22} y="84" width={width + 44} height="76" rx="3" fill="url(#mpWall)" />
      {wins.map((v, i) => <Win key={i} x={v.x} y={v.y} w={w} h={14} lit={v.lit} mine={v.mine} />)}
      <rect x="170" y="140" width="20" height="20" rx="2" fill="#2c5357" />
      <circle cx="185" cy="151" r="1.4" fill="#ffd45e" />
      <path d="M150 160 h60" stroke="#9fcfba" strokeWidth="3" />
      <circle cx="60" cy="150" r="16" fill="#4fae86" />
      <circle cx="76" cy="156" r="11" fill="#3f9b76" />
      <rect x="64" y="158" width="3" height="10" fill="#2c5357" />
      <circle cx="300" cy="152" r="13" fill="#4fae86" />
      <rect x="299" y="160" width="3" height="9" fill="#2c5357" />
    </svg>
  );
}

/** Spot art for a card: a key (moving in), a truck (moving out), a safe (deposit), a signed page. */
export function SpotArt({ kind, size = 88 }: { kind: "key" | "truck" | "safe" | "doc" | "chat" | "fix"; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden="true" className="mp-float flex-none">
      <circle cx="48" cy="50" r="40" fill="#e5f4ed" />
      <circle cx="48" cy="50" r="40" fill="none" stroke="#bfe3d3" strokeDasharray="3 6" className="mp-spin" style={{ transformOrigin: "48px 50px" }} />
      {kind === "key" ? (
        <g>
          <circle cx="38" cy="44" r="14" fill={GOLD} stroke="#c9971a" strokeWidth="2" />
          <circle cx="38" cy="44" r="5" fill="#e5f4ed" />
          <path d="M48 52 L70 74 M62 66 l5 -5 M67 71 l5 -5" stroke="#c9971a" strokeWidth="5" strokeLinecap="round" />
        </g>
      ) : kind === "truck" ? (
        <g>
          <rect x="14" y="36" width="40" height="28" rx="3" fill="#119a6c" />
          <path d="M54 44 h14 l10 10 v10 H54Z" fill="#0b7a55" />
          <rect x="58" y="47" width="9" height="7" rx="1" fill="#cdeee0" />
          <rect x="22" y="42" width="10" height="9" rx="1" fill={GOLD} />
          <rect x="35" y="42" width="10" height="9" rx="1" fill="#d6ece3" />
          <circle cx="28" cy="66" r="6" fill="#14252e" /><circle cx="28" cy="66" r="2.4" fill="#e5f4ed" />
          <circle cx="66" cy="66" r="6" fill="#14252e" /><circle cx="66" cy="66" r="2.4" fill="#e5f4ed" />
        </g>
      ) : kind === "safe" ? (
        <g>
          <rect x="22" y="26" width="52" height="46" rx="6" fill="#2c5357" />
          <rect x="27" y="31" width="42" height="36" rx="4" fill="#3c6a6e" />
          <circle cx="48" cy="49" r="10" fill={GOLD} stroke="#c9971a" strokeWidth="2" />
          <path d="M48 42v4M48 52v4M41 49h4M51 49h4" stroke="#8a5d00" strokeWidth="2" strokeLinecap="round" />
          <rect x="28" y="72" width="8" height="5" rx="1" fill="#2c5357" /><rect x="60" y="72" width="8" height="5" rx="1" fill="#2c5357" />
        </g>
      ) : kind === "doc" ? (
        <g>
          <rect x="26" y="20" width="40" height="52" rx="5" fill="#fff" stroke="#bfe3d3" strokeWidth="2" />
          <path d="M33 32h26M33 40h26M33 48h16" stroke="#9fb8b0" strokeWidth="3" strokeLinecap="round" />
          <path d="M33 61 c6 -6 9 4 14 -2 s6 2 9 0" stroke="#119a6c" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <path d="M62 52 L76 38 l5 5 L67 57 l-7 2z" fill="#ffd45e" stroke="#c9971a" strokeWidth="1.5" />
        </g>
      ) : kind === "chat" ? (
        <g>
          <path d="M18 30 a8 8 0 0 1 8 -8 h30 a8 8 0 0 1 8 8 v16 a8 8 0 0 1 -8 8 H34 l-10 8 v-8 h0 a8 8 0 0 1 -6 -8z" fill="#119a6c" />
          <circle cx="32" cy="38" r="2.6" fill="#fff" /><circle cx="41" cy="38" r="2.6" fill="#fff" /><circle cx="50" cy="38" r="2.6" fill="#fff" />
          <path d="M44 56 h28 a6 6 0 0 1 6 6 v10 a6 6 0 0 1 -6 6 h-2 v6 l-8 -6 H44 a6 6 0 0 1 -6 -6 v-10 a6 6 0 0 1 6 -6z" fill={GOLD} />
        </g>
      ) : (
        <g>
          <path d="M56 22 a14 14 0 0 0 -18 18 L20 58 a6 6 0 0 0 8.5 8.5 L46.5 48.5 a14 14 0 0 0 18 -18 l-8 8 -7 -1 -1 -7z" fill="#2c5357" />
          <circle cx="25" cy="62" r="2.4" fill="#e5f4ed" />
          <circle cx="66" cy="66" r="10" fill={GOLD} />
          <path d="M61 66 l3.5 3.5 L71 62" stroke="#8a5d00" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
    </svg>
  );
}

const WHEEL = ["#119a6c", "#4fd1a1", "#2c5357", "#8fd3b6", "#1d6f5c", "#b8e6d1", "#3c6a6e", "#d4efe2"];

/** The chore chart as a wheel: one slice per chore, yours in gold. */
export function ChoreWheel({ rows, size = 150 }: { rows: { t: string; mine: boolean }[]; size?: number }) {
  const n = Math.max(1, rows.length);
  const r = 46;
  const arc = (i: number) => {
    const a0 = (i / n) * 2 * Math.PI - Math.PI / 2;
    const a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (a: number) => `${50 + r * Math.cos(a)} ${50 + r * Math.sin(a)}`;
    return n === 1 ? `M50 4 A46 46 0 1 1 49.99 4Z` : `M50 50 L${p(a0)} A${r} ${r} 0 ${large} 1 ${p(a1)}Z`;
  };
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" className="flex-none">
      <g className="mp-wheel">
        {rows.map((x, i) => (
          <path key={i} d={arc(i)} fill={x.mine ? GOLD : WHEEL[i % WHEEL.length]} stroke="#fff" strokeWidth="1.5" style={x.mine ? { filter: "drop-shadow(0 0 4px rgba(255,212,94,.9))" } : undefined} />
        ))}
      </g>
      <circle cx="50" cy="50" r="17" fill="#fff" />
      <path d="M54 39 l-5 9 M45 49 h9 l2 9 H43z M47 53 v5 M51 53 v5" stroke="#0b5d43" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
