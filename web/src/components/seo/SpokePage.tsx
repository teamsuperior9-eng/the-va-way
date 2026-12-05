import type { Metadata } from "next";
import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import RoomTags from "@/components/RoomTags";
import SiteHeader from "@/components/SiteHeader";
import { WordmarkMockup } from "@/components/brand";
import { HOUSE } from "@/content/house";
import { breadcrumbJsonLd, faqJsonLd, pageMeta, serviceJsonLd } from "@/content/seo";
import { HUBS, SPOKES, trailFor, type SiloKey, type Spoke, type SpokePath } from "@/content/seo-pages";
import { BRAND, ROOM_TERMS } from "@/content/site";
import { Icon, Tick } from "./icons";
import JsonLd from "./JsonLd";
import SiloLinks from "./SiloLinks";

// The one template every search page uses, top to bottom, in the order a visitor asks:
//   hero (breadcrumb, H1, the hub's form) → three facts → [/rooms: the two cities and the live room list] →
//   three numbered chapters → how it goes, step by step → what it costs + life in the house (or, for caseworkers,
//   who isn't a fit) → questions → links up to the hub and across the silo → the hub's form again → footer.
// Pure server markup (no animation tool of its own); RoomTags brings its own Motion on /rooms.
// Each route file is three lines: metadata from spokeMetadata(path), and <SpokePage path={...} />.

export function spokeMetadata(path: SpokePath): Metadata {
  const page = SPOKES[path];
  return pageMeta({ title: page.title, description: page.description, path });
}

/** What a hub says about itself on a link card. */
const HUB_CARD: Record<SiloKey, string> = {
  residents: "What's included, who qualifies, how it works, and the application.",
  referral: "The referral form, the house rules, and what happens after you send it.",
};

function Eyebrow({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <p className={`flex items-center gap-2.5 text-[0.7rem] font-bold uppercase tracking-[0.2em] ${dark ? "text-sun" : "text-terra"}`}>
      <span className="h-px w-[22px] bg-current opacity-50" aria-hidden="true" />
      {children}
    </p>
  );
}

/** Fortwell's doorway, drawn large and faint behind a dark band. */
function Arches({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 500" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className={`pointer-events-none absolute -z-10 ${className}`}>
      <path d="M20 500V200a180 180 0 0 1 360 0v300" />
      <path d="M80 500V215a120 120 0 0 1 240 0v285" />
      <path d="M140 500V235a60 60 0 0 1 120 0v265" />
    </svg>
  );
}

