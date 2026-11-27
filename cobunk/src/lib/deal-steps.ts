// The guided deal: six steps from a found lead to a signed lease.
// Each step lists what it needs (and where that comes from) and what happens automatically.

import type { Deal, House, Person } from "./types";
import { buyDeal, leaseDeal, money } from "./deal-math";

export type NeedSource = "record" | "needed" | "calculated";
export type Need = { label: string; source: NeedSource; value?: string; ok: boolean };

export type DealStep = {
  key: string;
  title: string;
  owner: "Owner" | "VA";
  what: string;
  automatic: string[];
  needs: (d: Deal, h: House, p: Person) => Need[];
};

const has = (v?: string | number | null) => v !== undefined && v !== null && String(v).trim() !== "" && v !== 0;

export const TOUR_ITEMS: { key: string; label: string; must: boolean }[] = [
  { key: "bedrooms", label: "Bedrooms match the listing and each has a door", must: true },
  { key: "egress", label: "Every bedroom has a window you can climb out of", must: true },
  { key: "smoke", label: "Smoke and carbon monoxide alarms work", must: true },
  { key: "bath", label: "Enough bathrooms for the people you plan", must: true },
  { key: "parking", label: "Parking or a bus stop nearby", must: false },
  { key: "kitchen", label: "Kitchen can handle shared use", must: false },
  { key: "laundry", label: "Washer and dryer, or a laundromat close by", must: false },
  { key: "repairs", label: "No big repairs needed (roof, water, mold)", must: true },
];

/** Profit and verdict for the deal's mode (lease the house, or buy it). */
export function dealResult(d: Deal) {
  if (d.mode === "buy") {
    const r = buyDeal(d.buy);
    return { profit: r.profit, verdict: r.verdict, message: r.message };
  }
  const r = leaseDeal(d.lease);
  return { profit: r.profit, verdict: r.verdict, message: r.message };
}

/** Rooms and people per room the deal plans for, whichever mode. */
export function dealBeds(d: Deal) {
  const i = d.mode === "buy" ? d.buy : d.lease;
  return { rooms: Math.max(1, i.rooms), perRoom: Math.max(1, i.peoplePerRoom), price: i.pricePerPerson };
}

export function stepTitle(i: number, d?: Deal) {
  const s = DEAL_STEPS[i];
  if (!s) return "Signed";
  if (d?.mode === "buy" && s.key === "sign") return "Sign purchase agreement";
  return s.title;
}

export function tourScore(d: Deal) {
  const done = TOUR_ITEMS.filter((t) => d.tour[t.key]).length;
  const missingMust = TOUR_ITEMS.filter((t) => t.must && !d.tour[t.key]);
  return { done, total: TOUR_ITEMS.length, missingMust, pass: missingMust.length === 0 };
}

