"use client";

import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { BRAND, type SampleRoom } from "@/content/site";
import { useOpenRooms } from "@/lib/open-rooms";
import WaitlistForm from "@/components/WaitlistForm";

// Open rooms as the mockup's cards (arch photo, availability pill, name, meta, price), and the move-in receipt
// that prints for the chosen one. The rooms come live from CoBunk (lib/open-rooms.ts); without its settings the
// sample rooms show, every card marked Sample. Animation tool: Motion only (cards rise in, photo zooms on hover,
// the receipt prints).

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

/** The mockup's room cards carry a photo; live rooms have no photo of their own, so the cards alternate ours. */
const photoFor = (room: SampleRoom, index: number) =>
  room.image ?? (index % 2 === 1 ? "/hero/shared-room.webp" : "/hero/front-door.webp");

/** The pill on the photo: real bed count when CoBunk sends one, otherwise the move-in date. */
function tagFor(room: SampleRoom) {
  // A sample room has no real availability to quote.
  if (room.sample) return "Sample";
  if (room.openBeds !== undefined) return room.openBeds > 0 ? `${room.openBeds} open` : "Waitlist";
  return room.available === "Now" ? "Open now" : `Open ${room.available}`;
}

function Tag({
  room,
  index,
  chosen,
  onChoose,
}: {
  room: SampleRoom;
  index: number;
  chosen: boolean;
  onChoose: () => void;
}) {
  return (
    <motion.li
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -60px 0px" }}
      transition={{
        type: "spring",
        stiffness: 160,
        damping: 22,
        delay: index * 0.08,
      }}
      className="h-full"
    >
      <motion.button
        type="button"
        onClick={onChoose}
        aria-pressed={chosen}
        aria-label={`${room.house}, ${room.kind}, ${money(room.weekly)} a week. Show the move-in total.`}
        whileHover={{ y: -6 }}
        transition={{ type: "spring", stiffness: 300, damping: 22 }}
        className="group flex h-full w-full flex-col text-left"
      >
        {/* the mockup's card: an arch-topped photo, the availability pill on it, then name, meta and price */}
        <span
          className={`relative block aspect-[4/5] overflow-hidden rounded-[220px_220px_20px_20px] bg-paper-2 shadow-[0_22px_60px_-34px_rgba(22,36,28,.5)] transition-shadow ${chosen ? "ring-2 ring-terra ring-offset-4 ring-offset-paper" : "ring-1 ring-line/70"}`}
        >
          <Image
            src={photoFor(room, index)}
            alt=""
            fill
            sizes="(max-width: 640px) 92vw, (max-width: 1279px) 45vw, 320px"
            className="object-cover transition duration-500 group-hover:scale-[1.04]"
          />
          <span className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-ink/40 to-transparent" aria-hidden="true" />
          <span className="absolute bottom-3.5 left-3.5 rounded-full bg-card/95 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-forest">
            {tagFor(room)}
          </span>

        </span>
        <span className="flex items-start justify-between gap-3 px-1 pt-4">
          <span className="min-w-0">
            <span className="block truncate font-bold tracking-[-0.02em]" title={`${room.kind} · ${room.area}`}>
              {room.kind} · {room.area.split(",")[0]}
            </span>
            <span className="mt-0.5 block text-[13px] text-muted">
              Furnished · utilities included · week to week
            </span>
            <span className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-forest">
              {chosen ? `Due at move-in · ${money(room.weekly + room.moveInFee + room.deposit)}` : "See move-in total"}{" "}
              {chosen ? null : (
                <span className="transition group-hover:translate-x-0.5" aria-hidden="true">
                  →
                </span>
              )}
            </span>
          </span>
          <span className="shrink-0 text-right font-bold">
            {money(room.weekly)}
            <span className="block text-[11px] font-medium tracking-[0.02em] text-muted">/wk</span>
          </span>
        </span>
      </motion.button>
    </motion.li>
  );
}

