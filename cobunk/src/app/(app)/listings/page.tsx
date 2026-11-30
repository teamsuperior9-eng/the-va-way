"use client";

// Open & fill houses › Step 2, Fill the waitlist. It starts with the signed lease and runs beside step 1
// (the book's part 4, "Fill the waitlist before you open"): a coming-soon listing on Facebook Marketplace,
// caseworkers and agencies, PadSplit, Furnished Finder and Craigslist, the photos and the ad once the rooms
// are set up, then announcing the opening to caseworkers. Step 5 sends you back here when a bed opens.
// /launch/listing and /members/listings both land here.

import Link from "next/link";
import { Suspense, useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { memberRows } from "@/lib/lifecycle";
import { STAGE } from "@/lib/stages";
import { bedsIn } from "@/lib/launch-steps";
import { PhotosAndAd } from "@/components/listings/PhotosAndAd";
import { PostOnFacebook } from "@/components/fb/PostOnFacebook";
import { CraigslistRooms } from "@/components/craigslist/CraigslistRooms";
import { Listings } from "@/components/plan/Listings";
import { Icon } from "@/components/Icon";
import { fmtDate, Windows } from "@/components/ui";

const PARTS = [
  { id: "facebook", k: "A", t: "Coming-soon listing", d: "Facebook Marketplace and local groups" },
  { id: "partners", k: "B", t: "Caseworkers and agencies", d: "The people who refer members to you" },
  { id: "sites", k: "C", t: "PadSplit, Furnished Finder, Craigslist", d: "Single renters and travel professionals" },
  { id: "photos", k: "D", t: "Photos and the ad", d: "Once the rooms are set up" },
  { id: "announce", k: "E", t: "Announce the opening", d: "Caseworkers reserve rooms for clients" },
];

export default function FillTheWaitlist() {
  const { state } = useStore();
  const now = useMemo(() => new Date().toISOString(), []);
  const rows = useMemo(() => memberRows(state, now), [state, now]);
  const waiting = rows.filter((r) => STAGE[r.stage].part === "joining");
  const referred = state.placements.filter((p) => p.status === "active" && p.source === "referral").length;
  const caseworkers = state.people.filter((p) => p.roles.includes("caseworker")).length;
  const opening = state.launches
    .filter((l) => l.status === "active")
    .map((l) => ({ l, h: state.houses.find((h) => h.id === l.houseId) }))
    .filter((x) => x.h)
    .sort((a, b) => (a.l.fields.openDate ?? "9").localeCompare(b.l.fields.openDate ?? "9"));
  const listable = state.houses.filter((h) => h.status === "launching" || h.status === "open" || h.status === "full");
  const [houseId, setHouseId] = useState(opening[0]?.h?.id ?? listable[0]?.id ?? "");
  const house = listable.find((h) => h.id === houseId);

  return (
    <div className="flex flex-col gap-6">
      <section className="card dusk flex flex-wrap items-center gap-6 !border-0">
        <div className="min-w-0 flex-1 basis-[320px]">
          <div className="text-[13px] font-bold text-[#8fb3b0]">Fill the waitlist before you open</div>
          <h2 className="mt-1 text-[26px] text-white">{waiting.length} on the waitlist · {referred} from caseworkers</h2>
          <p className="mt-1 max-w-[62ch] text-[14px] text-[#bcd2cf]">Start this the day the lease is signed, while step 1 gets the house ready. By open day you want people waiting for every bed, so move-ins can start a few days after the lease does.</p>
        </div>
        <ul className="flex min-w-[240px] flex-col gap-2" aria-label="Houses opening">
          {opening.length ? opening.map(({ l, h }) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] bg-white/10 px-3 py-2">
              <Link href={`/launch/${l.id}`} className="text-[14px] font-bold text-white no-underline hover:underline">{h!.address}</Link>
              <span className="text-[12.5px] font-semibold text-[#ffd45e]">{l.fields.openDate ? `Opens ${fmtDate(l.fields.openDate)}` : "Open date not set"}</span>
              <Windows beds={bedsIn(h!)} size={11} light />
            </li>
          )) : <li className="text-[13.5px] text-[#bcd2cf]">No house is launching right now. Open beds in running houses still fill from here.</li>}
        </ul>
      </section>

      <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5" aria-label="Fill the waitlist, in order">
        {PARTS.map((p, i) => (
          <li key={p.id}>
            <a href={`#${p.id}`} className="flex h-full items-center gap-3 rounded-[16px] border border-[var(--line)] bg-white p-3 no-underline transition hover:-translate-y-0.5 hover:border-[var(--acc)]">
              <span className="flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-[var(--mint)] text-[15px] font-extrabold text-[var(--acc-ink)]" aria-hidden="true">{p.k}</span>
              <span className="min-w-0">
                <b className="block text-[14px] leading-tight text-[var(--ink)]">{p.t}</b>
                <span className="faint block text-[12px]">{p.d}</span>
              </span>
              {i < PARTS.length - 1 ? <span className="ml-auto hidden text-[18px] text-[#b5c4bf] xl:block" aria-hidden="true">→</span> : null}
            </a>
          </li>
        ))}
      </ol>

      <Part id="facebook" k="A" title="Coming-soon listing on Facebook" note="Post it as soon as the lease is signed. Keep the address private until a tour. Nothing goes up until someone on your team presses Post.">
        <PostOnFacebook />
      </Part>

      <Part id="partners" k="B" title="Caseworkers and agencies" note="Caseworkers and agencies refer people who need a room, often several at a time.">
        <div className="grid gap-3 md:grid-cols-3">
          <Tile href="/partners" icon="partners" title="Referral partners" text={`${state.agencies.length} ${state.agencies.length === 1 ? "agency" : "agencies"} · ${caseworkers} ${caseworkers === 1 ? "caseworker" : "caseworkers"}`} />
          <Tile href="/partners/find" icon="search" title="Find who to call" text="Hospitals, clinics and agencies near the house, with names and titles" />
          <Tile href="/partners/calls" icon="phone" title="Agency calls" text="Short calling sessions with the script, then the intro email" />
        </div>
      </Part>

      <Part id="sites" k="C" title="PadSplit, Furnished Finder and Craigslist" note="PadSplit if it's in your city, Furnished Finder for travel nurses and flight attendants, and Craigslist for single renters.">
        {listable.length ? (
          <div className="card flex flex-col gap-4">
            <label className="field !flex-row items-center gap-2">
              House
              <select className="select !w-auto" value={house?.id ?? ""} onChange={(e) => setHouseId(e.target.value)}>
                {listable.map((h) => <option key={h.id} value={h.id}>{h.address}</option>)}
              </select>
            </label>
            {house ? <Listings h={house} /> : null}
          </div>
        ) : null}
        <CraigslistRooms />
      </Part>

      <Part id="photos" k="D" title="Photos and the ad" note="Once the rooms are set up, swap the coming-soon post for real photos. Upload a shot and it's ticked for you.">
        <Suspense fallback={null}><PhotosAndAd /></Suspense>
      </Part>

      <Part id="announce" k="E" title="Announce the opening to caseworkers" note="Tell every caseworker the open date, so they can reserve rooms for clients and know when deposits are due.">
        <div className="card flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1">
            <b className="block text-[16px]">{opening.length ? `${opening.length} ${opening.length === 1 ? "house opens" : "houses open"} soon` : "Beds opening soon"}</b>
            <span className="muted text-[14px]">The announcement lists every bed opening in the next two weeks, ready to copy to the {caseworkers} {caseworkers === 1 ? "caseworker" : "caseworkers"} on your list.</span>
          </div>
          <Link className="btn gold" href="/partners?announce=1">Tell caseworkers about the beds</Link>
        </div>
      </Part>
    </div>
  );
}

function Part({ id, k, title, note, children }: { id: string; k: string; title: string; note: string; children: React.ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-6 flex-col gap-3 border-t border-[var(--line)] pt-5" aria-label={title}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="chip dark">{k}</span>
        <h2 className="text-[20px]">{title}</h2>
        <span className="muted text-[13.5px]">{note}</span>
      </div>
      {children}
    </section>
  );
}

function Tile({ href, icon, title, text }: { href: string; icon: "partners" | "search" | "phone"; title: string; text: string }) {
  return (
    <Link href={href} className="flex items-start gap-3 rounded-[16px] border border-[var(--line)] bg-white p-4 no-underline transition hover:-translate-y-0.5 hover:border-[var(--acc)]">
      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-[12px] bg-[var(--mint)] text-[var(--acc-ink)]" aria-hidden="true"><Icon name={icon} size={19} /></span>
      <span className="min-w-0">
        <b className="block text-[15px] text-[var(--ink)]">{title} →</b>
        <span className="muted block text-[13px]">{text}</span>
      </span>
    </Link>
  );
}
