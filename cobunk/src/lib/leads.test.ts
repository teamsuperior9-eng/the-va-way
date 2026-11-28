import { describe, expect, it } from "vitest";
import { seed } from "./seed";
import { addRentalFind, isPlaceholder, leadForFind, leadRows, rowFor, setOwnerRecord } from "./leads";
import { savePost } from "./ops-grow";
import type { RentalFind } from "../../functions/src/rentcast";

const NOW = "2026-11-27T18:00:00.000Z";

const find = (over: Partial<RentalFind> = {}): RentalFind => ({
  id: "2005-Arborside-Dr", address: "2005 Arborside Dr", city: "Riverside", state: "CA", zip: "92501", bedrooms: 4, bathrooms: 2, rent: 2200,
  listedOn: "2026-11-02", daysOnMarket: 25, contact: { kind: "agent", name: "Ana Diaz", phone: "(555) 010-0100", email: "ana@realty.example" }, office: "Realty Co",
  ...over,
});

describe("one list of leads", () => {
  it("puts leads and Facebook posts that aren't leads yet in the same list, by stage", () => {
    const s = seed();
    const rows = leadRows(s);
    expect(rows).toHaveLength(s.leads.length + s.posts.filter((p) => !p.leadId).length);
    const stage = (key: string) => rows.find((r) => r.key === key)?.stage;
    expect(stage("l-juniper")).toBe("interested");
    expect(stage("l-cedar")).toBe("deal");
    expect(stage("l-poplar")).toBe("closed");
    expect(stage("l-aspen")).toBe("contact");
    expect(stage("post-1")).toBe("found");
    expect(stage("post-2")).toBe("waiting");
    expect(stage("post-6")).toBe("closed");
    expect(rows[0].stage).toBe("interested");
    expect(rows.find((r) => r.key === "post-1")!.check.label).not.toBe("Need details");
  });

  it("keeps a post selected after it becomes a lead", () => {
    const s = savePost(seed(), "post-1", { address: "88 Elm St", ownerName: "Carol N.", phone: "(555) 010-0199", email: "" }, NOW);
    const rows = leadRows(s);
    const row = rowFor(rows, "post-1")!;
    expect(row.lead).toBeDefined();
    expect(row.post?.id).toBe("post-1");
    expect(row.source).toBe("facebook");
    expect(rows.filter((r) => r.post?.id === "post-1")).toHaveLength(1);
  });
});

describe("adding a house found with Find leads", () => {
  it("adds the house and its listing agent, once", () => {
    const r = addRentalFind(seed(), find(), NOW);
    expect(r.existing).toBe(false);
    const lead = r.state.leads.find((l) => l.id === r.leadId)!;
    const house = r.state.houses.find((h) => h.id === lead.houseId)!;
    const person = r.state.people.find((p) => p.id === lead.personId)!;
    expect(house).toMatchObject({ address: "2005 Arborside Dr", source: "listing", askingRent: 2200, bedrooms: 4, state: "CA", zip: "92501" });
    expect(house.listing).toMatchObject({ rentcastId: "2005-Arborside-Dr", daysOnMarket: 25, contactKind: "agent", office: "Realty Co" });
    expect(person).toMatchObject({ name: "Ana Diaz", phone: "(555) 010-0100", title: "Listing agent, Realty Co" });
    expect(r.state.activities.some((a) => a.text.startsWith("Found on RentCast") && a.houseId === house.id)).toBe(true);

    const again = addRentalFind(r.state, find({ address: "2005 ARBORSIDE DR." }), NOW);
    expect(again).toMatchObject({ existing: true, leadId: r.leadId });
    expect(again.state).toBe(r.state);
    expect(leadForFind(r.state, { address: "2005 arborside dr", city: "riverside" })?.id).toBe(r.leadId);
  });

  it("waits for the owner when no one is named on the listing", () => {
    const r = addRentalFind(seed(), find({ contact: undefined, office: undefined }), NOW, true);
    const lead = r.state.leads.find((l) => l.id === r.leadId)!;
    const person = r.state.people.find((p) => p.id === lead.personId)!;
    expect(person.name).toBe("Owner of 2005 Arborside Dr");
    expect(isPlaceholder(person)).toBe(true);
    expect(r.state.houses.find((h) => h.id === lead.houseId)!.listing?.sample).toBe(true);
  });
});

describe("looking up the owner", () => {
  it("names the owner on a lead that was waiting for one", () => {
    const r = addRentalFind(seed(), find({ contact: undefined, office: undefined }), NOW);
    const lead = r.state.leads.find((l) => l.id === r.leadId)!;
    const s = setOwnerRecord(r.state, lead.houseId, { names: ["Gail Whitfield"], type: "Individual", mailing: "9 Elm St, Reno, NV 89501", occupied: false }, NOW);
    const house = s.houses.find((h) => h.id === lead.houseId)!;
    expect(house.ownerRecord).toMatchObject({ names: ["Gail Whitfield"], mailing: "9 Elm St, Reno, NV 89501", occupied: false, checkedOn: "2026-11-27" });
    expect(s.people.find((p) => p.id === lead.personId)).toMatchObject({ name: "Gail Whitfield", title: "Owner" });
    expect(s.activities[0].text).toContain("Owner on record: Gail Whitfield (an individual), mail to 9 Elm St");
  });

  it("keeps the agent as the contact, and records when there's no owner on file", () => {
    const r = addRentalFind(seed(), find(), NOW);
    const lead = r.state.leads.find((l) => l.id === r.leadId)!;
    const s = setOwnerRecord(r.state, lead.houseId, { names: ["Whitfield Family Trust"], type: "Organization" }, NOW);
    expect(s.people.find((p) => p.id === lead.personId)!.name).toBe("Ana Diaz");
    const none = setOwnerRecord(s, lead.houseId, null, NOW);
    expect(none.houses.find((h) => h.id === lead.houseId)!.ownerRecord).toMatchObject({ names: [] });
    expect(none.activities[0].text).toBe("No owner on record for 2005 Arborside Dr.");
  });
});
