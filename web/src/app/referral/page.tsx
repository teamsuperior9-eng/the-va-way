import type { Metadata } from "next";
import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import SiloLinks from "@/components/seo/SiloLinks";
import { WordmarkMockup } from "@/components/brand";
import { DoorwayMark } from "@/components/logos";
import { Reveal } from "@/components/motion";
import ReferralForm from "@/components/ReferralForm";
import Icon, { type IconName } from "@/components/referral/Icon";
import { HOUSE } from "@/content/house";
import { REFERRAL as R } from "@/content/referral";
import { BRAND, FUNDING, NOT_A_FIT, PARTNER_TYPES } from "@/content/site";
import { pageMeta } from "@/content/seo";

const TITLE = "Submit a referral";
const DESCRIPTION = `Caseworkers, hospitals, shelters, reentry and veteran programs: refer a client to a furnished room in ${BRAND.area}. We call you back within one business day.`;

export const metadata: Metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: "/referral" });

// The caseworkers page, five blocks top to bottom: the promises, what it costs and who pays, who it's for,
// how it goes (with the tour), and the referral form. Words live in content/referral.ts; facts in house.ts and site.ts.

/** True when the referral form can send: the same two CoBunk settings ReferralForm checks. Otherwise it shows ReachUs,
 *  which already has call, text and email, so the side panel leaves those out. */
function formLive() {
  if (!process.env.NEXT_PUBLIC_REFERRAL_ENDPOINT) return false;
  try {
    return /\/form\/[A-Za-z0-9_-]{1,80}\/?$/.test(new URL(process.env.NEXT_PUBLIC_CONTACT_FORM_URL ?? "").pathname);
  } catch {
    return false;
  }
}

const BLOCKS = 5;

/** The site's focus ring is terracotta; on the dark color blocks it turns sun so it stays easy to see. */
const ON_DARK = "focus-visible:outline-sun!";

const PROMISES: { key: keyof typeof HOUSE.promises; icon: IconName; tile: string; chip: string; small: string }[] = [
  { key: "reply", icon: "message", tile: "bg-sun text-ink", chip: "bg-ink text-sun", small: "text-ink/80" },
  { key: "placement", icon: "key", tile: "bg-card text-ink", chip: "bg-forest text-paper", small: "text-ink/75" },
  { key: "weekly", icon: "calendar", tile: "bg-terra-2 text-paper", chip: "bg-paper text-terra-2", small: "text-paper/90" },
];

const STEP_CHIPS = ["bg-forest text-paper", "bg-terra-2 text-paper", "bg-sun text-ink", "bg-ink text-sun"];

const H2 = "mt-5 text-[clamp(2.2rem,5.2vw,4.25rem)] font-extrabold leading-[0.95] tracking-[-0.05em]";
const ACCENT = "font-serif font-normal italic tracking-[-0.02em]";
const BTN = "group inline-flex items-center justify-center gap-2 rounded-full px-6 py-3.5 font-semibold transition";

const pad = (n: number) => String(n).padStart(2, "0");
const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/** "02 / 05  Rates & funding": where this block sits in the page's sequence. */
function Kicker({ n, dark, children }: { n: number; dark?: boolean; children: ReactNode }) {
  return (
    <p className="flex flex-wrap items-center gap-3 text-xs font-bold uppercase tracking-[0.18em]">
      <span className={`inline-flex h-9 items-center rounded-full px-3 font-mono tracking-normal ${dark ? "bg-sun text-ink" : "bg-ink text-paper"}`}>
        {pad(n)}
        <span className="opacity-60" aria-hidden="true">
          &nbsp;/&nbsp;{pad(BLOCKS)}
        </span>
      </span>
      <span className={dark ? "text-paper/90" : "text-terra-2"}>{children}</span>
      <span className="h-px w-16 bg-current opacity-25" aria-hidden="true" />
    </p>
  );
}

