import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { WordmarkInline } from "@/components/brand";
import CtaStrip from "@/components/CtaStrip";
import ResidentApplication from "@/components/ResidentApplication";
import RoomTags, { RoomsClaim } from "@/components/RoomTags";
import {
  BRAND, FUNDING, HOUSE_RULES, INCLUDED, NOT_A_FIT, NOT_A_FIT_NOTE, RESIDENT_FAQ, RESIDENT_QUALIFY, STEPS,
} from "@/content/site";
import { pageMeta } from "@/content/seo";

const TITLE = "For residents";
const DESCRIPTION = `Furnished rooms in shared, managed houses in ${BRAND.area}. One weekly price covers the room, the utilities and the Wi-Fi. Apply online, and we answer every application.`;

export const metadata: Metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: "/residents" });

/** The page's own jump bar: the seven things people come here for, in the order they ask them. */
const JUMP = [
  { href: "#rooms", label: "What's open" },
  { href: "#included", label: "What's included" },
  { href: "#qualify", label: "Do I qualify?" },
  { href: "#how", label: "How it works" },
  { href: "#house", label: "In the house" },
  { href: "#questions", label: "Questions" },
  { href: "#apply", label: "Apply" },
];

const ENTRY = [
  { t: "Emergencies", d: "If there's a fire, a flood or someone is hurt, we go in. We tell you after, in writing." },
  { t: "A repair you asked for", d: "You send it from your phone, we arrange a time, and we knock." },
  { t: "A routine check", d: "With written notice, never more than once a month, and never without it." },
];

