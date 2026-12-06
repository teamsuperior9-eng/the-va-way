"use client";

// The drawings of Leads › What to look for: the city in rings (Chapter 2.2) with its real ZIP codes on them,
// the house the search describes, and the helper's path from a listing to your Send. Inline SVG, no images.

import { useId } from "react";

export type Ring = "A" | "B" | "C";

const CX = 200, CY = 200;
const at = (r: number, deg: number) => [CX + r * Math.cos((deg * Math.PI) / 180), CY + r * Math.sin((deg * Math.PI) / 180)] as const;
// Hand-placed so nothing sits on the letters (bottom) or the "You search here" flag (top).
const B_HOUSES = [0, 40, 140, 180, 215, 325];
const C_HOUSES = [0, 30, 60, 120, 150, 180, 210, 240, 270, 300, 330];
const C_SIGNS = new Set([30, 150, 240, 300]);

function Cottage({ x, y, wall, roof, s = 1 }: { x: number; y: number; wall: string; roof: string; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x={-8} y={-4} width={16} height={11} rx={1.5} fill={wall} />
      <path d="M-10 -3 L0 -12 L10 -3 Z" fill={roof} />
      <rect x={-2} y={1} width={4} height={6} fill={roof} opacity={0.7} />
    </g>
  );
}

/** A real ZIP on the drawing: its class, how far out and which way from downtown. */
export type RingDot = { zip: string; cls: Ring; miles: number; bearing: number; on: boolean; pinned?: boolean };

// The drawing's rings, in its own units: the core ends at 72, the B ring at 134, the C ring at 192.
const R_CORE = 72, R_RING = 134, R_EDGE = 184;
/** Where a ZIP sits on the drawing: the core, the B ring and the rest stretched to fit their own ring. */
export function dotRadius(miles: number, bands: { core: number; ring: number }, far: number): number {
  if (miles <= bands.core) return Math.max(10, (miles / bands.core) * R_CORE);
  if (miles <= bands.ring) return R_CORE + ((miles - bands.core) / (bands.ring - bands.core)) * (R_RING - R_CORE);
  return R_RING + Math.min(1, (miles - bands.ring) / Math.max(1, far - bands.ring)) * (R_EDGE - R_RING);
}

/**
 * The city as rings around downtown: A in the core, B the ring right outside it, C beyond.
 * With `dots`, each real ZIP sits at its true bearing and a scaled distance, colored by its class.
 */
