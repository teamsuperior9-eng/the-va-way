"use client";

// A referral's answers on its placement (web-inquiry.ts saves them from the website's referral form),
// with the beds that fit and any program paperwork: what to have in front of you before calling the
// caseworker back.

import Link from "next/link";
import { useStore } from "@/lib/store";
import { bedsThatFit, dayLabel, programsIn, wantsOf } from "@/lib/referral-fit";
import type { Placement } from "@/lib/types";

export function ReferralFit({ p }: { p: Placement }) {
  const { state } = useStore();
  const f = p.fields;
  const rows = ([["Room", f.room], ["Move-in", f.moveInDate ? `By ${dayLabel(f.moveInDate)}` : f.when], ["Area", f.area], ["Staying now", f.staying], ["Rent from", f.funding]] as const).filter(([, v]) => !!v);
  if (!rows.length) return null;
  const fits = bedsThatFit(state, wantsOf(p));
  const programs = programsIn((f.funding ?? "").split(", ").filter(Boolean));
  return (
    <section className="card flex flex-col gap-4" aria-labelledby={`rf-${p.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`rf-${p.id}`} className="text-[16px]">From the referral</h3>
        <span className={`chip ${fits.length ? "g" : "y"}`}>{fits.length ? `${fits.length} ${fits.length === 1 ? "bed fits" : "beds fit"}` : "No bed fits yet"}</span>
      </div>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="faint text-[11.5px] font-bold uppercase tracking-[.08em]">{k}</dt>
            <dd className="text-[14px]">{v}</dd>
          </div>
        ))}
      </dl>
      {fits.length ? (
        <ul className="flex flex-col gap-2" aria-label="Beds that fit">
          {fits.map((b) => (
            <li key={b.bedId} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#f1f7f4] px-3 py-2 text-[14px]">
              <span className="win lit" style={{ width: 9 }} aria-hidden="true" />
              <b>{b.label}</b>
              <span className="muted">{b.when}</span>
              <Link className="ml-auto text-[13px] font-bold text-[var(--acc-ink)]" href={`/houses/${b.houseId}`}>See the house →</Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted text-[13.5px]">Nothing open matches yet. Tell their caseworker today, with an honest wait. They stay on the waitlist, and when a bed opens its alert names who&rsquo;s next in line.</p>
      )}
      {programs.length ? (
        <p className="rounded-xl bg-[#fff5dc] px-3 py-2 text-[13.5px]">
          <b>Program paperwork:</b> {programs.join(", ")}. Ask the caseworker what the program needs from you (often a W-9, a rent letter and the signed agreement), and send it on time.
        </p>
      ) : null}
    </section>
  );
}
