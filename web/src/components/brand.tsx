import { DoorwayMark, type DoorInner } from "@/components/logos";

// Fortwell's drawn marks: the logo lockups (sunlit doorway + name), the small arch motif,
// and the brass key on its leather tag.
// Pure SVG, no animation tool of its own except the CSS `.sway` classes on the fallback key.

export function ArchMark({
  size = 28,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={className}
    >
      <path d="M5 29V15a11 11 0 0 1 22 0v14z" fill="currentColor" />
      <path d="M11 29V17.5a5 5 0 0 1 10 0V29z" fill="var(--color-paper)" />
      <circle cx="16" cy="22.5" r="1.4" fill="currentColor" />
    </svg>
  );
}

type Tone = "ink" | "paper";
type LockupProps = { className?: string; tone?: Tone; size?: number };

/**
 * The Fortwell lockup used across the site ("editorial"): the sunlit doorway, "Fortwell" in Instrument Serif,
 * and LIVING set small in spaced mono, hung from the cap height like a sign on a door.
 */
export function Wordmark({
  className = "",
  tone = "ink",
  size = 30,
}: LockupProps) {
  const ink = tone === "ink" ? "text-ink" : "text-paper";
  return (
    <span
      className={`fw-lockup inline-flex items-center gap-2.5 ${ink} ${className}`}
    >
      <DoorwayMark size={size} tone={tone} />
      <span className="flex items-start leading-none">
        <span
          className="font-serif tracking-[-0.035em]"
          style={{ fontSize: size * 1.12 }}
        >
          Fortwell
        </span>
        <span
          className={`ml-1.5 mt-[0.2em] font-mono font-medium uppercase tracking-[0.32em] ${tone === "ink" ? "text-terra" : "text-sun"}`}
          style={{ fontSize: Math.max(8.5, size * 0.3) }}
        >
          Living
        </span>
      </span>
    </span>
  );
}

/** Alternative lockup: condensed grotesk caps with an italic "living". */
export function WordmarkGrotesk({
  className = "",
  tone = "ink",
  size = 30,
}: LockupProps) {
  const ink = tone === "ink" ? "text-ink" : "text-paper";
  return (
    <span className={`inline-flex items-center gap-2.5 ${ink} ${className}`}>
      <DoorwayMark size={size} tone={tone} />
      <span className="leading-none">
        <span
          className="font-display font-extrabold uppercase tracking-[0.01em]"
          style={{ fontSize: size * 0.95, fontVariationSettings: '"wdth" 75' }}
        >
          Fortwell
        </span>
        <span
          className={`accent ml-1.5 ${tone === "ink" ? "text-terra" : "text-sun"}`}
          style={{ fontSize: size * 0.95 }}
        >
          living
        </span>
      </span>
    </span>
  );
}

/**
 * The mockup's wordmark: an outlined doorway with a rust inner arch, a gold doorknob and a sunlit step, FORTWELL in bold spaced sans caps and
 * Living in small rust caps beneath it. Used in the header and footer, where the mockup sets the logo this way.
 */
export function WordmarkMockup({ className = "", tone = "ink", size = 38 }: LockupProps) {
  const ink = tone === "ink" ? "text-forest" : "text-paper";
  const living = tone === "ink" ? "text-terra" : "text-[#f7b49b]";
  // a touch deeper on cream so the step and knob still show; the site's sun on dark grounds
  const gold = tone === "ink" ? "#e0a12a" : "#f2b33d";
  return (
    <span
      className={`inline-flex items-center gap-[0.36em] ${ink} ${className}`}
      role="img"
      aria-label="Fortwell Living"
    >
      <svg
        width={(size * 30) / 38}
        height={size}
        viewBox="0 0 30 38"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d="M2 35.6V17C2 9.3 7.8 2 15 2s13 7.3 13 15v18.6" stroke="currentColor" strokeWidth="3.6" />
        <path d="M9.5 35.6V21c0-4 2.4-7 5.5-7s5.5 3 5.5 7v14.6" stroke="#C05B3B" strokeWidth="3.6" />
        {/* the doorknob and the sunlit step the door stands on */}
        <circle cx="16.4" cy="28" r="1.5" fill={gold} />
        <rect x=".2" y="35.6" width="29.6" height="2.4" fill={gold} />
      </svg>
      <span className="flex flex-col leading-none" aria-hidden="true">
        <span
          className="font-display font-extrabold uppercase leading-none"
          style={{ fontSize: size * 0.56, letterSpacing: "0.07em" }}
        >
          Fortwell
        </span>
        <span
          className={`mt-[0.4em] font-display font-semibold uppercase leading-none ${living}`}
          style={{ fontSize: Math.max(7.5, size * 0.21), letterSpacing: "0.44em" }}
        >
          Living
        </span>
      </span>
    </span>
  );
}

/**
 * The logo: the doorway on the left, FORTWELL in bold spaced serif capitals standing on the door's floor, and LIVING
 * spread to exactly the same width beneath it. On hover the door swings wider (CSS only, .fw-leaf).
 */
