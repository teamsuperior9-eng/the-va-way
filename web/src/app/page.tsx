import { WordmarkInline } from "@/components/brand";
import Image from "next/image";
import Faq from "@/components/Faq";
import DoorHero from "@/components/DoorHero";
import HeroVideo from "@/components/HeroVideo";
import { Reveal } from "@/components/motion";
import ReferralTracker from "@/components/ReferralTracker";
import ContactForm from "@/components/ContactForm";
import CtaStrip from "@/components/CtaStrip";
import { BUSINESS_JSON_LD } from "@/content/seo";
import RoomTags, { LowestWeek, RoomsClaim } from "@/components/RoomTags";
import SiteHeader from "@/components/SiteHeader";
import StepsRail from "@/components/StepsRail";
import {
  BRAND,
  FAQ,
  FUNDING,
  GOOD_FIT,
  HERO_CLIP,
  HERO_PROOF,
  HOUSE_LAYOUTS,
  HOUSE_RULES,
  INCLUDED,
  NOT_A_FIT,
  NOT_A_FIT_NOTE,
  PARTNER_TYPES,
  PATHS,
  PROGRAMS,
  REQUIREMENTS,
  WHO_WE_SERVE,
  type TourPhoto,
} from "@/content/site";

// Fortwell Living's home page: full-width bands, edge to edge. Each animated piece uses exactly one animation tool:
// DoorHero, StepsRail: GSAP + ScrollTrigger · RoomTags, ReferralTracker, Faq, Reveal: Motion
// 3D door: React Three Fiber's frame loop · header, logo hover: CSS · hero: a plain looping <video>.

const TILE = "rounded-[28px] p-7 sm:p-8";

// Full-screen hero. The video is the whole background; the words sit bottom-left on a soft fall-off of
// forest ink, so the right side of the picture stays bright. Lines rise in on load (CSS only, .rise).
const delay = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

