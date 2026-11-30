"use client";

import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useState } from "react";
import type { SampleRoom } from "@/content/site";

// Open rooms as modern cards (photo, price, what's close), and the move-in receipt that prints for the chosen one.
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
    >
      <motion.button
        type="button"
        onClick={onChoose}
        aria-pressed={chosen}
        aria-label={`${room.house}, ${room.kind}, ${money(room.weekly)} a week. Show the move-in total.`}
        whileHover={{ y: -6 }}
        transition={{ type: "spring", stiffness: 300, damping: 22 }}
        className={`group block w-full rounded-[28px] bg-card p-2.5 text-left shadow-[0_1px_2px_rgba(23,37,29,.06),0_18px_40px_-24px_rgba(23,37,29,.45)] transition-shadow ${chosen ? "ring-2 ring-terra" : "ring-1 ring-line"}`}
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
          <span className="absolute right-3 top-3 rounded-full bg-paper/90 px-2.5 py-1 text-xs font-medium text-ink/70">
            Sample
          </span>
        </span>
        <span className="block px-3 pb-3 pt-4">
          <span className="flex items-start justify-between gap-3">
            <span>
              <span className="block text-2xl font-bold tracking-[-0.04em]">
                {room.house}
              </span>
              <span className="mt-0.5 block text-sm text-muted">
                {room.area}
              </span>
            </span>
            <span className="text-right">
              <span className="block text-2xl font-bold tracking-[-0.04em]">
                {money(room.weekly)}
              </span>
              <span className="block text-xs text-muted">per week</span>
            </span>
          </span>
          {/* open beds: only when a real count is set for the room */}
          {room.openBeds !== undefined ? (
            <span className="mt-3 flex items-center gap-2 text-sm font-semibold text-forest">
              <span className="h-2 w-2 rounded-full bg-forest" aria-hidden="true" />
              {room.openBeds > 0
                ? `${room.openBeds}${room.bedsInRoom ? ` of ${room.bedsInRoom}` : ""} ${room.openBeds === 1 && !room.bedsInRoom ? "bed" : "beds"} open ${room.available === "Now" ? "now" : `from ${room.available}`}`
                : "Full right now · ask about the waitlist"}
            </span>
          ) : null}
          <span className="mt-3 flex flex-wrap gap-1.5">
            {[room.kind, ...room.perks.slice(0, 2)].map((p) => (
              <span
                key={p}
                className="rounded-full bg-paper-2 px-2.5 py-1 text-xs font-medium text-ink/75"
              >
                {p}
              </span>
            ))}
          </span>
          <span className="mt-4 block space-y-1 border-t border-line pt-3 text-sm">
            {room.near.map((n) => (
              <span key={n.place} className="flex justify-between gap-3">
                <span className="text-muted">{n.place}</span>
                <span className="font-medium">{n.minutes} min</span>
              </span>
            ))}
          </span>
          <span
            className={`mt-4 flex items-center justify-center gap-2 rounded-full py-2.5 text-sm font-semibold transition ${chosen ? "bg-terra text-paper" : "bg-ink text-paper group-hover:bg-forest"}`}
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
      <motion.p
        initial={{ opacity: 0, scale: 1.6, rotate: -16 }}
        animate={{ opacity: 1, scale: 1, rotate: -12 }}
        transition={{ delay: 1.3, type: "spring", stiffness: 300, damping: 14 }}
        className="absolute bottom-10 right-5 rounded border-2 border-terra px-2 py-0.5 text-xs font-bold tracking-[0.2em] text-terra"
      >
        SAMPLE
      </motion.p>
    </motion.div>
  );
}

export default function RoomTags({ rooms }: { rooms: SampleRoom[] }) {
  const [chosen, setChosen] = useState(rooms[0]?.id);
  const room = rooms.find((r) => r.id === chosen) ?? rooms[0];
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
      <div>
        <ul className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
          {rooms.map((r, i) => (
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
          <AnimatePresence mode="wait" initial={false}>
            <Receipt key={room.id} room={room} />
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
