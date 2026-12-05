"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { WordmarkMockup } from "@/components/brand";
import { BRAND } from "@/content/site";

// The header sits clear over the hero video (white logo and links), then turns solid white
// once the visitor scrolls. Animation tool: CSS transitions only.
// It is used on the home page and on the search pages (components/seo/SpokePage.tsx), so every link is a full
// path: "/#how" still scrolls in place on the home page and comes home from anywhere else.

const LINKS = [
  { href: "/rooms", label: "Rooms" },
  { href: "/#how", label: "How it works" },
  { href: "/residents", label: "For residents" },
  { href: "/referral", label: "Caseworkers" },
  { href: "/#contact", label: "Contact" },
];

function subscribe(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}
const scrolled = () => window.scrollY > 20;

/**
 * `current`: this page's path, so its link is marked as the current page.
 * `seeRoomsHref`: where "See rooms" goes. The home page keeps its own room list ("/#rooms").
 */
export default function SiteHeader({ current, seeRoomsHref = "/#rooms" }: { current?: string; seeRoomsHref?: string } = {}) {
  const solid = useSyncExternalStore(subscribe, scrolled, () => false);
  const tone = solid ? "ink" : "paper";
  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-[background-color,box-shadow,height] duration-300 ${
        solid
          ? "bg-white/95 shadow-[0_1px_0_rgba(23,37,29,.08),0_10px_30px_-18px_rgba(23,37,29,.35)] backdrop-blur-md"
          : "bg-[linear-gradient(180deg,rgba(17,28,22,.55),rgba(17,28,22,.18)_65%,transparent)]"
      }`}
    >
      <div
        className={`wrap flex items-center justify-between gap-6 transition-[height] duration-300 ${solid ? "h-[72px]" : "h-[88px]"}`}
      >
        <Link
          href="/"
          aria-label={`${BRAND.name}, home`}
          className={`shrink-0 transition-[filter] duration-300 ${solid ? "" : "[filter:drop-shadow(0_1px_10px_rgba(23,37,29,.55))]"}`}
        >
          <span className="block md:hidden">
            <WordmarkMockup size={34} tone={tone} />
          </span>
          <span className="hidden md:block">
            <WordmarkMockup size={38} tone={tone} />
          </span>
        </Link>
        <div className="flex items-center gap-8">
          <nav aria-label="Main" className="hidden lg:block">
            <ul className="flex items-center gap-7 text-sm font-medium">
              {LINKS.map((n) => (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={current && current.startsWith(n.href) ? "page" : undefined}
                    className={`whitespace-nowrap transition ${solid ? "text-ink/70 hover:text-terra" : "text-paper/90 [text-shadow:0_1px_12px_rgba(23,37,29,.65)] hover:text-paper"}`}
                  >
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <a
            href={seeRoomsHref}
            className={`hidden whitespace-nowrap text-sm font-semibold underline decoration-2 underline-offset-4 transition sm:block ${
              solid
                ? "text-forest hover:text-terra"
                : "text-paper [text-shadow:0_1px_12px_rgba(23,37,29,.65)] hover:text-sun"
            }`}
          >
            See rooms
          </a>
          {/* the mockup's header button: the referral is the one action that should always be visible */}
          <a
            href="/referral"
            aria-label="Refer a client"
            className="group inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-terra px-4 py-2 text-[13px] font-semibold text-white shadow-[0_10px_24px_-14px_rgba(194,85,59,.9)] transition hover:bg-terra-2 sm:px-5 sm:py-2.5 sm:text-sm"
          >
            <span className="sm:hidden">Refer</span>
            <span className="hidden sm:inline">Refer a client</span>
            <span className="transition group-hover:translate-x-0.5" aria-hidden="true">
              &rarr;
            </span>
          </a>
        </div>
      </div>
    </header>
  );
}
