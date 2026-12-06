import { describe, expect, it, vi } from "vitest";
import { kindWords, type FoundPlace } from "@/lib/partner-finder";
import { VA_PRODUCTION, VA_SANDBOX, parseVaFacilities, vaBase, vaFacilities, vaUrl, vaWanted, withoutCmsVaCopies, type VaResponse } from "./va-facilities";

// A fixed search response shaped like the VA Facilities API v1 FacilitiesResponse (its OpenAPI document):
// data[] with id and attributes, and meta.distances in miles. The medical center uses the document's own
// sample values; the phone numbers are 555 numbers.
const DC = { label: "Washington, DC", lat: 38.9072, lng: -77.0369 };
const SAMPLE: VaResponse = {
  data: [
    {
      id: "vha_688",
      attributes: {
        name: "Washington VA Medical Center",
        facilityType: "va_health_facility",
        classification: "VA Medical Center (VAMC)",
        website: "http://www.washingtondc.va.gov",
        lat: 38.9311137,
        long: -77.0109110499999,
        address: { mailing: {}, physical: { address1: "50 Irving Street, Northwest", address2: null, address3: null, city: "Washington", state: "DC", zip: "20422-0001" } },
        phone: { main: "202-555-0100", mentalHealthClinic: "202-555-0101" },
        services: {
          health: [
            { name: "Primary care", serviceId: "primaryCare", link: "https://api.va.gov/services/va_facilities/v1/facilities/vha_688/services/primaryCare" },
            { name: "Homeless Veteran care", serviceId: "homeless", link: "https://api.va.gov/services/va_facilities/v1/facilities/vha_688/services/homeless" },
          ],
        },
        mobile: false,
        operatingStatus: { code: "NORMAL" },
      },
    },
    {
      id: "vha_688GA",
      attributes: {
        name: "Southeast Washington VA Clinic",
        facilityType: "va_health_facility",
        classification: "Primary Care CBOC",
        website: null,
        lat: 38.86,
        long: -76.99,
        address: { physical: { address1: "820 Chesapeake Street, Southeast", city: "Washington", state: "DC", zip: "20032" } },
        phone: { main: "202-555-0110" },
        services: { health: [{ name: "Primary care", serviceId: "primaryCare", link: "x" }] },
        mobile: false,
        operatingStatus: { code: "NOTICE" },
      },
    },
    {
      id: "vc_0102V",
      attributes: {
        name: "Washington DC Vet Center",
        facilityType: "vet_center",
        classification: null,
        website: "https://www.va.gov/washington-dc-vet-center/",
        lat: 38.92,
        long: -77.02,
        address: { physical: { address1: "1250 Taylor Street, Northwest", city: "Washington", state: "DC", zip: "20011" } },
        phone: { main: "202-555-0120" },
        operatingStatus: { code: "NORMAL" },
      },
    },
    {
      id: "vba_372",
      attributes: {
        name: "Washington DC VA Regional Benefit Office",
        facilityType: "va_benefits_facility",
        classification: "Regional Benefit Office",
        lat: 38.90,
        long: -77.03,
        address: { physical: { address1: "1722 I Street, Northwest", city: "Washington", state: "DC", zip: "20421" } },
        phone: { main: "800-555-0130" },
        services: { benefits: [{ name: "Homeless assistance", serviceId: "homelessAssistance", link: "x" }] },
        operatingStatus: { code: "NORMAL" },
      },
    },
    {
      id: "nca_032",
      attributes: { name: "Culpeper National Cemetery", facilityType: "va_cemetery", lat: 38.47, long: -77.99, operatingStatus: { code: "NORMAL" } },
    },
    {
      id: "vha_688GB",
      attributes: { name: "Closed Clinic", facilityType: "va_health_facility", lat: 38.91, long: -77.04, operatingStatus: { code: "CLOSED" } },
    },
    {
      id: "vha_999",
      attributes: { name: "Far Away VA Clinic", facilityType: "va_health_facility", lat: 39.6, long: -77.9, operatingStatus: { code: "NORMAL" } },
    },
  ],
  meta: { distances: [{ id: "vha_688", distance: 2.27 }, { id: "vc_0102V", distance: 1.41 }, { id: "vha_999", distance: 64.8 }] },
};

const byId = (places: FoundPlace[], id: string) => places.find((p) => p.id === id);