export function WordmarkInline({
  className = "",
  tone = "ink",
  size = 40,
  inner,
}: LockupProps & { inner?: DoorInner }) {
  const ink = tone === "ink" ? "text-ink" : "text-paper";
  return (
    <span
      className={`fw-lockup group inline-flex items-baseline ${ink} ${className}`}
      role="img"
      aria-label="Fortwell Living"
    >
      {/* the door sits in a box whose bottom edge is its floor line, so FORTWELL's baseline lands on that floor */}
      <span
        className="relative inline-block shrink-0"
        style={{ width: size * 1.15, height: (size * 50) / 56 }}
        aria-hidden="true"
      >
        <DoorwayMark size={size} tone={tone} inner={inner} className="absolute left-0 top-0" />
      </span>
      {/* the words start just past the door's arch (35/64 of the mark's width); the light spills under them */}
      <span
        className="inline-flex flex-col"
        style={{ marginLeft: size * (0.78 - 1.15) }}
        aria-hidden="true"
      >
        <span
          className="font-bold uppercase leading-none"
          style={{
            fontFamily: "var(--font-playfair), Georgia, serif",
            fontSize: size * 0.56,
            letterSpacing: "0.14em",
            marginRight: "-0.14em",
          }}
        >
          Fortwell
        </span>
        <span
          className={`flex justify-between font-mono font-semibold uppercase leading-none ${tone === "ink" ? "text-terra" : "text-[#f7b49b]"}`}
          style={{ fontSize: Math.max(8, size * 0.17), marginTop: size * 0.22 }}
        >
          {"LIVING".split("").map((ch, i) => (
            <span key={i}>{ch}</span>
          ))}
        </span>
      </span>
    </span>
  );
}

/** Alternative lockup: stacked, for signs, the footer and social avatars. */
export function WordmarkStacked({
  className = "",
  tone = "ink",
  size = 30,
}: LockupProps) {
  const ink = tone === "ink" ? "text-ink" : "text-paper";
  return (
    <span
      className={`inline-flex flex-col items-center text-center ${ink} ${className}`}
    >
      <DoorwayMark size={size * 1.6} tone={tone} />
      <span
        className="mt-2 font-serif leading-none tracking-[-0.035em]"
        style={{ fontSize: size * 1.3 }}
      >
        Fortwell
      </span>
      <span
        className="mt-2 flex w-full items-center gap-2"
        style={{ fontSize: Math.max(8.5, size * 0.3) }}
      >
        <span
          className="h-px flex-1 bg-current opacity-40"
          aria-hidden="true"
        />
        <span
          className={`font-mono font-medium uppercase tracking-[0.4em] ${tone === "ink" ? "text-terra" : "text-[#e9876c]"}`}
        >
          Living
        </span>
        <span
          className="h-px flex-1 bg-current opacity-40"
          aria-hidden="true"
        />
      </span>
    </span>
  );
}

/** The key drawn flat: the lightweight stand-in for the 3D key on phones and for reduced motion. */
export function KeySvg({
  className = "",
  id = "ks",
}: {
  className?: string;
  id?: string;
}) {
  return (
    <svg
      viewBox="0 0 420 460"
      className={className}
      role="img"
      aria-label="A brass room key with a terracotta leather tag"
    >
      <defs>
        <linearGradient id={`${id}-brass`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6dc9f" />
          <stop offset=".45" stopColor="#d4a65a" />
          <stop offset="1" stopColor="#8f6527" />
        </linearGradient>
        <linearGradient id={`${id}-leather`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#cf6448" />
          <stop offset="1" stopColor="#8f3523" />
        </linearGradient>
      </defs>
      {/* the key, lying across the window, bow up and to the left */}
      <g transform="translate(170 215) rotate(-62) scale(.92)">
        <path
          d="M-70 0V-48a70 70 0 0 1 140 0V0z M-37 -26V-62a37 37 0 0 1 74 0V-26z"
          fill={`url(#${id}-brass)`}
          fillRule="evenodd"
          transform="translate(0 -10)"
        />
        <rect x="-19" y="-6" width="38" height="16" rx="4" fill="#b8873f" />
        <rect x="-15" y="12" width="30" height="9" rx="3" fill="#b8873f" />
        <rect
          x="-9.5"
          y="20"
          width="19"
          height="236"
          rx="9.5"
          fill={`url(#${id}-brass)`}
        />
        <path
          d="M4 168h42v16h16v16H38v14h20v26H4z"
          fill={`url(#${id}-brass)`}
        />
        <ellipse
          cx="0"
          cy="-88"
          rx="7"
          ry="30"
          fill="none"
          stroke="#c9ccd2"
          strokeWidth="6"
        />
      </g>
      {/* the tag hangs from the ring and sways */}
      <g className="sway" transform="translate(0 0)">
        <g transform="translate(96 166)">
          <circle
            cx="0"
            cy="8"
            r="15"
            fill="none"
            stroke="#c9ccd2"
            strokeWidth="5"
          />
          <path
            d="M-22 22h44q24 0 24 40v94a46 46 0 0 1-92 0V62q0-40 24-40z"
            fill={`url(#${id}-leather)`}
          />
          <path
            d="M-38 64q0-30 18-32h40q18 2 18 32v92a38 38 0 0 1-76 0z"
            fill="none"
            stroke="#f1c9a8"
            strokeOpacity=".55"
            strokeWidth="1.6"
            strokeDasharray="5 5"
          />
          <circle
            cx="0"
            cy="40"
            r="8"
            fill="#5b2014"
            stroke="#b8873f"
            strokeWidth="4"
          />
          <path
            d="M-14 152V132a14 14 0 0 1 28 0v20z M-7 152V136a7 7 0 0 1 14 0v16z"
            fill="#e8c375"
            fillRule="evenodd"
          />
          <text
            x="0"
            y="112"
            textAnchor="middle"
            fontFamily="var(--font-geist-mono)"
            fontSize="15"
            fill="#f6dfc6"
            letterSpacing="2"
          >
            No.2
          </text>
        </g>
      </g>
    </svg>
  );
}
