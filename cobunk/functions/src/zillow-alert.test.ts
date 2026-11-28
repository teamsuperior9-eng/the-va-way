// Every email here is a Sample made up for the tests. The real Zillow alert format hasn't been
// checked against a live email.
import { describe, expect, it } from "vitest";
import { toInboundDoc } from "./inbound";
import { detailsNear, readZillowAlert, slugAddress, withAlert } from "./zillow-alert";

const card = (slug: string, zpid: number, extra: string) => {
  const url = `https://www.zillow.com/homedetails/${slug}/${zpid}_zpid/?utm_source=email`;
  return `<tr><td><a href="${url}"><img src="x.jpg"></a></td><td><a href="${url}">${extra}</a></td></tr>`;
};
const SAMPLE_HTML = `<html><body><p>Sample: 2 new listings for your saved search</p><table>
  ${card("1450-W-Elm-St-Riverside-CA-92501", 11111111, "$1,895/mo<br>3 bds | 2 ba | 1,240 sqft<br>1450 W Elm St, Riverside, CA 92501")}
  ${card("22-Oak-Ave-APT-4-Corona-CA-92879", 22222222, "$1,950/mo<br>4 bds | 2 ba<br>22 Oak Ave APT 4")}
  </table><p>Please do not reply to this email.</p></body></html>`;

describe("slugAddress", () => {
  it("reads the street, city, state and ZIP out of a homedetails slug", () => {
    expect(slugAddress("1450-W-Elm-St-Riverside-CA-92501")).toEqual({ address: "1450 W Elm St", city: "Riverside", state: "CA", zip: "92501" });
    expect(slugAddress("908-Sycamore-Ave-San-Bernardino-CA-92404")).toEqual({ address: "908 Sycamore Ave", city: "San Bernardino", state: "CA", zip: "92404" });
    expect(slugAddress("2231-Quail-Run-Dr-Moreno-Valley-CA-92553")).toMatchObject({ address: "2231 Quail Run Dr", city: "Moreno Valley" });
    expect(slugAddress("22-Oak-Ave-APT-4-Corona-CA-92879")).toMatchObject({ address: "22 Oak Ave Apt 4", city: "Corona" });
    expect(slugAddress("77-Pine-Ct-NE-Salem-OR-97301")).toMatchObject({ address: "77 Pine Ct NE", city: "Salem" });
  });

  it("leaves the street and city out when where one ends isn't clear", () => {
    expect(slugAddress("12-Main-St-Point-Loma-CA-92106")).toEqual({ state: "CA", zip: "92106" });
    expect(slugAddress("12-Something-Riverside-CA-92501")).toEqual({ state: "CA", zip: "92501" });
    expect(slugAddress("Riverside-ZZ-92501")).toEqual({ zip: "92501" });
  });
});

describe("detailsNear", () => {
  it("keeps a value only when exactly one is there", () => {
    expect(detailsNear("$1,895/mo 3 bds | 2 ba | 1,240 sqft")).toEqual({ rent: 1895, bedrooms: 3, bathrooms: 2, sqft: 1240 });
    expect(detailsNear("$1,895/mo or $1,950/mo, 3 or 4 bds")).toEqual({});
    expect(detailsNear("Price cut")).toEqual({});
  });
});

describe("readZillowAlert (Sample emails)", () => {
  it("finds each listing once, with a clean link, from HTML", () => {
    const got = readZillowAlert({ from: "instant-updates@mail.zillow.com", subject: "Sample: new listings", html: SAMPLE_HTML })!;
    expect(got).toHaveLength(2);
    expect(got[0]).toMatchObject({ url: "https://www.zillow.com/homedetails/1450-W-Elm-St-Riverside-CA-92501/11111111_zpid/", zpid: "11111111", address: "1450 W Elm St", city: "Riverside", state: "CA", zip: "92501", rent: 1895, bedrooms: 3, bathrooms: 2, sqft: 1240 });
    expect(got[1]).toMatchObject({ address: "22 Oak Ave Apt 4", rent: 1950, bedrooms: 4, bathrooms: 2 });
    expect(got[1].sqft).toBeUndefined();
  });

  it("decodes tracking links without following them, and reads plain text alerts", () => {
    const track = (slug: string, z: number) => `https://click.mail.zillow.com/ls/click?upn=${encodeURIComponent(`https://www.zillow.com/homedetails/${slug}/${z}_zpid/?rtoken=abc`)}`;
    const html = `<a href="${track("1-Ash-Ln-Fresno-CA-93701", 1001)}">One</a> $1,700/mo <a href='${track("2-Birch-Rd-Fresno-CA-93702", 1002)}'>Two</a> $1,800/mo`;
    expect(readZillowAlert({ from: "alerts@mail.zillow.com", subject: "Sample", html })?.map((l) => l.zpid)).toEqual(["1001", "1002"]);
    const text = "Sample new listings\nhttps://www.zillow.com/homedetails/1-Ash-Ln-Fresno-CA-93701/1001_zpid/\n3 bds\n<https://www.zillow.com/homedetails/2-Birch-Rd-Fresno-CA-93702/1002_zpid/>\n4 bds";
    expect(readZillowAlert({ from: "alerts@mail.zillow.com", subject: "Sample", text })?.map((l) => l.bedrooms)).toEqual([3, 4]);
  });

  it("treats anything that looks like a conversation, or isn't from Zillow, as a reply", () => {
    expect(readZillowAlert({ from: "a1b2@convo.zillow.com", subject: "Re: 1450 W Elm St", html: SAMPLE_HTML })).toBeNull();
    expect(readZillowAlert({ from: "a1b2@convo.zillow.com", subject: "Sample", html: `${SAMPLE_HTML}<p>Jane sent you a message</p>` })).toBeNull();
    expect(readZillowAlert({ from: "a1b2@convo.zillow.com", subject: "Sample", text: "On Mon, Ana wrote:\nhttps://www.zillow.com/homedetails/1-Ash-Ln-Fresno-CA-93701/1001_zpid/ https://www.zillow.com/homedetails/2-Birch-Rd-Fresno-CA-93702/1002_zpid/" })).toBeNull();
    expect(readZillowAlert({ from: "friend@gmail.com", subject: "Sample", html: SAMPLE_HTML })).toBeNull();
    // One link and no alert wording: not clearly an alert.
    expect(readZillowAlert({ from: "a1b2@convo.zillow.com", subject: "Sample", text: "Here it is https://www.zillow.com/homedetails/1-Ash-Ln-Fresno-CA-93701/1001_zpid/" })).toBeNull();
    expect(readZillowAlert({ from: "alerts@mail.zillow.com", subject: "Sample: 1 new listing", text: "https://www.zillow.com/homedetails/1-Ash-Ln-Fresno-CA-93701/1001_zpid/" })).toHaveLength(1);
  });

  it("adds the listings to the saved email", () => {
    const e = { from: "instant-updates@mail.zillow.com", headerFrom: "Zillow <instant-updates@mail.zillow.com>", subject: "Sample", html: SAMPLE_HTML };
    const d = withAlert(toInboundDoc(e, { id: "e-1", orgId: "sunrise", now: "2026-11-28T15:00:00.000Z" }), e);
    expect(d.alert).toHaveLength(2);
    const reply = { from: "a1@convo.zillow.com", subject: "Re: 1450 W Elm St", text: "Still available." };
    expect(withAlert(toInboundDoc(reply, { id: "e-2", orgId: "sunrise", now: "2026-11-28T15:00:00.000Z" }), reply).alert).toBeUndefined();
  });
});
