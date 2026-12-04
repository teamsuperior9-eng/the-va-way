import Link from "next/link";
import { BRAND } from "@/content/site";

// The three ways in, repeated down the page: check availability, submit a referral, call.
// `tone` matches the band it sits on. Plain links, no animation.

export default function CtaStrip({ tone = "light", className = "" }: { tone?: "light" | "dark"; className?: string }) {
  const dark = tone === "dark";
  const ghost = dark ? "ring-1 ring-paper/50 text-paper hover:bg-paper/10" : "ring-1 ring-ink/20 text-ink hover:bg-ink/5";
  return (
    <div className={`flex flex-wrap gap-3 ${className}`}>
      <Link
        href="/#rooms"
        className={`group inline-flex items-center gap-2 rounded-full px-6 py-3.5 font-semibold transition ${dark ? "bg-sun text-ink hover:bg-paper" : "bg-forest text-paper hover:bg-ink"}`}
      >
        Check availability
        <span className="transition group-hover:translate-x-1" aria-hidden="true">&rarr;</span>
      </Link>
      <Link href="/referral" className={`rounded-full px-6 py-3.5 font-semibold transition ${ghost}`}>
        Submit a referral
      </Link>
      <a href={BRAND.phoneHref} className={`rounded-full px-6 py-3.5 font-semibold transition ${ghost}`}>
        Call {BRAND.phone}
      </a>
    </div>
  );
}
