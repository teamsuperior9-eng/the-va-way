import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FinderResult } from "@/lib/partner-finder";
import { findPlaces, npiPhone, phoneFromNpiRows, phoneInHtml } from "./partner-sources";

// A trimmed copy of the VA facility directory's CSV response, using the real Raleigh clinic rows.
// The other directories are kept empty so these tests only exercise the VA source and the finder wiring.
const VA_CSV = [
  "station_id,division,name,type,address,city,state,latitude,longitude,postal_code",
  "558,Veterans Health Administration,Raleigh CBOC,Outpatient Clinic,3305 Sungate Blvd,Raleigh,NC,35.7764571,-78.5832496,27610",
  "558,Veterans Health Administration,Raleigh II CBOC,Outpatient Clinic,3040 Hammond Business Place Suite 105,Raleigh,NC,35.741577,-78.639531,27603",
  "558,Veterans Health Administration,Durham VA Medical Center,VA Medical Center,508 Fulton St,Durham,NC,36.009,-78.925,27705",
  "558,Veterans Health Administration,Raleigh CBOC,Outpatient Clinic,1 Main St,Columbia,SC,34,-81,29201",
].join("\n");

const IRS_CSV = "EIN,NAME,STREET,CITY,STATE,ZIP,NTEE_CD,STATUS";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
const text = (body: string) => new Response(body, { status: 200, headers: { "Content-Type": "text/csv" } });

const fetchStub = vi.fn(async (input: string | URL | Request) => {
  const url = String(input);
  if (url.startsWith("https://www.data.va.gov/")) return text(VA_CSV);
  if (url.startsWith("https://data.cms.gov/")) return json({ results: [] });
  if (url.startsWith("https://npiregistry.cms.hhs.gov/")) {
    if (url.includes("organization_name=BronxWorks")) return json({ results: [{ basic: { organization_name: "BRONXWORKS" }, addresses: [{ address_purpose: "LOCATION", city: "Bronx", state: "NY", postal_code: "10453", telephone_number: "646-393-4070" }] }] });
    return json({ results: [] });
  }
  if (url.startsWith("https://nominatim.openstreetmap.org/")) return json([]);
  if (url.startsWith("https://www.irs.gov/")) return text(IRS_CSV);
  if (url.startsWith("https://sandbox-api.va.gov/services/va_facilities/v1/facilities")) {
    const type = new URL(url).searchParams.get("type");
    const rec = (id: string, name: string, facilityType: string, lat: number, long: number, zip: string, health: { name: string; serviceId: string }[] = []) =>
      ({ id, attributes: { name, facilityType, lat, long, address: { physical: { address1: "1 Main St", city: "Raleigh", state: "NC", zip } }, phone: { main: "919-555-0100" }, services: { health }, operatingStatus: { code: "NORMAL" } } });
    if (type === "health") return json({ data: [rec("vha_558GA", "Raleigh VA Clinic", "va_health_facility", 35.7765, -78.5832, "27610", [{ name: "Homeless Veteran care", serviceId: "homeless" }])], meta: { distances: [] } });
    if (type === "vet_center") return json({ data: [rec("vc_0420V", "Raleigh Vet Center", "vet_center", 35.79, -78.6, "27609")], meta: {} });
    return json({ data: [], meta: {} });
  }
  throw new Error(`Unexpected directory request in VA finder test: ${url}`);
});

beforeAll(() => vi.stubGlobal("fetch", fetchStub));
afterAll(() => vi.unstubAllGlobals());

const resultOf = async (query: Parameters<typeof findPlaces>[0]): Promise<FinderResult> => {
  const result = await findPlaces(query, "2026-12-04");
  if ("error" in result) throw new Error(result.error);
  return result;
};

describe("VA partner finder in ZIP 27610", () => {
  it("shows both Raleigh CBOCs with addresses, distances and VA links, without duplicating them", async () => {
    const result = await resultOf({ where: "27610", state: "NC", radius: 10, categories: ["va"] });
    const names = result.places.map((p) => p.name);

    expect(result.center).toMatchObject({ label: "ZIP 27610" });
    expect(names.filter((name) => name === "Raleigh CBOC")).toHaveLength(1);
    expect(names.filter((name) => name === "Raleigh II CBOC")).toHaveLength(1);
    expect(new Set(names).size).toBe(names.length);

    const raleigh = result.places.find((p) => p.name === "Raleigh CBOC")!;
    expect(raleigh).toMatchObject({
      source: "VA",
      type: "Outpatient clinic",
      address: "3305 Sungate Blvd",
      city: "Raleigh",
      state: "NC",
      zip: "27610",
      miles: 3,
      website: "https://www.va.gov/find-locations/facility/vha_558",
    });

    const raleighII = result.places.find((p) => p.name === "Raleigh II CBOC")!;
    expect(raleighII).toMatchObject({
      source: "VA",
      type: "Outpatient clinic",
      address: "3040 Hammond Business Place Suite 105",
      city: "Raleigh",
      state: "NC",
      zip: "27603",
      miles: 5.2,
      website: "https://www.va.gov/find-locations/facility/vha_558",
    });

    // Nothing outside the chosen radius comes back, even when a directory lists the whole state.
    expect(names.sort()).toEqual(["Raleigh CBOC", "Raleigh II CBOC"]);
    expect(result.places.every((p) => (p.miles ?? 0) <= 10)).toBe(true);
  });
});