function IconDot({ name, className }: { name: IconName; className: string }) {
  return (
    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${className}`}>
      <Icon name={name} />
    </span>
  );
}

function AsideRow({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-4 py-6">
      <IconDot name={icon} className="bg-paper-2 text-forest" />
      <div className="min-w-0">
        <h3 className="text-lg font-bold tracking-[-0.03em]">{title}</h3>
        <p className="mt-1 text-ink/75">{children}</p>
      </div>
    </div>
  );
}

export default function ReferralPage() {
  const live = formLive();
  const direct: { icon: IconName; label: string; href: string }[] = [
    { icon: "phone", label: `Call ${BRAND.phone}`, href: BRAND.phoneHref },
    { icon: "sms", label: "Text us", href: BRAND.smsHref },
    { icon: "mail", label: BRAND.email, href: `mailto:${BRAND.email}?subject=${encodeURIComponent("Referral")}` },
  ];

  return (
    <div className="min-h-screen overflow-x-clip bg-paper text-ink">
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
            <Link href="/residents" className="hidden text-ink/70 hover:text-terra md:inline">
              For residents
            </Link>
            <Link href="/referral" aria-current="page" className="hidden text-ink md:inline">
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
        {/* 1. Hero: the ask, and the three promises as big numbers */}
        <section aria-labelledby="hero-title" className="relative isolate overflow-hidden bg-forest text-paper">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden lg:block">
            <div className="arch absolute -right-28 top-12 h-[36rem] w-[28rem] bg-forest-2/70" />
            <div className="arch absolute -right-4 top-44 h-[24rem] w-[18rem] ring-1 ring-paper/15" />
            <div className="absolute right-[16%] top-24 h-24 w-24 rounded-full bg-sun" />
          </div>
          <div className="wrap py-12 sm:py-16 lg:py-24">
            <Link href="/" className={`inline-block text-sm font-semibold text-paper/85 hover:text-paper ${ON_DARK}`}>
              &larr; Back to the site
            </Link>
            <div className="rise mt-8">
              <Kicker n={1} dark>
                {R.hero.eyebrow}
              </Kicker>
            </div>
            <h1
              id="hero-title"
              className="rise mt-6 max-w-[15ch] text-[clamp(2.6rem,8vw,6.6rem)] font-extrabold leading-[0.92] tracking-[-0.055em]"
              style={delay(80)}
            >
              {R.hero.title} <span className={`${ACCENT} text-sun`}>{R.hero.accent}</span>
            </h1>
            <p className="rise mt-6 max-w-2xl text-lg text-paper/85 sm:text-xl" style={delay(160)}>
              {R.hero.line}
            </p>
            <div className="rise mt-8 flex flex-wrap gap-3" style={delay(240)}>
              <a href="#referral" className={`${BTN} bg-sun text-ink hover:bg-paper ${ON_DARK}`}>
                {R.hero.primary}
                <Icon name="arrow" className="h-5 w-5 transition group-hover:translate-x-1" />
              </a>
              <a href="#tour" className={`${BTN} text-paper ring-1 ring-paper/50 hover:bg-paper/10 ${ON_DARK}`}>
                {R.hero.secondary}
                <Icon name="calendar" className="h-5 w-5" />
              </a>
            </div>

            <ul className="rise mt-12 grid gap-3 sm:grid-cols-3 lg:mt-16" style={delay(320)}>
              {PROMISES.map((p) => {
                const promise = HOUSE.promises[p.key];
                return (
                  <li key={p.key} className={`flex min-w-0 flex-col rounded-[28px] p-6 sm:p-7 ${p.tile}`}>
                    <span className={`grid h-12 w-12 place-items-center rounded-full ${p.chip}`}>
                      <Icon name={p.icon} className="h-6 w-6" />
                    </span>
                    <span className="mt-8 block text-[clamp(2rem,3.6vw,3.1rem)] font-extrabold leading-[0.95] tracking-[-0.05em]">
                      {promise.big}
                    </span>
                    <span className={`mt-3 block text-base font-medium ${p.small}`}>{promise.small}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* 2. Rates & funding */}
        <section aria-labelledby="rates-title" className="py-16 lg:py-24">
          <div className="wrap">
            <Kicker n={2}>{R.rates.eyebrow}</Kicker>
            <div className="mt-8 grid gap-4 lg:grid-cols-12">
              <Reveal className="relative isolate overflow-hidden rounded-[32px] bg-sun p-6 sm:p-10 lg:col-span-5">
                <Icon name="coin" strokeWidth={1.2} className="absolute -bottom-10 -right-10 -z-10 h-56 w-56 text-ink/10" />
                <h2 id="rates-title">
                  <span className="block text-xl font-bold tracking-[-0.02em]">{R.rates.from}</span>
                  <span className="mt-2 block text-[clamp(3.5rem,12vw,7.5rem)] lg:text-[clamp(4rem,6.5vw,7.5rem)] font-extrabold leading-[0.85] tracking-[-0.06em]">
                    ${HOUSE.fromMonthly}
                    <span className="text-[0.28em] font-bold tracking-[-0.02em]">{R.rates.per}</span>
                  </span>
                </h2>
                <p className="mt-6 max-w-md text-lg font-medium text-ink/85">{HOUSE.priceNote}</p>
                <p className="mt-6 inline-flex items-center gap-2.5 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-paper">
                  <Icon name="users" className="h-4 w-4 shrink-0 text-sun" />
                  {HOUSE.partnerRates}
                </p>
              </Reveal>

              <div className="grid min-w-0 gap-4 lg:col-span-7">
                <Reveal delay={0.08} className="rounded-[32px] bg-card p-6 ring-1 ring-line sm:p-9">
                  <h3 className="flex items-center gap-3 text-2xl font-bold">
                    <IconDot name="coin" className="bg-forest text-paper" />
                    {R.rates.payersTitle}
                  </h3>
                  <ul className="mt-6 flex flex-wrap gap-2">
                    {FUNDING.map((f) => (
                      <li key={f} className="rounded-full bg-paper px-3.5 py-1.5 text-sm font-medium ring-1 ring-line">
                        {f}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-5 text-sm">
                    <span className="font-semibold text-muted">{R.rates.payBy}</span>
                    {HOUSE.payMethods.map((m) => (
                      <span key={m} className="rounded-md bg-paper-2 px-2.5 py-1 font-mono text-xs font-medium">
                        {m}
                      </span>
                    ))}
                  </p>
                </Reveal>
                <Reveal delay={0.16} className="flex flex-col gap-5 rounded-[32px] bg-sky p-6 sm:flex-row sm:items-center sm:p-9">
                  <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-ink text-sun">
                    <Icon name="doc" className="h-8 w-8" />
                  </span>
                  <div>
                    <h3 className="text-2xl font-bold">{R.rates.paperworkTitle}</h3>
                    <p className="mt-2 text-ink/80">{R.rates.paperwork}</p>
                  </div>
                </Reveal>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Who we serve, and who isn't a fit */}
        <section aria-labelledby="fit-title" className="bg-paper-2 py-16 lg:py-24">
          <div className="wrap">
            <Kicker n={3}>{R.fit.eyebrow}</Kicker>
            <h2 id="fit-title" className={H2}>
              {R.fit.title} <span className={`${ACCENT} text-terra-2`}>{R.fit.accent}</span>
            </h2>

            <div className="mt-10 grid gap-4 lg:grid-cols-2">
              <Reveal className="rounded-[32px] bg-card p-6 ring-1 ring-line sm:p-9">
                <h3 className="flex items-center gap-3 text-2xl font-bold">
                  <IconDot name="check" className="bg-forest text-paper" />
                  {R.fit.workWith}
                </h3>
                <ul className="mt-6 flex flex-wrap gap-2">
                  {PARTNER_TYPES.map((p) => (
                    <li key={p.t} className="inline-flex items-center gap-1.5 rounded-full bg-paper px-3.5 py-2 text-sm font-medium ring-1 ring-line">
                      <Icon name="check" strokeWidth={2.4} className="h-3.5 w-3.5 shrink-0 text-forest" />
                      {p.t}
                    </li>
                  ))}
                </ul>
                <h3 className="mt-8 text-sm font-bold uppercase tracking-[0.16em] text-terra-2">{R.fit.alsoServe}</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {HOUSE.alsoServe.map((a) => (
                    <li key={a} className="rounded-full bg-forest px-4 py-2 text-sm font-semibold text-paper">
                      {a}
                    </li>
                  ))}
                </ul>
              </Reveal>

              <Reveal delay={0.08} className="flex flex-col rounded-[32px] bg-ink p-6 text-paper sm:p-9">
                <h3 className="flex items-center gap-3 text-2xl font-bold">
                  <IconDot name="x" className="bg-terra-2 text-paper" />
                  {R.fit.notAFit}
                </h3>
                <ul className="mt-6 space-y-3">
                  {HOUSE.notAFit.map((n) => (
                    <li key={n} className="flex gap-3 text-lg">
                      <Icon name="x" strokeWidth={2.4} className="mt-1.5 h-4 w-4 shrink-0 text-sun" />
                      {n}
                    </li>
                  ))}
                </ul>
                <div className="mt-8 flex flex-col gap-4 border-t border-paper/15 pt-6 sm:flex-row sm:items-center sm:justify-between lg:mt-auto">
                  <p className="text-paper/85">{HOUSE.notAFitNote}</p>
                  <a href={BRAND.phoneHref} className={`${BTN} shrink-0 bg-sun text-ink hover:bg-paper ${ON_DARK}`}>
                    <Icon name="phone" />
                    {R.fit.callFirst}
                  </a>
                </div>
              </Reveal>
            </div>

            <Reveal className="mt-4 grid gap-6 rounded-[32px] bg-sky p-6 sm:p-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-center">
              <div>
                <h3 className="flex items-center gap-3 text-2xl font-bold">
                  <IconDot name="home" className="bg-ink text-sky" />
                  {R.fit.careTitle}
                </h3>
                <p className="mt-3 text-ink/80">{R.fit.careNote}</p>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {NOT_A_FIT.map((n) => (
                  <li key={n} className="flex gap-2.5 rounded-2xl bg-white/70 p-4 text-sm font-medium">
                    <Icon name="x" strokeWidth={2.4} className="mt-0.5 h-4 w-4 shrink-0 text-terra-2" />
                    {n}
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </section>

        {/* 4. How it works, and the tour */}
        <section aria-labelledby="how-title" className="py-16 lg:py-24">
          <div className="wrap">
            <Kicker n={4}>{R.how.eyebrow}</Kicker>
            <h2 id="how-title" className={H2}>
              {R.how.title} <span className={`${ACCENT} text-terra`}>{R.how.accent}</span>
            </h2>

            <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {R.how.steps.map((s, i) => (
                <li key={s.t} className="relative">
                  <Reveal delay={i * 0.08} className="flex h-full flex-col rounded-[28px] bg-card p-6 ring-1 ring-line sm:p-7">
                    {/* the bar fills a quarter more with every step */}
                    <span className="block h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
                      <span className="block h-full rounded-full bg-terra" style={{ width: `${((i + 1) / R.how.steps.length) * 100}%` }} />
                    </span>
                    <span className="mt-6 flex items-start justify-between gap-4">
                      <span className="font-serif text-[clamp(4rem,6vw,5.5rem)] italic leading-[0.8] text-terra" aria-hidden="true">
                        {pad(i + 1)}
                      </span>
                      <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full ${STEP_CHIPS[i % STEP_CHIPS.length]}`}>
                        <Icon name={s.icon} className="h-6 w-6" />
                      </span>
                    </span>
                    <h3 className="mt-6 text-xl font-bold tracking-[-0.03em]">
                      <span className="sr-only">Step {i + 1}: </span>
                      {s.t}
                    </h3>
                    <p className="mt-2 text-ink/75">{s.d}</p>
                  </Reveal>
                  {i < R.how.steps.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className="absolute -right-[22px] top-1/2 z-10 hidden h-7 w-7 -translate-y-1/2 place-items-center rounded-full bg-sun text-ink shadow-soft lg:grid"
                    >
                      <Icon name="arrow" strokeWidth={2.4} className="h-4 w-4" />
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>

            <div
              id="tour"
              className="relative isolate mt-4 grid scroll-mt-24 gap-8 overflow-hidden rounded-[32px] bg-forest p-6 text-paper sm:p-10 md:grid-cols-[auto_minmax(0,1fr)] md:items-center lg:p-12"
            >
              <div aria-hidden="true" className="arch absolute -right-16 -top-10 -z-10 h-72 w-56 bg-forest-2/70" />
              <div aria-hidden="true" className="w-fit rounded-[28px] bg-ink/25 p-5">
                <DoorwayMark size={110} tone="paper" inner="key" />
              </div>
              <div className="min-w-0">
                <h3 className="text-[clamp(2rem,4vw,3.2rem)] font-extrabold leading-[0.95] tracking-[-0.05em]">{HOUSE.tour.title}</h3>
                <p className="mt-4 max-w-xl text-lg text-paper/85">{HOUSE.tour.d}</p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <a href={BRAND.phoneHref} className={`${BTN} bg-sun text-ink hover:bg-paper ${ON_DARK}`}>
                    <Icon name="phone" />
                    {R.how.call}
                  </a>
                  <a href={BRAND.smsHref} className={`${BTN} text-paper ring-1 ring-paper/50 hover:bg-paper/10 ${ON_DARK}`}>
                    <Icon name="sms" />
                    {R.how.text}
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. The referral form, with a slim side panel */}
        <section id="referral" aria-labelledby="referral-title" className="scroll-mt-20 border-t border-line bg-paper-2/60 py-16 lg:py-24">
          <div className="wrap">
            <Kicker n={5}>{R.form.eyebrow}</Kicker>
            <h2 id="referral-title" className={H2}>
              {R.form.title} <span className={`${ACCENT} text-terra`}>{R.form.accent}</span>
            </h2>
            <p className="mt-5 flex items-start gap-2 text-lg font-medium text-ink/80">
              <Icon name="check" strokeWidth={2.4} className="mt-1 h-5 w-5 shrink-0 text-forest" />
              {R.form.line}
            </p>
            <p className="mt-2 flex items-start gap-2 text-lg font-medium text-ink/80">
              <Icon name="check" strokeWidth={2.4} className="mt-1 h-5 w-5 shrink-0 text-forest" />
              {R.form.full}
            </p>

            <div className="mt-10 grid gap-6 lg:grid-cols-12 lg:gap-8">
              <div className="min-w-0 lg:col-span-8">
                <ReferralForm />
              </div>

              <aside aria-label="Other ways to reach us" className="space-y-4 lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
                {live ? (
                  <div className="rounded-[28px] bg-forest p-6 text-paper sm:p-7">
                    <h3 className="text-xl font-bold tracking-[-0.03em]">{R.form.directTitle}</h3>
                    <ul className="mt-5 space-y-2">
                      {direct.map((c) => (
                        <li key={c.icon}>
                          <a
                            href={c.href}
                            className={`flex items-center gap-3 rounded-2xl bg-paper/10 px-4 py-3 font-semibold transition hover:bg-paper/20 ${ON_DARK}`}
                          >
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sun text-ink">
                              <Icon name={c.icon} className="h-[18px] w-[18px]" />
                            </span>
                            <span className="min-w-0 break-all">{c.label}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="divide-y divide-line rounded-[28px] bg-card px-6 ring-1 ring-line sm:px-7">
                  <AsideRow icon="clock" title={R.form.hoursTitle}>
                    {HOUSE.hours}. {BRAND.replyPromise}
                  </AsideRow>
                  <AsideRow icon="calendar" title={R.form.weeklyTitle}>
                    {live ? R.form.weeklyLive : R.form.weeklyAsk}
                  </AsideRow>
                </div>
              </aside>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-card">
        <SiloLinks className="wrap border-b border-line py-10" />
        <div className="wrap flex flex-col gap-4 py-10 text-sm text-muted md:flex-row md:items-center md:justify-between">
          <nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Footer">
            <Link href="/referral" aria-current="page" className="font-semibold text-ink">
              {R.footerLabel}
            </Link>
            <Link href="/residents" className="hover:text-ink">
              For residents
            </Link>
            <Link href="/rooms" className="hover:text-ink">
              Rooms
            </Link>
            <Link href="/privacy" className="hover:text-ink">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-ink">
              Terms of Service
            </Link>
          </nav>
          <span>© 2026 {BRAND.legalName}</span>
        </div>
      </footer>
    </div>
  );
}
