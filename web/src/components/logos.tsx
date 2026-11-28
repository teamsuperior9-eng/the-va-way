// Three candidate Fortwell logo marks, drawn as plain SVG. The chosen one becomes the site's logo.
// Each mark has a `tone` so it can sit on paper (ink) or on forest/terracotta (paper).

type Tone = "ink" | "paper";
const C = {
  ink: { main: "#17251d", accent: "#c2553b", light: "#f2b33d", shadow: "#17251d", ground: "#f5efe4" },
  // on dark grounds the frame turns cream, but the door leaf stays terracotta and the F stays a dark shadow,
  // so the open door still reads against its own light
  paper: { main: "#f5efe4", accent: "#d9623f", light: "#f2b33d", shadow: "#17251d", ground: "#1d4634" },
};

/** A. Key-F monogram: a key standing on its arch-shaped bow. The shaft is the F's stem, the bits are its arms. */
export function KeyFMark({ size = 64, tone = "ink" }: { size?: number; tone?: Tone }) {
  const c = C[tone];
  return (
    <svg width={size} height={size * 1.2} viewBox="0 0 50 60" role="img" aria-label="Fortwell key monogram">
      {/* F arms = the key's bit, stepped like real teeth */}
      <path d="M26 6h16a2 2 0 0 1 2 2v5h-4v3h-14z" fill={c.accent} />
      <path d="M26 20h11v3h-3v4h-8z" fill={c.accent} />
      {/* stem = the shaft, rounded tip */}
      <path d="M19 32V8.5a3.5 3.5 0 0 1 7 0V32z" fill={c.main} />
      {/* collar */}
      <rect x="15.5" y="31" width="14" height="4.5" rx="2.2" fill={c.main} />
      {/* bow = an arched doorway with the sun inside */}
      <path d="M9 57V47a13.5 13.5 0 0 1 27 0v10z M16 57v-9a6.5 6.5 0 0 1 13 0v9z" fill={c.main} fillRule="evenodd" />
      <circle cx="22.5" cy="50.5" r="2.6" fill={c.light} />
    </svg>
  );
}

/** What stands in the door's light. "steps" is the logo as it is now (chosen over the F); the others are options, drawn in the same
 *  ~10 x 30 space so they hold up at header and phone size. */
export type DoorInner = "f" | "bed" | "key" | "steps" | "lamp" | "sun" | "house" | "none";

function Inner({ inner, c }: { inner: DoorInner; c: (typeof C)["ink"] }) {
  switch (inner) {
    case "f":
      return <path d="M19.5 50V22h9v3.6h-5.4v6h4.2v3.6h-4.2V50z" fill={c.shadow} />;
    case "bed": // a twin bed seen from the foot: headboard, pillow, turned-down blanket, two legs
      return (
        <g>
          <path d="M21.2 47V36.4a1.6 1.6 0 0 1 1.6-1.6h4.8a1.6 1.6 0 0 1 1.6 1.6V47z" fill={c.shadow} />
          <rect x="22.4" y="36.6" width="5.6" height="2.6" rx="1.2" fill={c.light} />
          <rect x="21" y="40.6" width="8.4" height="6.6" rx="1" fill={c.shadow} />
          <rect x="21" y="41.9" width="8.4" height=".9" fill={c.light} />
          <rect x="21.4" y="47" width="1.3" height="3" fill={c.shadow} />
          <rect x="27.7" y="47" width="1.3" height="3" fill={c.shadow} />
        </g>
      );
    case "key": // an upright key, bow at the top, teeth at the foot
      return (
        <g fill={c.shadow}>
          <path d="M25 22.6a4.4 4.4 0 1 1 0 8.8 4.4 4.4 0 0 1 0-8.8zm0 2.6a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z" fillRule="evenodd" />
          <rect x="24" y="30.6" width="2" height="19.4" />
          <rect x="26" y="41.5" width="2.8" height="2.2" />
          <rect x="26" y="45.2" width="2" height="2.2" />
        </g>
      );
    case "steps": // three stairs climbing up into the room
      return <path d="M20.5 50v-6h3v-6h3v-6h3v18z" fill={c.shadow} />;
    case "lamp": // a lit lamp on the floor: terracotta shade, dark stand
      return (
        <g>
          <path d="M21.4 37.5 23 30h4l1.6 7.5z" fill={c.accent} />
          <rect x="24.4" y="37.5" width="1.2" height="8" fill={c.shadow} />
          <rect x="22" y="45.4" width="6" height="1.8" rx=".8" fill={c.shadow} />
        </g>
      );
    case "sun": // the sun coming up on the floor line
      return (
        <g fill={c.accent} stroke={c.accent} strokeWidth="1.3" strokeLinecap="round">
          <path d="M20.2 50a4.8 4.8 0 0 1 9.6 0z" stroke="none" />
          <path d="M25 43.2v-2.4M28.2 44.4l1.1-1.9M21.8 44.4l-1.1-1.9" fill="none" />
        </g>
      );
    case "house": // a small house, its own door lit
      return <path d="M20.5 50V37.5L25 32.5l4.5 5V50zm3.3 0h2.4v-5h-2.4z" fill={c.shadow} fillRule="evenodd" />;
    case "none":
      return null;
  }
}

