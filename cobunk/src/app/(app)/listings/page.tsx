"use client";

// Open & fill houses › Step 2, List the rooms: the listing photos and the ad (saved on the house's launch),
// then posting the open rooms on Facebook and Craigslist. It used to be split between /launch/listing and
// /members/listings; both send people here now.

import { Suspense } from "react";
import { PhotosAndAd } from "@/components/listings/PhotosAndAd";
import { PostOnFacebook } from "@/components/fb/PostOnFacebook";
import { CraigslistRooms } from "@/components/craigslist/CraigslistRooms";

const PARTS = [
  { id: "photos", k: "A", t: "Take the photos", d: "Every shot on the list, uploaded here" },
  { id: "ad", k: "B", t: "Write the ad", d: "The wording check runs before you post" },
  { id: "facebook", k: "C", t: "Post on Facebook", d: "Your Page, groups and Marketplace" },
  { id: "craigslist", k: "D", t: "Post on Craigslist", d: "The helper fills in the form for you" },
];

export default function ListRooms() {
  return (
    <div className="flex flex-col gap-6">
      <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" aria-label="List the rooms, in order">
        {PARTS.map((p, i) => (
          <li key={p.id}>
            <a href={`#${p.id}`} className="flex h-full items-center gap-3 rounded-[16px] border border-[var(--line)] bg-white p-3 no-underline transition hover:-translate-y-0.5 hover:border-[var(--acc)]">
              <span className="flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-[var(--mint)] text-[15px] font-extrabold text-[var(--acc-ink)]" aria-hidden="true">{p.k}</span>
              <span className="min-w-0">
                <b className="block text-[14.5px] text-[var(--ink)]">{p.t}</b>
                <span className="faint block text-[12.5px]">{p.d}</span>
              </span>
              {i < PARTS.length - 1 ? <span className="ml-auto hidden text-[18px] text-[#b5c4bf] xl:block" aria-hidden="true">→</span> : null}
            </a>
          </li>
        ))}
      </ol>

      <Part k="A + B" title="Photos and the ad" note="Saved with the house while it launches. Upload a shot and it's ticked for you.">
        <Suspense fallback={null}><PhotosAndAd /></Suspense>
      </Part>

      <Part id="facebook" k="C" title="Post on Facebook" note="Written from your real open rooms. Nothing goes up until someone on your team presses Post.">
        <PostOnFacebook />
      </Part>

      <Part id="craigslist" k="D" title="Post on Craigslist" note="Up to 3 posts a day. You press publish yourself.">
        <CraigslistRooms />
      </Part>
    </div>
  );
}

function Part({ id, k, title, note, children }: { id?: string; k: string; title: string; note: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-6 flex-col gap-3 border-t border-[var(--line)] pt-5 first-of-type:border-0" aria-label={title}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="chip dark">{k}</span>
        <h2 className="text-[20px]">{title}</h2>
        <span className="muted text-[13.5px]">{note}</span>
      </div>
      {children}
    </section>
  );
}
