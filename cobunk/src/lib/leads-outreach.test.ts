import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { addRentalFind, addStandby, canAskStandby, leadRows, outreachToday, standbyFrom } from "./leads";
import { logCall } from "./ops";
import { logMessage } from "./ops-run";
import type { RentalFind } from "../../functions/src/rentcast";
import type { Activity, AppState } from "./types";

const NOW = "2026-11-27T18:00:00.000Z";

const find = (over: Partial<RentalFind> = {}): RentalFind => ({
  id: "2005-Arborside-Dr", address: "2005 Arborside Dr", city: "Riverside", state: "CA", zip: "92501", bedrooms: 4, bathrooms: 2, rent: 2200,
  listedOn: "2026-11-02", daysOnMarket: 25, contact: { kind: "agent", name: "Ana Diaz", phone: "(555) 010-0100", email: "ana@realty.example" }, office: "Realty Co",
  ...over,
});
const leadOf = (s: AppState, id: string) => s.leads.find((l) => l.id === id)!;
const personOf = (s: AppState, id: string) => s.people.find((p) => p.id === leadOf(s, id).personId)!;
const houseOf = (s: AppState, id: string) => s.houses.find((h) => h.id === leadOf(s, id).houseId)!;

describe("the owner on a find you add", () => {
  it("adds the owner you looked up as their own person, with the mailing address, and keeps the agent as the contact", () => {
    const r = addRentalFind(seed(), find(), NOW, false, { names: ["Gail Whitfield", "Ann Whitfield"], type: "Individual", mailing: "9 Elm St, Reno, NV 89501", occupied: false });
    expect(personOf(r.state, r.leadId).name).toBe("Ana Diaz");
    const house = houseOf(r.state, r.leadId);
    const owner = r.state.people.find((p) => p.id === house.ownerRecord!.personId)!;
    expect(owner).toMatchObject({ name: "Gail Whitfield", mailingAddress: "9 Elm St, Reno, NV 89501", roles: ["owner_lead"], title: "Owner on record", notes: "Also on record: Ann Whitfield." });
    expect(house.ownerRecord).toMatchObject({ names: ["Gail Whitfield", "Ann Whitfield"], type: "Individual", checkedOn: "2026-11-27" });
    expect(r.state.activities.some((a) => a.text.startsWith("Owner on record: Gail Whitfield & Ann Whitfield"))).toBe(true);
  });

  it("makes the owner the contact when no one is named on the listing", () => {
    const r = addRentalFind(seed(), find({ contact: undefined, office: undefined, byOwner: true }), NOW, true, { names: ["Okafor Holdings LLC"], type: "Organization", mailing: "1 Bay Rd" });
    expect(personOf(r.state, r.leadId)).toMatchObject({ name: "Okafor Holdings LLC", title: "Owner (company or trust)", mailingAddress: "1 Bay Rd" });
    expect(houseOf(r.state, r.leadId).listing).toMatchObject({ byOwner: true, sample: true });
    expect(r.state.activities.some((a) => /company-owned/.test(a.text))).toBe(true);
  });

  it("carries the office's phone and email when the agent has none", () => {
    const r = addRentalFind(seed(), find({ contact: { kind: "agent", name: "Sam Ortega" }, officePhone: "(555) 010-7777", officeEmail: "leasing@harborpm.test" }), NOW);
    expect(personOf(r.state, r.leadId)).toMatchObject({ name: "Sam Ortega", phone: "(555) 010-7777", email: "leasing@harborpm.test" });
  });

  it("gives the contact the mailing address when the contact is the owner on record", () => {
    const r = addRentalFind(seed(), find({ contact: { kind: "agent", name: "Gail Whitfield", phone: "(555) 010-1234" }, office: undefined, byOwner: true }), NOW, false, { names: ["Gail M Whitfield"], type: "Individual", mailing: "9 Elm St" });
    expect(personOf(r.state, r.leadId)).toMatchObject({ name: "Gail Whitfield", mailingAddress: "9 Elm St", title: "Listed it (likely the owner)" });
    expect(houseOf(r.state, r.leadId).ownerRecord!.personId).toBeUndefined();
  });

  it("reuses one person for an owner with more than one house", () => {
    const owner = { names: ["Gail Whitfield"], type: "Individual" as const, mailing: "9 Elm St" };
    const a = addRentalFind(seed(), find(), NOW, false, owner);
    const b = addRentalFind(a.state, find({ id: "2", address: "7 Pine Ct", contact: { kind: "agent", name: "Leo Brandt", phone: "(555) 010-5555" } }), NOW, false, owner);
    expect(b.state.people.filter((p) => p.name === "Gail Whitfield")).toHaveLength(1);
  });
});

