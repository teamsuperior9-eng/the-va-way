// Importing PadSplit reports from a CSV file, so PadSplit houses sit in the same money reports as
// the rest. There's no live link: the operator downloads a report from PadSplit and drops it in.
//
// PadSplit's columns change from report to report, so nothing here depends on exact names: the
// columns are guessed from the header row and can be changed before importing.
//   payouts  one row per payout: date and amount, and maybe the property, room and a reference
//   rooms    one row per room: its name, and maybe the property, the weekly price and whether it's taken
// Importing the same file twice changes nothing: each payout's id comes from what's in its row.

import type { AppState, Bed, House, Payment, RentAccount, Room } from "./types";
import { activity, addDays, dayString } from "./ops";
import { dueDates } from "./money";

export type ImportKind = "payouts" | "rooms";
export type Field = "date" | "amount" | "property" | "room" | "reference" | "price" | "status" | "member";
export type Columns = Partial<Record<Field, number>>;

export const FIELDS: Record<ImportKind, { key: Field; label: string; required?: boolean }[]> = {
  payouts: [
    { key: "date", label: "Date paid", required: true },
    { key: "amount", label: "Amount", required: true },
    { key: "property", label: "Property" },
    { key: "room", label: "Room" },
    { key: "reference", label: "Reference" },
  ],
  rooms: [
    { key: "room", label: "Room", required: true },
    { key: "property", label: "Property" },
    { key: "price", label: "Weekly price" },
    { key: "status", label: "Status" },
    { key: "member", label: "Member" },
  ],
};

// ---------- reading the file ----------

/** Rows of cells. Handles quotes, commas and line breaks inside quotes, and Windows line endings. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows.map((r) => r.map((x) => x.trim()));
}

const GUESS: [Field, RegExp][] = [
  ["reference", /\b(id|ref|reference|transaction|payout id|confirmation)\b/i],
  ["date", /date|paid on|deposit(ed)?|period|week of/i],
  ["amount", /amount|payout|net|total|earning|paid|deposit/i],
  ["property", /property|address|home|house|listing/i],
  ["room", /room|unit|bed/i],
  ["price", /price|rate|weekly|rent/i],
  ["status", /status|occup|vacan|available/i],
  ["member", /member|tenant|resident|occupant|name/i],
];

/** Which column holds what, from the header row. Each column is used once. */
export function guessColumns(headers: string[], kind: ImportKind): Columns {
  const want = new Set(FIELDS[kind].map((f) => f.key));
  const out: Columns = {};
  const used = new Set<number>();
  for (const [field, re] of GUESS) {
    if (!want.has(field) || out[field] !== undefined) continue;
    const i = headers.findIndex((h, n) => !used.has(n) && re.test(h));
    if (i >= 0) { out[field] = i; used.add(i); }
  }
  return out;
}

/** Payouts if there are amounts, otherwise a room list. */
export function guessKind(headers: string[]): ImportKind {
  const amount = headers.some((h) => /amount|payout|net|total|earning/i.test(h));
  const room = headers.some((h) => /room/i.test(h));
  return !amount && room ? "rooms" : "payouts";
}

/** "$1,234.50" → 1234.5; "(12.00)" → -12. NaN if it isn't money. */
export function parseAmount(raw: string): number {
  const t = raw.replace(/[$,\s]/g, "");
  const neg = /^\(.*\)$/.test(t) || t.startsWith("-");
  const n = Number(t.replace(/[()-]/g, ""));
  return t && Number.isFinite(n) ? (neg ? -n : n) : NaN;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-11-03", "11/3/2026", "11/3/26" or "Nov 3, 2026" → "2026-11-03". Null if it isn't a date. */
export function parseDate(raw: string): string | null {
  const t = raw.trim();
  let y: number, m: number, d: number;
  let x = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (x) [y, m, d] = [+x[1], +x[2], +x[3]];
  else if ((x = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/))) [m, d, y] = [+x[1], +x[2], x[3].length === 2 ? 2000 + +x[3] : +x[3]];
  else if ((x = t.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/))) [m, d, y] = [MONTHS.indexOf(x[1].toLowerCase()) + 1, +x[2], +x[3]];
  else return null;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100)) return null;
  const day = `${y}-${pad(m)}-${pad(d)}`;
  return dayString(new Date(`${day}T12:00:00`)) === day ? day : null;
}

const SUFFIX: Record<string, string> = { street: "st", avenue: "ave", road: "rd", drive: "dr", lane: "ln", court: "ct", place: "pl", boulevard: "blvd", circle: "cir", terrace: "ter", parkway: "pkwy", highway: "hwy" };

/** "1420 Maple Avenue, Riverside" → "1420 maple": the house number and street name. */
export function addressKey(a: string): string {
  const words = a.toLowerCase().split(",")[0].replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean).map((w) => SUFFIX[w] ?? w);
  const num = words.findIndex((w) => /^\d+[a-z]?$/.test(w));
  return num >= 0 && words[num + 1] ? `${words[num]} ${words[num + 1]}` : words.slice(0, 2).join(" ");
}