export function RingCity({ sel, onPick, hit, dots, bands, far = 20, onDot, hot, onHot, scanning, label }: {
  sel: Ring;
  onPick: (r: Ring) => void;
  hit?: Ring | null;
  dots?: RingDot[];
  bands?: { core: number; ring: number };
  far?: number;
  onDot?: (zip: string) => void;
  hot?: string | null;
  onHot?: (zip: string | null) => void;
  scanning?: boolean;
  label?: string;
}) {
  const id = useId().replace(/:/g, "");
  const ring = (r: Ring) => `lk-ring ${sel === r ? "on" : ""} ${hit === r ? "hit" : ""}`;
  const mapped = !!(dots?.length && bands);
  const hotDot = mapped ? dots!.find((d) => d.zip === hot) : undefined;
  const place = (d: RingDot) => {
    const r = dotRadius(d.miles, bands!, far), b = (d.bearing * Math.PI) / 180;
    return [CX + r * Math.sin(b), CY - r * Math.cos(b)] as const;
  };
  return (
    <svg viewBox="0 0 400 400" className={`lk-city ${mapped ? "mapped" : ""} ${scanning ? "scanning" : ""}`} role="img" aria-label={label ?? `Your city as three rings around downtown. Class ${sel} is picked.`}>
      <defs>
        <radialGradient id={`c${id}`}><stop offset=".55" stopColor="#f8f1e3" /><stop offset="1" stopColor="#efe2c8" /></radialGradient>
        <radialGradient id={`b${id}`}><stop offset=".5" stopColor="#e9f8f1" /><stop offset="1" stopColor="#bfe8d5" /></radialGradient>
        <radialGradient id={`a${id}`}><stop offset="0" stopColor="#eef1f7" /><stop offset="1" stopColor="#ccd5e4" /></radialGradient>
        <linearGradient id={`s${id}`} x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#4fd1a1" stopOpacity="0" /><stop offset="1" stopColor="#4fd1a1" stopOpacity=".55" /></linearGradient>
      </defs>
      <g className={ring("C")} onClick={() => onPick("C")}>
        <circle cx={CX} cy={CY} r={192} fill={`url(#c${id})`} />
        <g className="lk-scenery">
          {C_HOUSES.map((d) => {
            const [x, y] = at(163, d);
            return (
              <g key={d}>
                <Cottage x={x} y={y} wall="#f3e6cf" roof="#a5774a" />
                {C_SIGNS.has(d) ? <g transform={`translate(${x + 12} ${y - 2})`}><path d="M0 0v10" stroke="#7b5a3a" strokeWidth={1.4} /><rect x={-1} y={-7} width={14} height={8} rx={1.5} fill="#e5484d" /><path d="M2 -3h9" stroke="#fff" strokeWidth={1.2} /></g> : null}
              </g>
            );
          })}
        </g>
      </g>
      <g className={ring("B")} onClick={() => onPick("B")}>
        <circle cx={CX} cy={CY} r={134} fill={`url(#b${id})`} />
        <circle cx={CX} cy={CY} r={134} fill="none" stroke="#119a6c" strokeWidth={2} strokeDasharray="6 6" className="lk-ring-edge" />
        <g className="lk-scenery">{B_HOUSES.map((d) => { const [x, y] = at(104, d); return <Cottage key={d} x={x} y={y} wall="#ffffff" roof="#119a6c" s={1.25} />; })}</g>
      </g>
      <g className={ring("A")} onClick={() => onPick("A")}>
        <circle cx={CX} cy={CY} r={72} fill={`url(#a${id})`} />
        <rect x={176} y={160} width={15} height={48} rx={2} fill="#5d6f8f" />
        <rect x={193} y={146} width={17} height={62} rx={2} fill="#3e5070" />
        <rect x={212} y={168} width={12} height={40} rx={2} fill="#7486a6" />
        {[0, 1, 2, 3, 4].map((k) => <rect key={k} x={197} y={152 + k * 11} width={9} height={3} rx={1} fill="#ffd45e" opacity={0.8} />)}
        <path d="M232 208V150M206 152h46M246 152v14" stroke="#e6a700" strokeWidth={2.4} strokeLinecap="round" fill="none" />
        <path d="M232 156l-24-4M232 156l18-4" stroke="#e6a700" strokeWidth={1.2} />
      </g>
      {scanning ? (
        <g className="lk-sweep" aria-hidden="true">
          <path d={`M${CX} ${CY} L${CX + 192} ${CY} A192 192 0 0 0 ${(CX + 192 * Math.cos(-Math.PI / 4)).toFixed(1)} ${(CY + 192 * Math.sin(-Math.PI / 4)).toFixed(1)} Z`} fill={`url(#s${id})`} />
        </g>
      ) : null}
      {(["A", "B", "C"] as Ring[]).map((r) => {
        const [x, y] = at(r === "A" ? 50 : r === "B" ? 104 : 163, 90);
        return (
          <g key={r} className={`lk-badge ${sel === r ? "on" : ""}`} onClick={() => onPick(r)}>
            <circle cx={x} cy={y} r={14} />
            <text x={x} y={y + 5} textAnchor="middle">{r}</text>
          </g>
        );
      })}
      {mapped ? (
        <g className="lk-dots" aria-hidden="true">
          <g className="lk-dt" transform={`translate(${CX} ${CY})`}><circle r={7} /><circle r={13} className="lk-dt-halo" /></g>
          {dots!.map((d, i) => {
            const [x, y] = place(d);
            return (
              <g key={d.zip} className={`lk-dot c${d.cls} ${d.on ? "on" : ""} ${d.pinned ? "pinned" : ""} ${hot === d.zip ? "hot" : ""} ${d.cls !== sel ? "dim" : ""}`}
                transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} style={{ animationDelay: `${Math.min(i, 40) * 18}ms` }}
                onClick={() => onDot?.(d.zip)} onMouseEnter={() => onHot?.(d.zip)} onMouseLeave={() => onHot?.(null)}>
                <circle r={13} className="lk-dot-hit" />
                <circle r={d.on || d.pinned ? 8 : 5.5} className="lk-dot-c" />
                {d.pinned ? <path d="M-3.5 0.5l2.3 2.3L3.6-2.4" className="lk-dot-k" /> : d.on ? <circle r={2.6} className="lk-dot-k" /> : null}
              </g>
            );
          })}
          {hotDot ? (() => {
            const [x, y] = place(hotDot);
            const w = 54, left = x > CX + 120 ? -w - 10 : 10;
            return (
              <g className="lk-dot-tag" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
                <rect x={left} y={-24} width={w} height={20} rx={10} />
                <text x={left + w / 2} y={-10} textAnchor="middle">{hotDot.zip}</text>
              </g>
            );
          })() : null}
        </g>
      ) : (
        <g className="lk-flag" transform={`translate(${CX} ${CY - 104})`}>
          <rect x={-60} y={-13} width={120} height={26} rx={13} />
          <text y={5} textAnchor="middle">You search here</text>
        </g>
      )}
    </svg>
  );
}

