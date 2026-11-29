"use client";

// Drawings for the partner portal, in CoBunk's "lit windows" look and the member app's night sky:
// the road from your agency to a house, houses whose green windows are open beds, and small spot
// drawings. Decorative: every one is aria-hidden. Gradients come from ArtDefs (member/art.tsx).

import { useId } from "react";

const GOLD = "url(#mpGold)";

function Win({ x, y, w = 9, h = 10, kind }: { x: number; y: number; w?: number; h?: number; kind: "lit" | "open" | "dark" }) {
  return (
    <g>
      {kind === "open" ? <rect className="mp-glow" x={x - 3} y={y - 3} width={w + 6} height={h + 6} rx="4" fill="#4fd1a1" filter="url(#mpBlur)" /> : null}
      <rect x={x} y={y} width={w} height={h} rx="1.5" fill={kind === "lit" ? GOLD : kind === "open" ? "#7be3bd" : "#22363b"} />
      <path d={`M${x + w / 2} ${y}v${h}M${x} ${y + h / 2}h${w}`} stroke={kind === "dark" ? "rgba(255,255,255,.06)" : "rgba(11,60,45,.3)"} strokeWidth=".8" />
    </g>
  );
}

/**
 * The home screen's sky: your agency on the left, a house on the right, and the road between them
 * with a milestone for each step. `reached` lights the milestones a client has passed.
 */
export function JourneyArt({ className, reached = 3 }: { className?: string; reached?: number }) {
  const stars = [[18, 12], [52, 28], [96, 8], [138, 22], [176, 10], [214, 30], [246, 14], [292, 26], [330, 10], [120, 40]];
  // Milestones along the road, left to right.
  const dots = [[86, 104], [124, 96], [160, 102], [198, 92], [236, 98], [270, 90]];
  return (
    <svg viewBox="0 0 360 132" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true">
      {stars.map(([x, y], i) => <circle key={i} className="mp-twinkle" style={{ ["--i" as string]: i }} cx={x} cy={y} r={i % 3 ? 0.9 : 1.4} fill="#fff" />)}
      <circle cx="318" cy="24" r="11" fill="#fff4cf" opacity=".9" />
      <circle cx="323" cy="20" r="10" fill="#17393f" />
      <path d="M0 114 C70 98 130 106 190 100 S300 92 360 104 V132 H0Z" fill="url(#mpHill)" />

      {/* the agency: an office block with a lit lobby */}
      <g>
        <rect x="14" y="62" width="50" height="54" rx="2" fill="#1c3a3f" />
        <rect x="14" y="58" width="50" height="6" rx="1.5" fill="#284a4e" />
        {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={21 + c * 14} y={68 + r * 12} width="8" height="7" rx="1" fill={(r + c) % 3 === 1 ? "#22363b" : GOLD} opacity={(r + c) % 3 === 1 ? 1 : 0.9} />))}
        <rect x="32" y="102" width="14" height="14" rx="1.5" fill="#ffd45e" opacity=".85" />
        <path d="M39 58 V46" stroke="#cfe3df" strokeWidth="1.2" />
        <path className="pp-flag" d="M39 46 h10 l-3 3 3 3 h-10z" fill="#4fd1a1" />
      </g>

      {/* the road, flowing towards the house */}
      <path d="M60 112 C96 100 110 92 150 100 S220 96 250 92 S290 86 300 96" fill="none" stroke="#0e2a27" strokeWidth="9" strokeLinecap="round" />
      <path className="pp-road" d="M60 112 C96 100 110 92 150 100 S220 96 250 92 S290 86 300 96" fill="none" stroke="#ffd45e" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="5 7" opacity=".8" />
      {dots.map(([x, y], i) => (
        <g key={i}>
          {i < reached ? <circle className="mp-glow" cx={x} cy={y} r="6" fill="#4fd1a1" opacity=".5" filter="url(#mpBlur)" /> : null}
          <circle className="mp-pop" style={{ ["--i" as string]: i + 2 }} cx={x} cy={y} r="3.6" fill={i < reached ? "#4fd1a1" : "#22363b"} stroke={i < reached ? "#d8fff0" : "#3b5a5e"} strokeWidth="1.2" />
        </g>
      ))}

      {/* the house, with its door open */}
      <g>
        <rect x="312" y="52" width="8" height="14" fill="#1c3a3f" />
        <circle className="mp-smoke" style={{ ["--i" as string]: 0 }} cx="316" cy="48" r="3.6" fill="#cfe3df" />
        <circle className="mp-smoke" style={{ ["--i" as string]: 1 }} cx="316" cy="48" r="3.6" fill="#cfe3df" />
        <path d="M282 80 L314 56 L346 80Z" fill="url(#mpRoof)" />
        <rect x="288" y="78" width="52" height="38" fill="#234448" />
        <Win x={294} y={85} kind="lit" />
        <Win x={309} y={85} kind="open" />
        <Win x={324} y={85} kind="lit" />
        <rect x="308" y="100" width="12" height="16" rx="2" fill="#ffd45e" opacity=".95" />
        <Win x={327} y={101} w={8} h={8} kind="open" />
      </g>
      <path d="M0 120 C80 112 150 118 220 114 S320 110 360 116 V132 H0Z" fill="#0f2e29" />
    </svg>
  );
}

/**
 * A house front for an open-beds card: green windows are the open beds, gold ones are lived in.
 * `soon` draws the open windows half lit, for beds opening on a date.
 */