/** The house a row's property names, if exactly one matches. */
export function matchHouse(houses: House[], property: string): House | undefined {
  const key = addressKey(property);
  if (!key) return undefined;
  const found = houses.filter((h) => addressKey(h.address) === key);
  return found.length === 1 ? found[0] : undefined;
}

// ---------- payouts ----------

export type PayoutRow = { line: number; houseId: string; on: string; amount: number; room?: string; reference?: string; id: string; dupe: boolean };
export type Skipped = { line: number; why: string };
export type PayoutPlan = { rows: PayoutRow[]; skipped: Skipped[] };

/** A short id made from text: the same row always gets the same id. */
function stableId(text: string) {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(i), 2246822519) >>> 0;
  }
  return a.toString(36) + b.toString(36);
}

const cell = (r: string[], i?: number) => (i === undefined ? "" : (r[i] ?? "").trim());

/**
 * What importing these rows would do. `houseId` is used for rows without a property column (or
 * when there isn't one); rows naming a property CoBunk doesn't know are skipped, not guessed.
 */
export function planPayouts(s: AppState, rows: string[][], cols: Columns, houseId?: string): PayoutPlan {
  const out: PayoutRow[] = [];
  const skipped: Skipped[] = [];
  const seen = new Set<string>();
  rows.forEach((r, n) => {
    const line = n + 2; // the header is line 1
    const prop = cell(r, cols.property);
    const h = prop ? matchHouse(s.houses, prop) : s.houses.find((x) => x.id === houseId);
    if (!h) return skipped.push({ line, why: prop ? `No house matches "${prop}".` : "Pick the house these payouts are for." });
    const on = parseDate(cell(r, cols.date));
    if (!on) return skipped.push({ line, why: `"${cell(r, cols.date)}" isn't a date.` });
    const amount = parseAmount(cell(r, cols.amount));
    if (Number.isNaN(amount)) return skipped.push({ line, why: `"${cell(r, cols.amount)}" isn't an amount.` });
    if (amount <= 0) return skipped.push({ line, why: "Not a payout (zero or less), so it's left out." });
    const room = cell(r, cols.room) || undefined;
    const reference = cell(r, cols.reference) || undefined;
    const cents = Math.round(amount * 100);
    let key = [h.id, on, cents, room ?? "", reference ?? ""].join("|");
    // Two identical rows in one file (same room, day and amount, no reference) are two payouts.
    for (let k = 2; seen.has(key); k++) key = `${[h.id, on, cents, room ?? "", reference ?? ""].join("|")}#${k}`;
    seen.add(key);
    const id = `pay-ps-${stableId(key)}`;
    out.push({ line, houseId: h.id, on, amount: cents / 100, room, reference, id, dupe: s.payments.some((p) => p.id === id) });
  });
  return { rows: out, skipped };
}

/** The house's PadSplit rent account, made if it doesn't have one yet. */
function padsplitAccount(s: AppState, houseId: string, first: PayoutRow[], now: string): { state: AppState; account: RentAccount } {
  const have = s.accounts.find((a) => a.houseId === houseId && a.payer === "padsplit" && !a.endOn);
  if (have) return { state: s, account: have };
  const start = [...first].sort((a, b) => a.on.localeCompare(b.on))[0];
  const typical = Math.round(first.reduce((t, r) => t + r.amount, 0) / first.length);
  const account: RentAccount = {
    id: `ra-ps-${houseId}`, orgId: s.org.id, houseId, plan: "weekly", amount: typical,
    dueDay: new Date(`${start.on}T12:00:00`).getDay(), startOn: start.on, payer: "padsplit", autopay: true, createdAt: now,
  };
  return { state: { ...s, accounts: [...s.accounts, account] }, account };
}

/** Adds the new payouts as PadSplit payments, and marks their houses as filled through PadSplit. */
export function importPayouts(s: AppState, plan: PayoutPlan, now: string): { state: AppState; added: number; total: number } {
  const fresh = plan.rows.filter((r) => !r.dupe && !s.payments.some((p) => p.id === r.id));
  if (!fresh.length) return { state: s, added: 0, total: 0 };
  let state = s;
  const byHouse = new Map<string, PayoutRow[]>();
  for (const r of fresh) byHouse.set(r.houseId, [...(byHouse.get(r.houseId) ?? []), r]);
  for (const [houseId, rows] of byHouse) {
    const made = padsplitAccount(state, houseId, rows, now);
    state = { ...made.state, houses: made.state.houses.map((h) => (h.id === houseId && h.channel !== "padsplit" ? { ...h, channel: "padsplit" } : h)) };
    const payments: Payment[] = rows.map((r) => {
      // It counts toward the latest due date on or before the day it arrived.
      const forDue = dueDates(made.account, addDays(r.on, -31), r.on).at(-1) ?? r.on;
      const p: Payment = { id: r.id, orgId: s.org.id, accountId: made.account.id, houseId, amount: r.amount, on: r.on, forDue, method: "padsplit", label: ["PadSplit payout", r.room, r.reference].filter(Boolean).join(" · "), createdAt: now };
      return p;
    });
    state = { ...state, payments: [...state.payments, ...payments] };
    const h = state.houses.find((x) => x.id === houseId);
    const sum = rows.reduce((t, r) => t + r.amount, 0);
    state = activity(state, { at: now, kind: "note", text: `Imported ${rows.length} PadSplit ${rows.length === 1 ? "payout" : "payouts"} ($${sum.toLocaleString("en-US", { maximumFractionDigits: 2 })}) for ${h?.address ?? "a house"}.`, houseId });
  }
  return { state, added: fresh.length, total: fresh.reduce((t, r) => t + r.amount, 0) };
}

