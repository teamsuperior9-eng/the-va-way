// Stage 3 sample data for Sunrise Co-Living: rent since June, bills, deposits, loans, upkeep,
// documents and messages. Everything is made up. Dates are fixed around Nov 26, 2026.

import type { AppState, Bill, Deposit, Doc, FileRecord, House, Loan, Message, Payment, PayMethod, Person, Policy, RentAccount, Repair, SafetyLog, Task, Turnover, Vendor } from "./types";
import { dueDates } from "./money";
import { planAmount } from "./placement-steps";
import { sampleCleaning } from "./cleaning";

type Base = Pick<AppState, "people" | "houses" | "org">;
type Run = Pick<AppState, "accounts" | "payments" | "bills" | "deposits" | "loans" | "repairs" | "vendors" | "turnovers" | "safety" | "policies" | "incidents" | "docs" | "files" | "messages"> & { tasks: Task[] };

const SEED_DAY = "2026-11-26";
const SINCE = "2026-06-01";
const at = (day: string, hm = "15:00") => new Date(`${day}T${hm}:00`).toISOString();

/** Fills in stage 3 records. Also updates a few people and houses in `base` (consent, insurance, leases). */
export function runSeed(base: Base): Run {
  const org = base.org.id;
  const people = base.people;
  const houses = base.houses;
  const house = (id: string) => houses.find((h) => h.id === id)!;
  const bedsOf = (h: House) => h.rooms.flatMap((r) => r.beds);

  // Leases with the landlords, for renewals and the rent bills.
  house("oak").lease = { start: "2025-01-11", end: "2027-01-10", rent: 2400 };
  house("maple").lease = { start: "2025-05-01", end: "2027-04-30", rent: 1500 };
  house("elm").lease = { start: "2025-09-15", end: "2027-09-14", rent: 1800, increase: "+3% at renewal" };
  house("pine").lease = { start: "2026-12-01", end: "2028-11-30", rent: 1500 };
  house("pine").defaultPlan = { plan: "weekly", dueDay: 5 };

  // A member who moved out of Elm 4B, so the turnover has a deposit to settle.
  const marco: Person = { id: "p-marco", orgId: org, name: "Marco D.", roles: [], textOk: true, phone: "(555) 015-4471", notes: "Moved out of 305 Elm St bed 4B on Nov 25.", createdAt: at("2026-03-02") };
  people.push(marco);

  // ---------- rent accounts ----------
  const accounts: RentAccount[] = [];
  const special: Record<string, Partial<RentAccount>> = {
    "elm-1b": { plan: "weekly", dueDay: 5, startOn: "2026-08-07" }, // Andre W.
    "elm-1a": { plan: "biweekly", dueDay: 5, startOn: "2026-08-14" }, // Ray T.
    "birch-3b": { dueDay: 24 }, // Chris N.
    "birch-1a": { payer: "agency", agencyId: "ag-va" },
    "birch-1b": { payer: "payee" },
    "oak-3a": { plan: "weekly", dueDay: 1, autopay: true },
    "oak-1a": { autopay: true },
    "oak-2b": { autopay: true },
    "birch-4a": { autopay: true },
  };
  for (const id of ["oak", "birch", "elm"]) {
    for (const b of bedsOf(house(id))) {
      if (b.status !== "filled" || !b.memberId) continue;
      const x = special[b.id] ?? {};
      const plan = x.plan ?? "monthly";
      accounts.push({ id: `ra-${b.id}`, orgId: org, personId: b.memberId, houseId: id, bedId: b.id, plan, amount: planAmount(b.price, plan), dueDay: x.dueDay ?? 1, startOn: x.startOn ?? SINCE, payer: x.payer ?? "member", agencyId: x.agencyId, autopay: x.autopay ?? false, createdAt: at(SINCE) });
    }
  }
  const maple = house("maple");
  accounts.push({ id: "ra-maple", orgId: org, houseId: "maple", plan: "weekly", amount: Math.ceil((bedsOf(maple).reduce((a, b) => a + b.price, 0) * 12) / 52), dueDay: 2, startOn: SINCE, payer: "padsplit", autopay: true, createdAt: at(SINCE) });

  // ---------- payments: everything paid on time since June, except a few ----------
  const payments: Payment[] = [];
  const methods: PayMethod[] = ["bank", "card", "cash", "money_order", "bank", "card"];
  const unpaid = new Set(["ra-elm-1b|2026-11-20", "ra-elm-1b|2026-11-27", "ra-birch-3b|2026-11-24"]);
  let n = 0;
  for (const a of accounts) {
    for (const due of dueDates(a, SINCE, SEED_DAY)) {
      const key = `${a.id}|${due}`;
      if (unpaid.has(key)) continue;
      const method: PayMethod = a.payer === "padsplit" ? "padsplit" : a.payer === "agency" ? "agency" : a.autopay ? "autopay" : methods[n % methods.length];
      const pay = (amount: number, on: string) => payments.push({ id: `pay-${++n}`, orgId: org, accountId: a.id, personId: a.personId, houseId: a.houseId, amount, on, forDue: due, method, createdAt: at(on) });
      if (a.id === "ra-birch-2a" && due === "2026-11-01") {
        pay(500, "2026-11-01");
        pay(a.amount - 500, "2026-11-06");
        continue;
      }
      pay(a.amount, a.id === "ra-elm-1b" && due === "2026-11-13" ? "2026-11-16" : due);
    }
  }

  // ---------- bills ----------
  const bill = (id: string, b: Omit<Bill, "id" | "orgId" | "createdAt" | "paid">): Bill => {
    const paid: Record<string, string> = {};
    for (const ym of ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]) {
      if (b.from && ym < b.from) continue;
      const d = `${ym}-${String(b.dueDay).padStart(2, "0")}`;
      if (d <= SEED_DAY) paid[ym] = d;
    }
    return { ...b, id, orgId: org, paid, createdAt: at(SINCE) };
  };
  const bills: Bill[] = [
    bill("bill-oak-rent", { houseId: "oak", payee: "Rent · 77 Oak Ct landlord", kind: "rent", amount: 2400, dueDay: 1, repeat: "monthly", estimated: false }),
    bill("bill-elm-rent", { houseId: "elm", payee: "Rent · Harold W.", kind: "rent", amount: 1800, dueDay: 1, repeat: "monthly", estimated: false }),
    bill("bill-maple-rent", { houseId: "maple", payee: "Rent · 1420 Maple Ave landlord", kind: "rent", amount: 1500, dueDay: 1, repeat: "monthly", estimated: false }),
    bill("bill-pine-rent", { houseId: "pine", payee: "Rent · Gloria T.", kind: "rent", amount: 1500, dueDay: 1, repeat: "monthly", from: "2026-12", estimated: false }),
    bill("bill-birch-note", { houseId: "birch", payee: "Ruth A. · seller note + taxes & insurance", kind: "mortgage", amount: 2100, dueDay: 1, repeat: "monthly", estimated: false, loanId: "loan-birch" }),
    bill("bill-oak-util", { houseId: "oak", payee: "Riverside Power & Water", kind: "utilities", amount: 280, dueDay: 15, repeat: "monthly", estimated: true }),
    bill("bill-birch-util", { houseId: "birch", payee: "Riverside Power & Water", kind: "utilities", amount: 320, dueDay: 15, repeat: "monthly", estimated: true }),
    bill("bill-elm-util", { houseId: "elm", payee: "Riverside Power & Water", kind: "utilities", amount: 240, dueDay: 15, repeat: "monthly", estimated: true }),
    bill("bill-maple-util", { houseId: "maple", payee: "Riverside Power & Water", kind: "utilities", amount: 150, dueDay: 15, repeat: "monthly", estimated: true }),
    bill("bill-internet", { payee: "Internet · all houses", kind: "internet", amount: 260, dueDay: 10, repeat: "monthly", estimated: false }),
    bill("bill-liability", { payee: "Liability insurance · all houses", kind: "insurance", amount: 145, dueDay: 20, repeat: "monthly", estimated: false }),
  ];

  // ---------- deposits ----------
  const deposits: Deposit[] = accounts
    .filter((a) => a.personId && a.payer !== "agency")
    .map((a) => ({ id: `dep-${a.id.slice(3)}`, orgId: org, personId: a.personId!, houseId: a.houseId, amount: 300, heldOn: a.startOn, status: "held" as const, charges: [], createdAt: at(a.startOn) }));
  deposits.push({ id: "dep-marco", orgId: org, personId: "p-marco", houseId: "elm", amount: 300, heldOn: "2026-03-02", status: "held", charges: [], returnBy: "2026-12-09", createdAt: at("2026-03-02") });

  // ---------- loans ----------
  const loans: Loan[] = [
    { id: "loan-birch", orgId: org, kind: "seller_note", name: "Seller-finance note", lender: "Ruth A.", houseId: "birch", principal: 330000, ratePct: 4.5, years: 30, interestOnly: false, firstDue: "2026-04-01", balloonOn: "2033-03-01", price: 345000, down: 15000, escrowMonthly: 427.94, paidCount: 8, notes: "Recorded deed of trust. Paid through a loan servicer.", createdAt: at("2026-03-01") },
    { id: "loan-card", orgId: org, kind: "card", name: "Business card · 0%", lender: "Business card", purpose: "Furniture for 418 Pine St", principal: 6400, ratePct: 0, years: 0, interestOnly: false, balance: 6400, monthly: 64, promoEnds: "2027-02-14", promoRatePct: 24.99, paidCount: 0, createdAt: at("2026-11-10") },
    { id: "loan-line", orgId: org, kind: "credit_line", name: "Vendor credit line", lender: "Riverside Furniture Supply", purpose: "Paid in 30 days, no interest", principal: 1180, ratePct: 0, years: 0, interestOnly: false, balance: 1180, dueOn: "2026-12-09", paidCount: 0, createdAt: at("2026-11-09") },
    { id: "loan-carter", orgId: org, kind: "private", name: "Private loan · J. Carter", lender: "J. Carter", purpose: "8% · interest only · signed note", principal: 15000, ratePct: 8, years: 0, interestOnly: true, balance: 15000, monthly: 100, paidCount: 0, createdAt: at("2026-05-01") },
  ];

  // ---------- upkeep ----------
  const vendors: Vendor[] = [
    { id: "ven-mike", orgId: org, name: "Mike's Handyman", trade: "Handyman", phone: "(555) 013-4410", createdAt: at(SINCE) },
    { id: "ven-plumb", orgId: org, name: "Riverside Plumbing", trade: "Plumber", phone: "(555) 013-7720", createdAt: at(SINCE) },
    { id: "ven-clean", orgId: org, name: "Bright Clean Co.", trade: "Cleaning", phone: "(555) 013-9001", createdAt: at(SINCE) },
    { id: "ven-locks", orgId: org, name: "AllSafe Locks", trade: "Locksmith", phone: "(555) 013-5566", createdAt: at(SINCE) },
  ];
  const repairs: Repair[] = [
    { id: "rep-sink", orgId: org, houseId: "oak", where: "Kitchen", title: "Kitchen sink leaking", from: "member", whose: "landlord", status: "new", createdAt: at("2026-11-26", "08:10") },
    { id: "rep-lock", orgId: org, houseId: "elm", where: "Room 2", title: "Bedroom door lock sticks", from: "member", whose: "ours", status: "new", createdAt: at("2026-11-25", "19:30") },
    { id: "rep-dryer", orgId: org, houseId: "birch", where: "Laundry", title: "Dryer not heating", from: "manager", whose: "ours", status: "scheduled", vendorId: "ven-mike", when: "2026-11-27", quote: 120, createdAt: at("2026-11-23") },
    { id: "rep-smoke", orgId: org, houseId: "maple", where: "Hallway", title: "Smoke detector battery", from: "inspection", whose: "ours", status: "done", doneOn: "2026-11-18", cost: 12, createdAt: at("2026-11-18") },
    { id: "rep-fan", orgId: org, houseId: "oak", where: "Upstairs bathroom", title: "Bathroom fan replaced", from: "member", whose: "landlord", status: "done", doneOn: "2026-11-12", createdAt: at("2026-11-04") },
  ];
  const turnovers: Turnover[] = [
    { id: "to-elm-4b", orgId: org, houseId: "elm", bedId: "elm-4b", fromPersonId: "p-marco", startedOn: "2026-11-25", readyOn: "2026-12-02", checks: { inspection: true, keys: true }, photos: 8, status: "active", createdAt: at("2026-11-25") },
  ];
  const safety: SafetyLog[] = [
    { houseId: "oak", checked: { smoke: "2026-11-08", co: "2026-11-08", extinguisher: "2026-11-08", exits: "2026-11-08" }, extinguisherExpires: "2027-08-01" },
    { houseId: "birch", checked: { smoke: "2026-10-30", co: "2026-10-30", extinguisher: "2026-11-05", exits: "2026-10-30" }, extinguisherExpires: "2027-05-01" },
    { houseId: "elm", checked: { smoke: "2026-10-29", co: "2026-10-29", extinguisher: "2026-10-29", exits: "2026-10-29" }, extinguisherExpires: "2026-10-15" },
    { houseId: "maple", checked: { smoke: "2026-10-30", co: "2026-11-18", extinguisher: "2026-11-18", exits: "2026-11-18" }, extinguisherExpires: "2027-03-01" },
  ];
  const policies: Policy[] = [
    { id: "pol-liab", orgId: org, kind: "liability", name: "Your liability policy", renews: "2027-11-30", note: "Covers all houses · landlords named as additional insured" },
    { id: "pol-birch", orgId: org, kind: "property", name: "9 Birch Ln property policy", houseId: "birch", renews: "2027-01-03", note: "Owned house · paid from escrow" },
  ];
  const incidents = [{ id: "inc-1", orgId: org, houseId: "elm", on: "2026-11-14", kind: "Noise complaint", summary: "Talked with both members about quiet hours. Resolved.", status: "closed" as const, createdAt: at("2026-11-14") }];

  // Optional renters insurance: about 6 in 10 members have it.
  let k = 0;
  for (const p of people) if (p.roles.includes("member")) p.rentersInsurance = k++ % 5 < 3;
  const andre = people.find((p) => p.id === "p-elm-1b");
  if (andre) andre.textOk = true;
  // Cleaning at Elm (Chapter 6.3): the chore chart, the supply fee and Calvin as house lead.
  house("elm").cleaning = sampleCleaning();
  const calvin = people.find((p) => p.id === "p-elm-2a");
  if (calvin && !calvin.phone) calvin.phone = "(555) 015-2210";

  // ---------- documents and files ----------
  const docs: Doc[] = [
    { id: "doc-cedar-app", orgId: org, template: "application", title: "Business rental application", personId: "p-paul", houseId: "cedar", dealId: "d-cedar", status: "opened", sentOn: "2026-11-24", createdAt: at("2026-11-24") },
    { id: "doc-derrick", orgId: org, template: "lp-11", title: "Member Agreement", personId: "p-derrick", houseId: "pine", placementId: "pl-derrick", status: "sent", sentOn: "2026-11-25", createdAt: at("2026-11-25") },
    { id: "doc-tanya-consent", orgId: org, template: "consent", title: "Background check consent", personId: "p-tanya", placementId: "pl-tanya", status: "signed", sentOn: "2026-11-23", signedOn: "2026-11-23", createdAt: at("2026-11-23") },
    { id: "doc-pine-lease", orgId: org, template: "lease", title: "Company lease", personId: "p-gloria", houseId: "pine", dealId: "d-pine", status: "signed_both", sentOn: "2026-11-12", signedOn: "2026-11-14", createdAt: at("2026-11-12") },
    { id: "doc-pine-perm", orgId: org, template: "permission", title: "Permission to rent by the room", personId: "p-gloria", houseId: "pine", dealId: "d-pine", status: "signed", sentOn: "2026-11-12", signedOn: "2026-11-14", createdAt: at("2026-11-12") },
    { id: "doc-elm-lease", orgId: org, template: "lease", title: "Company lease", personId: "p-harold", houseId: "elm", status: "signed_both", sentOn: "2025-09-08", signedOn: "2025-09-10", createdAt: at("2025-09-08") },
  ];
  const fileSet: [string, string[]][] = [
    ["pine", ["Company lease (signed)", "Permission to rent by the room (signed)", "Insurance certificate · RR-20817", "City occupancy rules"]],
    ["elm", ["Company lease (signed)", "Move-in photos · 8 beds", "Move-out inspection · bed 4B", "Smoke alarm test log", "Utility account setup"]],
    ["birch", ["Promissory note", "Deed of trust (recorded)", "Closing statement", "Property insurance policy", "2026 tax bill"]],
    ["oak", ["Company lease (signed)", "Move-in photos · 10 beds", "Fan repair invoice"]],
    ["maple", ["Company lease (signed)", "PadSplit host agreement"]],
  ];
  const files: FileRecord[] = fileSet.flatMap(([h, names]) => names.map((name, j) => ({ id: `file-${h}-${j}`, orgId: org, houseId: h, name, kind: /photo|inspection/i.test(name) ? "Photos" : /lease|note|deed|permission|agreement/i.test(name) ? "Signed" : "Record", addedOn: "2026-11-01", createdAt: at("2026-11-01") })));

  // ---------- inbox ----------
  const msg = (id: string, m: Omit<Message, "id" | "orgId">): Message => ({ id, orgId: org, ...m });
  const messages: Message[] = [
    msg("m1", { personId: "p-paul", channel: "email", dir: "out", at: at("2026-11-22", "16:10"), subject: "Our company lease for 2210 Cedar Rd", body: "Thanks for talking today! Here's our one-page company overview. We'd lease the whole house on a 12-month company lease. Could I see it this week?", houseId: "cedar", dealId: "d-cedar", read: true, via: "copied" }),
    msg("m2", { personId: "p-paul", channel: "email", dir: "in", at: at("2026-11-26", "09:42"), subject: "Re: Our company lease for 2210 Cedar Rd", body: "Hi, I'm open to it. Can you send proof of insurance before we set a time? Also, how many people would live there?", houseId: "cedar", dealId: "d-cedar", read: false, via: "logged" }),
    msg("m3", { personId: "p-alvarez", channel: "email", dir: "in", at: at("2026-11-26", "08:15"), subject: "Two more clients ready for December", body: "Good morning! I have two more veterans who could move in during December. Both have HUD-VASH vouchers. Do you have anything under $1,000 near the bus line?", read: false, via: "logged" }),
    msg("m4", { personId: "p-elm-1b", channel: "text", dir: "in", at: at("2026-11-25", "18:20"), body: "I'll pay Friday when I get paid", houseId: "elm", read: false, via: "logged" }),
    msg("m5", { personId: "p-dana", channel: "voicemail", dir: "in", at: at("2026-11-24", "11:05"), body: "Voicemail (0:41): Dana calling back about 58 Willow Way. Still open to talking about seller financing. Call me after 3.", houseId: "willow", dealId: "d-willow", read: false, via: "logged", seconds: 41 }),
    msg("m6", { personId: "p-sam", channel: "email", dir: "in", at: at("2026-11-24", "10:30"), subject: "Room", body: "Is the room still available?", read: true, via: "logged" }),
    msg("m7", { personId: "p-linda", channel: "text", dir: "in", at: at("2026-11-26", "12:02"), body: "Got your voicemail. What kind of lease are you thinking? The house is empty right now.", houseId: "spruce", read: false, via: "logged" }),
  ];

  const tasks: Task[] = [
    { id: "t10", orgId: org, title: "Return or itemize Marco D.'s deposit · 305 Elm St", owner: "Bookkeeper", due: "2026-12-09", done: false, houseId: "elm", personId: "p-marco", fromWorkflow: "Upkeep · Turnover", cal: "money", createdAt: at("2026-11-25") },
    { id: "t11", orgId: org, title: "Dryer not heating · Mike's Handyman · 9 Birch Ln", owner: "House manager", due: "2026-11-27", done: false, houseId: "birch", fromWorkflow: "Upkeep · Repairs", cal: "care", createdAt: at("2026-11-23") },
  ];

  return { accounts, payments, bills, deposits, loans, repairs, vendors, turnovers, safety, policies, incidents, docs, files, messages, tasks };
}