export default function ResidentsPage() {
  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur-md">
        <div className="wrap flex h-[72px] items-center justify-between gap-4">
          <Link href="/" aria-label={`${BRAND.name}, home`} className="shrink-0">
            <span className="block sm:hidden">
              <WordmarkInline size={32} />
            </span>
            <span className="hidden sm:block">
              <WordmarkInline size={38} />
            </span>
          </Link>
          <nav aria-label="Main" className="flex items-center gap-5 text-sm font-medium sm:gap-7">
            <Link href="/#rooms" className="hidden text-ink/70 hover:text-terra md:inline">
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
        {/* ---------- hero ---------- */}
        <section className="bg-paper pb-4 pt-14 lg:pt-20">
          <div className="wrap grid items-center gap-10 lg:grid-cols-[1.05fr_.95fr] lg:gap-14">
            <div>
              <p className="eyebrow text-terra">For residents · {BRAND.area}</p>
              <h1 className="mt-4 text-[clamp(2.9rem,7vw,5.6rem)] font-bold leading-[0.88] tracking-[-0.055em]">
                Move in this week.
                <br />
                Bring a <span className="text-terra">bag.</span>
              </h1>
              <p className="mt-6 max-w-xl text-xl text-ink/75">
                A furnished room of your own in a shared, managed house. One weekly price covers the room, the power,
                the Wi-Fi and the laundry — and there are no bills in your name.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a
                  href="#apply"
                  className="group inline-flex items-center gap-2 rounded-full bg-terra px-7 py-4 text-lg font-semibold text-paper transition hover:bg-ink"
                >
                  Apply now
                  <span className="transition group-hover:translate-x-1" aria-hidden="true">&rarr;</span>
                </a>
                <a
                  href="#rooms"
                  className="rounded-full px-7 py-4 text-lg font-semibold ring-1 ring-line transition hover:bg-paper-2"
                >
                  See what it costs
                </a>
              </div>
              <ul className="mt-7 flex flex-wrap gap-2">
                {["Furnished on day one", "One weekly price", "Week to week"].map((t) => (
                  <li key={t} className="flex items-center gap-2 rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line">
                    <span className="grid h-4 w-4 place-items-center rounded-full bg-forest text-[9px] text-paper" aria-hidden="true">
                      ✓
                    </span>
                    {t}
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative">
              <div className="relative aspect-[4/5] overflow-hidden rounded-[220px_220px_24px_24px] bg-paper-2">
                <Image
                  src="/hero/shared-room.webp"
                  alt="A shared bedroom at a Fortwell house: two made beds, a dresser and a window"
                  fill
                  priority
                  sizes="(min-width: 1024px) 45vw, 100vw"
                  className="object-cover"
                />
              </div>
              <p className="absolute bottom-5 left-5 right-5 flex items-center justify-between gap-3 rounded-2xl bg-white/95 px-4 py-3 text-sm font-medium shadow-sm">
                <RoomsClaim live="Every room, straight from our records" sample="Room details and move-in totals" />
                <span className="text-xs text-muted">
                  <RoomsClaim live="Updated live" sample="Sample rooms" />
                </span>
              </p>
            </div>
          </div>
        </section>

        {/* ---------- jump bar ---------- */}
        <nav
          aria-label="On this page"
          className="sticky top-[72px] z-30 border-y border-line bg-paper/95 backdrop-blur-md"
        >
          <div className="wrap flex gap-6 overflow-x-auto py-3 text-sm font-medium whitespace-nowrap">
            {JUMP.map((j) => (
              <a key={j.href} href={j.href} className="text-ink/70 transition hover:text-terra">
                {j.label}
              </a>
            ))}
          </div>
        </nav>

        {/* ---------- what's open ---------- */}
        <section id="rooms" className="scroll-mt-32 py-16 lg:py-20">
          <div className="wrap">
            <p className="eyebrow text-terra">What&rsquo;s open</p>
            <h2 className="mt-3 max-w-3xl text-[clamp(2.2rem,4.5vw,3.6rem)] font-bold leading-[0.95] tracking-[-0.05em]">
              <RoomsClaim live="Real rooms, real totals." sample="Sample rooms, real totals." />
            </h2>
            <p className="mt-4 max-w-2xl text-lg text-ink/70">
              Pick a room and see the exact move-in total: the first week, the one-time move-in fee and the deposit.
              No application fee, nothing added at signing.
            </p>
            <div className="mt-10">
              <RoomTags />
            </div>
          </div>
        </section>

        {/* ---------- what's included ---------- */}
        <section id="included" className="scroll-mt-32 bg-paper-2 py-16 lg:py-20">
          <div className="wrap">
            <p className="eyebrow text-terra">What&rsquo;s included</p>
            <h2 className="mt-3 max-w-3xl text-[clamp(2.2rem,4.5vw,3.6rem)] font-bold leading-[0.95] tracking-[-0.05em]">
              Everything in the room, and nothing in your name.
            </h2>
            <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {INCLUDED.map((x) => (
                <li key={x.t} className="rounded-[24px] bg-card p-6 ring-1 ring-line">
                  <p className="text-lg font-bold tracking-[-0.03em]">{x.t}</p>
                  <p className="mt-2 text-ink/70">{x.d}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------- do I qualify ---------- */}
        <section id="qualify" className="scroll-mt-32 py-16 lg:py-20">
          <div className="wrap grid gap-8 lg:grid-cols-2">
            <div className="rounded-[28px] bg-card p-7 ring-1 ring-line sm:p-9">
              <h2 className="text-2xl font-bold tracking-[-0.035em]">You qualify if you</h2>
              <ul className="mt-5 space-y-3">
                {RESIDENT_QUALIFY.map((t) => (
                  <li key={t} className="flex gap-3">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-forest text-[10px] text-paper" aria-hidden="true">
                      ✓
                    </span>
                    <span className="text-ink/85">{t}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-6 border-t border-line pt-5 text-sm text-ink/65">
                Everyone applies the same way and is judged against the same written criteria. If something in your
                application needs explaining, tell us — we read the whole thing.
              </p>
            </div>

            <div className="rounded-[28px] bg-ink p-7 text-paper sm:p-9">
              <h2 className="text-2xl font-bold tracking-[-0.035em]">We&rsquo;re not set up for</h2>
              <ul className="mt-5 space-y-3">
                {NOT_A_FIT.map((t) => (
                  <li key={t} className="flex gap-3 text-paper/85">
                    <span className="mt-0.5 text-terra" aria-hidden="true">✕</span>
                    {t}
                  </li>
                ))}
              </ul>
              <p className="mt-6 border-t border-paper/15 pt-5 text-sm text-paper/70">{NOT_A_FIT_NOTE}</p>
            </div>
          </div>
        </section>

        {/* ---------- how it works ---------- */}
        <section id="how" className="scroll-mt-32 bg-paper-2 py-16 lg:py-20">
          <div className="wrap">
            <p className="eyebrow text-terra">How it works</p>
            <h2 className="mt-3 max-w-3xl text-[clamp(2.2rem,4.5vw,3.6rem)] font-bold leading-[0.95] tracking-[-0.05em]">
              Four steps, and most of them are ours.
            </h2>
            <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s, i) => (
                <li key={s.t} className="rounded-[24px] bg-card p-6 ring-1 ring-line">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-terra font-mono text-sm font-bold text-paper">
                    {i + 1}
                  </span>
                  <p className="mt-4 text-lg font-bold tracking-[-0.03em]">{s.t}</p>
                  <p className="mt-2 text-ink/70">{s.d}</p>
                  <p className="mt-4 font-mono text-xs uppercase tracking-[0.14em] text-muted">{s.when}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---------- in the house ---------- */}
        <section id="house" className="scroll-mt-32 py-16 lg:py-20">
          <div className="wrap grid gap-8 lg:grid-cols-[1fr_1fr]">
            <div>
              <p className="eyebrow text-terra">In the house</p>
              <h2 className="mt-3 text-[clamp(2.2rem,4.5vw,3.4rem)] font-bold leading-[0.95] tracking-[-0.05em]">
                Four rules, kept simple.
              </h2>
              <ul className="mt-8 divide-y divide-line border-y border-line">
                {HOUSE_RULES.map((r) => (
                  <li key={r.t} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4">
                    <p className="font-semibold">{r.t}</p>
                    <p className="text-sm text-ink/65">{r.d}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-sm text-ink/65">
                Every resident gets the full rules in writing before signing, and the same rules apply to everyone in
                the house.
              </p>
            </div>

            <div className="rounded-[28px] bg-forest p-7 text-paper sm:p-9">
              <p className="eyebrow text-sun">Privacy</p>
              <h2 className="mt-3 text-3xl font-bold tracking-[-0.04em]">Your room is yours.</h2>
              <ul className="mt-6 space-y-5">
                {ENTRY.map((e) => (
                  <li key={e.t}>
                    <p className="font-semibold">{e.t}</p>
                    <p className="mt-1 text-sm text-paper/75">{e.d}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-7 border-t border-paper/20 pt-5 text-sm text-paper/70">
                Your key is yours. Nobody else in the house has a copy.
              </p>
            </div>
          </div>

          <div className="wrap mt-12">
            <p className="text-sm font-semibold text-ink/60">Ways to pay</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {FUNDING.map((f) => (
                <li key={f} className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line">
                  {f}
                </li>
              ))}
            </ul>
            <p className="mt-4 max-w-2xl text-sm text-ink/65">
              Every lawful source of income is accepted, and we send a program or an employer the paperwork they need,
              on time.
            </p>
          </div>
        </section>

        {/* ---------- questions ---------- */}
        <section id="questions" className="scroll-mt-32 bg-paper-2 py-16 lg:py-20">
          <div className="wrap">
            <p className="eyebrow text-terra">Questions</p>
            <h2 className="mt-3 max-w-3xl text-[clamp(2.2rem,4.5vw,3.6rem)] font-bold leading-[0.95] tracking-[-0.05em]">
              The six we get asked most.
            </h2>
            <div className="mt-8 max-w-3xl divide-y divide-line border-y border-line">
              {RESIDENT_FAQ.map((f) => (
                <details key={f.q} className="group py-5">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-6 text-lg font-semibold tracking-[-0.02em]">
                    {f.q}
                    <span className="mt-0.5 shrink-0 text-terra transition group-open:rotate-45" aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <p className="mt-3 max-w-2xl text-ink/70">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- apply ---------- */}
        <section id="apply" className="scroll-mt-32 py-16 lg:py-20">
          <div className="wrap">
            <p className="eyebrow text-terra">Apply now</p>
            <h2 className="mt-3 max-w-3xl text-[clamp(2.4rem,5vw,4rem)] font-bold leading-[0.92] tracking-[-0.05em]">
              Take the first step today.
            </h2>
            <p className="mt-4 max-w-2xl text-lg text-ink/70">
              Apply below or call us. {BRAND.replyPromise} Most people go from application to move-in inside a
              week.
            </p>
            <ul className="mt-6 flex flex-wrap gap-2">
              {["About 6 minutes", "Six short steps", "No account needed"].map((t) => (
                <li key={t} className="flex items-center gap-2 rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line">
                  <span className="grid h-4 w-4 place-items-center rounded-full bg-forest text-[9px] text-paper" aria-hidden="true">
                    ✓
                  </span>
                  {t}
                </li>
              ))}
            </ul>

            <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
              <ResidentApplication />

              <aside id="contact" className="scroll-mt-32 space-y-4 lg:sticky lg:top-32 lg:self-start">
                <div className="rounded-[28px] bg-card p-7 ring-1 ring-line">
                  <p className="text-xl font-bold tracking-[-0.03em]">Rather just talk?</p>
                  <p className="mt-2 text-ink/70">
                    Call or text and we&rsquo;ll walk through the room, the total and the timing with you.
                  </p>
                  <div className="mt-5 grid gap-2">
                    <a
                      href={BRAND.phoneHref}
                      className="rounded-full bg-forest px-5 py-3 text-center font-semibold text-paper transition hover:bg-ink"
                    >
                      Call {BRAND.phone}
                    </a>
                    <a
                      href={BRAND.smsHref}
                      className="rounded-full px-5 py-3 text-center font-semibold ring-1 ring-line transition hover:bg-paper-2"
                    >
                      Text us
                    </a>
                  </div>
                  <p className="mt-5 border-t border-line pt-4 text-sm text-ink/60">
                    Prefer email? {""}
                    <a href={`mailto:${BRAND.email}`} className="font-medium text-forest underline underline-offset-2">
                      {BRAND.email}
                    </a>
                  </p>
                </div>

                <div className="rounded-[28px] bg-card p-7 ring-1 ring-line">
                  <p className="text-xl font-bold tracking-[-0.03em]">What happens next</p>
                  <ol className="mt-4 space-y-4">
                    {[
                      { t: "We read it", d: "A person, not a score. Usually the same day." },
                      { t: "We call you", d: "One business day, to talk rooms and timing." },
                      { t: "Tour", d: "In person or by video, at a time that suits you." },
                      { t: "Move in", d: "Sign online, pay the total, get your key." },
                    ].map((s, i) => (
                      <li key={s.t} className="flex gap-3">
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-terra text-xs font-bold text-paper">
                          {i + 1}
                        </span>
                        <span>
                          <span className="block font-semibold">{s.t}</span>
                          <span className="block text-sm text-ink/65">{s.d}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </aside>
            </div>
          </div>
        </section>

        <section className="bg-forest py-16 text-paper lg:py-20">
          <div className="wrap">
            <p className="max-w-3xl text-[clamp(2rem,4vw,3.2rem)] font-bold leading-[0.95] tracking-[-0.05em]">
              A furnished room, a door that locks, and <span className="text-sun">no bills in your name.</span>
            </p>
            <CtaStrip tone="dark" className="mt-8" />
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="wrap grid gap-6 py-10 text-sm text-muted md:grid-cols-[1fr_auto] md:items-start">
          <p className="max-w-2xl">
            <span className="font-semibold text-ink">Equal Housing Opportunity.</span> We rent without regard to race,
            color, religion, sex, disability, familial status, national origin, or any other status protected by law, and
            we accept lawful sources of income. Ask us about reasonable accommodations.
          </p>
          <nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Legal">
            <span>© 2026 {BRAND.legalName}</span>
            <Link href="/privacy" className="hover:text-ink">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-ink">Terms of Service</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