/** B. Sunlit doorway (the chosen logo): an arched door left ajar, with three steps climbing up into its light. */
export function DoorwayMark({
  size = 64,
  tone = "ink",
  className = "",
  inner = "steps",
}: {
  size?: number;
  tone?: Tone;
  className?: string;
  inner?: DoorInner;
}) {
  const c = C[tone];
  return (
    <svg width={size * 1.15} height={size} viewBox="0 0 64 56" role="img" aria-label="Fortwell Living" className={className}>
      {/* sunlight filling the doorway and spilling across the floor */}
      <path d="M10 50V20a10 10 0 0 1 20 0v30z" fill={c.light} />
      <path d="M19 50h11l29 5.5H34z" fill={c.light} opacity=".85" />
      {/* what stands in the light: the F, drawn by its shadows, or one of the options */}
      <Inner inner={inner} c={c} />
      {/* the door leaf, swung open toward you */}
      <path className="fw-leaf" d="M10 50V20.5c0-4 2.4-6.8 6-7.3l4 2.2V54z" fill={c.accent} />
      <circle cx="17" cy="35" r="1.3" fill={c.light} />
      {/* the arched frame */}
      <path d="M5 50V20a15 15 0 0 1 30 0v30h-5V20a10 10 0 0 0-20 0v30z" fill={c.main} />
      <path d="M2 50h8M30 50h4" stroke={c.main} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** C. Keyhole sun: an arch with a keyhole cut through it; the keyhole's round top is a rising sun. */
export function KeyholeMark({ size = 64, tone = "ink" }: { size?: number; tone?: Tone }) {
  const c = C[tone];
  return (
    <svg width={size} height={size * 1.2} viewBox="0 0 50 60" role="img" aria-label="Fortwell keyhole mark">
      <path
        d="M4 57V25a21 21 0 0 1 42 0v32z M25 17.5a7.5 7.5 0 0 0-3.6 14.1L18.5 48h13l-2.9-16.4A7.5 7.5 0 0 0 25 17.5z"
        fill={c.main}
        fillRule="evenodd"
      />
      {/* the sun rising in the keyhole */}
      <circle cx="25" cy="25" r="4.6" fill={c.light} />
      <path d="M18.5 48h13l-1-5.5h-11z" fill={c.accent} />
    </svg>
  );
}

export const LOGO_OPTIONS = [
  {
    key: "keyf",
    name: "A · Key-F monogram",
    Mark: KeyFMark,
    idea: "A key standing on its arched bow. The shaft is the stem of an F, the teeth are its arms, and the sun sits in the doorway. Reads as F, key and home at once.",
  },
  {
    key: "door",
    name: "B · Sunlit doorway",
    Mark: DoorwayMark,
    idea: "An arched door left ajar. Sunlight pours out across the floor, and the light itself is drawn as an F. Warm and story-like; best at medium and large sizes.",
  },
  {
    key: "keyhole",
    name: "C · Keyhole sun",
    Mark: KeyholeMark,
    idea: "The arch with a keyhole cut through it; the keyhole's round top is a rising sun. The simplest of the three, strongest as a tiny app icon or favicon.",
  },
];