describe("VA Facilities API response", () => {
  const places = parseVaFacilities(SAMPLE, DC, 10, "2026-12-06");

  it("turns medical centers, clinics, Vet Centers and benefits offices into leads", () => {
    expect(places.map((p) => [p.id, p.category])).toEqual([
      ["va:vha_688", "va"], ["va:vha_688GA", "va"], ["va:vc_0102V", "vetcenter"], ["va:vba_372", "vabenefits"],
    ]);
    expect(byId(places, "va:vha_688")).toMatchObject({
      name: "Washington VA Medical Center",
      type: "VA Medical Center (VAMC)",
      address: "50 Irving Street, Northwest",
      city: "Washington", state: "DC", zip: "20422",
      phone: "(202) 555-0100",
      website: "http://www.washingtondc.va.gov",
      lat: 38.9311137, lng: -77.0109110499999,
      miles: 2.3,
      source: "VA", checkedOn: "2026-12-06",
    });
  });

  it("uses the API's distance, or measures one, and drops cemeteries, closed sites and places too far", () => {
    expect(byId(places, "va:vc_0102V")?.miles).toBe(1.4);
    expect(byId(places, "va:vha_688GA")?.miles).toBeGreaterThan(2);
    expect(byId(places, "va:vha_688GA")?.miles).toBeLessThan(5);
    expect(places.some((p) => /Cemetery|Closed|Far Away/.test(p.name))).toBe(false);
  });

  it("marks the referral desks: Vet Centers, and VA places with a homeless program", () => {
    expect(byId(places, "va:vha_688")).toMatchObject({ referralDesk: true, askFor: "HUD-VASH or HCHV social worker" });
    expect(byId(places, "va:vha_688")?.tags).toEqual(["Referral desk", "Homeless Veteran care"]);
    expect(byId(places, "va:vha_688")?.about).toMatch(/HUD-VASH or HCHV/);
    expect(byId(places, "va:vc_0102V")).toMatchObject({ referralDesk: true, type: "Vet Center" });
    expect(byId(places, "va:vba_372")).toMatchObject({ referralDesk: true, type: "Regional Benefit Office" });
    expect(byId(places, "va:vha_688GA")?.referralDesk).toBeUndefined();
    expect(byId(places, "va:vha_688GA")?.tags).toEqual(["Call ahead: hours notice"]);
  });

  it("links to the VA's own page when the record has no website", () => {
    expect(byId(places, "va:vha_688GA")?.website).toBe("https://www.va.gov/find-locations/facility/vha_688GA");
  });

  it("keeps every place for a name search, with no distance", () => {
    const all = parseVaFacilities(SAMPLE, null, 0, "2026-12-06");
    expect(all.map((p) => p.id)).toContain("va:vha_999");
    expect(all.every((p) => p.miles === undefined)).toBe(true);
  });
});

describe("asking the VA Facilities API", () => {
  it("is skipped without a key, and nothing is sent", async () => {
    const fetcher = vi.fn();
    expect(await vaFacilities({ center: DC, radius: 10 }, ["va", "vetcenter"], "2026-12-06", "", fetcher)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("sends the key in the apikey header, one request per kind, around the point", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(SAMPLE), { status: 200 }));
    const got = await vaFacilities({ center: DC, radius: 10 }, ["va", "vetcenter"], "2026-12-06", "test-key", fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
    const [url, init] = calls[0];
    expect((init.headers as Record<string, string>).apikey).toBe("test-key");
    const u = new URL(url);
    expect(`${u.origin}${u.pathname}`).toBe(`${VA_SANDBOX}/facilities`);
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ type: "health", lat: "38.9072", long: "-77.0369", radius: "10", mobile: "false" });
    expect(new URL(calls[1][0]).searchParams.get("type")).toBe("vet_center");
    expect(got?.length).toBe(8);
  });

  it("names a failed answer so the search can say so and go on", async () => {
    const fetcher = vi.fn(async () => new Response("no", { status: 403 }));
    await expect(vaFacilities({ center: DC, radius: 10 }, ["va"], "2026-12-06", "bad", fetcher)).rejects.toThrow(/403/);
  });

  it("uses the sandbox until VA_API_BASE says production, and only ever a va.gov address", () => {
    expect(VA_SANDBOX).toBe("https://sandbox-api.va.gov/services/va_facilities/v1");
    expect(VA_PRODUCTION).toBe("https://api.va.gov/services/va_facilities/v1");
    expect(vaBase(undefined)).toBe(VA_SANDBOX);
    expect(vaBase("")).toBe(VA_SANDBOX);
    expect(vaBase("sandbox")).toBe(VA_SANDBOX);
    expect(vaBase("production")).toBe(VA_PRODUCTION);
    expect(vaBase("https://api.va.gov")).toBe(VA_PRODUCTION);
    expect(vaBase("api.va.gov/")).toBe(VA_PRODUCTION);
    expect(vaBase("https://sandbox-api.va.gov/services/va_facilities/v1/")).toBe(VA_SANDBOX);
    expect(vaBase("https://evil.example.com")).toBe(VA_SANDBOX);
    expect(vaBase("http://api.va.gov")).toBe(VA_SANDBOX);
    expect(vaBase("https://api.va.gov.evil.com")).toBe(VA_SANDBOX);
    expect(vaUrl("health", { state: "NC" }, VA_PRODUCTION)).toMatch(/^https:\/\/api\.va\.gov\/services\/va_facilities\/v1\/facilities\?/);
  });

  it("asks a whole state for a name search", () => {
    expect(new URL(vaUrl("benefits", { state: "NC" })).searchParams.get("state")).toBe("NC");
  });
});

describe("VA kinds in the finder", () => {
  it("asks for the VA kinds picked, or all of them when none are", () => {
    expect(vaWanted(new Set())).toEqual(["va", "vetcenter", "vabenefits"]);
    expect(vaWanted(new Set(["vetcenter", "hospital"]))).toEqual(["vetcenter"]);
    expect(vaWanted(new Set(["hospital"]))).toEqual([]);
  });

  it("keeps Vet Centers capitalized in a sentence", () => {
    expect(kindWords("vetcenter")).toBe("Vet Centers");
    expect(kindWords("vabenefits")).toBe("VA benefits offices");
  });

  it("drops the CMS copy of a medical center the VA itself listed", () => {
    const [va] = parseVaFacilities(SAMPLE, DC, 10, "2026-12-06");
    const cms = { ...va, id: "cms:090005", name: "Washington DC VA Medical Center", source: "CMS" as const, referralDesk: undefined };
    const other = { ...cms, id: "cms:1", zip: "20010", category: "hospital" as const };
    expect(withoutCmsVaCopies([va, cms, other]).map((p) => p.id)).toEqual(["va:vha_688", "cms:1"]);
  });
});