/** The house the search describes: its bedrooms, its size, its rent, who lists it, and the kind of home. */
export function HouseScene({ beds, sqft, rent, housesOnly, ownersOnly }: { beds: number; sqft: number; rent: string; housesOnly: boolean; ownersOnly: boolean }) {
  const id = useId().replace(/:/g, "");
  const wins = beds || 2;
  const W = Math.min(300, Math.max(150 + (Math.min(sqft, 3000) / 3000) * 130, wins * 34 + 40));
  const x0 = 220 - W / 2, x1 = 220 + W / 2;
  const ww = Math.min(26, (W - 30) / wins - 8);
  const gap = (W - wins * ww) / (wins + 1);
  const apex = Math.max(62, 118 - W / 6);
  const roofAt = (x: number) => 146 - (146 - apex) * ((x1 + 14 - x) / (x1 + 14 - 220));
  const chimX = x1 - 44;
  return (
    <svg viewBox="0 0 440 300" className="lk-scene" role="img" aria-label={`A house: ${beds ? `${beds} or more bedrooms` : "any bedrooms"}, ${sqft ? `${sqft.toLocaleString("en-US")} square feet or more` : "any size"}, ${rent}, ${ownersOnly ? "listed by its owner" : "listed by anyone"}.`}>
      <defs>
        <linearGradient id={`sk${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#bfe6f5" /><stop offset="1" stopColor="#eef8f3" /></linearGradient>
      </defs>
      <rect width={440} height={300} rx={26} fill={`url(#sk${id})`} />
      <circle cx={372} cy={56} r={24} fill="#ffd45e" opacity={0.9} />
      <path d="M40 70q16-14 34 0q12-8 22 2H40Z" fill="#fff" opacity={0.85} />
      {!housesOnly ? (
        <g className="lk-pop" key="apt">
          <rect x={62} y={86} width={84} height={160} rx={4} fill="#c9d3e2" />
          {[0, 1, 2, 3, 4, 5].map((r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={72 + c * 24} y={98 + r * 23} width={14} height={13} rx={2} fill="#eef2f8" />))}
        </g>
      ) : null}
      <rect x={0} y={244} width={440} height={56} fill="#9fd6a8" />
      <rect x={0} y={244} width={440} height={6} fill="#86c592" />
      <g className="lk-pop" key={`${wins}-${Math.round(W)}`}>
        <rect x={x0} y={142} width={W} height={104} rx={4} fill="#fffaf0" stroke="#e7dcc6" />
        <rect x={chimX - 8} y={roofAt(chimX) - 16} width={16} height={30} fill="#7a3f2e" />
        <path d={`M${x0 - 14} 146 L220 ${apex} L${x1 + 14} 146 Z`} fill="#2f5d55" />
        {Array.from({ length: wins }, (_, i) => {
          const x = x0 + gap + i * (ww + gap);
          return beds
            ? <g key={i}><rect x={x} y={160} width={ww} height={24} rx={3} fill="#ffd45e" stroke="#c99a1a" /><path d={`M${x + ww / 2} 160v24M${x} 172h${ww}`} stroke="#c99a1a" strokeWidth={1.2} /></g>
            : <g key={i}><rect x={x} y={160} width={ww} height={24} rx={3} fill="none" stroke="#9aa7aa" strokeDasharray="3 3" /><text x={x + ww / 2} y={177} textAnchor="middle" className="lk-q">?</text></g>;
        })}
        <rect x={207} y={198} width={26} height={48} rx={3} fill="#2f5d55" />
        <circle cx={227} cy={223} r={2} fill="#ffd45e" />
      </g>
      <g className="lk-dim">
        <path d={`M${x0} 268h${W}M${x0} 262v12M${x1} 262v12`} stroke="#0b5d43" strokeWidth={1.6} />
        <rect x={190} y={258} width={60} height={20} rx={10} fill="#0b5d43" />
        <text x={220} y={272} textAnchor="middle">{sqft ? `${sqft.toLocaleString("en-US")}+ ft²` : "any size"}</text>
      </g>
      <g className="lk-yard" transform="translate(30 196)">
        <path d="M14 0v50" stroke="#6b4a2a" strokeWidth={3} />
        <rect x={-6} y={-30} width={58} height={34} rx={5} fill={ownersOnly ? "#fff" : "#e5484d"} stroke={ownersOnly ? "#119a6c" : "#b4232a"} strokeWidth={2} />
        <text x={23} y={-16} textAnchor="middle" className={ownersOnly ? "own" : "any"}>{ownersOnly ? "BY" : "FOR"}</text>
        <text x={23} y={-4} textAnchor="middle" className={ownersOnly ? "own" : "any"}>{ownersOnly ? "OWNER" : "RENT"}</text>
      </g>
      <g className="lk-tag" transform="translate(396 132)">
        <path d="M0 0v114" stroke="#6b4a2a" strokeWidth={3} />
        <path d="M0 6h-22" stroke="#6b4a2a" strokeWidth={3} />
        <path d="M-22 6v8M-40 6v8" stroke="#888" strokeWidth={1} />
        <g transform="translate(-31 14) rotate(-4)">
          <rect x={-36} y={0} width={72} height={40} rx={8} fill="#ffd45e" stroke="#c99a1a" strokeWidth={1.5} />
          <text y={19} textAnchor="middle" className="lk-price">{rent === "Any rent" ? "any" : rent}</text>
          <text y={32} textAnchor="middle" className="lk-price-s">{rent === "Any rent" ? "rent" : "a month"}</text>
        </g>
      </g>
    </svg>
  );
}

type IconName = "ring" | "pin" | "house" | "plug" | "rocket" | "bed" | "ruler" | "dollar" | "key" | "building" | "check" | "chrome" | "inbox" | "send" | "search";
const PATHS: Record<IconName, string> = {
  ring: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9M12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2",
  pin: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5",
  house: "M3 11l9-7 9 7M5 9.5V20h14V9.5M10 20v-6h4v6",
  plug: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  rocket: "M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2M9 15l-3-3c1-4 4.5-8 12-9c-1 7.5-5 11-9 12zM14.5 9.5a1 1 0 1 0 .01 0",
  bed: "M3 18V7M3 13h18v5M21 13a3 3 0 0 0-3-3h-7v3M7 11.5a1.5 1.5 0 1 0 .01 0",
  ruler: "M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2",
  dollar: "M12 3v18M16.5 7.5C16 6 14.3 5 12 5c-2.8 0-4.5 1.3-4.5 3.2c0 4.3 9 2.3 9 6.6C16.5 16.8 14.6 19 12 19c-2.5 0-4.2-1.1-4.7-2.8",
  key: "M14.5 3a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11M10.5 12.5L3 20M6 17l2 2M8.5 14.5l2 2",
  building: "M5 21V4h9v17M14 9h5v12M8 8h3M8 12h3M8 16h3M3 21h18",
  check: "M5 12.5l4.5 4.5L19 7",
  chrome: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7M12 8.5h8.3M9 13.7L4.8 6.4M15 13.7l-4.2 7.2",
  inbox: "M3 13l3-8h12l3 8v6H3zM3 13h5l1.5 2.5h5L16 13h5",
  send: "M21 3L10 14M21 3l-7 18-4-7-7-4z",
  search: "M10.5 3a7.5 7.5 0 1 0 0 15a7.5 7.5 0 1 0 0-15M16 16l5 5",
};
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The helper's path: a listing on the site, the helper in Chrome, Fresh finds in CoBunk, and you pressing Send. */
export function HelperFlow({ on }: { on: boolean }) {
  const nodes: { icon: IconName; b: string; s: string }[] = [
    { icon: "search", b: "Zillow · Facebook", s: "Your search, open in Chrome" },
    { icon: "chrome", b: "The CoBunk helper", s: on ? "In this Chrome" : "Add it once" },
    { icon: "inbox", b: "Fresh finds", s: "Saved in one click" },
    { icon: "send", b: "You press Send", s: "Script filled in for you" },
  ];
  return (
    <ol className={`lk-flow ${on ? "on" : ""}`}>
      {nodes.map((n, i) => (
        <li key={n.b} style={{ animationDelay: `${i * 120}ms` }}>
          <span className="lk-flow-i"><Icon name={n.icon} size={24} /></span>
          <b>{n.b}</b>
          <span>{n.s}</span>
        </li>
      ))}
    </ol>
  );
}
