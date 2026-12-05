import Link from "next/link";
import { HUBS, siloPages, type SiloKey } from "@/content/seo-pages";

// The search pages, as two footer columns: "Find a room" (the residents silo) and "For caseworkers" (the referral
// silo), each headed by its hub. Drop it into any footer: <SiloLinks /> on a light footer, tone="dark" on a dark one.
// The list comes from content/seo-pages.ts, so a new search page shows up here without touching this file.

const HEADS: Record<SiloKey, string> = { residents: "Find a room", referral: "For caseworkers" };

export default function SiloLinks({
  tone = "light",
  className = "",
  only,
}: {
  tone?: "light" | "dark";
  className?: string;
  /** Show one silo's column only. */
  only?: SiloKey;
}) {
  const dark = tone === "dark";
  const silos: SiloKey[] = only ? [only] : ["residents", "referral"];
  return (
    <nav aria-label="Rooms and referrals" className={`grid gap-10 sm:grid-cols-2 ${className}`}>
      {silos.map((silo) => (
        <div key={silo}>
          <h2 className={`text-[11px] font-bold uppercase tracking-[0.18em] ${dark ? "text-sun" : "text-terra-2"}`}>{HEADS[silo]}</h2>
          <ul className="mt-4 space-y-2.5">
            <li>
              <Link
                href={HUBS[silo].path}
                className={`text-sm font-semibold transition ${dark ? "text-paper hover:text-sun" : "text-ink hover:text-forest"}`}
              >
                {silo === "residents" ? "For residents" : "Refer a client"}
              </Link>
            </li>
            {siloPages(silo).map((p) => (
              <li key={p.path}>
                <Link
                  href={p.path}
                  className={`text-sm transition ${dark ? "text-paper/70 hover:text-paper" : "text-muted hover:text-forest"}`}
                >
                  {p.t}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
