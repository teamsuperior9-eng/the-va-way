"use client";

import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useState } from "react";
import { BRAND, type SampleRoom } from "@/content/site";
import { useOpenRooms } from "@/lib/open-rooms";

// Open rooms as modern cards (photo, price, what's close), and the move-in receipt that prints for the chosen one.
// The rooms come live from CoBunk (lib/open-rooms.ts). Every card is the same size whatever it holds: the grid
// rows are equal, long names stop at one line, and the button sits at the foot.
// Animation tool: Motion only (cards rise in and lift on hover; the receipt prints).

const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const PHOTO_TONES = ["bg-blush", "bg-sky", "bg-paper-2"];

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
        className={`group flex h-full w-full flex-col rounded-[28px] bg-card p-2.5 text-left shadow-[0_1px_2px_rgba(23,37,29,.06),0_18px_40px_-24px_rgba(23,37,29,.45)] transition-shadow ${chosen ? "ring-2 ring-terra" : "ring-1 ring-line"}`}
      >
        {/* photo slot: the room's real photo goes here */}
        <span
          className={`relative block aspect-[4/3] overflow-hidden rounded-[20px] ${PHOTO_TONES[index % PHOTO_TONES.length]}`}
        >
          {room.image ? (
            <Image
              src={room.image}
              alt=""
              fill
              sizes="(max-width: 640px) 90vw, 400px"
              className="object-cover"
            />
          ) : (
            <span className="absolute inset-0 grid place-items-center text-center">
              <span>
                <svg
                  className="mx-auto text-ink/30"
                  width="34"
                  height="34"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    d="M4 7h3l2-2.5h6L17 7h3v12H4z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx="12"
                    cy="13"
                    r="3.6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>
                <span className="mt-2 block text-xs font-medium text-ink/45">
                  Room photo
                </span>
              </span>
            </span>
          )}
          <span className="absolute left-3 top-3 rounded-full bg-forest px-2.5 py-1 text-xs font-semibold text-paper">
            {room.available === "Now" ? "Open now" : `Open ${room.available}`}
          </span>
          {room.sample ? (
            <span className="absolute right-3 top-3 rounded-full bg-paper/90 px-2.5 py-1 text-xs font-medium text-ink/70">
              Sample
            </span>
          ) : null}
        </span>
        <span className="flex flex-1 flex-col px-3 pb-3 pt-4">
          <span className="flex items-start justify-between gap-3">
            <span className="min-w-0">
              <span className="block truncate text-2xl font-bold tracking-[-0.04em]" title={room.house}>
                {room.house}
              </span>
              <span className="mt-0.5 block truncate text-sm text-muted">
                {room.area}
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-2xl font-bold tracking-[-0.04em]">
                {money(room.weekly)}
              </span>
              <span className="block text-xs text-muted">per week</span>
            </span>
          </span>
          {/* open beds: only when a real count is set for the room; the line keeps its space either way */}
          {room.openBeds === undefined ? (
            <span className="mt-3 block h-5" aria-hidden="true" />
          ) : (
            <span className="mt-3 flex h-5 items-center gap-2 truncate text-sm font-semibold text-forest">
              <span className="h-2 w-2 rounded-full bg-forest" aria-hidden="true" />
              {room.openBeds > 0 && room.bedsInRoom === 1
                ? `Room open ${room.available === "Now" ? "now" : `from ${room.available}`}`
                : room.openBeds > 0
                ? `${room.openBeds}${room.bedsInRoom ? ` of ${room.bedsInRoom}` : ""} ${room.openBeds === 1 && !room.bedsInRoom ? "bed" : "beds"} open ${room.available === "Now" ? "now" : `from ${room.available}`}`
                : "Full right now · ask about the waitlist"}
            </span>
          )}
          <span className="mt-3 flex h-[26px] flex-wrap gap-1.5 overflow-hidden">
            {[room.kind, ...room.perks.slice(0, 2)].map((p) => (
              <span
                key={p}
                className="rounded-full bg-paper-2 px-2.5 py-1 text-xs font-medium text-ink/75"
              >
                {p}
              </span>
            ))}
          </span>
          {/* two lines: what's close, or (live rooms) what moving in takes */}
          <span className="my-4 block space-y-1 border-t border-line pt-3 text-sm">
            {(room.near.length
              ? room.near.slice(0, 2).map((n) => [n.place, `${n.minutes} min`])
              : [
                  ["Move-in fee (one time)", money(room.moveInFee)],
                  ["Deposit", money(room.deposit)],
                ]
            ).map(([k, v]) => (
              <span key={k} className="flex justify-between gap-3">
                <span className="truncate text-muted">{k}</span>
                <span className="shrink-0 font-medium">{v}</span>
              </span>
            ))}
          </span>
          <span
            className={`mt-auto flex items-center justify-center gap-2 rounded-full py-2.5 text-sm font-semibold transition ${chosen ? "bg-terra text-paper" : "bg-ink text-paper group-hover:bg-forest"}`}
          >
            {chosen ? "Move-in total shown" : "See move-in total"}{" "}
            <span aria-hidden="true">→</span>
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
    <li className="h-full rounded-[28px] bg-card p-2.5 ring-1 ring-line" aria-hidden="true">
      <span className="block aspect-[4/3] animate-pulse rounded-[20px] bg-paper-2" />
      <span className="block space-y-3 px-3 pb-3 pt-4">
        <span className="block h-7 w-2/3 animate-pulse rounded-full bg-paper-2" />
        <span className="block h-4 w-1/2 animate-pulse rounded-full bg-paper-2" />
        <span className="block h-[26px] w-3/4 animate-pulse rounded-full bg-paper-2" />
        <span className="block h-12 animate-pulse rounded-2xl bg-paper-2" />
        <span className="block h-10 animate-pulse rounded-full bg-paper-2" />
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
        <a href="#contact" className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-paper hover:bg-forest">
          Join the waitlist →
        </a>
        <a href={BRAND.phoneHref} className="rounded-full px-5 py-2.5 text-sm font-semibold ring-1 ring-line hover:ring-ink">
          Call {BRAND.phone}
        </a>
      </div>
    </div>
  );
}

export default function RoomTags() {
  const { state, rooms } = useOpenRooms();
  const [chosen, setChosen] = useState<string>();
  if (state === "live" && rooms.length === 0) return <AllTaken />;
  const room = rooms.find((r) => r.id === chosen) ?? rooms[0];
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      {/* min-w-0: a card's widest line must wrap instead of stretching the column past a 320px phone */}
      <div className="min-w-0">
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
        {/* auto-rows-fr: every row as tall as the tallest card, so all cards match */}
        {/* grid-cols-1: an explicit minmax(0,1fr) track, so one long room line wraps instead of
            widening the list past a 320px phone */}
        <ul className="grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4">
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
  );
}

/**
 * Copy that must not claim a live feed on a sample build: the sample rooms are not open rooms.
 * The room state owns both the cards and the sentence above them, so the two cannot disagree.
 */
export function RoomsClaim({ live, sample }: { live: string; sample: string }) {
  const { state } = useOpenRooms();
  return <>{state === "sample" ? sample : live}</>;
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
