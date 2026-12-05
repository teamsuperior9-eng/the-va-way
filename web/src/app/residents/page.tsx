import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import SiloLinks from "@/components/seo/SiloLinks";
import { WordmarkMockup } from "@/components/brand";
import Faq from "@/components/Faq";
import ResidentApplication from "@/components/ResidentApplication";
import RoomTags, { RoomsClaim } from "@/components/RoomTags";
import Icon from "@/components/residents/Icon";
import { APPLY, BLOCKS, FIT, HERO, HOW, RESIDENTS_META, ROOMS } from "@/content/residents";
import { BRAND } from "@/content/site";
import { pageMeta } from "@/content/seo";

export const metadata: Metadata = pageMeta({
  title: RESIDENTS_META.title,
  description: RESIDENTS_META.description,
  path: "/residents",
});

// Five blocks, top to bottom, in the order a renter decides: what is it → what does it cost → is it a fit →
// what happens next → apply. The words live in content/residents.ts. The open rooms and move-in totals come live
// from CoBunk through RoomTags (marked sample rooms when it can't be reached); the application is the same
// six-step form as before.

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/** On dark grounds the site's terra focus outline is too faint, so a paper ring joins it. */
const DARK_FOCUS = "focus-visible:ring-4 focus-visible:ring-paper";

/** A block's opening: the big serif numeral, the label and the heading. The numeral is decoration; the label says it. */
function BlockHead({
  n,
  label,
  title,
  line,
  id,
  dark = false,
}: {
  n: string;
  label: string;
  title: ReactNode;
  line?: ReactNode;
  id: string;
  dark?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-8">
      <span
        aria-hidden="true"
        className={`font-serif text-[clamp(4.5rem,11vw,8.5rem)] italic leading-[0.75] ${dark ? "text-sun" : "text-terra"}`}
      >
        {n}
      </span>
      <div className="min-w-0">
        <p className={`text-xs font-bold uppercase tracking-[0.2em] ${dark ? "text-sun" : "text-terra"}`}>{label}</p>
        <h2
          id={id}
          className="mt-3 max-w-[22ch] text-[clamp(2.2rem,5vw,4rem)] font-extrabold leading-[0.95] tracking-[-0.05em]"
        >
          {title}
        </h2>
        {line ? <p className={`mt-4 max-w-2xl text-lg ${dark ? "text-paper/80" : "text-ink/70"}`}>{line}</p> : null}
      </div>
    </div>
  );
}

const BADGE_TONE = {
  forest: { box: "bg-forest text-paper", icon: "bg-paper/10 text-sun", small: "text-paper/80" },
  terra: { box: "bg-terra text-paper", icon: "bg-paper/15 text-paper", small: "text-paper" },
  sun: { box: "bg-sun text-ink", icon: "bg-ink/10 text-ink", small: "text-ink/80" },
} as const;

