// Internal page: new CoBunk logo marks and hero skies (replacing the stars and moon), drawn so the user can pick.
// CoBunk keeps its own colours (night teal, green, gold) and type (Manrope), so it never looks like Fortwell.

import type { CSSProperties, ReactNode } from "react";

const GREEN = "#1FB47F";
const GREEN_D = "#0B7A55";
const GOLD = "#FFD45E";
const NIGHT = "#0B2229";

type MarkProps = { size?: number; dark?: boolean };

/** 1 · Bunk stack: a bunk bed seen from the side. Top bunk lit gold (a filled bed), bottom bunk green (open). */
function BunkMark({ size = 44, dark = true }: MarkProps) {
  const frame = dark ? "#fff" : NIGHT;
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="11" fill={dark ? "rgba(255,255,255,.08)" : "#EAF5EF"} />
      <path d="M10 8v25M30 8v25" stroke={frame} strokeWidth="2.8" strokeLinecap="round" />
      <rect x="11.5" y="12" width="17" height="5.5" rx="1.6" fill={GOLD} />
      <rect x="11.5" y="24" width="17" height="5.5" rx="1.6" fill={GREEN} />
      <path d="M10 18.5h20M10 30.5h20" stroke={frame} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** 2 · Window grid: a house whose whole front is four windows. Three lit (filled beds), one green (open bed). */
function GridMark({ size = 44, dark = true }: MarkProps) {
  const frame = dark ? "#fff" : NIGHT;
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M5 18 20 6l15 12" fill="none" stroke={frame} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="10" y="18" width="9" height="8" rx="1.6" fill={GOLD} />
      <rect x="21" y="18" width="9" height="8" rx="1.6" fill={GOLD} />
      <rect x="10" y="28" width="9" height="8" rx="1.6" fill={GOLD} />
      <rect x="21" y="28" width="9" height="8" rx="1.6" fill={GREEN} />
    </svg>
  );
}

