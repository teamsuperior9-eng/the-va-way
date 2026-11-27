// Sample company used until the operator connects their own data. All names and addresses are made up.

import type { AppState, Bed, Deal, House, Lead, Person, Room, Task, Activity } from "./types";
import { blankDeal } from "./ops";

export const ORG_ID = "sunrise";
const T = "2026-11-26T15:00:00.000Z";
const at = (daysAgo: number, hour = 15) => {
  const d = new Date(Date.UTC(2026, 10, 26 - daysAgo, hour));
  return d.toISOString();
};

function person(id: string, name: string, roles: Person["roles"], extra: Partial<Person> = {}): Person {
  return { id, orgId: ORG_ID, name, roles, textOk: false, createdAt: at(30), ...extra };
}

const FIRST = ["Luis", "Kevin", "Sam", "Ricky", "Dwayne", "Tony", "Mike", "Eddie", "Carl", "Nate", "Ben", "Jose", "Leon", "Greg", "Chris", "Paul", "Ivan", "Rob", "Dan", "Will", "Owen", "Hank", "Troy", "Gil", "Ken", "Lamar"];
let fi = 0;

function rooms(houseId: string, spec: { name: string; beds: [string, number, Bed["status"], string?, boolean?][] }[], people: Person[]): Room[] {
  return spec.map((r, ri) => ({
    id: `${houseId}-r${ri + 1}`,
    name: r.name,
    beds: r.beds.map(([label, price, status, memberName, late]) => {
      let memberId: string | undefined;
      if (status === "filled") {
        const name = memberName ?? `${FIRST[fi++ % FIRST.length]} ${String.fromCharCode(65 + (fi % 26))}.`;
        memberId = `p-${houseId}-${label}`.toLowerCase();
        people.push(person(memberId, name, ["member"], { createdAt: at(120) }));
      }
      return { id: `${houseId}-${label}`.toLowerCase(), label, price, status, memberId, late };
    }),
  }));
}

function fullHouse(houseId: string, beds: number, price: number, people: Person[]): Room[] {
  const spec = [] as { name: string; beds: [string, number, Bed["status"]][] }[];
  for (let i = 0; i < beds; i += 2) {
    const n = i / 2 + 1;
    spec.push({ name: `Room ${n}`, beds: [[`${n}A`, price, "filled"], ...(i + 1 < beds ? [[`${n}B`, price, "filled"] as [string, number, Bed["status"]]] : [])] });
  }
  return rooms(houseId, spec, people);
}