/** One tile of "Life in the house": an icon, a name and a line. */
function LifeTile({ icon, t, d, rule = false }: { icon: ReactNode; t: string; d: string; rule?: boolean }) {
  return (
    <li className={`flex gap-4 rounded-[24px] p-5 ring-1 ${rule ? "bg-terra/[0.08] ring-terra/25" : "bg-card ring-line"}`}>
      <span
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${rule ? "bg-terra text-paper" : "bg-forest text-sun"}`}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block font-bold tracking-[-0.02em]">{t}</span>
        <span className="mt-1 block text-sm text-ink/70">{d}</span>
      </span>
    </li>
  );
}

export default function ResidentsPage() {
  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur-md">
        <div className="wrap flex h-[72px] items-center justify-between gap-4">
          <Link href="/" aria-label={`${BRAND.name}, home`} className="shrink-0">
            <span className="block sm:hidden">
              <WordmarkMockup size={32} />
            </span>
            <span className="hidden sm:block">
              <WordmarkMockup size={38} />
            </span>
          </Link>
          <nav aria-label="Main" className="flex items-center gap-5 text-sm font-medium sm:gap-7">
            <Link href="/rooms" className="hidden text-ink/70 hover:text-terra md:inline">
              Rooms
            </Link>
            <Link href="/residents" aria-current="page" className="hidden text-ink md:inline">
              For residents
            </Link>
            <Link href="/referral" className="hidden text-ink/70 hover:text-terra md:inline">
              Caseworkers
            </Link>
            <a
              href={BRAND.phoneHref}
              className="whitespace-nowrap rounded-full bg-forest px-5 py-2.5 font-semibold text-paper transition hover:bg-ink"
            >
              Call us
            </a>
          </nav>
        </div>
      </header>

      <main>
        {/* ================= 1 · Hero ================= */}
        <section aria-labelledby="hero-title" className="relative overflow-hidden pb-14 pt-12 lg:pb-20 lg:pt-16">
          <div className="wrap grid items-center gap-14 lg:grid-cols-[1.1fr_.9fr] lg:gap-16">
            <div className="min-w-0">
              <p className="rise eyebrow text-terra">{HERO.eyebrow}</p>
              <h1
                id="hero-title"
                className="mt-5 text-[clamp(2.6rem,7.4vw,6rem)] font-extrabold leading-[0.9] tracking-[-0.055em]"
              >
                <span className="rise block" style={delay(80)}>
                  {HERO.lead}
                </span>
                <span className="rise block text-terra" style={delay(180)}>
                  {HERO.accent}
                </span>
              </h1>
              <p className="rise mt-6 max-w-xl text-lg text-ink/75 sm:text-xl" style={delay(280)}>
                {HERO.line}
              </p>
              <div className="rise mt-8 flex flex-wrap gap-3" style={delay(360)}>
                <a
                  href="#apply"
                  className="group inline-flex items-center gap-2 rounded-full bg-terra px-7 py-4 text-lg font-semibold text-paper transition hover:bg-ink"
                >
                  {HERO.apply}
                  <span className="transition group-hover:translate-x-1" aria-hidden="true">
                    &rarr;
                  </span>
                </a>
                <a
                  href="#rooms"
                  className="inline-flex items-center gap-2 rounded-full px-7 py-4 text-lg font-semibold ring-1 ring-ink/25 transition hover:bg-paper-2"
                >
                  {HERO.rooms}
                </a>
              </div>
            </div>

            {/* the photo in Fortwell's arch, on a sun disc and a forest block */}
            <div className="relative mx-auto w-full max-w-[30rem]">
              <span
                className="absolute -right-4 -top-4 h-32 w-32 rounded-full bg-sun sm:-right-8 sm:-top-8 sm:h-44 sm:w-44"
                aria-hidden="true"
              />
              <span
                className="absolute -bottom-4 -left-4 h-3/5 w-3/5 rounded-[28px] bg-forest sm:-bottom-6 sm:-left-6"
                aria-hidden="true"
              />
              <div className="arch relative aspect-[4/5] overflow-hidden bg-paper-2 shadow-[0_30px_70px_-40px_rgba(22,36,28,.6)]">
                <Image
                  src="/hero/shared-room.webp"
                  alt={HERO.photoAlt}
                  fill
                  priority
                  sizes="(min-width: 1024px) 30rem, 92vw"
                  className="object-cover object-[62%_50%]"
                />
              </div>
              <p className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-card/95 px-4 py-2.5 text-sm font-semibold text-forest shadow-soft">
                <Icon name="bed" className="h-5 w-5" />
                {HERO.photoStamp}
              </p>
            </div>
          </div>

          {/* the three promises */}
          <ul className="wrap mt-14 grid gap-3 md:grid-cols-3 lg:mt-20">
            {HERO.badges.map((b) => {
              const tone = BADGE_TONE[b.tone];
              return (
                <li key={b.big} className={`flex items-start gap-4 rounded-[24px] p-5 sm:p-6 ${tone.box}`}>
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${tone.icon}`}>
                    <Icon name={b.icon} className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[clamp(1.5rem,2.4vw,2.1rem)] font-extrabold leading-none tracking-[-0.045em]">
                      {b.big}
                    </span>
                    <span className={`mt-2 block text-sm font-medium ${tone.small}`}>{b.small}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        {/* ================= 2 · Rooms & price ================= */}
        <section id="rooms" aria-labelledby="rooms-title" className="scroll-mt-20 bg-paper-2 py-16 lg:py-24">
          <div className="wrap">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)]">
              {/* the price is the block's heading */}
              <div className="relative overflow-hidden rounded-[32px] bg-forest p-7 text-paper sm:p-10">
                <span
                  className="arch absolute -bottom-24 -right-16 h-72 w-56 border-[14px] border-paper/[0.07]"
                  aria-hidden="true"
                />
                <p className="flex items-center gap-4 text-xs font-bold uppercase tracking-[0.2em] text-sun">
                  <span className="font-serif text-4xl normal-case italic leading-none tracking-normal" aria-hidden="true">
                    {BLOCKS.rooms.n}
                  </span>
                  {BLOCKS.rooms.label}
                </p>
                <h2 id="rooms-title" className="relative mt-8">
                  <span className="sr-only">{ROOMS.title}</span>
                  <span aria-hidden="true" className="block text-2xl font-bold tracking-[-0.03em] text-paper/85">
                    {ROOMS.lead}
                  </span>
                  <span
                    aria-hidden="true"
                    className="mt-1 flex flex-wrap items-start font-extrabold leading-[0.82] tracking-[-0.065em]"
                  >
                    <span className="text-[clamp(3.5rem,12vw,7.5rem)] lg:text-[clamp(4rem,6.5vw,7.5rem)]">{ROOMS.amount}</span>
                    <span className="ml-1 mt-3 text-3xl tracking-[-0.03em] text-sun sm:text-4xl">{ROOMS.per}</span>
                  </span>
                </h2>
                <p className="relative mt-6 max-w-sm text-lg text-paper/85">{ROOMS.note}</p>
                <a
                  href="#apply"
                  className={`relative mt-8 inline-flex items-center gap-2 rounded-full bg-sun px-6 py-3.5 font-semibold text-ink transition hover:bg-paper ${DARK_FOCUS}`}
                >
                  {HERO.apply}
                  <span aria-hidden="true">&rarr;</span>
                </a>
              </div>

              {/* what the rent covers */}
              <div className="rounded-[32px] bg-card p-7 ring-1 ring-line sm:p-10">
                <h3 className="text-2xl font-bold tracking-[-0.035em]">{ROOMS.includedTitle}</h3>
                <ul className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2">
                  {ROOMS.included.map((x) => (
                    <li key={x.t} className="flex gap-4">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-forest/[0.08] text-forest">
                        <Icon name={x.icon} className="h-5 w-5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block font-bold tracking-[-0.02em]">{x.t}</span>
                        <span className="mt-1 block text-sm text-ink/70">{x.d}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* live open rooms and each one's move-in total (marked sample rooms when CoBunk can't be reached) */}
            <div className="mt-16">
              <h3 className="text-[clamp(1.7rem,3vw,2.4rem)] font-extrabold tracking-[-0.045em]">{ROOMS.openTitle}</h3>
              <p className="mt-3 max-w-2xl text-ink/70">
                <span className="font-semibold text-ink">
                  <RoomsClaim claim="residentsHeading" />
                </span>{" "}
                {ROOMS.openLine}
              </p>
              <div className="mt-8">
                <RoomTags />
              </div>
            </div>

            {/* how to pay */}
            <div className="mt-14 grid gap-6 rounded-[28px] bg-card p-7 ring-1 ring-line sm:p-9 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center lg:gap-12">
              <div className="flex items-center gap-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-terra text-paper">
                  <Icon name="card" className="h-6 w-6" />
                </span>
                <h3 className="text-2xl font-bold tracking-[-0.035em]">{ROOMS.payTitle}</h3>
              </div>
              <div className="min-w-0">
                <ul className="flex flex-wrap gap-2" aria-label="Payment methods">
                  {ROOMS.payMethods.map((m) => (
                    <li key={m} className="rounded-full bg-paper-2 px-4 py-2 text-sm font-semibold">
                      {m}
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-ink/80">{ROOMS.payNote}</p>
                <p className="mt-2 text-sm text-ink/65">{ROOMS.sources}</p>
              </div>
            </div>
          </div>
        </section>

        {/* ================= 3 · Is it a fit ================= */}
        <section id="fit" aria-labelledby="fit-title" className="scroll-mt-20 py-16 lg:py-24">
          <div className="wrap">
            <BlockHead id="fit-title" n={BLOCKS.fit.n} label={BLOCKS.fit.label} title={FIT.title} line={FIT.line} />

            <div className="mt-12 grid gap-4 lg:grid-cols-2">
              <div className="rounded-[32px] bg-card p-7 ring-1 ring-line sm:p-10">
                <div className="flex items-center gap-4">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-forest text-paper">
                    <Icon name="check" className="h-6 w-6" />
                  </span>
                  <h3 className="text-2xl font-bold tracking-[-0.035em]">{FIT.yesTitle}</h3>
                </div>
                <ul className="mt-7 space-y-4">
                  {FIT.yes.map((t) => (
                    <li key={t} className="flex gap-3 text-lg">
                      <Icon name="check" className="mt-1 h-5 w-5 shrink-0 text-forest" />
                      <span className="text-ink/85">{t}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-col rounded-[32px] bg-ink p-6 text-paper sm:p-10">
                <div className="flex items-center gap-4">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-terra text-paper">
                    <Icon name="cross" className="h-6 w-6" />
                  </span>
                  <h3 className="text-2xl font-bold tracking-[-0.035em]">{FIT.noTitle}</h3>
                </div>
                <ul className="mt-7 space-y-4">
                  {FIT.no.map((t) => (
                    <li key={t} className="flex gap-3 text-lg">
                      <Icon name="cross" className="mt-1 h-5 w-5 shrink-0 text-blush" />
                      <span className="text-paper/90">{t}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-6 border-t border-paper/15 pt-5 text-sm text-paper/75">{FIT.housingOnly}</p>
                <div className="mt-auto pt-6">
                  <div className="flex flex-col gap-4 rounded-2xl bg-sun p-4 text-ink sm:flex-row sm:items-center sm:justify-between sm:p-5">
                    <p className="font-semibold">{FIT.unsure}</p>
                    <a
                      href={BRAND.phoneHref}
                      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-ink px-4 py-3 text-center font-semibold text-paper transition hover:bg-forest focus-visible:ring-4 focus-visible:ring-forest"
                    >
                      <Icon name="phone" className="h-4 w-4" />
                      {FIT.call}
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* life in the house: the everyday rhythm, then the four rules */}
            <div className="mt-16">
              <h3 className="text-[clamp(1.7rem,3vw,2.4rem)] font-extrabold tracking-[-0.045em]">{FIT.lifeTitle}</h3>
              <p className="mt-3 max-w-2xl text-ink/70">{FIT.lifeLine}</p>
              <div className="mt-8 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
                <div className="relative min-h-56 overflow-hidden rounded-[24px] bg-paper-2 lg:min-h-0">
                  <Image
                    src="/hero/front-door.webp"
                    alt={FIT.photoAlt}
                    fill
                    sizes="(min-width: 1024px) 25vw, 92vw"
                    className="object-cover object-[70%_50%]"
                  />
                </div>
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {FIT.life.map((x) => (
                    <LifeTile key={x.t} t={x.t} d={x.d} icon={<Icon name={x.icon} className="h-5 w-5" />} />
                  ))}
                  {FIT.rules.map((r) => (
                    <LifeTile key={r.t} rule t={r.t} d={r.d} icon={<Icon name="no" className="h-5 w-5" />} />
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ================= 4 · How it works ================= */}
        <section id="how" aria-labelledby="how-title" className="scroll-mt-20 bg-forest py-16 text-paper lg:py-24">
          <div className="wrap">
            <BlockHead id="how-title" dark n={BLOCKS.how.n} label={BLOCKS.how.label} title={HOW.title} line={HOW.line} />

            <div className="relative mt-14">
              {/* the rail: down the left on phones, across the top on wide screens */}
              <span
                className="absolute bottom-8 left-7 top-8 border-l-2 border-dashed border-paper/30 lg:hidden"
                aria-hidden="true"
              />
              <span
                className="absolute left-7 right-7 top-7 hidden border-t-2 border-dashed border-paper/30 lg:block"
                aria-hidden="true"
              />
              <ol className="relative grid gap-12 lg:grid-cols-4 lg:gap-8">
                {HOW.steps.map((s, i) => (
                  <li key={s.t} className="relative pl-[5.25rem] lg:pl-0">
                    <span className="absolute left-0 top-0 grid h-14 w-14 place-items-center rounded-full bg-sun text-ink ring-8 ring-forest lg:static">
                      <Icon name={s.icon} className="h-6 w-6" />
                    </span>
                    <p
                      className="font-serif text-[clamp(3.5rem,6vw,5rem)] italic leading-[0.8] text-paper/25 lg:mt-8"
                      aria-hidden="true"
                    >
                      {String(i + 1).padStart(2, "0")}
                    </p>
                    <h3 className="mt-3 text-2xl font-bold tracking-[-0.035em]">
                      <span className="sr-only">Step {i + 1}: </span>
                      {s.t}
                    </h3>
                    <p className="mt-2 max-w-sm text-paper/80">{s.d}</p>
                    <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-paper/10 px-3.5 py-1.5 text-sm font-semibold text-sun">
                      <Icon name="clock" className="h-4 w-4" />
                      {s.when}
                    </p>
                  </li>
                ))}
              </ol>
            </div>

            <a
              href="#apply"
              className={`group mt-14 inline-flex items-center gap-2 rounded-full bg-sun px-7 py-4 text-lg font-semibold text-ink transition hover:bg-paper ${DARK_FOCUS}`}
            >
              {HOW.cta}
              <span className="transition group-hover:translate-x-1" aria-hidden="true">
                &rarr;
              </span>
            </a>
          </div>
        </section>

        {/* ================= 5 · Apply ================= */}
        <section id="apply" aria-labelledby="apply-title" className="scroll-mt-20 py-16 lg:py-24">
          <div className="wrap">
            <BlockHead
              id="apply-title"
              n={BLOCKS.apply.n}
              label={BLOCKS.apply.label}
              title={APPLY.title}
              line={APPLY.line}
            />
            <ul className="mt-6 flex flex-wrap gap-2">
              {APPLY.chips.map((t) => (
                <li key={t} className="flex items-center gap-2 rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line">
                  <Icon name="check" className="h-4 w-4 text-forest" />
                  {t}
                </li>
              ))}
            </ul>

            <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
              <div className="min-w-0">
                <ResidentApplication />
              </div>

              <aside id="contact" aria-label="Contact us and quick answers" className="min-w-0 scroll-mt-24 space-y-4">
                <div className="rounded-[28px] bg-ink p-6 text-paper sm:p-7">
                  <p className="text-xl font-bold tracking-[-0.03em]">{APPLY.talkTitle}</p>
                  <p className="mt-2 text-paper/80">{APPLY.talkLine}</p>
                  <div className="mt-5 grid gap-2">
                    <a
                      href={BRAND.phoneHref}
                      className={`flex items-center justify-center gap-2 rounded-full bg-sun px-4 py-3 text-center font-semibold text-ink transition hover:bg-paper ${DARK_FOCUS}`}
                    >
                      <Icon name="phone" className="h-4 w-4" />
                      Call {BRAND.phone}
                    </a>
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={BRAND.smsHref}
                        className={`flex items-center justify-center gap-2 rounded-full px-4 py-3 font-semibold ring-1 ring-paper/35 transition hover:bg-paper/10 ${DARK_FOCUS}`}
                      >
                        <Icon name="chat" className="h-4 w-4" />
                        Text
                      </a>
                      <a
                        href={`mailto:${BRAND.email}`}
                        className={`flex items-center justify-center gap-2 rounded-full px-4 py-3 font-semibold ring-1 ring-paper/35 transition hover:bg-paper/10 ${DARK_FOCUS}`}
                      >
                        <Icon name="mail" className="h-4 w-4" />
                        Email
                      </a>
                    </div>
                  </div>
                  <p className="mt-5 flex items-start gap-3 border-t border-paper/15 pt-5 text-sm">
                    <Icon name="clock" className="mt-0.5 h-4 w-4 shrink-0 text-sun" />
                    <span>
                      <span className="font-semibold">{APPLY.hoursLabel}:</span> {APPLY.hours}
                      <span className="mt-0.5 block text-paper/70">{BRAND.replyPromise}</span>
                    </span>
                  </p>
                </div>

                <div className="rounded-[28px] bg-card p-6 ring-1 ring-line sm:p-7">
                  <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-terra">{APPLY.faqTitle}</p>
                  <Faq items={APPLY.faq} />
                </div>
              </aside>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <SiloLinks className="wrap border-b border-line py-10" />
        <div className="wrap grid gap-6 py-10 text-sm text-muted md:grid-cols-[1fr_auto] md:items-start">
          <nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Legal">
            <span>© 2026 {BRAND.legalName}</span>
            <Link href="/privacy" className="hover:text-ink">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-ink">
              Terms of Service
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