/** 3 · C-b monogram: a green C wrapped round a lowercase b whose bowl is a lit window. */
function MonoMark({ size = 44, dark = true }: MarkProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="bo-mono" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={GREEN} />
          <stop offset="1" stopColor={GREEN_D} />
        </linearGradient>
      </defs>
      <path d="M31 9.5A15 15 0 1 0 31 30.5" fill="none" stroke="url(#bo-mono)" strokeWidth="5" strokeLinecap="round" />
      <rect x="17" y="17.5" width="11" height="11.5" rx="4.5" fill={GOLD} stroke={dark ? "#fff" : NIGHT} strokeWidth="3" />
      <path d="M17 9v20" stroke={dark ? "#fff" : NIGHT} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** 4 · Two roofs: two houses side by side, overlapping (living together), each with one lit window. */
function RoofsMark({ size = 44, dark = true }: MarkProps) {
  // the tile is green on any ground, so the lines stay white
  const back = "rgba(255,255,255,.55)";
  const front = "#fff";
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="11" fill={`url(#bo-roofs-${dark ? "d" : "l"})`} />
      <defs>
        <linearGradient id={`bo-roofs-${dark ? "d" : "l"}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={GREEN} />
          <stop offset="1" stopColor={GREEN_D} />
        </linearGradient>
      </defs>
      <path d="M6 20 14.5 12.5 23 20" fill="none" stroke={back} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.5 19v11" stroke={back} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M15 21 24.5 13 34 21" fill="none" stroke={front} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 20v11h13V20" fill="none" stroke={front} strokeWidth="2.8" strokeLinejoin="round" />
      <rect x="11" y="21.5" width="5" height="5" rx="1.1" fill={GOLD} />
      <rect x="22" y="22.5" width="5" height="5" rx="1.1" fill={GOLD} />
    </svg>
  );
}

/** The logo as it is now (rounded green tile, white roof, two gold windows). */
function CurrentMark({ size = 44 }: MarkProps) {
  return (
    <span style={{ width: size, height: size, borderRadius: size * 0.3, background: "linear-gradient(160deg,#1FB47F,#0B7A55)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
      <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 11 12 4l9 7" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M6 10v10h12V10" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" />
        <rect x="9" y="12" width="2.6" height="3" rx=".5" fill="#FFD45E" />
        <rect x="12.4" y="12" width="2.6" height="3" rx=".5" fill="#FFD45E" />
      </svg>
    </span>
  );
}

const MARKS = [
  { n: 1, name: "Bunk stack", Mark: BunkMark, idea: "A bunk bed from the side: the top bunk glows gold (filled), the bottom one is green (open). Says “beds” instantly." },
  { n: 2, name: "Window grid", Mark: GridMark, idea: "A roof over four windows: three lit, one green. The whole product in one icon: every bed is a window." },
  { n: 3, name: "C-b monogram", Mark: MonoMark, idea: "A green C wrapped round a b whose bowl is a lit window. The most ‘software brand’ of the four." },
  { n: 4, name: "Two roofs", Mark: RoofsMark, idea: "Two houses overlapping, each with a lit window: more than one house, people living together." },
];

function Lockup({ Mark, dark, size = 44 }: { Mark: (p: MarkProps) => ReactNode; dark: boolean; size?: number }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: size * 0.26 }}>
      <Mark size={size} dark={dark} />
      <span className="lp-h" style={{ fontSize: size * 0.58, letterSpacing: "-0.04em", color: dark ? "#fff" : NIGHT }}>
        CoBunk
      </span>
    </span>
  );
}

// a small seeded random so the town and grid draw the same every time
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** A far-off row of houses along the horizon; their windows flicker on and off where the stars used to be. */
function Town({ height = 120 }: { height?: number }) {
  const r = rng(7);
  const houses: ReactNode[] = [];
  let x = -10;
  let i = 0;
  while (x < 1200) {
    const w = 34 + r() * 30;
    const h = 22 + r() * 46;
    const base = 120;
    const top = base - h;
    houses.push(
      <g key={i}>
        <path d={`M${x} ${top + 10}L${x + w / 2} ${top}L${x + w} ${top + 10}V${base}H${x}Z`} fill="#0E2B33" />
        {Array.from({ length: Math.floor(h / 16) }).map((_, row) =>
          [0.28, 0.6].map((fx, col) => {
            const lit = r() > 0.45;
            const d = (r() * 4).toFixed(1);
            return (
              <rect
                key={`${row}-${col}`}
                x={x + w * fx}
                y={top + 14 + row * 14}
                width="6"
                height="6"
                rx="1"
                fill={lit ? GOLD : "#1C4650"}
                style={lit ? { animation: `lp-cbTwinkle ${3 + r() * 4}s ease-in-out ${d}s infinite` } : undefined}
              />
            );
          }),
        )}
      </g>,
    );
    x += w + 4 + r() * 10;
    i++;
  }
  return (
    <svg viewBox="0 0 1200 120" preserveAspectRatio="xMidYMax slice" style={{ position: "absolute", left: 0, right: 0, bottom: 0, width: "100%", height }} aria-hidden="true">
      {houses}
    </svg>
  );
}

const HEAD: CSSProperties = { fontSize: "clamp(30px, 4vw, 52px)" };

function Hero({ bg, children, dark = true }: { bg: string; children?: ReactNode; dark?: boolean }) {
  return (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 24, background: bg, color: dark ? "#fff" : NIGHT, aspectRatio: "16 / 7", minHeight: 300, border: dark ? undefined : "1px solid #E4E8E6" }}>
      {children}
      <div style={{ position: "relative", padding: "28px 36px" }}>
        <Lockup Mark={GridMark} dark={dark} size={34} />
        <h2 className="lp-h" style={{ ...HEAD, marginTop: 40, color: dark ? "#fff" : NIGHT }}>
          Find the house.
          <br />
          <span className={dark ? "lp-gl" : undefined} style={dark ? undefined : { color: GREEN_D }}>
            Light every window.
          </span>
        </h2>
      </div>
    </div>
  );
}

const SKIES = [
  {
    k: "A",
    name: "Dusk, no stars",
    idea: "Today's sky with the stars and moon taken out: just the dusk colours and a soft green glow. The smallest change.",
    hero: (
      <Hero bg="radial-gradient(700px 380px at 80% 22%, rgba(79,209,161,.2), transparent 60%), linear-gradient(180deg, #0B2229 0%, #10303A 30%, #1B4146 56%, #3E6A63 76%, #C99A6C 92%, #E8B37A 100%)" />
    ),
  },
  {
    k: "B",
    name: "Town at night",
    idea: "No stars: the lights are a far-off row of houses along the bottom, and their windows flicker on and off. Every light in the hero is a bed.",
    hero: (
      <Hero bg="radial-gradient(800px 300px at 70% 100%, rgba(255,212,94,.18), transparent 70%), linear-gradient(180deg, #08191F 0%, #0B2229 45%, #133A42 100%)">
        <Town />
      </Hero>
    ),
  },
  {
    k: "C",
    name: "Blueprint",
    idea: "A planning-table look: faint teal grid lines and a green glow, like the house is being laid out in the CRM. Feels like software, not a storybook.",
    hero: (
      <Hero bg={`radial-gradient(600px 340px at 78% 30%, rgba(31,180,127,.22), transparent 65%), linear-gradient(rgba(159,216,200,.07) 1px, transparent 1px) 0 0/32px 32px, linear-gradient(90deg, rgba(159,216,200,.07) 1px, transparent 1px) 0 0/32px 32px, linear-gradient(rgba(159,216,200,.13) 1px, transparent 1px) 0 0/160px 160px, linear-gradient(90deg, rgba(159,216,200,.13) 1px, transparent 1px) 0 0/160px 160px, ${NIGHT}`} />
    ),
  },
  {
    k: "D",
    name: "Daylight",
    idea: "A light hero: soft mint and cream, dark text, green and gold accents. The biggest change: CoBunk stops being a night-time brand.",
    hero: <Hero dark={false} bg="radial-gradient(700px 400px at 85% 10%, rgba(255,212,94,.35), transparent 60%), radial-gradient(600px 400px at 10% 100%, rgba(31,180,127,.18), transparent 60%), #F4F6F3" />,
  },
];

function Section({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <section style={{ marginTop: 64 }}>
      <h2 className="lp-h" style={{ fontSize: 34 }}>{title}</h2>
      <p className="lp-lead" style={{ margin: "8px 0 0", maxWidth: 720 }}>{sub}</p>
      {children}
    </section>
  );
}

export default function BrandOptions() {
  return (
    <div className="lp" style={{ background: "#F7F5EF", color: NIGHT, minHeight: "100vh", padding: "56px 0 96px" }}>
      <div className="lp-wrap">
        <p className="lp-eyebrow">Internal · not linked</p>
        <h1 className="lp-h" style={{ fontSize: 52, marginTop: 10 }}>New CoBunk logo and sky</h1>
        <p className="lp-lead" style={{ margin: "10px 0 0", maxWidth: 720 }}>
          Pick one logo (1–4) and one sky (A–D). Colours and type stay CoBunk&apos;s own: night teal, green, gold, Manrope.
        </p>

        <Section title="Logo" sub="Each shown on the dark header, on a light page, and small as the browser-tab icon.">
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 22, color: "#5E6E73", fontWeight: 700 }}>
            <span>Now:</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 11, background: NIGHT, padding: "12px 18px", borderRadius: 14 }}>
              <CurrentMark size={36} />
              <span className="lp-h" style={{ fontSize: 21, color: "#fff" }}>CoBunk</span>
            </span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: 20, marginTop: 24 }}>
            {MARKS.map(({ n, name, Mark, idea }) => (
              <article key={n} style={{ background: "#fff", borderRadius: 24, overflow: "hidden", border: "1px solid #E4E8E6" }}>
                <div style={{ background: NIGHT, padding: "34px 24px", display: "flex", justifyContent: "center" }}>
                  <Lockup Mark={Mark} dark size={46} />
                </div>
                <div style={{ padding: "26px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid #EEF1EF" }}>
                  <Lockup Mark={Mark} dark={false} size={34} />
                  <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <Mark size={16} dark={false} />
                    <Mark size={24} dark={false} />
                  </span>
                </div>
                <div style={{ padding: "18px 24px 24px" }}>
                  <p className="lp-h" style={{ fontSize: 20 }}>{n} · {name}</p>
                  <p style={{ margin: "8px 0 0", fontSize: 15, lineHeight: 1.6, color: "#5E6E73" }}>{idea}</p>
                </div>
              </article>
            ))}
          </div>
        </Section>

        <Section title="Hero sky" sub="What replaces the stars and moon behind the headline. Shown with logo 2; any logo works with any sky.">
          <div style={{ display: "grid", gap: 36, marginTop: 24 }}>
            {SKIES.map((s) => (
              <div key={s.k}>
                {s.hero}
                <p className="lp-h" style={{ fontSize: 20, marginTop: 14 }}>{s.k} · {s.name}</p>
                <p style={{ margin: "6px 0 0", fontSize: 15, lineHeight: 1.6, color: "#5E6E73", maxWidth: 760 }}>{s.idea}</p>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
