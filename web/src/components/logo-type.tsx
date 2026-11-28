// Ten ways to set "Fortwell" and "LIVING" around the chosen mark (B, the sunlit doorway). Shown on /logos.
// The mark never changes here; only where the words sit, their size, and how they relate to the door.
// Number 10 is the logo the site uses (WordmarkInline).
import { WordmarkInline } from "@/components/brand";
import { DoorwayMark } from "@/components/logos";

type Tone = "ink" | "paper";
type P = { size?: number; tone?: Tone };

const ink = (tone: Tone) => (tone === "ink" ? "text-ink" : "text-paper");
const accent = (tone: Tone) => (tone === "ink" ? "text-terra" : "text-[#f7b49b]");
const hair = (tone: Tone) => (tone === "ink" ? "bg-ink/25" : "bg-paper/40");

/** The door, in a box whose bottom edge is the door's floor line. In a baseline-aligned row, the words then
 *  stand on the same floor as the door. The light that spills out hangs just below, under the words. */
function Door({ size, tone, gap = 0 }: { size: number; tone: Tone; gap?: number }) {
  return (
    <span className="relative inline-block shrink-0" style={{ width: size * 1.15, height: (size * 50) / 56, marginLeft: gap }}>
      <DoorwayMark size={size} tone={tone} className="absolute left-0 top-0" />
    </span>
  );
}
// the door's arch ends at 35/64 of the mark's width; words start just past it
const pastDoor = (size: number) => size * (0.7 - 1.15);

function Name({ px, className = "", children = "Fortwell" }: { px: number; className?: string; children?: React.ReactNode }) {
  return (
    <span className={`font-serif leading-none tracking-[-0.035em] ${className}`} style={{ fontSize: px }}>
      {children}
    </span>
  );
}

/** LIVING in small mono caps. `trim` removes the space the tracking leaves after the last letter. */
function Living({ px, tone, track = 0.42, trim = false, style }: { px: number; tone: Tone; track?: number; trim?: boolean; style?: React.CSSProperties }) {
  return (
    <span
      className={`font-mono font-semibold uppercase leading-none ${accent(tone)}`}
      style={{ fontSize: Math.max(8, px), letterSpacing: `${track}em`, marginRight: trim ? `-${track}em` : undefined, ...style }}
    >
      Living
    </span>
  );
}

/** 01 · Light band (the previous logo): LIVING rides the light that spills out of the door. */
export function TypeNow({ size = 44, tone = "ink" }: P) {
  const reach = size * 0.4;
  return (
    <span className={`fw-lockup inline-flex items-end ${ink(tone)}`}>
      <DoorwayMark size={size} tone={tone} className="relative z-10 shrink-0" />
      <span className="flex flex-col items-start leading-none" style={{ marginLeft: size * (0.7 - 1.15) }}>
        <Name px={size * 0.78} className="-ml-[0.04em]" />
        <span
          className={`${tone === "ink" ? "fw-spill" : "fw-spill-dark"} relative block py-[0.3em] pr-[1.6em]`}
          style={{ fontSize: Math.max(8, size * 0.21), marginTop: size * 0.07, marginLeft: -reach, paddingLeft: reach }}
        >
          <Living px={Math.max(8, size * 0.21)} tone={tone} />
        </span>
      </span>
    </span>
  );
}

/** 02 · One line: the whole name on the door's floor, LIVING small after it. */
export function TypeOneLine({ size = 44, tone = "ink" }: P) {
  return (
    <span className={`inline-flex items-baseline ${ink(tone)}`}>
      <Door size={size} tone={tone} />
      <span className="inline-flex items-baseline" style={{ marginLeft: pastDoor(size), gap: size * 0.2 }}>
        <Name px={size * 0.78} />
        <Living px={size * 0.2} tone={tone} track={0.36} />
      </span>
    </span>
  );
}

/** 03 · Divider: one line, with a hairline between the name and LIVING. */
export function TypeDivider({ size = 44, tone = "ink" }: P) {
  return (
    <span className={`inline-flex items-baseline ${ink(tone)}`}>
      <Door size={size} tone={tone} />
      <span className="inline-flex items-center" style={{ marginLeft: pastDoor(size), gap: size * 0.26 }}>
        <Name px={size * 0.78} />
        <span className={`w-px self-stretch ${hair(tone)}`} style={{ marginBlock: size * 0.06 }} aria-hidden="true" />
        <Living px={size * 0.2} tone={tone} track={0.36} />
      </span>
    </span>
  );
}

/** 04 · Eyebrow: LIVING sits above the name, like a sign over a door. */
export function TypeEyebrow({ size = 44, tone = "ink" }: P) {
  return (
    <span className={`inline-flex items-baseline ${ink(tone)}`}>
      <Door size={size} tone={tone} />
      {/* the name stands on the floor; LIVING hangs above it without moving it */}
      <span className="relative inline-block leading-none" style={{ marginLeft: pastDoor(size) }}>
        <span className="absolute bottom-full left-0 block" style={{ marginBottom: size * 0.04, marginLeft: size * 0.03 }}>
          <Living px={size * 0.19} tone={tone} track={0.5} />
        </span>
        <Name px={size * 0.78} />
      </span>
    </span>
  );
}

