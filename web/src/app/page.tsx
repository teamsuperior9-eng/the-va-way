import HeroVideo from "@/components/HeroVideo";
import { BUSINESS_JSON_LD } from "@/content/seo";
import RoomTags, { LowestWeek, RoomsClaim } from "@/components/RoomTags";
import SiteHeader from "@/components/SiteHeader";
import StepsRail from "@/components/StepsRail";
import { WordmarkMockup } from "@/components/brand";
import {
  BRAND,
  HERO_CLIP,
  HERO_PROOF,
  INCLUDED,
  NOT_A_FIT_NOTE,
  PATHS,
  WHO_WE_SERVE,
} from "@/content/site";

// Fortwell Living's home page, built to the mockup: hero, the two ways in, who we are, what's
// included, the open rooms, who we serve, how it works, the closing contact band and the footer.
// The mockup replaced the old rules, partner and FAQ sections and the separate contact form; they are
// not on this page. One animation tool per piece: DoorHero (GSAP), RoomTags (Motion), hero (video).

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

/** The one tick the page uses: the hero's promises and the who-we-serve checklist. */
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

/** The mockup's section label: a short rule, then small rust caps. */
function Eyebrow({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <p
      className={`flex items-center gap-2.5 text-[0.7rem] font-bold uppercase tracking-[0.2em] ${
        dark ? "text-sun" : "text-terra"
      }`}
    >
      <span className="h-px w-[22px] bg-current opacity-50" aria-hidden="true" />
      {children}
    </p>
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
    <div className="flex flex-wrap items-end justify-between gap-8">
      <div className="max-w-3xl">
        <Eyebrow dark={dark}>{kicker}</Eyebrow>
        <h2 className="mt-5 text-[clamp(2.2rem,3.9vw,3.1rem)] font-extrabold leading-[1.02] tracking-[-0.04em]">
          {title}{" "}
          <span className={`font-serif font-normal italic ${dark ? "text-sun" : "text-terra"}`}>{accent}</span>
        </h2>
      </div>
      {intro && (
        <p className={`max-w-sm text-[1.02rem] leading-relaxed ${dark ? "text-paper/75" : "text-muted"}`}>{intro}</p>
      )}
    </div>
  );
}