function Receipt({ room }: { room: SampleRoom }) {
  const total = room.weekly + room.moveInFee + room.deposit;
  const lines = [
    { k: "First week's rent", v: money(room.weekly) },
    { k: "Move-in fee (one time)", v: money(room.moveInFee) },
    { k: "Deposit (refundable per agreement)", v: money(room.deposit) },
  ];
  return (
    <motion.div
      key={room.id}
      initial={{ y: "-100%" }}
      animate={{ y: 0 }}
      exit={{ y: "-100%", transition: { duration: 0.25, ease: "easeIn" } }}
      transition={{ duration: 0.9, ease: [0.3, 0.9, 0.3, 1] }}
      className="zigzag relative bg-card px-6 pb-10 pt-6 font-mono text-[13px] text-ink shadow-[0_24px_40px_-24px_rgba(0,0,0,.6)]"
    >
      <p className="text-center text-xs tracking-[0.25em] text-muted">
        FORTWELL LIVING
      </p>
      <p className="text-center text-xs text-muted">
        MOVE-IN TOTAL · {room.house.toUpperCase()}
      </p>
      <div className="my-4 border-t border-dashed border-ink/30" />
      <motion.ul
        className="space-y-2"
        initial="hidden"
        animate="shown"
        variants={{
          shown: { transition: { staggerChildren: 0.16, delayChildren: 0.45 } },
        }}
      >
        {lines.map((l) => (
          <motion.li
            key={l.k}
            className="flex justify-between gap-4"
            variants={{ hidden: { opacity: 0 }, shown: { opacity: 1 } }}
          >
            <span>{l.k}</span>
            <span>{l.v}</span>
          </motion.li>
        ))}
        <motion.li variants={{ hidden: { opacity: 0 }, shown: { opacity: 1 } }}>
          <div className="my-3 border-t border-dashed border-ink/30" />
          <div className="flex justify-between gap-4 text-base font-bold">
            <span>DUE AT MOVE-IN</span>
            <span>{money(total)}</span>
          </div>
        </motion.li>
        <motion.li
          variants={{ hidden: { opacity: 0 }, shown: { opacity: 1 } }}
          className="pt-3 text-muted"
        >
          Then {money(room.weekly)} a week. Power, water, gas, trash and Wi-Fi
          are in that price. Any application fee is shown before you apply.
        </motion.li>
      </motion.ul>
      {room.sample ? (
      <motion.p
        initial={{ opacity: 0, scale: 1.6, rotate: -16 }}
        animate={{ opacity: 1, scale: 1, rotate: -12 }}
        transition={{ delay: 1.3, type: "spring", stiffness: 300, damping: 14 }}
        className="absolute bottom-10 right-5 rounded border-2 border-terra px-2 py-0.5 text-xs font-bold tracking-[0.2em] text-terra"
      >
        SAMPLE
      </motion.p>
      ) : null}
    </motion.div>
  );
}

/** A card's outline while the live rooms load, the same size as a real one. */
function Waiting() {
  return (
    <li className="h-full" aria-hidden="true">
      <span className="block aspect-[4/5] animate-pulse rounded-[220px_220px_20px_20px] bg-paper-2" />
      <span className="block space-y-2 px-1 pt-4">
        <span className="block h-5 w-2/3 animate-pulse rounded-full bg-paper-2" />
        <span className="block h-4 w-1/2 animate-pulse rounded-full bg-paper-2" />
      </span>
    </li>
  );
}

/** Every bed is taken: say so, and how to get the next one. */
function AllTaken() {
  return (
    <div className="rounded-[28px] bg-card p-8 ring-1 ring-line sm:p-10">
      <p className="text-sm font-semibold text-forest">Every room is taken right now</p>
      <p className="mt-2 max-w-xl text-2xl font-bold tracking-[-0.04em]">
        Rooms open up often. Tell us your move-in window and we&apos;ll let you know first.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <WaitlistForm />
        <a href={BRAND.phoneHref} className="rounded-full px-5 py-2.5 text-sm font-semibold ring-1 ring-line hover:ring-ink">
          Call {BRAND.phone}
        </a>
      </div>
      <p className="mt-5 border-t border-line pt-4 text-sm text-muted">
        Caseworker?{" "}
        <Link href="/referral#referral" className="font-semibold text-forest underline-offset-4 hover:underline">
          Refer a client →
        </Link>{" "}
        Your client goes on the waitlist, and you&apos;ll hear first when a bed opens.
      </p>
    </div>
  );
}