/** 05 · The door is the F: the mark stands in for the first letter, so it reads "[door]ortwell". */
export function TypeDoorF({ size = 44, tone = "ink" }: P) {
  return (
    <span className={`inline-flex flex-col items-start ${ink(tone)}`}>
      <span className="inline-flex items-baseline">
        <Door size={size} tone={tone} />
        <Name px={size * 1.02}>
          <span style={{ marginLeft: size * (0.64 - 1.15) }}>ortwell</span>
        </Name>
      </span>
      <Living px={size * 0.2} tone={tone} track={0.5} style={{ marginTop: size * 0.2, marginLeft: size * 0.66 }} />
    </span>
  );
}

/** 06 · Between: the door stands between the two words, and its light spills toward "Living". */
export function TypeBetween({ size = 44, tone = "ink" }: P) {
  return (
    <span className={`inline-flex items-baseline ${ink(tone)}`}>
      <Name px={size * 0.78} />
      <Door size={size} tone={tone} gap={size * 0.14} />
      <span style={{ marginLeft: pastDoor(size) }}>
        <Name px={size * 0.78} className={`italic ${accent(tone)}`}>
          Living
        </Name>
      </span>
    </span>
  );
}

/** 07 · Italic pair: both words in the serif, "Living" in italic terracotta. Softer, more like a guest house. */
export function TypeItalic({ size = 44, tone = "ink" }: P) {
  return (
    <span className={`inline-flex items-baseline ${ink(tone)}`}>
      <Door size={size} tone={tone} />
      <span className="inline-flex items-baseline" style={{ marginLeft: pastDoor(size), gap: size * 0.16 }}>
        <Name px={size * 0.78} />
        <Name px={size * 0.78} className={`italic ${accent(tone)}`}>
          Living
        </Name>
      </span>
    </span>
  );
}

/** 08 · Flush right: the name stands on the floor, LIVING tucked under its end, below the light. */
export function TypeFlushRight({ size = 44, tone = "ink" }: P) {
  return (
    <span className={`inline-flex items-baseline ${ink(tone)}`}>
      <Door size={size} tone={tone} />
      <span className="inline-flex flex-col items-end" style={{ marginLeft: pastDoor(size) }}>
        <Name px={size * 0.78} />
        <Living px={size * 0.19} tone={tone} track={0.42} trim style={{ marginTop: size * 0.2 }} />
      </span>
    </span>
  );
}

/** 09 · Stacked: the door on top, the name centered under it, LIVING between two short rules. For signs and the footer. */
export function TypeStacked({ size = 44, tone = "ink" }: P) {
  const s = size * 1.15;
  return (
    <span className={`inline-flex flex-col items-center ${ink(tone)}`}>
      {/* the doorway itself is left of the mark's center (the light spills right), so nudge it back */}
      <span style={{ marginLeft: s * 0.34 }}>
        <DoorwayMark size={s} tone={tone} />
      </span>
      <Name px={size * 0.78} className="mt-[0.1em]" />
      <span className="mt-[0.5em] inline-flex items-center" style={{ gap: size * 0.16, fontSize: size * 0.19 }}>
        <span className={`h-px ${hair(tone)}`} style={{ width: size * 0.42 }} aria-hidden="true" />
        <Living px={size * 0.19} tone={tone} track={0.42} trim />
        <span className={`h-px ${hair(tone)}`} style={{ width: size * 0.42 }} aria-hidden="true" />
      </span>
    </span>
  );
}

/** 10 · Bold caps (on the site now): FORTWELL in bold spaced serif capitals, LIVING spread to the same width. */
export function TypeCaps({ size = 44, tone = "ink" }: P) {
  return <WordmarkInline size={size} tone={tone} />;
}

export const PLACEMENTS = [
  { key: "now", name: "Light band (before)", idea: "The previous logo: LIVING rides the band of light that spills out of the door.", Lockup: TypeNow },
  { key: "oneline", name: "One line", idea: "The whole name stands on the door's floor in one line. Shortest height; best in a slim header.", Lockup: TypeOneLine },
  { key: "divider", name: "Divider", idea: "One line with a hairline between the name and LIVING. Tidy and grown-up, like a hotel sign.", Lockup: TypeDivider },
  { key: "eyebrow", name: "Eyebrow", idea: "LIVING sits above the name, like the small sign over a front door. The name gets the floor.", Lockup: TypeEyebrow },
  { key: "doorf", name: "The door is the F", idea: "The doorway stands in for the first letter, so it reads Fortwell with the door as its F.", Lockup: TypeDoorF },
  { key: "between", name: "Between", idea: "Fortwell, the open door, then Living: you walk through the door into living. The light spills toward it.", Lockup: TypeBetween },
  { key: "italic", name: "Italic pair", idea: "Both words in the serif, Living in italic terracotta. Softer and friendlier, like a guest house.", Lockup: TypeItalic },
  { key: "flush", name: "Flush right", idea: "The name stands on the floor; LIVING is tucked under its end, below the light. Clean left edge.", Lockup: TypeFlushRight },
  { key: "stacked", name: "Stacked", idea: "The door on top, the name centered beneath, LIVING between two short rules. For signs, the footer and print.", Lockup: TypeStacked },
  { key: "caps", name: "Bold caps (on the site now)", idea: "FORTWELL in bold spaced serif capitals with LIVING spread to exactly the same width. Formal and established.", Lockup: TypeCaps },
] as const;
