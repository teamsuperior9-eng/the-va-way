// Listing photo shot list and the ad wording check (fair housing).

export const SHOTS: { key: string; area: string; t: string; tip: string }[] = [
  { key: "front", area: "Outside", t: "Front of house", tip: "Stand across the street at a slight angle so the whole house fits. Midday light, no cars blocking." },
  { key: "parking", area: "Outside", t: "Parking", tip: "Show the driveway or street parking and how many cars fit." },
  { key: "kitchen", area: "Shared", t: "Kitchen, wide", tip: "Shoot from the doorway corner. Counters clear, lights on, dish rack put away." },
  { key: "food", area: "Shared", t: "Food storage", tip: "Open one labeled shelf and a fridge bin so people see they get their own space." },
  { key: "living", area: "Shared", t: "Living room", tip: "Shoot toward the window from the far corner. Pillows straight, TV off, cords hidden." },
  { key: "laundry", area: "Shared", t: "Laundry", tip: "Washer and dryer with the doors open. Clear the top." },
  { key: "patio", area: "Shared", t: "Back patio", tip: "Show seating and space. Skip it if it needs cleaning first." },
  { key: "room", area: "Room", t: "Room, wide", tip: "From the corner by the door at chest height. Bed made, blinds open, floor clear." },
  { key: "bed", area: "Room", t: "Bed & storage", tip: "Bed, nightstand, lamp and dresser in one shot." },
  { key: "closet", area: "Room", t: "Closet", tip: "Doors open, empty hangers, shelf visible." },
  { key: "window", area: "Room", t: "Window light", tip: "Show the natural light. Open the blinds all the way." },
  { key: "bath", area: "Bathroom", t: "Bathroom, wide", tip: "Seat down, towels folded, nothing on the counter." },
  { key: "shower", area: "Bathroom", t: "Shower", tip: "Clean glass or curtain pulled back, products put away." },
  { key: "nearby", area: "Outside", t: "Bus stop or store", tip: "A quick shot of the bus stop or grocery store if it is close by." },
];

export const EVERY_SHOT =
  "Daytime, blinds open, every light on. Beds made, counters clear. No people, no mail, no meds or personal things. Never photograph members or their rooms without asking first.";

type Flag = { re: RegExp; why: string; fix: string };

// Words that show a preference for or against a group of people. A helper, not legal advice.
const FLAGS: Flag[] = [
  { re: /\b(perfect|ideal|great) for (single |working |young )*(men|women|guys|ladies|singles?|couples?|students?|seniors?|retirees?)\b/i, why: "Names who you want by sex, age or family status.", fix: "Private room in a quiet home with house rules." },
  { re: /\b(men|women|males?|females?|guys|ladies) only\b/i, why: "Names who you want by sex.", fix: "Private room in a quiet home with house rules." },
  { re: /\bno (kids|children|families)\b/i, why: "Turning away families with children is not allowed in most housing.", fix: "Describe the room and the house rules instead." },
  { re: /\bno (section\s*8|vouchers?|ssi|ssdi|government assistance|welfare)\b/i, why: "Refusing a source of income is illegal in many states and cities.", fix: "Remove it. Screen everyone by the same written rules." },
  { re: /\b(christian|catholic|muslim|jewish|church[- ]going|religious) (home|household|house|people|tenants?|members?)\b/i, why: "Naming a religion shows a preference.", fix: "Quiet hours 10pm to 7am." },
  { re: /\b(english only|english speakers? only|americans? only|no immigrants|citizens only)\b/i, why: "Shows a preference by national origin.", fix: "Remove it. Everyone applies the same way." },
  { re: /\b(no wheelchairs?|able[- ]bodied|must be healthy|no disabled|no handicapped)\b/i, why: "Turning people away for a disability is not allowed.", fix: "List the access facts instead, like \"Second-floor room, no elevator.\"" },
  { re: /\b(young professionals?|mature adults?|empty nesters?)\b/i, why: "Names who you want by age or family status.", fix: "Furnished room in a managed shared home." },
];

export type AdFlag = { text: string; why: string; fix: string };

export function checkAd(text: string): AdFlag[] {
  const out: AdFlag[] = [];
  for (const f of FLAGS) {
    const m = text.match(f.re);
    if (m && !out.some((o) => o.text.toLowerCase() === m[0].trim().toLowerCase())) out.push({ text: m[0].trim(), why: f.why, fix: f.fix });
  }
  return out;
}

/** Takes the flagged wording out of the ad (whole sentences), keeping everything else. */
export function fixAd(text: string): string {
  const flags = checkAd(text);
  if (!flags.length) return text;
  const sentences = text.match(/[^.!?]+[.!?]*\s*/g) ?? [text];
  return sentences
    .filter((s) => !flags.some((f) => s.toLowerCase().includes(f.text.toLowerCase())))
    .join("")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function defaultAd(address: string, price: number) {
  return `Furnished private room in a clean shared home at ${address}. Utilities, Wi-Fi and laundry included. Close to the bus line and a grocery store. Every member signs the same house rules. $${price.toLocaleString()} a month.`;
}