function Hero() {
  const facts: [string, React.ReactNode][] = [
    ["From", <LowestWeek key="from" suffix="/wk" />],
    ["Included", "Power, water, Wi-Fi"],
    ["Terms", "Week to week"],
  ];
  return (
    <section className="relative isolate flex min-h-[min(94svh,54rem)] items-end overflow-hidden bg-ink text-paper">
      <HeroVideo clip={HERO_CLIP} />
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

function Paths() {
  return (
    <section aria-label="Two ways in" className="border-y border-line bg-card">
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

const STATS = [
  { n: "24–48 hr", l: "Typical referral-to-keys time once a room is open" },
  { n: "1 day", l: "Reply to every referral and call, Mon–Fri" },
  { n: "$0", l: "Bills in your name — power, water, gas, trash, Wi-Fi" },
];

function WhoWeAre() {
  return (
    <section className="py-24 lg:py-32">
      <div className="wrap grid items-start gap-14 lg:grid-cols-[1.05fr_.95fr] lg:gap-[70px]">
        <div>
          <Eyebrow>Who we are</Eyebrow>
          <h2 className="mt-5 text-[clamp(2.2rem,3.9vw,3.1rem)] font-extrabold leading-[1.02] tracking-[-0.04em]">
            A room, not a{" "}
            <span className="font-serif font-normal italic text-terra">program.</span>
          </h2>
          <p className="mt-6 max-w-[52ch] text-[1.06rem] leading-relaxed text-muted">
            Fortwell operates furnished rooms in shared, managed houses in Rock Hill and Charlotte. Every
            house has written rules, a house manager you can reach, and screening criteria applied the same
            way to everyone who applies.
          </p>
          <blockquote className="mt-8 rounded-r-2xl border-l-[3px] border-terra bg-terra/[0.09] px-7 py-6 font-serif text-[1.22rem] italic leading-snug text-forest">
            We work directly with caseworkers and referring agencies to make placements fast and easy —
            typically within 48 hours of approval.
          </blockquote>
        </div>
        <div className="grid gap-3">
          {STATS.map((s) => (
            <div
              key={s.n}
              className="flex items-center gap-5 rounded-[18px] border border-line/60 bg-white px-6 py-5 shadow-soft"
            >
              <span className="min-w-[118px] text-[1.62rem] font-extrabold leading-none tracking-[-0.045em] text-forest">
                {s.n}
              </span>
              <span className="text-[0.82rem] leading-snug text-muted">{s.l}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const INCLUDED_ICONS = [
  "M3 18v-5a2 2 0 012-2h14a2 2 0 012 2v5M3 18h18M6 11V8a2 2 0 012-2h8a2 2 0 012 2v3M7 18v2M17 18v2",
  "M13 2L4.5 13.5H11l-1 8.5 8.5-11.5H12l1-8.5z",
  "M3 10.5L12 3l9 7.5M5 10v10h14V10M10 20v-6h4v6",
  "M4 10h16v11H4zM8 10V7a4 4 0 018 0v3",
  "M3 3h18v18H3zM3 9h18M9 3v6",
  "M12 7v5l3.5 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
];

function Included() {
  return (
    <section id="what" className="scroll-mt-28 border-y border-line bg-card py-24 lg:py-32">
      <div className="wrap">
        <SectionHead
          kicker="What we provide"
          title="Everything a room needs, in the"
          accent="rent."
          intro="Walk in with your clothes and your toothbrush. The rest is already there, and it's already paid for."
        />
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-[18px]">
          {INCLUDED.map((it, i) => (
            <article
              key={it.t}
              className="group rounded-[20px] border border-line/60 bg-white p-7 transition duration-200 hover:-translate-y-0.5 hover:border-line hover:shadow-soft"
            >
              <span
                className={`grid h-[46px] w-[46px] place-items-center rounded-[13px] ${
                  i % 2 === 1 ? "bg-forest/[0.08] text-forest" : "bg-terra/[0.1] text-terra"
                }`}
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d={INCLUDED_ICONS[i % INCLUDED_ICONS.length]} />
                </svg>
              </span>
              <h3 className="mt-5 text-[1.16rem] font-bold leading-tight tracking-[-0.02em]">{it.t}</h3>
              <p className="mt-2 text-[0.93rem] leading-relaxed text-muted">{it.d}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Rooms() {
  return (
    <section id="rooms" className="wrap scroll-mt-28 py-24 lg:py-32">
      <SectionHead
        kicker="Open rooms"
        title="Keys ready"
        accent="now."
        intro={<RoomsClaim claim="homeRooms" />}
      />
      <div className="mt-11">
        <RoomTags />
      </div>
    </section>
  );
}

// Who we serve: the mockup's checklist, note and link. This is about the situations people arrive from,
// never about who they are; the written criteria are the same for everyone.
function WhoWeServe() {
  return (
    <section id="fit" className="scroll-mt-28 border-y border-line bg-card py-24 lg:py-32">
      <div className="wrap">
        <SectionHead
          kicker="Who we serve"
          title="If your client is ready for a room of their own, we have a"
          accent="place."
          intro="Furnished rooms in shared, managed houses — with the same written criteria for everyone who applies."
        />
        <ul className="mt-10 grid gap-x-14 gap-y-0 sm:grid-cols-2">
          {WHO_WE_SERVE.map((w) => (
            <li key={w.t} className="flex gap-3.5 border-b border-line/60 py-4 text-base">
              <Tick className="mt-1 shrink-0 text-terra" />
              <span>
                <b className="font-bold">{w.t}</b> <span className="text-muted">— {w.d}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-8 rounded-r-2xl border-l-[3px] border-sun bg-sun/[0.13] px-7 py-6 font-serif text-[1.12rem] italic leading-relaxed text-forest">
          {NOT_A_FIT_NOTE}
        </p>
        <p className="mt-6">
          <a
            href="/residents"
            className="inline-flex items-center gap-2 border-b border-forest/35 pb-0.5 font-semibold text-forest transition hover:border-forest"
          >
            See the full right-fit criteria &rarr;
          </a>
        </p>
      </div>
    </section>
  );
}

// The closing band: the mockup's forest band, with the two actions and every way to reach us under it.
function Ask() {
  return (
    <section
      id="contact"
      className="relative isolate scroll-mt-28 overflow-hidden bg-forest py-20 text-paper lg:py-28"
    >
      <span
        className="pointer-events-none absolute -right-32 -top-40 h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle,rgba(242,178,51,.16),transparent_65%)]"
        aria-hidden="true"
      />
      <div className="wrap relative grid items-center gap-12 lg:grid-cols-[1.15fr_.85fr] lg:gap-12">
        <div>
          <Eyebrow dark>Ready to connect?</Eyebrow>
          <h2 className="mt-5 text-[clamp(2.6rem,5.5vw,4.6rem)] font-bold leading-[0.95] tracking-[-0.05em]">
            The <span className="font-serif font-normal italic">door&rsquo;s</span> open.
          </h2>
          <p className="mt-5 max-w-[44ch] text-[1.05rem] leading-relaxed text-paper/75">
            Tell us your move-in window and budget, and we&rsquo;ll show you what&rsquo;s open. Whether
            you&rsquo;re a caseworker looking for a trusted placement or someone ready to move, we reply
            within one business day.
          </p>
        </div>
        <div className="flex flex-col items-start gap-3">
          <a
            href="/referral"
            className="group inline-flex items-center gap-2.5 rounded-full bg-sun px-6 py-3.5 font-semibold text-forest-2 transition hover:bg-[#ffc247]"
          >
            Refer a client
            <span className="transition group-hover:translate-x-1" aria-hidden="true">
              &rarr;
            </span>
          </a>
          <a
            href="#rooms"
            className="group inline-flex items-center gap-2.5 rounded-full px-6 py-3.5 font-semibold text-paper ring-1 ring-paper/55 transition hover:bg-paper/10"
          >
            Check availability
            <span className="transition group-hover:translate-x-1" aria-hidden="true">
              &rarr;
            </span>
          </a>
        </div>
      </div>
      <div className="wrap relative mt-14 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t border-paper/15 pt-6 text-[0.86rem] text-paper/70">
        <a href={BRAND.phoneHref} className="hover:text-paper">
          {BRAND.phone}
        </a>
        <a href={`mailto:${BRAND.email}`} className="hover:text-paper">
          {BRAND.email}
        </a>
        <span>Mon–Fri, 9 AM – 5 PM</span>
        <span>Fortwell Living · {BRAND.area}</span>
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
              <WordmarkMockup size={38} />
            </a>
            <p className="mt-5 max-w-[26ch] text-sm text-muted">
              {BRAND.tagline} Furnished rooms in {BRAND.area}.
            </p>
          </div>
          {cols.map((c) => (
            <div key={c.h}>
              <h3 className="text-[11px] font-bold uppercase tracking-[0.18em] text-terra-2">{c.h}</h3>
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
        <WhoWeAre />
        <Included />
        <Rooms />
        <WhoWeServe />
        <StepsRail />
        <Ask />
      </main>
      <Footer />
    </div>
  );
}