function Crumbs({ path }: { path: SpokePath }) {
  const trail = trailFor(path);
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-paper/65">
        {trail.map((c, i) => {
          const last = i === trail.length - 1;
          return (
            <li key={c.path} className="flex items-center gap-2">
              {last ? (
                <span aria-current="page" className="font-semibold text-paper">
                  {c.name}
                </span>
              ) : (
                <>
                  <Link href={c.path} className="transition hover:text-sun">
                    {c.name}
                  </Link>
                  <span aria-hidden="true" className="text-paper/35">
                    /
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Hero({ path, page }: { path: SpokePath; page: Spoke }) {
  const hub = HUBS[page.silo];
  return (
    <section className="relative isolate overflow-hidden bg-forest text-paper">
      <Arches className="-right-24 top-10 h-[115%] text-paper/[0.07] lg:right-[-4%]" />
      <div className="wrap grid items-center gap-14 pb-28 pt-[124px] lg:grid-cols-[1.12fr_.88fr] lg:gap-16 lg:pb-32 lg:pt-[150px]">
        <div>
          <Crumbs path={path} />
          <div className="mt-9">
            <Eyebrow dark>{page.eyebrow}</Eyebrow>
          </div>
          <h1 className="mt-5 max-w-[17ch] text-[clamp(2.6rem,6vw,5.2rem)] font-extrabold leading-[0.95] tracking-[-0.05em]">
            {page.h1} <span className="font-serif font-normal italic tracking-[-0.02em] text-sun">{page.h1Accent}</span>
          </h1>
          <p className="mt-6 max-w-[60ch] text-lg leading-relaxed text-paper/80 sm:text-xl">{page.lede}</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link
              href={hub.formHref}
              className="group inline-flex items-center gap-2 rounded-full bg-sun px-7 py-4 font-semibold text-ink transition hover:bg-paper"
            >
              {hub.formLabel}
              <span className="transition group-hover:translate-x-1" aria-hidden="true">
                &rarr;
              </span>
            </Link>
            <a href={BRAND.phoneHref} className="rounded-full px-7 py-4 font-semibold ring-1 ring-paper/40 transition hover:bg-paper/10">
              Call {BRAND.phone}
            </a>
          </div>
        </div>

        <figure className="relative mx-auto w-full max-w-[400px] lg:mr-0">
          <div className="relative aspect-[4/5] overflow-hidden rounded-[220px_220px_24px_24px] shadow-[0_40px_90px_-40px_rgba(0,0,0,.7)] ring-1 ring-paper/20">
            <Image src={page.image.src} alt={page.image.alt} fill loading="eager" fetchPriority="high" sizes="(min-width: 1024px) 400px, 90vw" className="object-cover" />
            <span className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-ink/45 to-transparent" aria-hidden="true" />
          </div>
          {/* the price tag hung on the door */}
          <div className="absolute -left-3 bottom-8 rotate-[-4deg] rounded-2xl bg-card px-5 py-4 text-ink shadow-[0_24px_50px_-24px_rgba(0,0,0,.6)] sm:-left-10">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted">Rooms from</p>
            <p className="mt-1 text-3xl font-extrabold tracking-[-0.04em] text-forest">
              ${HOUSE.fromMonthly}
              <span className="text-base font-semibold text-muted">/mo</span>
            </p>
            <p className="mt-0.5 text-xs text-muted">Bills, Wi-Fi &amp; furniture included</p>
          </div>
          <p className="absolute -right-2 top-12 rotate-[5deg] rounded-full bg-terra px-4 py-2 text-sm font-semibold text-paper shadow-[0_16px_30px_-16px_rgba(0,0,0,.6)] sm:-right-6">
            {page.silo === "referral" ? `Keys in ${HOUSE.promises.placement.big}` : "Week to week"}
          </p>
        </figure>
      </div>
    </section>
  );
}

function Stats({ page }: { page: Spoke }) {
  return (
    <div className="wrap relative z-10 -mt-14">
      <ul className="grid gap-3 sm:grid-cols-3">
        {page.stats.map((s, i) => (
          <li key={s.big} className="rounded-[22px] bg-card p-6 shadow-soft ring-1 ring-line/60">
            <p className="font-mono text-[11px] text-terra">{String(i + 1).padStart(2, "0")}</p>
            <p className="mt-2 text-[clamp(1.45rem,2.4vw,2rem)] font-extrabold leading-tight tracking-[-0.04em] text-forest">{s.big}</p>
            <p className="mt-1 text-sm text-muted">{s.small}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** /rooms: the two cities, with the road between them. */
function Cities() {
  const cities: { path: SpokePath; city: string; state: string; tone: string }[] = [
    { path: "/rooms/charlotte-nc", city: "Charlotte", state: "North Carolina", tone: "bg-forest text-paper" },
    { path: "/rooms/rock-hill-sc", city: "Rock Hill", state: "South Carolina", tone: "bg-terra-2 text-paper" },
  ];
  return (
    <section className="pt-20 lg:pt-28" aria-labelledby="cities">
      <div className="wrap">
        <Eyebrow>Two cities</Eyebrow>
        <h2 id="cities" className="mt-5 max-w-[22ch] text-[clamp(2rem,3.8vw,3rem)] font-extrabold leading-[1.02] tracking-[-0.04em]">
          Pick a city, <span className="font-serif font-normal italic text-terra">see the rooms.</span>
        </h2>
        <div className="mt-10 grid items-stretch gap-4 lg:grid-cols-[1fr_auto_1fr]">
          {cities.map((c, i) => (
            <Fragment key={c.path}>
              {i === 1 ? (
                <div className="flex items-center justify-center gap-3 py-2 lg:flex-col lg:px-2" aria-hidden="true">
                  <span className="h-px w-12 bg-line lg:h-12 lg:w-px" />
                  <span className="rounded-full bg-paper-2 px-3 py-1.5 font-mono text-[11px] font-semibold text-ink/70">I-77 · ~25 mi</span>
                  <span className="h-px w-12 bg-line lg:h-12 lg:w-px" />
                </div>
              ) : null}
              <Link
                href={c.path}
                className={`group relative isolate flex min-h-[260px] flex-col justify-end overflow-hidden rounded-[160px_160px_28px_28px] p-8 sm:p-10 ${c.tone}`}
              >
                <Arches className="-bottom-24 -right-16 h-[150%] text-paper/10" />
                <Icon name="pin" size={30} className="text-sun" />
                <span className="mt-4 text-[clamp(2.4rem,5vw,3.6rem)] font-extrabold leading-none tracking-[-0.05em]">{c.city}</span>
                <span className="mt-2 font-mono text-xs uppercase tracking-[0.2em] text-paper/70">{c.state}</span>
                <span className="mt-6 inline-flex items-center gap-2 text-sm font-semibold">
                  {SPOKES[c.path].card.t}
                  <span className="transition group-hover:translate-x-1" aria-hidden="true">
                    &rarr;
                  </span>
                </span>
              </Link>
            </Fragment>
          ))}
        </div>
      </div>
    </section>
  );
}

/** /rooms: what's open right now, live from CoBunk. */
function LiveRooms() {
  return (
    <section id="open" className="scroll-mt-28 pt-20 lg:pt-28" aria-labelledby="open-h">
      <div className="wrap">
        <Eyebrow>Open now</Eyebrow>
        <h2 id="open-h" className="mb-8 mt-5 max-w-[22ch] text-[clamp(2rem,3.8vw,3rem)] font-extrabold leading-[1.02] tracking-[-0.04em]">
          What&rsquo;s open, and <span className="font-serif font-normal italic text-terra">what it costs.</span>
        </h2>
        <RoomTags />
      </div>
    </section>
  );
}

function Chapters({ page }: { page: Spoke }) {
  return (
    <section className="py-20 lg:py-28">
      <div className="wrap">
        <ol className="space-y-6">
          {page.sections.map((s, i) => (
            <li key={s.h} className="grid gap-6 rounded-[28px] bg-card p-7 ring-1 ring-line/60 sm:p-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
              <div>
                <div className="flex items-center gap-4">
                  <span className="font-serif text-5xl italic leading-none text-terra">{String(i + 1).padStart(2, "0")}</span>
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-forest text-paper">
                    <Icon name={s.icon} size={22} />
                  </span>
                </div>
                <h2 className="mt-6 max-w-[20ch] text-[clamp(1.6rem,2.6vw,2.2rem)] font-extrabold leading-[1.05] tracking-[-0.04em]">{s.h}</h2>
              </div>
              <div>
                {s.body.map((b) => (
                  <p key={b} className="mt-4 text-[1.05rem] leading-relaxed text-ink/80 first:mt-0">
                    {b}
                  </p>
                ))}
                {s.points ? (
                  <ul className="mt-6 grid gap-2 sm:grid-cols-2">
                    {s.points.map((p) => (
                      <li key={p} className="flex items-start gap-2.5 rounded-2xl bg-paper px-4 py-3 text-sm font-medium">
                        <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-forest text-paper">
                          <Tick className="h-2.5 w-2.5" />
                        </span>
                        {p}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Steps({ page }: { page: Spoke }) {
  return (
    <section className="bg-paper-2 py-20 lg:py-28" aria-labelledby="steps-h">
      <div className="wrap">
        <Eyebrow>How it goes</Eyebrow>
        <h2 id="steps-h" className="mt-5 max-w-[24ch] text-[clamp(2rem,3.8vw,3rem)] font-extrabold leading-[1.02] tracking-[-0.04em]">
          {page.silo === "referral" ? "From referral to keys, " : "From first call to your keys, "}
          <span className="font-serif font-normal italic text-terra">step by step.</span>
        </h2>
        <ol className="relative mt-12 grid gap-8 lg:grid-cols-4 lg:gap-6">
          {/* the road the steps sit on (wide screens) */}
          <span className="absolute left-6 right-6 top-6 hidden h-0.5 bg-[linear-gradient(90deg,var(--color-forest),var(--color-terra),var(--color-sun))] lg:block" aria-hidden="true" />
          {page.steps.map((s, i) => (
            <li key={s.t} className="relative flex gap-5 lg:block">
              {i < page.steps.length - 1 ? (
                <span className="absolute -bottom-8 left-6 top-12 w-0.5 bg-line lg:hidden" aria-hidden="true" />
              ) : null}
              <span className="relative z-10 grid h-12 w-12 shrink-0 place-items-center rounded-full bg-forest font-mono text-sm font-bold text-paper ring-8 ring-paper-2">
                {i + 1}
              </span>
              <div className="lg:mt-6 lg:pr-4">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.15em] text-terra">{s.when}</p>
                <h3 className="mt-1.5 text-lg font-bold tracking-[-0.02em]">{s.t}</h3>
                <p className="mt-2 text-[0.92rem] leading-relaxed text-muted">{s.d}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** What it costs, printed like the home page's move-in receipt. */
function Receipt() {
  const rows: [string, string][] = [
    ["Furnished room", `from $${HOUSE.fromMonthly}/mo`],
    ["Power, water, gas, trash", "included"],
    ["Wi-Fi", "included"],
    ["Laundry & kitchen", "included"],
  ];
  const moveIn: [string, string][] = [
    ["First payment", "per room"],
    ["Move-in fee (one time)", `$${ROOM_TERMS.moveInFee}`],
    ["Security deposit", "refundable"],
  ];
  return (
    <div className="rounded-[28px] bg-paper-2 p-5 lg:self-start">
      <p className="mb-4 text-sm font-semibold text-ink/70">What it costs</p>
      <div className="relative z-10 h-4 rounded-full bg-ink shadow-[inset_0_2px_4px_rgba(0,0,0,.7)]" aria-hidden="true" />
      <div className="-mt-2 px-3 pt-2">
        <div className="zigzag bg-card px-6 pb-10 pt-6 font-mono text-[13px] text-ink shadow-[0_24px_40px_-24px_rgba(0,0,0,.6)]">
          <p className="text-center text-xs tracking-[0.25em] text-muted">FORTWELL LIVING</p>
          <p className="text-center text-xs text-muted">EVERY MONTH</p>
          <div className="my-4 border-t border-dashed border-ink/30" />
          <ul className="space-y-2">
            {rows.map(([k, v]) => (
              <li key={k} className="flex justify-between gap-4">
                <span>{k}</span>
                <span className="text-right">{v}</span>
              </li>
            ))}
          </ul>
          <div className="my-4 border-t border-dashed border-ink/30" />
          <p className="text-xs text-muted">DUE AT MOVE-IN</p>
          <ul className="mt-2 space-y-2">
            {moveIn.map(([k, v]) => (
              <li key={k} className="flex justify-between gap-4">
                <span>{k}</span>
                <span className="text-right">{v}</span>
              </li>
            ))}
          </ul>
          <div className="my-4 border-t border-dashed border-ink/30" />
          <p className="text-xs text-muted">PAY WITH</p>
          <p className="mt-1">{HOUSE.payMethods.join(" · ")}</p>
          <p className="mt-4 text-muted">{HOUSE.priceNote}</p>
        </div>
      </div>
    </div>
  );
}

function HouseLife() {
  return (
    <div>
      <Eyebrow>In the house</Eyebrow>
      <h2 className="mt-5 max-w-[20ch] text-[clamp(2rem,3.6vw,2.8rem)] font-extrabold leading-[1.02] tracking-[-0.04em]">
        How life in the house <span className="font-serif font-normal italic text-terra">works.</span>
      </h2>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {HOUSE.life.map((l) => (
          <li key={l.t} className="rounded-[20px] bg-card p-5 ring-1 ring-line/60">
            <p className="font-bold tracking-[-0.02em]">{l.t}</p>
            <p className="mt-1 text-sm text-muted">{l.d}</p>
          </li>
        ))}
      </ul>
      <p className="mt-6 flex items-start gap-3 rounded-[20px] bg-sky/60 p-5 text-sm text-ink/80">
        <Icon name="door" size={20} className="mt-0.5 shrink-0 text-forest" />
        Tours are by appointment, in person or by video. We share the street address once the tour is booked.
      </p>
    </div>
  );
}

function BeforeYouRefer() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="rounded-[28px] bg-ink p-7 text-paper sm:p-8">
        <p className="text-xl font-bold tracking-[-0.03em]">Before you refer</p>
        <p className="mt-2 text-sm text-paper/75">We&rsquo;re housing only. We&rsquo;re not the right fit for a client who:</p>
        <ul className="mt-5 space-y-2.5 text-sm text-paper/90">
          {HOUSE.notAFit.map((n) => (
            <li key={n} className="flex gap-2.5">
              <span className="text-terra" aria-hidden="true">
                ✕
              </span>
              {n}
            </li>
          ))}
        </ul>
        <p className="mt-6 border-t border-paper/15 pt-5 text-sm font-semibold text-sun">{HOUSE.notAFitNote}</p>
      </div>
      <div className="flex flex-col rounded-[28px] bg-card p-7 ring-1 ring-line sm:p-8">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-forest text-paper">
          <Icon name="door" size={22} />
        </span>
        <p className="mt-5 text-xl font-bold tracking-[-0.03em]">{HOUSE.tour.title}</p>
        <p className="mt-2 text-sm text-muted">{HOUSE.tour.d}</p>
        <p className="mt-4 text-sm text-muted">{HOUSE.partnerRates}</p>
        <div className="mt-auto flex flex-wrap gap-2 pt-6">
          <a href={BRAND.phoneHref} className="rounded-full bg-forest px-5 py-2.5 text-sm font-semibold text-paper transition hover:bg-ink">
            Call
          </a>
          <a href={BRAND.smsHref} className="rounded-full px-5 py-2.5 text-sm font-semibold ring-1 ring-line transition hover:ring-ink">
            Text
          </a>
        </div>
      </div>
    </div>
  );
}

function CostAndHouse({ page }: { page: Spoke }) {
  return (
    <section className="py-20 lg:py-28">
      <div className="wrap grid gap-10 lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-14">
        <Receipt />
        {page.silo === "referral" ? <BeforeYouRefer /> : <HouseLife />}
      </div>
    </section>
  );
}

function Questions({ page }: { page: Spoke }) {
  return (
    <section className="border-y border-line bg-card py-20 lg:py-28" aria-labelledby="faq-h">
      <div className="wrap grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Eyebrow>Questions</Eyebrow>
          <h2 id="faq-h" className="mt-5 text-[clamp(2rem,3.6vw,2.8rem)] font-extrabold leading-[1.02] tracking-[-0.04em]">
            Straight <span className="font-serif font-normal italic text-terra">answers.</span>
          </h2>
          <p className="mt-4 max-w-sm text-muted">
            Something else on your mind? Call or text {BRAND.phone}, {HOUSE.hours}.
          </p>
        </div>
        {/* <details>: every answer is in the page for readers and search engines, open or closed */}
        <div className="divide-y divide-line border-y border-line">
          {page.faq.map((f, i) => (
            <details key={f.q} className="group" open={i === 0}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-left [&::-webkit-details-marker]:hidden">
                <h3 className="font-body text-lg font-semibold tracking-normal sm:text-xl">{f.q}</h3>
                <span
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-paper-2 text-xl text-ink transition group-open:rotate-45 group-open:bg-terra group-open:text-paper"
                  aria-hidden="true"
                >
                  +
                </span>
              </summary>
              <p className="max-w-2xl pb-6 text-lg text-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Up to the hub (or /rooms) and across to sibling pages in the same silo. Nothing from the other silo. */
function Related({ path, page }: { path: SpokePath; page: Spoke }) {
  const hub = HUBS[page.silo];
  const up = page.parent
    ? { href: page.parent, t: SPOKES[page.parent].card.t, d: SPOKES[page.parent].card.d }
    : { href: hub.path, t: page.silo === "referral" ? "Refer a client" : "For residents", d: HUB_CARD[page.silo] };
  const across = page.siblings.filter((s) => s !== path).map((s) => ({ href: s, ...SPOKES[s].card }));
  const cols = across.length >= 3 ? "lg:grid-cols-4" : "lg:grid-cols-3";
  return (
    <section className="py-20 lg:py-28" aria-labelledby="more-h">
      <div className="wrap">
        <Eyebrow>Keep reading</Eyebrow>
        <h2 id="more-h" className="mt-5 max-w-[24ch] text-[clamp(2rem,3.8vw,3rem)] font-extrabold leading-[1.02] tracking-[-0.04em]">
          {page.silo === "referral" ? "More for caseworkers" : "More on renting a room"}
        </h2>
        <ul className={`mt-10 grid gap-4 sm:grid-cols-2 ${cols}`}>
          <li>
            <Link href={up.href} className="group flex h-full flex-col rounded-[28px] bg-forest p-7 text-paper transition hover:bg-ink">
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-sun">&uarr; Back to</span>
              <span className="mt-3 text-2xl font-extrabold tracking-[-0.04em]">{up.t}</span>
              <span className="mt-2 text-sm text-paper/75">{up.d}</span>
              <span className="mt-auto pt-6 text-sm font-semibold" aria-hidden="true">
                &larr;
              </span>
            </Link>
          </li>
          {across.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className="group flex h-full flex-col rounded-[28px] bg-card p-7 ring-1 ring-line/70 transition hover:-translate-y-1 hover:ring-forest">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-paper-2 text-forest transition group-hover:bg-forest group-hover:text-paper">
                  <Icon name={s.icon} size={20} />
                </span>
                <span className="mt-5 text-xl font-bold tracking-[-0.03em]">{s.t}</span>
                <span className="mt-2 text-sm text-muted">{s.d}</span>
                <span className="mt-auto pt-6 text-sm font-semibold text-terra transition group-hover:translate-x-1" aria-hidden="true">
                  &rarr;
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The closing band: the hub's form, again. #contact so the live room list's "Join the waitlist" lands here. */
function Closing({ page }: { page: Spoke }) {
  const hub = HUBS[page.silo];
  return (
    <section id="contact" className="relative isolate scroll-mt-28 overflow-hidden bg-terra-2 py-20 text-paper lg:py-24">
      <Arches className="-left-20 -top-10 h-[160%] text-paper/10" />
      <div className="wrap grid items-end gap-10 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <h2 className="max-w-[18ch] text-[clamp(2.2rem,4.6vw,3.8rem)] font-extrabold leading-[0.95] tracking-[-0.05em]">{page.cta.h}</h2>
          <p className="mt-5 max-w-xl text-lg text-paper/85">{page.cta.d}</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row lg:flex-col">
          <Link
            href={hub.formHref}
            className="group inline-flex items-center justify-center gap-2 rounded-full bg-ink px-7 py-4 text-lg font-semibold text-paper transition hover:bg-forest"
          >
            {hub.formLabel}
            <span className="transition group-hover:translate-x-1" aria-hidden="true">
              &rarr;
            </span>
          </Link>
          <a href={BRAND.smsHref} className="rounded-full px-7 py-4 text-center font-semibold ring-1 ring-paper/50 transition hover:bg-paper/10">
            Text {BRAND.phone}
          </a>
          <p className="text-center text-sm text-paper/75 lg:text-left">
            {HOUSE.hours} · {BRAND.replyPromise}
          </p>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line bg-card pt-14">
      <div className="wrap">
        <div className="grid gap-10 lg:grid-cols-[1.1fr_2fr_1fr]">
          <div>
            <Link href="/" aria-label={`${BRAND.name}, home`}>
              <WordmarkMockup size={38} />
            </Link>
            <p className="mt-5 max-w-[26ch] text-sm text-muted">
              {BRAND.tagline} Furnished rooms in {BRAND.area}.
            </p>
          </div>
          <SiloLinks />
          <div>
            <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-terra-2">Contact</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-muted">
              <li>
                <a href={BRAND.phoneHref} className="transition hover:text-forest">
                  {BRAND.phone}
                </a>
              </li>
              <li>
                <a href={`mailto:${BRAND.email}`} className="break-all transition hover:text-forest">
                  {BRAND.email}
                </a>
              </li>
              <li>{HOUSE.hours}</li>
            </ul>
          </div>
        </div>
        <div className="mt-12 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line py-5 text-xs text-muted">
          <span>© 2026 {BRAND.legalName}</span>
          <span className="flex gap-6">
            <Link href="/privacy" className="transition hover:text-forest">
              Privacy Policy
            </Link>
            <Link href="/terms" className="transition hover:text-forest">
              Terms of Service
            </Link>
          </span>
        </div>
      </div>
    </footer>
  );
}

export default function SpokePage({ path }: { path: SpokePath }) {
  const page = SPOKES[path];
  const section = page.silo === "referral" ? "/referral" : path.startsWith("/rooms") ? "/rooms" : "/residents";
  return (
    <div className="min-h-screen bg-paper text-ink">
      <JsonLd data={breadcrumbJsonLd(trailFor(path))} />
      <JsonLd data={faqJsonLd(page.faq)} />
      <JsonLd
        data={serviceJsonLd({ name: page.title, description: page.description, path, audience: page.audience, city: page.city })}
      />
      <SiteHeader current={section} seeRoomsHref={page.showLiveRooms ? "#open" : "/rooms#open"} />
      <main>
        <Hero path={path} page={page} />
        <Stats page={page} />
        {page.showCities ? <Cities /> : null}
        {page.showLiveRooms ? <LiveRooms /> : null}
        <Chapters page={page} />
        <Steps page={page} />
        <CostAndHouse page={page} />
        <Questions page={page} />
        <Related path={path} page={page} />
        <Closing page={page} />
      </main>
      <Footer />
    </div>
  );
}