export function seed(): AppState {
  const people: Person[] = [
    person("p-kim", "Kim", ["team"], { title: "VA", email: "kim@sunrise.example", textOk: true }),
    person("p-jordan", "Jordan", ["team"], { title: "House manager", phone: "(555) 010-2200", textOk: true }),
    person("p-gloria", "Gloria T.", ["landlord"], { phone: "(555) 014-3321", email: "gloria.t@example.com" }),
    person("p-harold", "Harold W.", ["landlord"], { phone: "(555) 014-8870" }),
    person("p-paul", "Paul R.", ["owner_lead"], { phone: "(555) 019-4410", email: "paulr@example.com", createdAt: at(6) }),
    person("p-dana", "Dana K.", ["owner_lead"], { phone: "(555) 012-6612", createdAt: at(3) }),
    person("p-mike", "Mike S.", ["owner_lead"], { phone: "(555) 017-0091", createdAt: at(1) }),
    person("p-linda", "Linda P.", ["owner_lead"], { phone: "(555) 013-5530", createdAt: at(2) }),
    person("p-omar", "Omar J.", ["owner_lead"], { email: "omar.j@example.com", createdAt: at(0) }),
    person("p-rachel", "Rachel B.", ["owner_lead"], { phone: "(555) 018-2276", createdAt: at(5) }),
    person("p-steve", "Steve W.", ["owner_lead"], { phone: "(555) 016-7714", createdAt: at(1) }),
    person("p-alvarez", "Ms. Alvarez", ["caseworker"], { company: "Westgate VA Medical Center", email: "alvarez@westgate-va.example", phone: "(555) 011-4000" }),
    person("p-ortiz", "J. Ortiz", ["caseworker"], { company: "Riverside Mission", phone: "(555) 011-7788" }),
    person("p-derrick", "Derrick H.", ["applicant"], { phone: "(555) 015-2299", textOk: true, notes: "Referred by Ms. Alvarez. Matched to 418 Pine St, Room 2. Moving in Dec 20." }),
    person("p-marcus", "Marcus L.", ["applicant"], { phone: "(555) 015-8812", notes: "Referred by J. Ortiz. Documents due." }),
  ];

  const elmRooms = rooms("elm", [
    { name: "Room 1", beds: [["1A", 1100, "filled", "Ray T."], ["1B", 1050, "filled", "Andre W.", true]] },
    { name: "Room 2", beds: [["2A", 1100, "filled", "Calvin B."], ["2B", 1100, "filled", "Terrence M."]] },
    { name: "Room 3", beds: [["3A", 1050, "filled", "James O."], ["3B", 1050, "open"]] },
    { name: "Room 4", beds: [["4A", 1100, "filled", "Victor S."], ["4B", 1100, "open"]] },
  ], people);

  const birchRooms = fullHouse("birch", 12, 800, people);
  birchRooms[2].beds[1].late = true; // Chris N. is late
  birchRooms[5].beds[1] = { ...birchRooms[5].beds[1], status: "open", memberId: undefined };
  people.splice(people.findIndex((p) => p.id === "p-birch-6b"), 1);
  const chris = people.find((p) => p.id === "p-birch-3b");
  if (chris) chris.name = "Chris N.";

  const pineRooms: Room[] = [1, 2, 3, 4, 5, 6].map((n) => ({
    id: `pine-r${n}`,
    name: `Room ${n}`,
    beds: [{ id: `pine-${n}a`, label: `${n}A`, price: 1000, status: "open" as const, matchedId: n === 2 ? "p-derrick" : undefined }],
  }));

  const houses: House[] = [
    { id: "oak", orgId: ORG_ID, address: "77 Oak Ct", city: "Riverside", ownerId: undefined, bedrooms: 5, bathrooms: 3, askingRent: 2400, status: "full", source: "listing", rooms: fullHouse("oak", 10, 900, people), managerId: "p-jordan", monthlyProfit: 5200, createdAt: at(400) },
    { id: "maple", orgId: ORG_ID, address: "1420 Maple Ave", city: "Riverside", bedrooms: 2, bathrooms: 1, askingRent: 1500, status: "full", source: "mailer", rooms: fullHouse("maple", 4, 900, people), managerId: "p-jordan", monthlyProfit: 1650, createdAt: at(300) },
    { id: "birch", orgId: ORG_ID, address: "9 Birch Ln", city: "Riverside", bedrooms: 6, bathrooms: 3, askingRent: 2900, status: "open", source: "records", rooms: birchRooms, managerId: "p-jordan", monthlyProfit: 4900, createdAt: at(250) },
    { id: "elm", orgId: ORG_ID, address: "305 Elm St", city: "Riverside", ownerId: "p-harold", bedrooms: 4, bathrooms: 2, askingRent: 1800, status: "open", source: "listing", rooms: elmRooms, managerId: "p-jordan", monthlyProfit: 4100, createdAt: at(260) },
    { id: "pine", orgId: ORG_ID, address: "418 Pine St", city: "Riverside", ownerId: "p-gloria", bedrooms: 6, bathrooms: 2, askingRent: 1500, status: "launching", source: "listing", rooms: pineRooms, managerId: "p-jordan", monthlyProfit: 3950, dealId: "d-pine", createdAt: at(40) },
    { id: "cedar", orgId: ORG_ID, address: "2210 Cedar Rd", city: "Riverside", ownerId: "p-paul", bedrooms: 5, bathrooms: 2, askingRent: 1650, status: "deal", source: "listing", rooms: [], dealId: "d-cedar", createdAt: at(6) },
    { id: "willow", orgId: ORG_ID, address: "58 Willow Way", city: "Riverside", ownerId: "p-dana", bedrooms: 4, bathrooms: 2, askingPrice: 165000, status: "deal", source: "records", rooms: [], dealId: "d-willow", createdAt: at(3) },
    { id: "aspen", orgId: ORG_ID, address: "14 Aspen Dr", city: "Riverside", ownerId: "p-mike", bedrooms: 4, bathrooms: 2, askingRent: 1700, status: "lead", source: "listing", rooms: [], createdAt: at(1) },
    { id: "spruce", orgId: ORG_ID, address: "990 Spruce Ct", city: "Riverside", ownerId: "p-linda", bedrooms: 3, bathrooms: 2, askingRent: 1550, status: "lead", source: "mailer", rooms: [], createdAt: at(2) },
    { id: "hickory", orgId: ORG_ID, address: "7 Hickory Pl", city: "Riverside", ownerId: "p-omar", bedrooms: 5, bathrooms: 3, askingRent: 2100, status: "lead", source: "listing", rooms: [], createdAt: at(0) },
    { id: "poplar", orgId: ORG_ID, address: "312 Poplar St", city: "Riverside", ownerId: "p-rachel", bedrooms: 3, bathrooms: 1, askingRent: 1400, status: "lead", source: "listing", rooms: [], createdAt: at(5) },
    { id: "juniper", orgId: ORG_ID, address: "61 Juniper Ln", city: "Riverside", ownerId: "p-steve", bedrooms: 4, bathrooms: 2, askingRent: 1600, status: "lead", source: "facebook", rooms: [], createdAt: at(1) },
  ];

  const leads: Lead[] = [
    { id: "l-cedar", orgId: ORG_ID, houseId: "cedar", personId: "p-paul", status: "deal", attempts: 2, lastCallAt: at(4), createdAt: at(6) },
    { id: "l-willow", orgId: ORG_ID, houseId: "willow", personId: "p-dana", status: "deal", attempts: 1, lastCallAt: at(2), createdAt: at(3) },
    { id: "l-aspen", orgId: ORG_ID, houseId: "aspen", personId: "p-mike", status: "new", attempts: 0, createdAt: at(1) },
    { id: "l-spruce", orgId: ORG_ID, houseId: "spruce", personId: "p-linda", status: "voicemail", attempts: 1, lastCallAt: at(1), createdAt: at(2) },
    { id: "l-hickory", orgId: ORG_ID, houseId: "hickory", personId: "p-omar", status: "new", attempts: 0, createdAt: at(0) },
    { id: "l-poplar", orgId: ORG_ID, houseId: "poplar", personId: "p-rachel", status: "not_interested", attempts: 2, lastCallAt: at(3), createdAt: at(5) },
    { id: "l-juniper", orgId: ORG_ID, houseId: "juniper", personId: "p-steve", status: "interested", attempts: 1, lastCallAt: at(0, 13), createdAt: at(1) },
  ];

  const cedar: Deal = {
    ...blankDeal("d-cedar", ORG_ID, houses[5], at(6)),
    step: 3,
    completed: [0, 1, 2],
    fields: { callOutcome: "Interested", openToRooms: "Yes", tourTime: "Saturday morning", callNotes: "Paul has a job transfer. Wants steady rent and no hassle. Asked about damage, used answer 7." },
    lease: { rooms: 5, peoplePerRoom: 1, pricePerPerson: 950, vacancyPct: 5, rent: 1650, utilities: 260, deposit: 1650, furnishing: 2800, otherStartup: 250 },
    tour: { bedrooms: true, egress: true },
    savedAt: at(1, 18),
  };
  const willow: Deal = {
    ...blankDeal("d-willow", ORG_ID, houses[6], at(3)),
    mode: "buy",
    step: 1,
    completed: [0],
    buy: { rooms: 4, peoplePerRoom: 1, pricePerPerson: 950, vacancyPct: 5, comps: [182000, 175000, 190000], repairs: 12000, askingPrice: 165000, down: 10000, years: 10, ratePct: 0, balloonYears: 7, utilities: 250, taxesInsurance: 320, furnishing: 2400 },
    savedAt: at(2, 17),
  };
  const pine: Deal = {
    ...blankDeal("d-pine", ORG_ID, houses[4], at(40)),
    step: 6,
    completed: [0, 1, 2, 3, 4, 5],
    status: "signed",
    signedAt: at(12),
    fields: { callOutcome: "Interested", openToRooms: "Yes", tourTime: "Weekday evening", leaseSigned: "Yes", permissionSigned: "Yes", leaseStart: "2026-12-01" },
    lease: { rooms: 6, peoplePerRoom: 1, pricePerPerson: 1000, vacancyPct: 5, rent: 1500, utilities: 250, deposit: 1500, furnishing: 3000, otherStartup: 300 },
    tour: { bedrooms: true, egress: true, smoke: true, bath: true, parking: true, kitchen: true, laundry: false, repairs: true },
    offer: { monthlyRent: 1500, termMonths: 24, startDate: "2026-12-01", permissionToRentRooms: true, sentAt: at(16), response: "accepted" },
    savedAt: at(12),
  };

  const tasks: Task[] = [
    { id: "t1", orgId: ORG_ID, title: "Tour 2210 Cedar Rd with Paul R.", owner: "Owner", due: "2026-11-28", done: false, houseId: "cedar", dealId: "d-cedar", personId: "p-paul", fromWorkflow: "Deal · Check the numbers", createdAt: at(1) },
    { id: "t2", orgId: ORG_ID, title: "Call Dana K. about 58 Willow Way", owner: "VA", due: "2026-11-26", done: false, houseId: "willow", dealId: "d-willow", personId: "p-dana", fromWorkflow: "Deal · Lead found", createdAt: at(2) },
    { id: "t3", orgId: ORG_ID, title: "Safety check at 418 Pine St", owner: "House manager", due: "2026-11-30", done: false, houseId: "pine", fromWorkflow: "Deal · Sign lease & permission", createdAt: at(12) },
    { id: "t4", orgId: ORG_ID, title: "Remind Andre W. about rent (2 days late)", owner: "Bookkeeper", due: "2026-11-26", done: false, houseId: "elm", personId: "p-elm-1b", createdAt: at(0) },
    { id: "t5", orgId: ORG_ID, title: "Call back Steve W. — interested in 61 Juniper Ln", owner: "VA", due: "2026-11-26", done: false, houseId: "juniper", personId: "p-steve", createdAt: at(0) },
    { id: "t6", orgId: ORG_ID, title: "Furnish rooms at 418 Pine St", owner: "House manager", due: "2026-11-24", done: true, houseId: "pine", fromWorkflow: "Deal · Sign lease & permission", createdAt: at(12) },
  ];

  const activities: Activity[] = [
    { id: "a1", orgId: ORG_ID, at: at(0, 13), kind: "call", text: "Called Steve W. Interested, wants a call back after 5pm.", personId: "p-steve", houseId: "juniper" },
    { id: "a2", orgId: ORG_ID, at: at(1, 18), kind: "step", text: "Deal check saved: $2,603 a month estimated profit.", houseId: "cedar", dealId: "d-cedar", personId: "p-paul" },
    { id: "a3", orgId: ORG_ID, at: at(1, 16), kind: "call", text: "Left a voicemail for Linda P.", personId: "p-linda", houseId: "spruce" },
    { id: "a4", orgId: ORG_ID, at: at(4), kind: "call", text: "Called Paul R. Open to renting by the room. Tour Saturday morning.", personId: "p-paul", houseId: "cedar", dealId: "d-cedar" },
    { id: "a5", orgId: ORG_ID, at: at(12), kind: "system", text: "Lease and room-rental permission signed for 418 Pine St. Launch started.", personId: "p-gloria", houseId: "pine", dealId: "d-pine" },
    { id: "a6", orgId: ORG_ID, at: at(5), kind: "note", text: "Ms. Alvarez referred Derrick H. Matched to 418 Pine St, Room 2.", personId: "p-derrick", houseId: "pine" },
  ];

  return {
    version: 1,
    org: { id: ORG_ID, name: "Sunrise Co-Living", city: "Riverside", ownerName: "Alex" },
    people,
    houses,
    leads,
    deals: [cedar, willow, pine],
    activities,
    tasks,
  };
}

export const SEED_TIME = T;