// ---------- rooms ----------

export type RoomRow = { line: number; houseId: string; room: string; price?: number; filled?: boolean; member?: string };
export type RoomPlan = { rows: RoomRow[]; skipped: Skipped[] };

const FILLED = /occupied|filled|taken|rented|active|leased|booked|yes/i;
const OPEN = /vacant|open|available|empty|listed|no\b/i;

export function planRooms(s: AppState, rows: string[][], cols: Columns, houseId?: string): RoomPlan {
  const out: RoomRow[] = [];
  const skipped: Skipped[] = [];
  rows.forEach((r, n) => {
    const line = n + 2;
    const prop = cell(r, cols.property);
    const h = prop ? matchHouse(s.houses, prop) : s.houses.find((x) => x.id === houseId);
    if (!h) return skipped.push({ line, why: prop ? `No house matches "${prop}".` : "Pick the house these rooms are in." });
    const room = cell(r, cols.room);
    if (!room) return skipped.push({ line, why: "No room name." });
    const rawPrice = cell(r, cols.price);
    const price = rawPrice ? parseAmount(rawPrice) : undefined;
    if (price !== undefined && !(price > 0)) return skipped.push({ line, why: `"${rawPrice}" isn't a price.` });
    const status = cell(r, cols.status);
    const member = cell(r, cols.member) || undefined;
    const filled = status ? (FILLED.test(status) ? true : OPEN.test(status) ? false : undefined) : member ? true : undefined;
    out.push({ line, houseId: h.id, room, price, filled, member });
  });
  return { rows: out, skipped };
}

const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Brings each house's rooms in line with the list: one bed per PadSplit room. Rooms already there
 * keep their beds and members; their price and open/filled state follow the list.
 */
export function importRooms(s: AppState, plan: RoomPlan, now: string): { state: AppState; added: number; updated: number } {
  let added = 0;
  let updated = 0;
  let state = s;
  const byHouse = new Map<string, RoomRow[]>();
  for (const r of plan.rows) byHouse.set(r.houseId, [...(byHouse.get(r.houseId) ?? []), r]);
  for (const [houseId, rows] of byHouse) {
    const before = state;
    const counts = added + updated;
    state = {
      ...state,
      houses: state.houses.map((h) => {
        if (h.id !== houseId) return h;
        const rooms: Room[] = h.rooms.map((x) => ({ ...x, beds: [...x.beds] }));
        for (const r of rows) {
          const found = rooms.find((x) => norm(x.name) === norm(r.room) || x.beds.some((b) => norm(b.label) === norm(r.room)));
          if (!found) {
            const bed: Bed = { id: `bed-ps-${houseId}-${norm(r.room)}`, label: r.room, price: r.price ?? 0, status: r.filled ? "filled" : "open" };
            rooms.push({ id: `room-ps-${houseId}-${norm(r.room)}`, name: r.room, beds: [bed] });
            added++;
            continue;
          }
          // The bed with the room's name, or the room's only bed.
          const i = found.beds.findIndex((b) => norm(b.label) === norm(r.room));
          const at = i >= 0 ? i : found.beds.length === 1 ? 0 : -1;
          if (at < 0) continue;
          const b = found.beds[at];
          const next: Bed = { ...b };
          if (r.price !== undefined) next.price = r.price;
          // A bed with one of your members in it stays filled.
          if (r.filled === true && b.status === "open") next.status = "filled";
          if (r.filled === false && b.status === "filled" && !b.memberId) next.status = "open";
          const changed = next.price !== b.price || next.status !== b.status;
          found.beds[at] = next;
          if (changed) updated++;
        }
        return { ...h, channel: "padsplit", rooms, bedrooms: Math.max(h.bedrooms, rooms.length) };
      }),
    };
    // Nothing new for this house (the same list again): leave it as it was.
    if (added + updated === counts && before.houses.find((x) => x.id === houseId)?.channel === "padsplit") {
      state = before;
      continue;
    }
    const h = state.houses.find((x) => x.id === houseId);
    state = activity(state, { at: now, kind: "note", text: `Imported ${rows.length} PadSplit ${rows.length === 1 ? "room" : "rooms"} for ${h?.address ?? "a house"}.`, houseId });
  }
  return { state, added, updated };
}
