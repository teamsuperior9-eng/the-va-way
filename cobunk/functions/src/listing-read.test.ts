import { describe, expect, it } from "vitest";
import { LISTING_TEXT_MAX, listingUserText, missingKeys, okListingUrl, parseListingAi, readListingText, siteOf } from "./listing-read";

// Typical wording copied from each site's listing page (made up, in each site's layout).
const ZILLOW_OWNER = `4521 Magnolia Ave, Riverside, CA 92506
$1,950/mo
3 bd 2 ba 1,420 sqft
Single Family Residence
Rental · Available now
Listed by property owner
Dana Whitlock
Request a tour
Home type: Single Family
Laundry: In unit
Deposit: $2,000`;

const ZILLOW_AGENT = `1180 Pine Crest Dr, Moreno Valley, CA 92557
$2,100/mo
4 bds 2.5 ba 1,880 sqft
Listed by management company
Summit Property Group
(951) 555-0188`;

const CRAIGSLIST = `$1,850 / 3br - 1400ft2 - Clean 3 bed house, big yard, no agents (riverside)
3BR / 2Ba 1400ft2
house
w/d in unit
attached garage
Clean single story home near 1462 Elm St. I am the owner and live nearby.
Text Mike at 951-555-0142. No smoking. No broker fee.`;

const FB_MARKETPLACE = `3 Beds 2 Baths - House
$1,800 / Month
Listed 2 days ago in Moreno Valley, CA
Rental details
3 beds · 2 baths
House
1,300 square feet
Description
Whole house for rent by owner. Quiet street, fenced yard. Message me for a showing.
Seller details
Rosa Jimenez`;

const FB_GROUP = `Hi all! Renting out my house in Perris, 4 bedroom 2 bath, $1,700 a month. 2 car garage. Call or text 951 555 0199 or email rosa.h@example.com`;

const HOTPADS = `House for Rent
2715 Cedar Ln, Riverside, CA 92503
$1,875 /mo
3 Beds 2 Baths 1,250 Sqft
Listed by: Owner
Contact: Gary Moss`;

describe("which site a link is on", () => {
  it("reads the site from any https link", () => {
    expect(siteOf("https://www.zillow.com/homedetails/4521-Magnolia-Ave/123_zpid/")).toBe("zillow");
    expect(siteOf("https://inlandempire.craigslist.org/apa/d/riverside-clean-bed/7790.html")).toBe("craigslist");
    expect(siteOf("https://www.facebook.com/marketplace/item/1025800663886497/")).toBe("facebook");
    expect(siteOf("https://m.facebook.com/groups/123/posts/456")).toBe("facebook");
    expect(siteOf("https://hotpads.com/2715-cedar-ln/pad")).toBe("hotpads");
    expect(siteOf("https://www.rentals.example.com/x")).toBe("other");
    expect(siteOf("http://www.zillow.com/x")).toBeUndefined();
    expect(siteOf("not a link")).toBeUndefined();
    expect(okListingUrl("https://www.trulia.com/x")).toBe(true);
    expect(okListingUrl("javascript:alert(1)")).toBe(false);
  });
});