/** The one tick the page uses: the hero's promises and the Who-we-serve checklist. */
function Tick({ className = "" }: { className?: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function Hero() {
  // The mockup's opening screen: the words sit on the left, the glass bar is both the price receipt and
  // the way in, then the two ways a visitor arrives (a referral or their own room) and the promises that
  // answer "how fast, what does it include, what will I owe".
  const facts: [string, React.ReactNode][] = [
    ["From", <LowestWeek key="from" suffix="/wk" />],
    ["Included", "Power, water, Wi-Fi"],
    ["Terms", "Week to week"],
  ];
  return (
    <section className="relative isolate flex min-h-[min(94svh,54rem)] items-end overflow-hidden bg-ink text-paper">
      <HeroVideo clip={HERO_CLIP} />
      {/* a soft pool of shade behind the words, darker at the edges and the foot */}
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_65%_at_35%_45%,rgba(17,28,22,.42)_0%,rgba(17,28,22,.2)_55%,rgba(17,28,22,.72)_100%)]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-[linear-gradient(0deg,rgba(17,28,22,.88),rgba(17,28,22,.35)_45%,transparent)]"
        aria-hidden="true"
      />

      <div className="wrap relative w-full pb-16 pt-32 sm:pb-20">
        <div className="max-w-[68rem]">
          <p
            className="rise eyebrow w-fit !bg-paper/10 text-paper ring-1 ring-paper/15 backdrop-blur-md"
            style={delay(0)}
          >
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sun/70 motion-reduce:hidden" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-sun" />
            </span>
            Furnished rooms · {BRAND.area}
          </p>

          <h1
            className="rise mt-7 text-[clamp(3rem,7.9vw,6.2rem)] font-bold leading-[0.88] tracking-[-0.055em] [text-shadow:0_6px_40px_rgba(17,28,22,.35)]"
            style={delay(90)}
          >
            A place to{" "}
            <span className="relative inline-block">
              <span className="font-serif text-[1.06em] font-normal italic tracking-[-0.01em] text-sun">land.</span>
              {/* a hand-drawn sun stroke under "land.", drawn in once */}
              <svg
                className="hero-swash absolute -bottom-[0.06em] left-[2%] w-[96%] text-sun"
                viewBox="0 0 300 24"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path d="M4 17C60 7 132 4 200 8c34 2 64 6 96 11" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
              </svg>
            </span>
          </h1>

          <p className="rise mt-6 max-w-[44ch] text-lg leading-relaxed text-paper/90 sm:text-xl" style={delay(200)}>
            A furnished room of your own in a shared, managed house. Bring your clothes; the rest is
            already there.
          </p>

          {/* the receipt bar: what it costs, what's in it, and the one way in */}
          <div
            className="rise mt-9 w-full max-w-[52rem] rounded-[26px] bg-paper/10 p-2 ring-1 ring-paper/20 backdrop-blur-xl sm:rounded-full"
            style={delay(300)}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <dl className="flex flex-1 flex-col divide-y divide-paper/15 py-1 sm:grid sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:py-0">
                {facts.map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-baseline justify-between gap-4 px-3 py-2 sm:block sm:px-5 sm:py-0"
                  >
                    <dt className="font-mono text-[10px] uppercase tracking-[0.2em] text-paper/55 sm:text-[11px]">{k}</dt>
                    <dd className="text-sm font-semibold leading-tight sm:mt-1 sm:whitespace-nowrap sm:text-base">{v}</dd>
                  </div>
                ))}
              </dl>
              <a
                href="#rooms"
                className="group inline-flex items-center justify-center gap-2 rounded-full bg-sun px-7 py-4 font-semibold text-ink shadow-[0_12px_30px_-12px_rgba(242,179,61,.8)] transition hover:bg-paper"
              >
                See open rooms
                <span className="transition group-hover:translate-x-1" aria-hidden="true">
                  &rarr;
                </span>
              </a>
            </div>
          </div>

          {/* both doors in: a caseworker referring, or someone looking for their own room */}
          <div className="rise mt-5 flex flex-wrap gap-3" style={delay(380)}>
            <a
              href="/referral"
              className="group inline-flex items-center gap-2 rounded-full bg-terra px-6 py-3.5 font-semibold text-white shadow-[0_12px_28px_-16px_rgba(194,85,59,.85)] transition hover:bg-terra-2"
            >
              Refer a client
              <span className="transition group-hover:translate-x-1" aria-hidden="true">
                &rarr;
              </span>
            </a>
            <a
              href="#how"
              className="rounded-full px-6 py-3.5 font-semibold ring-1 ring-paper/55 transition hover:bg-paper/10"
            >
              How it works
            </a>
          </div>

          {/* three answers before anyone has to ask */}
          <ul
            className="rise mt-7 flex max-w-[58rem] flex-wrap gap-x-7 gap-y-3 border-t border-paper/20 pt-5 text-sm text-paper/85"
            style={delay(460)}
          >
            {HERO_PROOF.map((line, i) => (
              <li
                key={line}
                className={`flex items-center gap-2.5 ${i > 0 ? "sm:border-l sm:border-paper/20 sm:pl-7" : ""}`}
              >
                <Tick className="shrink-0 text-sun" />
                {line}
              </li>
            ))}
          </ul>
        </div>
      </div>

    </section>
  );
}