describe("20 on 20", () => {
  const at = new Date("2026-11-27T12:00:00").toISOString();
  const yesterday = new Date("2026-11-26T12:00:00").toISOString();
  const act = (s: AppState, a: Partial<Activity> & Pick<Activity, "kind" | "text">): AppState => ({ ...s, activities: [{ id: `x${s.activities.length}`, orgId: s.org.id, at, ...a }, ...s.activities] });
  const clean = (): AppState => ({ ...seed(), activities: [], messages: [] });

  it("counts each owner lead reached out to today once, from calls, texts, emails and Facebook messages", () => {
    let s = clean();
    const [a, b, c, d, e] = s.leads;
    s = logCall(s, a.id, "voicemail", "", at);
    s = logCall(s, a.id, "no_answer", "", at);
    s = logMessage(s, { personId: b.personId, channel: "text", dir: "out", at, body: "Hi", via: "sent" });
    s = act(s, { kind: "email" as Activity["kind"], text: "Email sent from CoBunk", houseId: c.houseId });
    s = act(s, { kind: "note", text: 'Messaged Pat on Facebook about "3 bd house" (you sent it).' });
    const t = outreachToday(s, at);
    expect(t).toMatchObject({ goal: 20, count: 4 });
    expect(t.leadIds.sort()).toEqual([a.id, b.id, c.id].sort());
    // Not outreach: other notes, calls on another day, and replies.
    s = act(s, { kind: "note", text: "Found on RentCast", personId: d.personId });
    s = act(s, { kind: "call", text: "Called", personId: e.personId, at: yesterday });
    s = logMessage(s, { personId: e.personId, channel: "text", dir: "in", at, body: "No thanks", via: "logged" });
    expect(outreachToday(s, at).count).toBe(4);
    expect(outreachToday(s, yesterday).leadIds).toEqual([e.id]);
  });

  it("counts a message copied to paste on the listing site", () => {
    let s = clean();
    const [a] = s.leads;
    s = act(s, { kind: "listing-message", text: "Listing message to Mike copied (you send it on the listing site): Hi", personId: a.personId });
    expect(outreachToday(s, at)).toMatchObject({ count: 1, leadIds: [a.id] });
  });
});

describe("standby", () => {
  it("adds the owner's next house as its own lead on standby, with a call two weeks before", () => {
    const s = seed();
    const yes = leadRows(s).find((r) => r.stage === "interested")!;
    expect(canAskStandby(yes.stage)).toBe(true);
    expect(canAskStandby("deal")).toBe(true);
    expect(canAskStandby("contact")).toBe(false);
    const r = addStandby(s, yes.lead!.id, { address: "22 Cedar St", freeOn: "2027-02-15", notes: "4 bd, tenant leaving" }, NOW)!;
    const lead = leadOf(r.state, r.leadId);
    expect(lead).toMatchObject({ personId: yes.lead!.personId, status: "new", standby: { fromLeadId: yes.lead!.id, freeOn: "2027-02-15", notes: "4 bd, tenant leaving" } });
    expect(houseOf(r.state, r.leadId)).toMatchObject({ address: "22 Cedar St", source: "referral" });
    expect(r.state.tasks.find((t) => t.houseId === lead.houseId)).toMatchObject({ due: "2027-02-01", fromWorkflow: "Standby" });
    expect(leadRows(r.state).find((x) => x.key === lead.id)!.stage).toBe("standby");
    expect(standbyFrom(r.state, yes.lead!.id).map((l) => l.id)).toEqual([lead.id]);
  });

  it("needs a date, calls today when it's sooner than two weeks, and names the house if you don't know it", () => {
    const s = seed();
    const yes = leadRows(s).find((r) => r.stage === "interested")!;
    expect(addStandby(s, yes.lead!.id, { freeOn: "soon" }, NOW)).toBeNull();
    const r = addStandby(s, yes.lead!.id, { freeOn: "2026-12-01" }, NOW)!;
    expect(r.state.tasks.find((t) => t.fromWorkflow === "Standby")!.due).toBe("2026-11-27");
    expect(houseOf(r.state, r.leadId).address).toMatch(/next house$/);
  });

  it("leaves standby once the owner says yes to it", () => {
    const s = seed();
    const yes = leadRows(s).find((r) => r.stage === "interested")!;
    const r = addStandby(s, yes.lead!.id, { freeOn: "2027-01-10" }, NOW)!;
    const after = logCall(r.state, r.leadId, "interested", "", NOW);
    expect(leadRows(after).find((x) => x.key === r.leadId)!.stage).toBe("interested");
  });
});