describe("phone numbers on an organization's own page", () => {
  it("reads tel links and structured data, and ignores unrelated numbers", () => {
    expect(phoneInHtml('<a href="tel:+1-718-555-0123">Call us</a>')).toBe("(718) 555-0123");
    expect(phoneInHtml('<script type="application/ld+json">{"telephone":"212-555-0199"}</script>')).toBe("(212) 555-0199");
    expect(phoneInHtml("<p>Open 2024, serving 1200 people.</p>")).toBeUndefined();
  });

  it("reads an NPI location phone only when the organization or address matches", () => {
    const row = (organization_name: string, postal_code: string, telephone_number: string) => ({
      basic: { organization_name },
      addresses: [{ address_purpose: "LOCATION", postal_code, telephone_number }],
    });
    expect(phoneFromNpiRows([row("BRONXCARE HEALTH SYSTEM", "10451", "718-901-8600")], "BronxCare Health System", "Bronx", "10451"))
      .toBe("(718) 901-8600");
    expect(phoneFromNpiRows([row("LINCOLN MEDICAL & MENTAL HEALTH CENTER", "104515589", "718-579-5000")], "Lincoln Medical & Mental Health Center", "Bronx", "10451"))
      .toBe("(718) 579-5000");
    expect(phoneFromNpiRows([row("A DIFFERENT ORGANIZATION", "10451", "718-555-0100")], "Homeless Remedies Inc", "Bronx", "10451"))
      .toBeUndefined();
    expect(phoneFromNpiRows([row("LINCOLN MEDICAL & MENTAL HEALTH CENTER", "113754960", "718-793-4293")], "Lincoln Medical & Mental Health Center", "Bronx", "10451"))
      .toBeUndefined();
  });

  it("looks up a missing phone in the NPI Registry", async () => {
    expect(await npiPhone("BronxWorks", "Bronx", "NY", "10453")).toBe("(646) 393-4070");
  });
});

describe("VA partner finder name search", () => {
  it("returns exactly the two Raleigh CBOCs, with no duplicate or out-of-state copy", async () => {
    const result = await resultOf({ name: "Raleigh CBOC", where: "", state: "NC", radius: 10, categories: ["va"] });
    const names = result.places.map((p) => p.name);

    expect(result.nameOnly).toBe(true);
    expect(result.queryName).toBe("Raleigh CBOC");
    expect(names.sort()).toEqual(["Raleigh CBOC", "Raleigh II CBOC"]);
    expect(result.places.every((p) => p.state === "NC")).toBe(true);
    expect(result.notes.some((note) => note.includes("didn't answer"))).toBe(false);

    expect(result.places.find((p) => p.name === "Raleigh CBOC")).toMatchObject({
      address: "3305 Sungate Blvd",
      city: "Raleigh",
      zip: "27610",
      website: "https://www.va.gov/find-locations/facility/vha_558",
    });
    expect(result.places.find((p) => p.name === "Raleigh II CBOC")).toMatchObject({
      address: "3040 Hammond Business Place Suite 105",
      city: "Raleigh",
      zip: "27603",
      website: "https://www.va.gov/find-locations/facility/vha_558",
    });
  });
});

describe("VA facilities in an area search", () => {
  it("without a key, skips the VA Facilities API and says so once, keeping the VA's public clinic list", async () => {
    vi.stubEnv("VA_API_KEY", "");
    fetchStub.mockClear();
    const result = await resultOf({ where: "27610", state: "NC", radius: 10, categories: ["va", "vetcenter"] });
    expect(fetchStub.mock.calls.some(([u]) => /va_facilities/.test(String(u)))).toBe(false);
    expect(result.notes.filter((n) => /VA facility key/.test(n))).toHaveLength(1);
    expect(result.notes.some((n) => /No Vet Centers within/.test(n))).toBe(false);
    expect(result.places.map((p) => p.name).sort()).toEqual(["Raleigh CBOC", "Raleigh II CBOC"]);
    vi.unstubAllEnvs();
  });

  it("with a key, lists the VA's own places, marks the referral desks, and skips the CSV list", async () => {
    vi.stubEnv("VA_API_KEY", "test-key");
    vi.stubEnv("VA_API_BASE", "");
    fetchStub.mockClear();
    const result = await resultOf({ where: "27610", state: "NC", radius: 10, categories: ["va", "vetcenter"] });
    expect(fetchStub.mock.calls.some(([u]) => String(u).startsWith("https://www.data.va.gov/"))).toBe(false);
    expect(result.notes.some((n) => /VA facility key/.test(n))).toBe(false);
    expect(result.places.map((p) => [p.name, p.category, p.referralDesk])).toEqual([
      ["Raleigh VA Clinic", "va", true],
      ["Raleigh Vet Center", "vetcenter", true],
    ]);
    expect(result.places[0]).toMatchObject({ phone: "(919) 555-0100", miles: 3, askFor: "HUD-VASH or HCHV social worker" });
    vi.unstubAllEnvs();
  });
});
