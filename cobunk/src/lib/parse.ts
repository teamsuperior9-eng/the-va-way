// Reading money, dates and addresses the ways spreadsheets and reports write them.
// Used by the rent ledger import (rent-ledger.ts).

import type { House } from "./types";
import { dayString } from "./ops";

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

/** The house an address names, if exactly one matches. */
export function matchHouse(houses: House[], property: string): House | undefined {
  const key = addressKey(property);
  if (!key) return undefined;
  const found = houses.filter((h) => addressKey(h.address) === key);
  return found.length === 1 ? found[0] : undefined;
}
