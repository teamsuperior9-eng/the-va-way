// The guided launch: eight steps from a signed lease to open beds.

import type { AppState, Deal, House, Launch } from "./types";
import { has, type FlowStep, type Need } from "./flow";
import { checkAd, SHOTS } from "./listing";
import { withBook } from "./book-checks";

export type LaunchCtx = { l: Launch; h: House; deal?: Deal; s: AppState };

const yes = (v: boolean | undefined, label: string, source: Need["source"] = "needed"): Need => ({ label, source, value: v ? "Done" : "Not yet", ok: !!v });

export function bedsIn(h: House) {
  return h.rooms.flatMap((r) => r.beds);
}

export function shotsDone(l: Launch) {
  return SHOTS.filter((s) => l.shots[s.key]).length;
}

export function roomPrice(c: LaunchCtx) {
  const beds = bedsIn(c.h);
  return beds[0]?.price ?? c.deal?.lease.pricePerPerson ?? 0;
}

export const LAUNCH_STEPS: FlowStep<LaunchCtx>[] = withBook("launch", [
  {
    key: "lease",
    title: "Lease & permission",
    owner: "Owner",
    what: "Carried over from the deal. Nothing to enter again.",
    automatic: ["This launch is linked to the house record and the deal", "Step 2, Fill the waitlist, starts now, alongside these launch steps"],
    link: { href: (c) => (c.deal ? `/deals/${c.deal.id}` : `/houses/${c.h.id}`), label: "Open the deal" },
    needs: ({ deal }) => {
      if (deal?.mode === "buy") return [{ label: "Purchase agreement", source: "record", value: deal.fields.purchaseSigned === "Yes" ? `Signed · closing ${deal.fields.closingDate || "date not set"}` : "Not signed", ok: deal.fields.purchaseSigned === "Yes" }];
      return [
        { label: "Company lease", source: "record", value: deal?.fields.leaseSigned === "Yes" ? `Signed · ${deal.offer.termMonths} months` : "Not signed", ok: deal?.fields.leaseSigned === "Yes" },
        { label: "Room-rental permission", source: "record", value: deal?.fields.permissionSigned === "Yes" ? "Signed" : "Not signed", ok: deal?.fields.permissionSigned === "Yes" },
      ];
    },
  },
  {
    key: "rules",
    title: "City rules & insurance",
    owner: "Owner",
    what: "Check the city rules for this address and add the insurance policy.",
    automatic: ["A task to renew the insurance before the policy year ends"],
    needs: ({ l, h }) => [
      { label: "Most unrelated adults allowed", source: "needed", value: l.fields.peopleLimit, ok: has(l.fields.peopleLimit) },
      { label: "Beds planned", source: "record", value: String(bedsIn(h).length), ok: true },
      { label: "Insurance policy number", source: "needed", value: l.fields.policy, ok: has(l.fields.policy) },
      yes(l.checks.rulesChecked, "City rules checked for this address"),
    ],
  },
  {
    key: "utilities",
    title: "Utilities & Wi-Fi",
    owner: "House manager",
    what: "Switch power, water, gas and internet into the company name.",
    automatic: ["The Wi-Fi name goes on the house rules poster", "A task to log the first bills for this house"],
    needs: ({ l }) => [
      yes(l.checks.power, "Power"),
      yes(l.checks.water, "Water"),
      yes(l.checks.gas, "Gas"),
      yes(l.checks.internet, "Internet"),
      { label: "Wi-Fi name", source: "needed", value: l.fields.wifi, ok: has(l.fields.wifi) },
    ],
  },
  {
    key: "furnish",
    title: "Furnish rooms",
    owner: "House manager",
    what: "Set up every bed with your standard room kit: bed, dresser, lamp and a lock on the door.",
    automatic: ["Beds show on the bed board as ready, waiting for open day"],
    link: { href: () => "/members/beds", label: "Open Beds" },
    needs: ({ l, h }) => [
      { label: "Rooms and beds", source: "record", value: `${h.rooms.length} rooms · ${bedsIn(h).length} beds`, ok: bedsIn(h).length > 0 },
      yes(l.checks.bedsSetUp, "Every bed set up"),
      yes(l.checks.locks, "Locks on every bedroom door"),
    ],
  },
  {
    key: "safety",
    title: "Safety check",
    owner: "House manager",
    what: "Smoke alarms in every bedroom and hall, a carbon monoxide alarm, an extinguisher in the kitchen and clear exits. Take a photo of each.",
    automatic: ["A yearly safety check on the calendar"],
    needs: ({ l, h }) => [
      yes(l.checks.smoke, `Smoke alarms (${h.rooms.length} bedrooms + halls)`),
      yes(l.checks.co, "Carbon monoxide alarm"),
      yes(l.checks.extinguisher, "Fire extinguisher in the kitchen"),
      yes(l.checks.exits, "Exits clear, bedroom windows open"),
    ],
  },
  {
    key: "poster",
    title: "House rules & poster",
    owner: "House manager",
    what: "Use your standard rules and print the poster for the kitchen and hall.",
    automatic: ["The same rules go into every member agreement for this house"],
    link: { href: (c) => `/launch/rules?house=${c.h.id}`, label: "Open House rules & poster" },
    needs: ({ l, s }) => {
      const on = s.settings.houseRules.filter((r) => r.on).length;
      const mgr = s.people.find((p) => p.id === s.houses.find((x) => x.id === l.houseId)?.managerId);
      return [
        { label: "House rules", source: "record", value: `${on} rules`, ok: on > 0 },
        { label: "Wi-Fi & house manager", source: "calculated", value: `${l.fields.wifi || "Wi-Fi not set"} · ${mgr?.name ?? "no manager"}`, ok: has(l.fields.wifi) && !!mgr },
        yes(l.checks.poster, "Poster printed and posted"),
      ];
    },
  },
  {
    key: "listing",
    title: "Photos & listing",
    owner: "VA",
    what: "Take the 14 listing photos and write the ad. The wording check runs before you post.",
    automatic: ["Open beds show in the caseworker portal", "The ad is ready to copy into your listing sites"],
    link: { href: (c) => `/listings?launch=${c.l.id}`, label: "Open List the rooms" },
    needs: (c) => {
      const done = shotsDone(c.l);
      const flags = checkAd(c.l.fields.ad ?? "");
      return [
        { label: "Photos", source: "needed", value: `${done} of ${SHOTS.length} shots`, ok: done === SHOTS.length },
        { label: "Price per bed", source: "record", value: `$${roomPrice(c).toLocaleString()}`, ok: roomPrice(c) > 0 },
        { label: "Ad written", source: "needed", value: has(c.l.fields.ad) ? "Written" : "Not yet", ok: has(c.l.fields.ad) },
        { label: "Ad wording check", source: "calculated", value: flags.length ? `${flags.length} to fix` : "Passes", ok: has(c.l.fields.ad) && !flags.length },
      ];
    },
  },
  {
    key: "open",
    title: "Open beds",
    owner: "Owner",
    what: "Turn the beds on. People already matched to a bed move on in their placement steps.",
    automatic: ["Beds open on the bed board", "The house moves to Open beds", "Matched people's caseworkers are told the beds are open"],
    link: { href: () => "/members", label: "Open Sign up members" },
    needs: ({ l, h }) => {
      const matched = bedsIn(h).filter((b) => b.matchedId).length;
      return [
        { label: "Open date", source: "needed", value: l.fields.openDate, ok: has(l.fields.openDate) },
        { label: "Matched people", source: "calculated", value: matched ? `${matched} waiting` : "None yet, that's fine", ok: true },
      ];
    },
  },
]);

export function launchCtx(s: AppState, l: Launch): LaunchCtx | null {
  const h = s.houses.find((x) => x.id === l.houseId);
  if (!h) return null;
  return { l, h, deal: s.deals.find((d) => d.id === l.dealId), s };
}
