// The open rooms a company's website lists: only rooms someone could take, and nothing private.
import { describe, expect, it } from "vitest";
import { publicRooms, streetOf } from "./public-rooms";
import type { Bed, House, Launch } from "./types";

const bed = (id: string, b: Partial<Bed> = {}): Bed => ({ id, label: id, price: 900, status: "filled", ...b });
const house = (h: Partial<House>): House =>
  ({ id: "h1", orgId: "o", address: "1234 Maple Ave, Unit B", city: "Rock Hill", state: "SC", bedrooms: 3, status: "open", source: "listing", rooms: [], createdAt: "2026-01-01", ...h }) as House;
const TODAY = "2026-11-30";

describe("open rooms on the website", () => {
  it("names the street, never the house number", () => {
    expect(streetOf("1234 Maple Ave, Unit B")).toBe("Maple Ave");
    expect(streetOf("12B Oak Street #2")).toBe("Oak Street");
    expect(streetOf("305 Elm St")).toBe("Elm St");
  });

  it("lists a room with an open bed, with its lowest rent and how many beds are open", () => {
    const h = house({ rooms: [{ id: "r1", name: "Room 1", beds: [bed("a", { status: "open", price: 950 }), bed("b", { status: "open", price: 850 }), bed("c", { memberId: "p1" })] }] });
    const [r] = publicRooms([h], [], TODAY);
    expect(r).toEqual({ id: "h1-r1", house: "Maple Ave House", area: "Rock Hill, SC", kind: "Shared room", monthly: 850, available: "Now", openBeds: 2, bedsInRoom: 3 });
    expect(JSON.stringify(r)).not.toMatch(/1234|p1|Unit/);
  });

  it("leaves out full rooms, held beds, PadSplit houses, leads and sample listings", () => {
    const rooms = [{ id: "r1", name: "Room 1", beds: [bed("a", { status: "open" })] }];
    expect(publicRooms([house({ rooms: [{ id: "r", name: "R", beds: [bed("a")] }] })], [], TODAY)).toEqual([]);
    expect(publicRooms([house({ rooms: [{ id: "r", name: "R", beds: [bed("a", { status: "open", matchedId: "p9" })] }] })], [], TODAY)).toEqual([]);
    expect(publicRooms([house({ rooms, channel: "padsplit" })], [], TODAY)).toEqual([]);
    expect(publicRooms([house({ rooms, status: "lead" })], [], TODAY)).toEqual([]);
    expect(publicRooms([house({ rooms, listing: { rentcastId: "x", sample: true } })], [], TODAY)).toEqual([]);
  });

  it("dates a turnover bed by its ready day and a launching house by its open date, soonest first", () => {
    const turn = house({ id: "t", rooms: [{ id: "r", name: "R", beds: [bed("a", { status: "turnover", readyOn: "2026-12-12" })] }] });
    const launching = house({ id: "l", status: "launching", rooms: [{ id: "r", name: "R", beds: [bed("a", { status: "open" })] }] });
    const noDate = house({ id: "n", status: "launching", rooms: [{ id: "r", name: "R", beds: [bed("a", { status: "setup" })] }] });
    const launch = { id: "L", houseId: "l", fields: { openDate: "2027-01-03" } } as unknown as Launch;
    const rooms = publicRooms([launching, turn, noDate], [launch], TODAY);
    expect(rooms.map((r) => [r.id, r.available, r.kind])).toEqual([["t-r", "2026-12-12", "Private room"], ["l-r", "2027-01-03", "Private room"]]);
    expect(publicRooms([turn], [], "2026-12-12")[0].available).toBe("Now");
  });
});