// The two ways onto the site, side by side under the hero: a caseworker with a client, or someone
// looking for their own room. The mockup's split strip, in Fortwell's own two colors.
function Paths() {
  return (
    <section aria-label="Two ways in" className="border-b border-line bg-card">
      <div className="wrap grid divide-y divide-line sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {PATHS.map((p, i) => (
          <a
            key={p.href}
            href={p.href}
            className={`group flex items-center justify-between gap-6 py-7 transition hover:bg-forest/[0.03] ${
              i === 0 ? "sm:pr-10" : "sm:pl-10"
            }`}
          >
            <span>
              <span className="block text-xl font-bold tracking-[-0.03em]">{p.t}</span>
              <span className="mt-1 block text-sm text-muted">{p.d}</span>
            </span>
            <span
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-lg text-white transition group-hover:translate-x-1 ${
                p.tone === "terra" ? "bg-terra" : "bg-forest"
              }`}
              aria-hidden="true"
            >
              &rarr;
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}

function SectionHead({
  kicker,
  title,
  accent,
  intro,
  dark = false,
}: {
  kicker: string;
  title: string;
  accent: string;
  intro?: React.ReactNode;
  dark?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-6">
      <div className="max-w-3xl">
        <p
          className={`eyebrow ${dark ? "!bg-paper/10 text-paper" : "text-forest"}`}
        >
          {kicker}
        </p>
        <h2 className="mt-4 text-[clamp(2.6rem,5.5vw,4.6rem)] font-bold leading-[0.95] tracking-[-0.05em]">
          {title}{" "}
          <span className={dark ? "text-sun" : "text-terra"}>{accent}</span>
        </h2>
      </div>
      {intro && (
        <p
          className={`max-w-sm text-lg ${dark ? "text-paper/75" : "text-muted"}`}
        >
          {intro}
        </p>
      )}
    </div>
  );
}

function Rooms() {
  return (
    <section id="rooms" className="wrap scroll-mt-28 pt-24 lg:pt-32">
      <SectionHead
        kicker="Open rooms"
        title="Keys ready"
        accent="now."
        intro={
          <RoomsClaim
            live="Every open room, straight from our booking system. Pick one to see its full move-in total: first week, one-time move-in fee and deposit."
            sample="Our booking system is out of reach, so these are sample rooms, marked Sample; the real open ones appear here as soon as it answers. Pick one to see a full move-in total: first week, one-time move-in fee and deposit."
          />
        }
      />
      <div className="mt-12">
        <RoomTags />
      </div>
      <HouseLayouts />
    </section>
  );
}

/** Each house's bedrooms: private or shared, beds per room, and what's open. Hidden until real houses are filled in. */
function HouseLayouts() {
  if (HOUSE_LAYOUTS.length === 0) return null;
  return (
    <div className="mt-16">
      <h3 className="text-3xl font-bold tracking-[-0.04em]">Inside each house</h3>
      <ul className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {HOUSE_LAYOUTS.map((h) => {
          const beds = h.rooms.reduce((n, r) => n + r.beds, 0);
          const open = h.rooms.reduce((n, r) => n + (r.openBeds ?? 0), 0);
          return (
            <li key={h.house} className={`${TILE} bg-card ring-1 ring-line`}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-2xl font-bold tracking-[-0.04em]">{h.house}</p>
                  <p className="text-sm text-muted">{h.area}</p>
                </div>
                <p className="text-right font-mono text-xs uppercase tracking-[0.16em] text-muted">
                  {h.rooms.length} bedrooms
                  <br />
                  {beds} beds
                </p>
              </div>
              <ul className="mt-5 divide-y divide-line border-y border-line text-sm">
                {h.rooms.map((r) => (
                  <li key={r.name} className="flex items-center justify-between gap-3 py-2.5">
                    <span>
                      <span className="font-semibold">{r.name}</span>{" "}
                      <span className="text-muted">
                        · {r.kind}
                        {r.ownBath ? ", own bath" : ""} · {r.beds} {r.beds === 1 ? "bed" : "beds"}
                      </span>
                    </span>
                    {r.openBeds ? (
                      <span className="shrink-0 rounded-full bg-forest px-2.5 py-1 text-xs font-semibold text-paper">
                        {r.openBeds} open{r.from ? ` from ${r.from}` : ""}
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs text-muted">Full</span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-sm font-semibold">
                {open > 0 ? `${open} of ${beds} beds open` : "No open beds right now. Ask about the waitlist."}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// What's included, as full-width color blocks of mixed sizes.
// The shared room the "in the rent" section points at. Positions are % of the photo, which is shown uncropped.
const ROOM_SHOT = { src: "/hero/shared-room.webp", w: 1376, h: 768 };
const ROOM_SPOTS = [
  { x: 79, y: 52, label: "Twin bed, made up" },
  { x: 63, y: 44, label: "Lamp & nightstand" },
  { x: 21, y: 46, label: "Your own dresser" },
  { x: 66, y: 22, label: "Curtains" },
  { x: 92, y: 85, label: "Door that locks" },
];

// One week, itemized: everything after the room line costs nothing extra.
const RECEIPT = [
  "Power & water",
  "Gas & trash",
  "Fast Wi-Fi",
  "Furniture & linens",
  "Laundry & kitchen",
  "Shared spaces cleaned",
  "Repairs",
];

const INCLUDED_ICONS = [
  "M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M3 18h18M3 18v2M21 18v2M6 10V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3",
  "M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a14 14 0 0 1 20 0M12 19.5h.01",
  "M3 11 12 4l9 7M5 9.5V20h14V9.5",
  "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z",
  "M4 4h16v16H4zM4 9h16M9 4v5",
  "M8 3v3M16 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
];

/** A pin on the photo: a sun dot that softly pulses, with its label beside it (labels from small tablets up). */
function Spot({ x, y, label, n }: { x: number; y: number; label: string; n: number }) {
  const flip = x > 70; // labels near the right edge open to the left
  return (
    <li className="absolute" style={{ left: `${x}%`, top: `${y}%` }}>
      <span className="relative -ml-3.5 -mt-3.5 flex items-center">
        <span className="spot-pulse absolute h-7 w-7 rounded-full bg-sun/60" aria-hidden="true" />
        <span className="relative grid h-7 w-7 place-items-center rounded-full bg-sun font-mono text-xs font-bold text-ink shadow-[0_4px_14px_rgba(23,37,29,.35)] ring-2 ring-white">
          {n}
        </span>
        <span
          className={`absolute top-1/2 hidden -translate-y-1/2 whitespace-nowrap rounded-full bg-ink/80 px-3 py-1.5 text-sm font-semibold text-paper backdrop-blur-md sm:block ${flip ? "right-9" : "left-9"}`}
        >
          {label}
        </span>
      </span>
    </li>
  );
}

/** The receipt for one week: the room, then every extra at $0, then the same total. */
function Receipt() {
  return (
    <div className="receipt relative bg-white px-7 pb-12 pt-8 sm:px-9">
      <div className="flex items-baseline justify-between font-mono text-[11px] uppercase tracking-[0.18em] text-muted">
        <span>Your week</span>
        <span>Our lowest room</span>
      </div>
      <dl className="mt-6 font-mono text-[15px]">
        <div className="flex items-baseline gap-3 border-b border-ink/10 pb-4">
          <dt className="font-semibold">Room, furnished</dt>
          <dd className="ml-auto font-semibold"><LowestWeek /></dd>
        </div>
        {RECEIPT.map((line) => (
          <div key={line} className="flex items-baseline gap-3 py-2.5">
            <dt className="text-ink/75">{line}</dt>
            <span className="mb-1 flex-1 border-b border-dotted border-ink/25" aria-hidden="true" />
            <dd className="font-semibold text-forest">$0</dd>
          </div>
        ))}
        <div className="mt-3 flex items-baseline gap-3 border-t-2 border-ink pt-4">
          <dt className="font-sans text-lg font-bold">Total a week</dt>
          <dd className="ml-auto font-sans text-4xl font-bold tracking-[-0.04em]"><LowestWeek /></dd>
        </div>
      </dl>
      <p className="mt-5 text-sm text-muted">No bills in your name. No furniture to buy. Weekly or monthly.</p>
    </div>
  );
}

function Included() {
  return (
    <section id="what" className="relative scroll-mt-28 overflow-hidden bg-card pb-24 pt-24 lg:pb-32 lg:pt-32">
      <div className="wrap">
        <SectionHead
          kicker="One price"
          title="Everything a room needs,"
          accent="in the rent."
          intro="Walk in with your clothes and your toothbrush. The rest is already there, and it's already paid for."
        />
      </div>

      {/* the room, pinned, with the week's receipt laid over its corner on big screens */}
      <div className="wrap mt-12 grid items-center gap-10 lg:grid-cols-12 lg:gap-0">
        <Reveal className="lg:col-span-8 lg:col-start-1 lg:row-start-1">
          <figure className="relative overflow-hidden rounded-[28px] bg-paper-2 shadow-[0_40px_80px_-40px_rgba(23,37,29,.5)]">
            <div className="relative" style={{ aspectRatio: `${ROOM_SHOT.w} / ${ROOM_SHOT.h}` }}>
              <Image
                src={ROOM_SHOT.src}
                alt="A furnished shared room: two made-up twin beds, each with a lamp, nightstand and dresser, curtains on the window and a door that locks."
                fill
                sizes="(max-width: 1024px) 100vw, 66vw"
                className="object-cover"
              />
              <ol aria-label="What's in the room">
                {ROOM_SPOTS.map((s, i) => (
                  <Spot key={s.label} n={i + 1} {...s} />
                ))}
              </ol>
            </div>
            {/* on phones the pins are numbers only; the key sits under the photo */}
            <ol className="grid grid-cols-2 gap-x-4 gap-y-2 px-5 py-4 text-sm sm:hidden" aria-hidden="true">
              {ROOM_SPOTS.map((s, i) => (
                <li key={s.label} className="flex items-center gap-2">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-sun font-mono text-[10px] font-bold">
                    {i + 1}
                  </span>
                  {s.label}
                </li>
              ))}
            </ol>
          </figure>
        </Reveal>
        <div className="relative z-10 drop-shadow-[0_24px_36px_rgba(23,37,29,.28)] lg:col-span-4 lg:col-start-9 lg:row-start-1 lg:-translate-x-10 lg:translate-y-16">
          <Reveal delay={0.15}>
            <Receipt />
          </Reveal>
        </div>
      </div>

      {/* the six things, in a clean hairline grid */}
      <div className="wrap mt-24 lg:mt-36">
        <ul className="grid border-t border-line sm:grid-cols-2 lg:grid-cols-3">
          {INCLUDED.map((it, i) => (
            <li key={it.t} className="included-cell group border-b border-line py-9">
              <Reveal delay={(i % 3) * 0.06}>
                <div className="flex items-center gap-4">
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-sun/25 text-ink transition group-hover:bg-sun">
                    <svg
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d={INCLUDED_ICONS[i % INCLUDED_ICONS.length]} />
                    </svg>
                  </span>
                  <span className="font-mono text-xs text-muted">{String(i + 1).padStart(2, "0")}</span>
                </div>
                <h3 className="mt-6 text-2xl font-bold tracking-[-0.035em]">{it.t}</h3>
                <p className="mt-2 max-w-sm text-ink/70">{it.d}</p>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Partners() {
  return (
    <section id="partners" className="scroll-mt-28 bg-sky py-20 lg:py-28">
      <div className="wrap grid gap-4 lg:grid-cols-12 lg:gap-6">
        <div className="pb-6 lg:col-span-7 lg:pb-0 lg:pr-10">
          <p className="eyebrow text-forest">For caseworkers &amp; programs</p>
          <h2 className="mt-4 text-[clamp(2.6rem,5vw,4.4rem)] font-bold leading-[0.95] tracking-[-0.05em]">
            Refer once. <span className="text-forest">Watch it move.</span>
          </h2>
          <p className="mt-5 max-w-lg text-lg text-ink/75">
            Send us a client in a few minutes. We call you within a business day,
            you see every step, and we send the paperwork their program needs,
            on time.
          </p>
          <ul className="mt-6 flex flex-wrap gap-2">
            {PROGRAMS.map((p) => (
              <li
                key={p}
                className="rounded-full bg-card px-3.5 py-1.5 text-sm font-medium"
              >
                {p}
              </li>
            ))}
          </ul>
          <CtaStrip className="mt-8" />
        </div>
        <div className="lg:col-span-5">
          <ReferralTracker />
        </div>
        <div className={`${TILE} bg-card ring-1 ring-line lg:col-span-12`}>
          <p className="text-xl font-bold tracking-[-0.03em]">Who we work with</p>
          <ul className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
            {PARTNER_TYPES.map((p) => (
              <li key={p.t} className="border-l-2 border-forest pl-4">
                <p className="font-bold">{p.t}</p>
                <p className="mt-1 text-sm text-ink/70">{p.d}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Check({ no = false }: { no?: boolean }) {
  return (
    <span
      className={`mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold text-paper ${no ? "bg-terra" : "bg-forest"}`}
      aria-hidden="true"
    >
      {no ? "✕" : "✓"}
    </span>
  );
}

// Who lives with us, what we do and don't offer, and what every resident needs.
function RightFit() {
  return (
    <section id="fit" className="scroll-mt-28 bg-card py-24 lg:py-32">
      <div className="wrap">
      <SectionHead
        kicker="Is it the right fit?"
        title="A room,"
        accent="not a program."
        intro="Furnished rooms in shared, managed houses, with written rules and screening criteria applied the same way to everyone."
      />

      <h3 className="mt-16 text-2xl font-bold tracking-[-0.035em]">Where our residents come from</h3>
      {/* the mockup's checklist: a rust tick, the situation in bold, then what it looks like here */}
      <ul className="mt-6 grid gap-x-14 border-t border-line sm:grid-cols-2">
        {WHO_WE_SERVE.map((w, i) => (
          <li key={w.t} className="border-b border-line py-5">
            <Reveal delay={(i % 2) * 0.05}>
              <p className="flex gap-3.5">
                <Tick className="mt-1 shrink-0 text-terra" />
                <span>
                  <b className="font-bold">{w.t}</b>{" "}
                  <span className="text-ink/70">— {w.d}</span>
                </span>
              </p>
            </Reveal>
          </li>
        ))}
      </ul>
      <p className="mt-8 max-w-3xl rounded-[20px] bg-sun/20 p-5 font-semibold leading-snug sm:p-6">
        Whatever brought you here, everyone applies the same way, with the same written criteria.
      </p>

      <div className="mt-16 grid gap-4 lg:grid-cols-2 lg:gap-6">
        <div className={`${TILE} bg-card ring-1 ring-line`}>
          <p className="eyebrow text-forest">Good fit</p>
          <p className="mt-4 text-3xl font-bold tracking-[-0.04em]">You&rsquo;ll feel at home if&hellip;</p>
          <ul className="mt-6 space-y-3.5 text-lg text-ink/85">
            {GOOD_FIT.map((g) => (
              <li key={g} className="flex gap-3">
                <Check />
                {g}
              </li>
            ))}
          </ul>
        </div>
        <div className={`${TILE} bg-ink text-paper`}>
          <p className="eyebrow !bg-paper/10 text-paper">Not a good fit</p>
          <p className="mt-4 text-3xl font-bold tracking-[-0.04em]">If you need us to provide&hellip;</p>
          <ul className="mt-6 space-y-3.5 text-lg text-paper/85">
            {NOT_A_FIT.map((g) => (
              <li key={g} className="flex gap-3">
                <Check no />
                {g}
              </li>
            ))}
          </ul>
          <p className="mt-6 border-t border-paper/15 pt-5 text-paper/70">{NOT_A_FIT_NOTE}</p>
        </div>
      </div>

      <h3 className="mt-16 text-2xl font-bold tracking-[-0.035em]">What every resident needs</h3>
      <ol className="mt-6 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
        {REQUIREMENTS.map((r, i) => (
          <li key={r.t} className="flex gap-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-terra text-sm font-bold text-paper">
              {i + 1}
            </span>
            <span>
              <span className="block text-lg font-bold tracking-[-0.02em]">{r.t}</span>
              <span className="mt-1 block text-ink/70">{r.d}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-8 max-w-2xl text-muted">
        We look at each application on its own, using written criteria. Ask us for them before you apply.
      </p>
      <CtaStrip className="mt-10" />
      </div>
    </section>
  );
}

// The house rules written out, and every way rent can be paid.
function RulesAndPay() {
  return (
    <section id="rules" className="scroll-mt-28 bg-forest py-20 text-paper lg:py-28">
      <div className="wrap grid gap-14 lg:grid-cols-12 lg:gap-6">
        <div className="lg:col-span-7 lg:pr-10">
          <SectionHead dark kicker="House rules" title="Four rules," accent="for everyone." />
          <ul className="mt-10 grid gap-4 sm:grid-cols-2">
            {HOUSE_RULES.map((r) => (
              <li key={r.t} className="rounded-[24px] bg-paper/[0.07] p-6 ring-1 ring-paper/15">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-terra text-paper" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M5.6 5.6l12.8 12.8" />
                  </svg>
                </span>
                <p className="mt-4 text-xl font-bold tracking-[-0.03em]">{r.t}</p>
                <p className="mt-1 text-paper/70">{r.d}</p>
              </li>
            ))}
          </ul>
          <p className="mt-6 max-w-xl text-paper/70">
            You get the full house rules in writing before you sign. They&rsquo;re the same in every house, and you
            sign them with your room agreement.
          </p>
        </div>
        <div className="lg:col-span-5">
          <div className="rounded-[28px] bg-card p-7 text-ink sm:p-8">
            <p className="eyebrow text-forest">Ways to pay</p>
            <p className="mt-4 text-3xl font-bold tracking-[-0.04em]">Every lawful source counts.</p>
            <p className="mt-3 text-ink/70">
              Rent can come from you, an employer or a program. We send programs the paperwork they need, on time.
            </p>
            <ul className="mt-6 flex flex-wrap gap-2">
              {FUNDING.map((f) => (
                <li key={f} className="rounded-full bg-paper-2 px-3.5 py-1.5 text-sm font-medium">
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="lg:col-span-12">
          <CtaStrip tone="dark" />
        </div>
      </div>
    </section>
  );
}

function Questions() {
  return (
    <section id="faq" className="wrap scroll-mt-28 py-24 lg:py-32">
      <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <SectionHead
            kicker="Questions"
            title="What people ask"
            accent="first."
          />
        </div>
        <Faq items={FAQ} />
      </div>
    </section>
  );
}

// The closing band: the 3D door opens as it scrolls into view, onto the room you're asking about.
function Ask() {
  // behind the door: the shared room, two twin beds (not tied to a particular house)
  const photo: TourPhoto = {
    id: "shared-room",
    house: "A Fortwell room",
    space: "Shared room",
    caption: "Two made-up twin beds, each with a lamp and nightstand",
    src: "/hero/shared-room.webp",
  };
  return (
    <section
      id="ask"
      className="relative isolate scroll-mt-28 overflow-hidden bg-forest py-20 text-paper lg:py-28"
    >
      {/* the mockup's closing band: a soft amber glow in the corner */}
      <span
        className="pointer-events-none absolute -right-32 -top-40 h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle,rgba(242,178,51,.16),transparent_65%)]"
        aria-hidden="true"
      />
      <div className="wrap relative grid items-center gap-14 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h2 className="text-[clamp(3rem,8vw,7.5rem)] font-bold leading-[0.9] tracking-[-0.06em]">
            The door&rsquo;s <span className="text-sun">open.</span>
          </h2>
          <p className="mt-6 max-w-lg text-xl text-paper/85">
            Tell us your move-in window and budget, and we&rsquo;ll show you
            what&rsquo;s open. {BRAND.replyPromise}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href={BRAND.smsHref}
              className="rounded-full bg-sun px-6 py-3.5 font-semibold text-ink transition hover:bg-paper"
            >
              Text us
            </a>
            <a
              href={BRAND.phoneHref}
              className="rounded-full px-6 py-3.5 font-semibold ring-1 ring-paper/60 transition hover:bg-paper/10"
            >
              Call {BRAND.phone}
            </a>
            <a
              href={`mailto:${BRAND.email}`}
              className="rounded-full px-6 py-3.5 font-semibold ring-1 ring-paper/60 transition hover:bg-paper/10"
            >
              {BRAND.email}
            </a>
          </div>
          <p className="mt-5 text-sm text-paper/70">
            Or{" "}
            <a href="#contact" className="font-semibold text-paper underline underline-offset-4 hover:text-sun">
              send us a message
            </a>{" "}
            and it goes straight to our team.
          </p>
        </div>
        <div className="relative mx-auto flex w-full max-w-[420px] flex-col items-center lg:col-span-5">
          <DoorHero photo={photo} />
        </div>
      </div>
      {/* the mockup's band foot: every way to reach us, under a hairline */}
      <div className="wrap relative mt-14 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t border-paper/15 pt-6 text-sm text-paper/70">
        <a href={BRAND.phoneHref} className="hover:text-paper">
          {BRAND.phone}
        </a>
        <a href={`mailto:${BRAND.email}`} className="hover:text-paper">
          {BRAND.email}
        </a>
        <span>Mon–Fri, 9 AM – 5 PM</span>
        <span>
          Fortwell Living · {BRAND.area}
        </span>
      </div>
    </section>
  );
}

function Contact() {
  const who = [
    ["Looking for a room", "Tell us when you need to move in. We'll tell you what's open and book a tour."],
    ["Caseworkers", "Tell us about your client's timing and we'll call you back about open rooms."],
    ["Landlords", "Tell us about your house and we'll talk through how we'd rent it."],
  ];
  return (
    <section id="contact" className="scroll-mt-28 py-24 lg:py-32">
      <div className="wrap grid gap-14 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <SectionHead kicker="Contact" title="Send us" accent="a message." intro={`One form for everyone. ${BRAND.replyPromise}`} />
          <ul className="mt-10 space-y-6">
            {who.map(([t, d]) => (
              <li key={t} className="border-l-2 border-terra pl-5">
                <p className="font-bold">{t}</p>
                <p className="mt-1 text-ink/70">{d}</p>
              </li>
            ))}
          </ul>
          <p className="mt-10 font-mono text-sm text-muted">
            {BRAND.phone} · {BRAND.email}
          </p>
        </div>
        <div className="lg:col-span-7">
          <ContactForm />
        </div>
      </div>
    </section>
  );
}

function Footer() {
  const cols: { h: string; links: [string, string][] }[] = [
    {
      h: "Rooms",
      links: [
        ["Open rooms", "#rooms"],
        ["What's included", "#what"],
        ["How it works", "#how"],
        ["Right fit", "#fit"],
      ],
    },
    {
      h: "For agencies",
      links: [
        ["Refer a client", "/referral"],
        ["For residents", "/residents"],
        ["Talk to us", "#contact"],
      ],
    },
    {
      h: "Contact",
      links: [
        [BRAND.phone, BRAND.phoneHref],
        [BRAND.email, `mailto:${BRAND.email}`],
        ["Privacy", "/privacy"],
        ["Terms", "/terms"],
      ],
    },
  ];
  return (
    <footer className="border-t border-line bg-card pt-14">
      <div className="wrap">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <a href="/" aria-label="Fortwell Living home">
              <WordmarkInline size={46} />
            </a>
            <p className="mt-5 max-w-[26ch] text-sm text-muted">
              {BRAND.tagline} Furnished rooms in {BRAND.area}.
            </p>
          </div>
          {cols.map((c) => (
            <div key={c.h}>
              <h4 className="text-[11px] font-bold uppercase tracking-[0.18em] text-terra">{c.h}</h4>
              <ul className="mt-4 space-y-2.5">
                {c.links.map(([label, href]) => (
                  <li key={label}>
                    <a href={href} className="text-sm text-muted transition hover:text-forest">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-11 flex items-start gap-4 border-t border-line py-6">
          <span
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border-[1.5px] border-forest text-forest"
            aria-hidden="true"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M3 11l9-7 9 7" />
              <path d="M6 10v10h12V10" />
              <path d="M9.5 20v-5h5v5" />
            </svg>
          </span>
          <p className="max-w-[100ch] text-xs leading-relaxed text-muted">
            <b className="text-ink">Equal Housing Opportunity.</b> We rent without regard to race, color,
            religion, sex, disability, familial status, national origin, or any other status protected by law,
            and we accept lawful sources of income. Ask us about reasonable accommodations.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line py-5 text-xs text-muted">
          <span>© 2026 {BRAND.legalName}</span>
          <span className="flex gap-6">
            <a href="/privacy" className="transition hover:text-forest">
              Privacy Policy
            </a>
            <a href="/terms" className="transition hover:text-forest">
              Terms of Service
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}

export default function Home() {
  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(BUSINESS_JSON_LD).replace(/</g, "\\u003c") }}
      />
      <SiteHeader />
      <main>
        <Hero />
        <Paths />
        <Rooms />
        <Included />
        <StepsRail />
        <RightFit />
        <RulesAndPay />
        <Partners />
        <Questions />
        <Ask />
        <Contact />
      </main>
      <Footer />
    </div>
  );
}
