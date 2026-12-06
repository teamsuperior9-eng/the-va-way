// What a housing voucher (HUD-VASH, Section 8) pays for a house lead, next to its asking rent.
// Pure functions with tests (voucher.test.ts). The figures are HUD's Fair Market Rents, from the
// voucherRents function (functions/src/hud-fmr.ts); the app asks for them in voucher-rents.ts.
//
// It's a guide, not a promise: each housing authority sets its own payment standard, usually
// 90 to 110% of the FMR. VOUCHER_NOTE says so, once, in small text.

import type { House, FbPost } from "./types";
import type { VoucherRent } from "../../functions/src/hud-fmr-model";
import { money } from "./deal-math";

export type { VoucherRent };

export const VOUCHER_NOTE = "A guide, not a promise: each housing authority sets its own payment standard, usually 90–110% of HUD's figure.";

/** "Close" is over the voucher amount by no more than this share of it. */
export const CLOSE_SHARE = 0.05;

/** A house's ZIP: the saved one, or the 5 digits at the end of its address ("… Riverside, CA 92506"). */
export function zipOf(house?: Pick<House, "zip" | "address" | "city">, post?: Pick<FbPost, "zip" | "address">): string | undefined {
  const pick = (z?: string) => (z && /^\d{5}(-\d{4})?$/.test(z.trim()) ? z.trim().slice(0, 5) : undefined);
  const tail = (s?: string) => (s ? /\b(\d{5})(?:-\d{4})?\s*$/.exec(s.trim())?.[1] : undefined);
  return pick(house?.zip) ?? tail(house?.address) ?? tail(house?.city) ?? pick(post?.zip) ?? tail(post?.address);
}

/**
 * What a voucher pays for this many bedrooms. HUD's rule past 4 bedrooms: each one adds 15% of
 * the 4-bedroom amount. Undefined when the bedrooms aren't known (0 or missing).
 */
export function paysFor(v: VoucherRent, bedrooms?: number): number | undefined {
  if (!bedrooms || !Number.isFinite(bedrooms) || bedrooms < 1) return undefined;
  const b = Math.floor(bedrooms);
  if (b <= 4) return v.rents[b];
  return Math.round(v.rents[4] * (1 + 0.15 * (b - 4)));
}

export type Fit = "fits" | "close" | "over";

/** fits: the rent is at or under what the voucher pays. close: over by 5% or less. over: more than that. */
export function voucherFit(rent: number | undefined, pays: number | undefined): Fit | undefined {
  if (!rent || !pays || rent <= 0 || pays <= 0) return undefined;
  if (rent <= pays) return "fits";
  return rent <= pays * (1 + CLOSE_SHARE) ? "close" : "over";
}

export const FIT_TONE: Record<Fit, "g" | "y" | "r"> = { fits: "g", close: "y", over: "r" };

const where = (v: VoucherRent) => (v.kind === "zip" ? `ZIP ${v.zip}` : v.area);
const beds = (b: number) => `${Math.floor(b)} ${Math.floor(b) === 1 ? "bedroom" : "bedrooms"}`;

/** Everything the house panel and the lead rows show. Undefined when there's nothing to say. */
export function voucherView(v: VoucherRent | null | undefined, bedrooms?: number, rent?: number) {
  if (!v) return undefined;
  const pays = paysFor(v, bedrooms);
  if (!pays || !bedrooms) return undefined;
  const fit = voucherFit(rent, pays);
  const gap = rent ? rent - pays : 0;
  const line = `A voucher pays up to ${money(pays)} for ${beds(bedrooms)} here (HUD ${v.year}, ${where(v)}).`;
  const verdict =
    fit === "fits" ? { label: "The rent fits", why: gap === 0 ? `The asking rent is exactly what a voucher pays.` : `The asking rent of ${money(rent!)} is ${money(-gap)} under it.` }
    : fit === "close" ? { label: "It's close", why: `The asking rent of ${money(rent!)} is ${money(gap)} over, within 5%. Worth asking the owner to meet it.` }
    : fit === "over" ? { label: "It's over", why: `The asking rent of ${money(rent!)} is ${money(gap)} over what a voucher pays.` }
    : undefined;
  const chip = fit === "fits" ? "Voucher fits" : fit === "close" ? "Voucher: close" : fit === "over" ? `${money(gap)} over voucher` : `Voucher ${money(pays)}`;
  return { pays, fit, tone: fit ? FIT_TONE[fit] : ("" as const), line, verdict, chip };
}
