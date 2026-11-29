// Leads › Market check: what rooms rent for nearby. The middle price (bills included) is what the
// deal check on Find leads and Leads uses for a room until you run houses of your own.

import type { AppState, MarketRoom } from "./types";
import { median } from "./deal-math";

/** Added to a room's price when its bills aren't included, so rooms compare like with like. */
export const BILLS = 150;

const NONE: MarketRoom[] = [];
/** The saved rooms (the same empty list each time when there are none, so pages can compare it). */
export const marketRoomsOf = (s: AppState): MarketRoom[] => s.settings.marketRooms ?? NONE;

/** The rooms' middle price with bills, rounded to $25, and their range. Null with no priced rooms. */
export function marketPrice(rooms: MarketRoom[]): { price: number; low: number; high: number; count: number } | null {
  const prices = rooms.filter((r) => r.price > 0).map((r) => r.price + (r.utilities ? 0 : BILLS));
  if (!prices.length) return null;
  return { price: Math.round(median(prices) / 25) * 25, low: Math.min(...prices), high: Math.max(...prices), count: prices.length };
}

export function setMarketRooms(s: AppState, rooms: MarketRoom[]): AppState {
  return { ...s, settings: { ...s.settings, marketRooms: rooms.map((r) => ({ ...r, where: r.where.slice(0, 120), price: Math.max(0, Math.round(Number(r.price) || 0)) })) } };
}