export function OpenBedsHouse({ open, size = 112, soon = false }: { open: number; size?: number; soon?: boolean }) {
  const id = useId().replace(/:/g, "");
  const total = Math.max(4, Math.min(9, open + 3));
  const cols = total <= 4 ? 2 : 3;
  const rows = Math.ceil(total / cols);
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <defs>
        <linearGradient id={`w${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1d4248" /><stop offset="1" stopColor="#14333a" /></linearGradient>
      </defs>
      <ellipse cx="60" cy="112" rx="48" ry="4" fill="rgba(20,37,46,.14)" />
      <rect x="80" y="24" width="10" height="20" rx="1.5" fill="#1d3d42" />
      <circle className="mp-smoke" style={{ ["--i" as string]: 0 }} cx="85" cy="20" r="4" fill="#b8c6c2" />
      <circle className="mp-smoke" style={{ ["--i" as string]: 1 }} cx="85" cy="20" r="4" fill="#b8c6c2" />
      <rect x="18" y="52" width="84" height="56" rx="3" fill={`url(#w${id})`} />
      <path d="M10 56 60 16l50 40" fill="none" stroke="url(#mpRoof)" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="53" y="90" width="14" height="18" rx="2" fill="#0b2229" />
      <circle cx="64" cy="99" r="1.1" fill="#ffd45e" />
      {Array.from({ length: total }, (_, i) => {
        const c = i % cols, r = Math.floor(i / cols);
        const cw = 64 / cols, rh = 32 / rows;
        const w = Math.min(cw - 6, 16), h = Math.min(rh - 4, 11);
        const x = 28 + c * cw + (cw - w) / 2, y = 57 + r * rh + (rh - h) / 2;
        const isOpen = i < open;
        return (
          <g key={i}>
            {isOpen ? <rect className="mp-glow" x={x - 2} y={y - 2} width={w + 4} height={h + 4} rx="3" fill="#4fd1a1" opacity={soon ? 0.35 : 0.7} filter="url(#mpBlur)" style={{ ["--i" as string]: i }} /> : null}
            <rect x={x} y={y} width={w} height={h} rx="1.6" fill={isOpen ? (soon ? "#a9ecd2" : "#7be3bd") : GOLD} />
            <path d={`M${x + w / 2} ${y}v${h}M${x} ${y + h / 2}h${w}`} stroke="rgba(11,34,41,.3)" strokeWidth=".8" />
          </g>
        );
      })}
      {/* the sign on the door */}
      <g className="pp-sign">
        <path d="M52 86 L60 80 L68 86" fill="none" stroke="#cfe3df" strokeWidth=".9" />
        <rect x="47" y="84" width="26" height="9" rx="2" fill={soon ? "#ffd45e" : "#4fd1a1"} />
        <text x="60" y="90.6" textAnchor="middle" fontSize="5.6" fontWeight="800" fill="#0b2229">{soon ? "SOON" : "OPEN"}</text>
      </g>
    </svg>
  );
}

/** A play button over a little film strip, for the house tour videos. */
export function TourArt({ size = 56 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <rect x="6" y="12" width="52" height="40" rx="9" fill="#14353b" />
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={11 + i * 10} y="15" width="5" height="4" rx="1" fill="#2c5357" />)}
      {[0, 1, 2, 3, 4].map((i) => <rect key={`b${i}`} x={11 + i * 10} y="45" width="5" height="4" rx="1" fill="#2c5357" />)}
      <circle className="mp-glow" cx="32" cy="32" r="12" fill="#4fd1a1" opacity=".5" filter="url(#mpBlur)" />
      <circle cx="32" cy="32" r="10" fill="#4fd1a1" />
      <path d="M29 27 L38 32 L29 37Z" fill="#0b2229" />
    </svg>
  );
}

/** A card with a check, for payments. */
export function PayArt({ size = 88, paid = false }: { size?: number; paid?: boolean }) {
  return (
    <svg viewBox="0 0 96 96" width={size} height={size} aria-hidden="true">
      <ellipse cx="48" cy="86" rx="30" ry="4" fill="rgba(20,37,46,.12)" />
      <g className="mp-float">
        <rect x="14" y="24" width="64" height="42" rx="8" fill="#14353b" transform="rotate(-8 46 45)" />
        <rect x="20" y="30" width="64" height="42" rx="8" fill="url(#mpGold)" />
        <rect x="20" y="40" width="64" height="7" fill="#c9971a" opacity=".55" />
        <rect x="27" y="56" width="20" height="5" rx="2.5" fill="#fff" opacity=".7" />
        <circle cx="70" cy="64" r="12" fill={paid ? "#119a6c" : "#ffffff"} stroke={paid ? "#d8fff0" : "#e3dccb"} strokeWidth="2" />
        <path className={paid ? "mp-check" : undefined} d={paid ? "M64 64 l4 4 8-8" : "M70 58 v7 M70 69 v.5"} fill="none" stroke={paid ? "#fff" : "#c9971a"} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

/** A calendar page with a countdown ring, for memberships that are ending. */
export function CountdownArt({ days, of, size = 64 }: { days: number; of: number; size?: number }) {
  const r = 26, c = 2 * Math.PI * r;
  const v = of > 0 ? Math.max(0, Math.min(1, days / of)) : 0;
  const tone = days <= 7 ? "#e5484d" : days <= 14 ? "#c9971a" : "#119a6c";
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <circle cx="32" cy="32" r={r} fill="#fff" stroke="#edf1ef" strokeWidth="5" />
      <circle className="mp-ring-arc" cx="32" cy="32" r={r} fill="none" stroke={tone} strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} transform="rotate(-90 32 32)" />
      <text x="32" y="33" textAnchor="middle" fontSize="16" fontWeight="800" fill="#14252e">{Math.max(0, days)}</text>
      <text x="32" y="44" textAnchor="middle" fontSize="7" fontWeight="700" fill="#6b7c80">{days === 1 ? "DAY" : "DAYS"}</text>
    </svg>
  );
}