export default function RoomTags() {
  const { state, rooms } = useOpenRooms();
  const [chosen, setChosen] = useState<string>();
  if (state === "live" && rooms.length === 0) return <AllTaken />;
  const room = rooms.find((r) => r.id === chosen) ?? rooms[0];
  return (
    <div>
      <p className="mb-4 flex items-center gap-2 text-sm text-muted">
          {state === "live" ? (
            <>
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-forest/60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-forest" />
              </span>
              Live: this list changes as soon as a bed opens or fills.
            </>
          ) : state === "sample" ? (
            <>Sample rooms: we can&apos;t load what&apos;s open right now. Call or text {BRAND.phone} and we&apos;ll tell you.</>
          ) : (
            <>Checking what&apos;s open…</>
          )}
      </p>
      {/* The chosen card prints its own move-in total, so a phone never has to scroll to the receipt. */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* min-w-0: a card's widest line must wrap instead of stretching the column past a 320px phone */}
        <div className="min-w-0">
        {/* auto-rows-fr: every row as tall as the tallest card, so all cards match */}
        {/* grid-cols-1: an explicit minmax(0,1fr) track, so one long room line wraps instead of
            widening the list past a 320px phone */}
        <ul className="grid auto-rows-fr grid-cols-1 gap-x-5 gap-y-9 sm:grid-cols-2 xl:grid-cols-3">
          {state === "loading"
            ? [0, 1, 2, 3].map((i) => <Waiting key={i} />)
            : rooms.map((r, i) => (
                <Tag
                  key={r.id}
                  room={r}
                  index={i}
                  chosen={r.id === room.id}
                  onChoose={() => setChosen(r.id)}
                />
              ))}
        </ul>
      </div>
      <div
        className="rounded-[28px] bg-paper-2 p-5 lg:sticky lg:top-28 lg:self-start"
        aria-live="polite"
      >
        <p className="mb-4 text-sm font-semibold text-ink/70">
          Your move-in total
        </p>
        {/* the printer slot */}
        <div
          className="relative z-10 h-4 rounded-full bg-ink shadow-[inset_0_2px_4px_rgba(0,0,0,.7)]"
          aria-hidden="true"
        />
        <div className="-mt-2 overflow-hidden px-3 pt-2">
          {state === "loading" || !room ? (
            <div className="h-64 animate-pulse bg-card" aria-hidden="true" />
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <Receipt key={room.id} room={room} />
            </AnimatePresence>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}

/**
 * Copy that must not claim a live feed on a sample build: the sample rooms are not open rooms.
 * The words live here rather than in props so the server HTML carries only the true one for its build.
 */
const ROOMS_COPY = {
  homeRooms: {
    live: "Every open room, straight from our booking system. Pick one to see its full move-in total: first week, one-time move-in fee and deposit.",
    sample:
      "Our booking system is out of reach, so these are sample rooms, marked Sample; the real open ones appear here as soon as it answers. Pick one to see a full move-in total: first week, one-time move-in fee and deposit.",
  },
  residentsStamp: {
    live: "Every room, straight from our records",
    sample: "Room details and move-in totals",
  },
  residentsStatus: { live: "Updated live", sample: "Sample rooms" },
  residentsHeading: { live: "Real rooms, real totals.", sample: "Sample rooms, real totals." },
} as const;

export type RoomsClaimKey = keyof typeof ROOMS_COPY;

export function RoomsClaim({ claim }: { claim: RoomsClaimKey }) {
  const { state } = useOpenRooms();
  return <>{state === "sample" ? ROOMS_COPY[claim].sample : ROOMS_COPY[claim].live}</>;
}

/** "$145/wk": the cheapest open room right now. A soft blank while the live rooms load. */
export function LowestWeek({ suffix = "" }: { suffix?: string }) {
  const { state, rooms } = useOpenRooms();
  if (state === "loading") return <span className="inline-block w-12 animate-pulse rounded bg-current/15">&nbsp;</span>;
  // Only a live feed can quote a price: a sample room's number is not real availability, and a
  // hosting build without the CoBunk settings must not put one in the hero.
  if (state !== "live" || rooms.length === 0) return <>Ask us</>;
  return <>{`$${Math.min(...rooms.map((r) => r.weekly))}${suffix}`}</>;
}