export const DEAL_STEPS: DealStep[] = [
  {
    key: "found",
    title: "Lead found",
    owner: "VA",
    what: "Check you have the house and the owner's contact details. They're saved once on the house and person records.",
    automatic: ["A call task for the VA, due today", "The lead shows in House hunt as Calling"],
    needs: (_d, h, p) => [
      { label: "Address", source: "record", value: h.address, ok: has(h.address) },
      { label: "Owner name", source: "record", value: p.name, ok: has(p.name) },
      { label: "Owner phone or email", source: "record", value: p.phone || p.email, ok: has(p.phone) || has(p.email) },
      { label: "Bedrooms", source: "record", value: h.bedrooms ? String(h.bedrooms) : "", ok: has(h.bedrooms) },
      { label: "Asking rent", source: "record", value: h.askingRent ? "$" + h.askingRent.toLocaleString() : "", ok: has(h.askingRent) },
    ],
  },
  {
    key: "call",
    title: "First call",
    owner: "VA",
    what: "Call the owner. Explain that a company leases the whole house and rents rooms, and ask if they're open to it.",
    automatic: ["The call is logged on the owner's record", "If they're open to it, a task to run the numbers"],
    needs: (d) => [
      { label: "Call outcome", source: "needed", value: d.fields.callOutcome, ok: has(d.fields.callOutcome) },
      { label: "Open to renting by the room?", source: "needed", value: d.fields.openToRooms, ok: d.fields.openToRooms === "Yes" },
      { label: "Best time to tour", source: "needed", value: d.fields.tourTime, ok: has(d.fields.tourTime) },
    ],
  },
  {
    key: "numbers",
    title: "Check the numbers",
    owner: "Owner",
    what: "Run the deal check. Rent and bedrooms come from the house record; set your room price and costs.",
    automatic: ["Monthly profit saved on the house record", "A task to book the tour"],
    needs: (d, h) => {
      if (d.mode === "buy") {
        const r = buyDeal(d.buy);
        const comps = d.buy.comps.filter((c) => c > 0).length;
        return [
          { label: "Asking price", source: "record", value: d.buy.askingPrice ? money(d.buy.askingPrice) : "", ok: has(d.buy.askingPrice) },
          { label: "Recent sales nearby", source: "needed", value: comps ? `${comps} entered` : "", ok: comps > 0 },
          { label: "Max offer", source: "calculated", value: money(r.maxOffer), ok: r.maxOffer > 0 },
          { label: "Estimated profit", source: "calculated", value: money(r.profit) + "/mo", ok: r.profit > 0 },
        ];
      }
      const r = leaseDeal(d.lease);
      return [
        { label: "Monthly rent", source: "record", value: "$" + d.lease.rent.toLocaleString(), ok: has(d.lease.rent) || has(h.askingRent) },
        { label: "Price per person", source: "needed", value: "$" + d.lease.pricePerPerson.toLocaleString(), ok: has(d.lease.pricePerPerson) },
        { label: "Estimated profit", source: "calculated", value: "$" + Math.round(r.profit).toLocaleString() + "/mo", ok: r.profit > 0 },
      ];
    },
  },
  {
    key: "tour",
    title: "Tour the house",
    owner: "Owner",
    what: "Walk the house with the checklist. Every must-have needs a check before you make an offer.",
    automatic: ["Tour score saved on the deal", "A task to send the offer"],
    needs: (d) => {
      const t = tourScore(d);
      return [
        { label: "Checklist", source: "needed", value: `${t.done} of ${t.total}`, ok: t.done > 0 },
        { label: "Must-haves", source: "calculated", value: t.pass ? "All passed" : `${t.missingMust.length} missing`, ok: t.pass },
      ];
    },
  },
  {
    key: "offer",
    title: "Make the offer",
    owner: "Owner",
    what: "Offer a company lease. Room-rental permission is part of every offer. Buying? Offer a price and seller-finance terms.",
    automatic: ["The offer is logged on the owner's record", "A follow-up task in 2 days"],
    needs: (d) =>
      d.mode === "buy"
        ? [
            { label: "Offer price", source: "needed", value: d.fields.offerPrice ? money(Number(d.fields.offerPrice)) : "", ok: Number(d.fields.offerPrice) > 0 },
            { label: "Down payment", source: "record", value: d.buy.down ? money(d.buy.down) : "", ok: has(d.buy.down) },
            { label: "Offer sent", source: "needed", value: d.offer.sentAt ? "Sent" : "Not yet", ok: has(d.offer.sentAt) },
          ]
        : [
            { label: "Monthly rent offered", source: "needed", value: d.offer.monthlyRent ? "$" + d.offer.monthlyRent.toLocaleString() : "", ok: has(d.offer.monthlyRent) },
            { label: "Lease length", source: "needed", value: d.offer.termMonths ? d.offer.termMonths + " months" : "", ok: has(d.offer.termMonths) },
            { label: "Permission to rent rooms", source: "needed", value: d.offer.permissionToRentRooms ? "Included" : "Missing", ok: d.offer.permissionToRentRooms },
            { label: "Offer sent", source: "needed", value: d.offer.sentAt ? "Sent" : "Not yet", ok: has(d.offer.sentAt) },
          ],
  },
  {
    key: "sign",
    title: "Sign lease & permission",
    owner: "Owner",
    what: "Get the lease and the written room-rental permission signed. Don't open beds without both.",
    automatic: ["House record moves to Launching", "Rooms and beds created from the deal", "Launch tasks for the house manager", "The owner becomes a landlord on their record"],
    needs: (d) =>
      d.mode === "buy"
        ? [
            { label: "Purchase agreement signed", source: "needed", value: d.fields.purchaseSigned === "Yes" ? "Yes" : "No", ok: d.fields.purchaseSigned === "Yes" },
            { label: "Closing date", source: "needed", value: d.fields.closingDate, ok: has(d.fields.closingDate) },
          ]
        : [
            { label: "Lease signed", source: "needed", value: d.fields.leaseSigned === "Yes" ? "Yes" : "No", ok: d.fields.leaseSigned === "Yes" },
            { label: "Room-rental permission signed", source: "needed", value: d.fields.permissionSigned === "Yes" ? "Yes" : "No", ok: d.fields.permissionSigned === "Yes" },
            { label: "Lease start date", source: "needed", value: d.fields.leaseStart, ok: has(d.fields.leaseStart) },
          ],
  },
];

export function stepProgress(d: Deal) {
  return { done: d.completed.length, total: DEAL_STEPS.length, current: DEAL_STEPS[Math.min(d.step, DEAL_STEPS.length - 1)] };
}
