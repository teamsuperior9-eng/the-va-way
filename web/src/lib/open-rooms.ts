"use client";

import { useEffect, useState } from "react";
import { ROOM_TERMS, SAMPLE_ROOMS, type SampleRoom } from "@/content/site";

// The open rooms, live from CoBunk (its openRooms function). Change a bed in CoBunk and the site shows it
// within a minute: nothing to edit or deploy here.
// The address comes from the two CoBunk settings the referral form already uses:
//   NEXT_PUBLIC_REFERRAL_ENDPOINT  …/webForm  → …/openRooms on the same server
//   NEXT_PUBLIC_CONTACT_FORM_URL   …/form/<company id>
// Without them (a local copy of the site), or if CoBunk can't be reached, the sample rooms show, marked Sample.

type FeedRoom = {
  id: string;
  house: string;
  area: string;
  kind: "Private room" | "Shared room";
  monthly: number;
  available: string;
  openBeds: number;
  bedsInRoom: number;
};

export type Rooms = { state: "loading" | "live" | "sample"; rooms: SampleRoom[] };

export function roomsUrl() {
  try {
    const api = new URL(process.env.NEXT_PUBLIC_REFERRAL_ENDPOINT ?? "");
    const orgId = new URL(process.env.NEXT_PUBLIC_CONTACT_FORM_URL ?? "").pathname.match(/\/form\/([A-Za-z0-9_-]{1,80})\/?$/)?.[1];
    if (!orgId) return null;
    return `${api.origin}${api.pathname.replace(/\/webForm\/?$/, "")}/openRooms?org=${orgId}`;
  } catch {
    return null;
  }
}

/** "2026-12-12" → "Dec 12". */
function shortDay(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : iso;
}

/** CoBunk keeps rent by the month; the site talks in weeks (a month is 52 ÷ 12 weeks). */
export const weeklyOf = (monthly: number) => Math.round((monthly * 12) / 52);

export function toCard(r: FeedRoom): SampleRoom {
  const weekly = weeklyOf(r.monthly);
  return {
    id: r.id,
    house: r.house,
    area: r.area,
    kind: r.kind,
    weekly,
    moveInFee: ROOM_TERMS.moveInFee,
    deposit: weekly,
    available: r.available === "Now" ? "Now" : shortDay(r.available),
    openBeds: r.openBeds,
    bedsInRoom: r.bedsInRoom,
    near: [],
    perks: r.kind === "Shared room" ? ROOM_TERMS.sharedPerks : ROOM_TERMS.perks,
  };
}

const isRoom = (x: unknown): x is FeedRoom => {
  const r = x as FeedRoom;
  return !!r && typeof r.id === "string" && typeof r.house === "string" && typeof r.monthly === "number" && typeof r.available === "string";
};

// One request per page, however many parts of the page ask.
let asked: Promise<SampleRoom[] | null> | null = null;
function load() {
  const url = roomsUrl();
  if (!url) return Promise.resolve(null);
  asked ??= fetch(url)
    .then((res) => (res.ok ? res.json() : null))
    .then((d) => (d?.ok && Array.isArray(d.rooms) ? d.rooms.filter(isRoom).map(toCard) : null))
    .catch(() => null);
  return asked;
}

export function useOpenRooms(): Rooms {
  // No CoBunk settings means the sample rooms are what this page has from the first byte: starting in
  // "loading" would let the server HTML claim a live feed it cannot have (and render skeletons to no-JS).
  const [rooms, setRooms] = useState<Rooms>(() =>
    roomsUrl() ? { state: "loading", rooms: [] } : { state: "sample", rooms: SAMPLE_ROOMS },
  );
  useEffect(() => {
    let on = true;
    load().then((live) => on && setRooms(live ? { state: "live", rooms: live } : { state: "sample", rooms: SAMPLE_ROOMS }));
    return () => {
      on = false;
    };
  }, []);
  return rooms;
}