describe("the instant reader", () => {
  it("reads a Zillow listing by its owner", () => {
    const r = readListingText(ZILLOW_OWNER, "https://www.zillow.com/homedetails/x/1_zpid/");
    expect(r).toMatchObject({ site: "zillow", address: "4521 Magnolia Ave", city: "Riverside", state: "CA", zip: "92506", rent: 1950, bedrooms: 3, bathrooms: 2, sqft: 1420, propertyType: "House", who: "owner", posterName: "Dana Whitlock" });
    expect(r.whoFrom).toMatch(/listed by property owner/i);
    expect(missingKeys(r)).toEqual([]);
  });

  it("reads a Zillow listing by a management company as an agent", () => {
    const r = readListingText(ZILLOW_AGENT);
    expect(r).toMatchObject({ address: "1180 Pine Crest Dr", city: "Moreno Valley", rent: 2100, bedrooms: 4, bathrooms: 2.5, sqft: 1880, who: "agent", phone: "(951) 555-0188" });
    expect(r.whoFrom).toMatch(/management company/i);
  });

  it("reads a Craigslist post (no broker fee and no agents don't make it an agent)", () => {
    const r = readListingText(CRAIGSLIST, "https://inlandempire.craigslist.org/apa/d/x/1.html");
    expect(r).toMatchObject({ site: "craigslist", rent: 1850, bedrooms: 3, bathrooms: 2, sqft: 1400, propertyType: "House", who: "owner", phone: "951-555-0142", address: "1462 Elm St" });
    expect(r.posterName).toBe("Mike");
  });

  it("reads a Facebook Marketplace rental", () => {
    const r = readListingText(FB_MARKETPLACE, "https://www.facebook.com/marketplace/item/1/");
    expect(r).toMatchObject({ site: "facebook", rent: 1800, bedrooms: 3, bathrooms: 2, sqft: 1300, propertyType: "House", city: "Moreno Valley", state: "CA", who: "owner", posterName: "Rosa Jimenez" });
    expect(r.address).toBeUndefined();
    expect(missingKeys(r)).toEqual(["address"]);
  });

  it("reads a Facebook group post", () => {
    const r = readListingText(FB_GROUP);
    expect(r).toMatchObject({ rent: 1700, bedrooms: 4, bathrooms: 2, who: "owner", phone: "951 555 0199", email: "rosa.h@example.com" });
  });

  it("reads a HotPads listing", () => {
    const r = readListingText(HOTPADS, "https://hotpads.com/x/pad");
    expect(r).toMatchObject({ site: "hotpads", address: "2715 Cedar Ln", city: "Riverside", zip: "92503", rent: 1875, bedrooms: 3, bathrooms: 2, sqft: 1250, propertyType: "House", who: "owner", posterName: "Gary Moss" });
  });

  it("tells agents, offices and single rooms apart", () => {
    expect(readListingText("Duplex available. Call our leasing office.").who).toBe("agent");
    expect(readListingText("Beautiful 3 bed home. Contact ABC Realty, DRE #0123456").who).toBe("agent");
    expect(readListingText("Owner managed, no property management. 3 bed house $1,600").who).toBe("owner");
    expect(readListingText("Renting one room in my house, $650").who).toBe("not_house");
    expect(readListingText("3 bed house $1,600").whoFrom).toBeUndefined();
  });

  it("skips deposits and fees when reading the rent", () => {
    expect(readListingText("Deposit $2,500. Rent $1,750. 3 bedrooms").rent).toBe(1750);
    expect(readListingText("Application fee $45, 3 bed house, asking $1,600").rent).toBe(1600);
    expect(readListingText("three bedroom two bath townhouse").bedrooms).toBe(3);
    expect(readListingText("three bedroom two bath townhouse").propertyType).toBe("Townhouse");
  });
});

describe("the AI reader's answer", () => {
  const text = `Nice home, 3 bed 2 bath. Rent is negotiable. Owner here. Call 951-555-0111. Located at 88 Birch Way, Perris CA.`;

  it("keeps what's really in the text and falls back on the instant reader", () => {
    const r = parseListingAi(JSON.stringify({ address: "88 Birch Way", city: "Perris", state: "ca", zip: null, rent: 1650, bedrooms: 3, bathrooms: 2, sqft: null, propertyType: "House", listedBy: "owner", listedByQuote: "Owner here", posterName: null, phone: "951-555-0111", email: null }), text);
    expect(r).toMatchObject({ address: "88 Birch Way", city: "Perris", state: "CA", rent: 1650, bedrooms: 3, who: "owner", whoFrom: "Owner here", phone: "951-555-0111" });
  });

  it("drops a phone, email, name or street number that isn't in the text", () => {
    const r = parseListingAi(JSON.stringify({ address: "12 Made Up Rd", phone: "555-222-3333", email: "x@y.com", posterName: "Bob Jones", listedBy: "owner" }), text);
    expect(r.address).toBe("88 Birch Way");
    expect(r.phone).toBe("951-555-0111");
    expect(r.email).toBeUndefined();
    expect(r.posterName).toBeUndefined();
  });

  it("lets the page's own words win over the AI on who listed it", () => {
    const r = parseListingAi(JSON.stringify({ listedBy: "owner" }), ZILLOW_AGENT);
    expect(r.who).toBe("agent");
    expect(parseListingAi(JSON.stringify({ listedBy: "agent", listedByQuote: "Managed professionally" }), "3 bed house $1,500").who).toBe("agent");
  });

  it("falls back on the instant reader when the answer isn't JSON", () => {
    expect(parseListingAi("not json", ZILLOW_OWNER)).toEqual(readListingText(ZILLOW_OWNER));
  });

  it("cuts long text before it goes to the AI", () => {
    expect(listingUserText("x".repeat(20000)).length).toBeLessThan(LISTING_TEXT_MAX + 100);
  });
});
