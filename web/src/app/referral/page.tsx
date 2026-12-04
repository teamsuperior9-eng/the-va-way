import type { Metadata } from "next";
import Link from "next/link";
import { WordmarkInline } from "@/components/brand";
import CtaStrip from "@/components/CtaStrip";
import ReferralForm from "@/components/ReferralForm";
import { BRAND, FUNDING, HOUSE_RULES, NOT_A_FIT, PARTNER_TYPES } from "@/content/site";
import { pageMeta } from "@/content/seo";

const TITLE = "Submit a referral";
const DESCRIPTION = `Caseworkers, hospitals, shelters, reentry and veteran programs: refer a client to a furnished room in ${BRAND.area}. We call you back within one business day.`;

export const metadata: Metadata = pageMeta({ title: TITLE, description: DESCRIPTION, path: "/referral" });

const NEXT = [
  { t: "We call you", d: "Within one business day, to talk timing, rooms and funding." },
  { t: "We meet your client", d: "A short call, then a tour in person or by video." },
  { t: "They apply", d: "One application and the same written criteria as everyone, with a clear yes or no." },
  { t: "Move-in", d: "They sign online, the move-in total is paid, and the keys are theirs. You get the paperwork." },
];

export default function ReferralPage() {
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
            <Link href="/#fit" className="hidden text-ink/70 hover:text-terra md:inline">
              Right fit
            </Link>
            <Link href="/#partners" className="hidden text-ink/70 hover:text-terra md:inline">
              Caseworkers
            </Link>
            <a href={BRAND.phoneHref} className="whitespace-nowrap rounded-full bg-forest px-5 py-2.5 font-semibold text-paper transition hover:bg-ink">
              Call us
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="bg-sky py-16 lg:py-24">
          <div className="wrap">
            <Link href="/#partners" className="block w-fit text-sm font-semibold text-ink/60 hover:text-ink">
              &larr; Back to the site
            </Link>
            <p className="eyebrow mt-8 text-forest">For caseworkers &amp; programs</p>
            <h1 className="mt-4 max-w-4xl text-[clamp(3rem,7vw,6.2rem)] font-bold leading-[0.9] tracking-[-0.055em]">
              Submit a <span className="text-forest">referral.</span>
            </h1>
            <p className="mt-6 max-w-2xl text-xl text-ink/75">
              Case managers, social workers, discharge planners, shelters, reentry and veteran programs: tell us about
              your client and we&rsquo;ll call you back within one business day.
            </p>
            <ul className="mt-8 flex flex-wrap gap-2">
              {["A few minutes to fill in", "No health questions", "Paperwork for the program, on time"].map((t) => (
                <li key={t} className="flex items-center gap-2 rounded-full bg-card px-4 py-2 text-sm font-medium">
                  <span className="grid h-4 w-4 place-items-center rounded-full bg-forest text-[9px] text-paper" aria-hidden="true">
                    ✓
                  </span>
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="wrap grid gap-10 py-14 lg:grid-cols-12 lg:gap-8 lg:py-20">
          <div className="lg:col-span-8">
            <ReferralForm />
          </div>

          <aside className="space-y-4 lg:col-span-4 lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-[28px] bg-ink p-7 text-paper">
              <p className="text-xl font-bold tracking-[-0.03em]">Before you refer</p>
              <p className="mt-2 text-paper/75">
                We rent furnished rooms in shared, managed houses. We&rsquo;re housing only, so we don&rsquo;t provide:
              </p>
              <ul className="mt-4 space-y-2 text-sm text-paper/85">
                {NOT_A_FIT.map((n) => (
                  <li key={n} className="flex gap-2.5">
                    <span className="text-terra" aria-hidden="true">✕</span>
                    {n}
                  </li>
                ))}
              </ul>
              <p className="mt-5 border-t border-paper/15 pt-5 text-sm text-paper/70">
                Support your client gets from their own providers is welcome in the house.
              </p>
            </div>

            <div className="rounded-[28px] bg-card p-7 ring-1 ring-line">
              <p className="text-xl font-bold tracking-[-0.03em]">House rules</p>
              <ul className="mt-4 space-y-2.5">
                {HOUSE_RULES.map((r) => (
                  <li key={r.t}>
                    <p className="font-semibold">{r.t}</p>
                    <p className="text-sm text-ink/65">{r.d}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-xl font-bold tracking-[-0.03em]">Ways to pay</p>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {FUNDING.map((f) => (
                  <li key={f} className="rounded-full bg-paper-2 px-3 py-1 text-xs font-medium">
                    {f}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-[28px] bg-card p-7 ring-1 ring-line">
              <p className="text-xl font-bold tracking-[-0.03em]">What happens next</p>
              <ol className="mt-4 space-y-4">
                {NEXT.map((s, i) => (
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
        </section>

        <section className="bg-forest py-16 text-paper lg:py-20">
          <div className="wrap">
            <p className="text-sm font-semibold text-paper/60">We work with</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {PARTNER_TYPES.map((p) => (
                <li key={p.t} className="rounded-full px-4 py-2 text-sm font-medium ring-1 ring-paper/25">
                  {p.t}
                </li>
              ))}
            </ul>
            <p className="mt-10 max-w-2xl text-[clamp(2rem,4vw,3.2rem)] font-bold leading-[0.95] tracking-[-0.05em]">
              Rather talk it through? <span className="text-sun">Call us.</span>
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
