// Find partners' VA source: the VA Facilities API (VA Lighthouse, developer.va.gov, v1). One request per kind
// of VA place, around the searched point, sorted by distance:
//
//   GET {VA_API_BASE}/facilities?lat=&long=&radius=&type=&per_page=
//   header  apikey: <VA_API_KEY>
//   type    health (medical centers and clinics), vet_center, benefits (VA regional and benefits offices)
//
// Both settings are read on the server from environment variables (README: "VA facilities in Find partners"):
//   VA_API_KEY   the key. With none, the source is skipped and the search says so in one line; the rest still runs.
//   VA_API_BASE  sandbox or production. A sandbox key only works on the sandbox and a production key only on
//                production, so this follows the key. Until production access is granted it defaults to the
//                sandbox; set it to "production" (or https://api.va.gov) once the production key is saved.
// Pure parsing is kept apart from the request so tests can use a fixed response.

import { milesBetween, tidyName, tidyPhone, type FinderCategory, type FinderCenter, type FoundPlace } from "@/lib/partner-finder";

const VA_PATH = "/services/va_facilities/v1";
export const VA_SANDBOX = `https://sandbox-api.va.gov${VA_PATH}`;
export const VA_PRODUCTION = `https://api.va.gov${VA_PATH}`;

/**
 * The API's base address from VA_API_BASE: "sandbox" (the default), "production", or a va.gov address, with
 * or without the /services/va_facilities/v1 path. Anything that isn't an https va.gov host falls back to the
 * sandbox, so the key is never sent anywhere else.
 */
export function vaBase(setting: string | undefined = process.env.VA_API_BASE): string {
  const v = (setting ?? "").trim().replace(/\/+$/, "");
  if (/^prod(uction)?$/i.test(v)) return VA_PRODUCTION;
  if (!v || /^sandbox$/i.test(v)) return VA_SANDBOX;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); } catch { return VA_SANDBOX; }
  if (u.protocol !== "https:" || !/(^|\.)va\.gov$/i.test(u.hostname)) return VA_SANDBOX;
  const path = u.pathname.replace(/\/+$/, "");
  return `${u.origin}${path.includes("/services/") ? path : VA_PATH}`;
}

/** The kinds of place the VA Facilities API gives, and its facility type for each. Cemeteries aren't asked for. */
export const VA_TYPES = { va: "health", vetcenter: "vet_center", vabenefits: "benefits" } as const satisfies Partial<Record<FinderCategory, string>>;
export type VaCategory = keyof typeof VA_TYPES;
export const VA_CATEGORIES = Object.keys(VA_TYPES) as VaCategory[];

/** Said once on the page when the key isn't set up. */
export const VA_NO_KEY_NOTE = "Vet Centers and VA benefits offices are skipped: the VA facility key isn't set up yet. VA clinics still come from the VA's public list.";

/** The key, trimmed, or "" when it isn't set. */
export const vaKey = (): string => (process.env.VA_API_KEY ?? "").trim();

/** The VA kinds this search wants (all of them when no kind is picked). */
export const vaWanted = (want: Set<FinderCategory>): VaCategory[] => VA_CATEGORIES.filter((c) => !want.size || want.has(c));

// Just the parts of a v1 search response used here (FacilitiesResponse in the API's OpenAPI document).
type VaAddress = { address1?: string | null; address2?: string | null; address3?: string | null; city?: string | null; state?: string | null; zip?: string | null };
type VaService = { name?: string | null; serviceId?: string | null; link?: string | null };
export type VaFacility = {
  id: string;
  attributes: {
    name: string;
    facilityType: "va_health_facility" | "vet_center" | "va_benefits_facility" | "va_cemetery" | string;
    classification?: string | null;
    website?: string | null;
    lat?: number | null;
    long?: number | null;
    address?: { physical?: VaAddress | null; mailing?: VaAddress | null } | null;
    phone?: { main?: string | null; mentalHealthClinic?: string | null } | null;
    services?: { health?: VaService[] | null; benefits?: VaService[] | null; other?: VaService[] | null } | null;
    mobile?: boolean | null;
    operatingStatus?: { code?: string | null } | null;
  };
};
export type VaResponse = { data?: VaFacility[]; meta?: { distances?: { id: string; distance: number }[] } };

const s = (x: unknown) => (typeof x === "string" ? x.trim() : "");

/** A homeless program or social work office in the facility's service list: the VA's referral desk for housing. */
const DESK = /homeless|social ?work|hud-?vash|hchv/i;
const deskServices = (f: VaFacility) => {
  const sv = f.attributes.services ?? {};
  return [...(sv.health ?? []), ...(sv.benefits ?? []), ...(sv.other ?? [])].filter((x) => DESK.test(`${s(x.serviceId)} ${s(x.name)}`));
};

const categoryOf = (facilityType: string): VaCategory | null =>
  facilityType === "va_health_facility" ? "va" : facilityType === "vet_center" ? "vetcenter" : facilityType === "va_benefits_facility" ? "vabenefits" : null;

/** One facility as a lead, or null for a cemetery, a closed site or one past the distance. */
export function vaPlace(f: VaFacility, center: FinderCenter | null, radius: number, today: string, distance?: number): FoundPlace | null {
  const a = f.attributes;
  const category = categoryOf(s(a.facilityType));
  if (!category || !s(a.name) || a.operatingStatus?.code === "CLOSED") return null;
  const addr = a.address?.physical ?? a.address?.mailing ?? {};
  const lat = typeof a.lat === "number" ? a.lat : undefined;
  const lng = typeof a.long === "number" ? a.long : undefined;
  let miles: number | undefined;
  if (center) {
    const d = distance ?? (lat != null && lng != null ? milesBetween(center, { lat, lng }) : undefined);
    if (d == null || d > radius) return null;
    miles = Math.round(d * 10) / 10;
  }
  const desks = deskServices(f);
  const homeless = desks.some((x) => /homeless|hud-?vash|hchv/i.test(`${s(x.serviceId)} ${s(x.name)}`));
  const classification = s(a.classification);
  const type = classification || (category === "vetcenter" ? "Vet Center" : category === "vabenefits" ? "VA benefits office" : "VA health facility");
  const deskTags = desks.map((x) => s(x.name) || s(x.serviceId)).filter(Boolean);
  const isMedicalCenter = /\bVAMC\b|medical center/i.test(classification);
  const tags = Array.from(new Set([
    category === "vetcenter" ? "Referral desk" : desks.length ? "Referral desk" : "",
    ...deskTags,
    a.mobile ? "Mobile unit" : "",
    a.operatingStatus?.code && a.operatingStatus.code !== "NORMAL" ? "Call ahead: hours notice" : "",
  ].filter(Boolean))).slice(0, 4);
  const about =
    category === "vetcenter" ? "Vet Center: counseling and outreach for combat veterans and their families. Ask who they refer for housing."
      : category === "vabenefits" ? "VA benefits office: disability pay, GI Bill and pension claims. Ask for the homeless or outreach coordinator."
        : homeless ? "Runs a homeless program. Ask for the HUD-VASH or HCHV social worker."
          : desks.length ? "Has a social work office. Ask for the HUD-VASH team."
            : isMedicalCenter ? "VA medical center. Ask for the social work office or the HUD-VASH team."
              : "VA clinic. Ask for the social work office or the HUD-VASH team.";
  const askFor = category === "va" && homeless ? "HUD-VASH or HCHV social worker" : undefined;
  return {
    id: `va:${f.id}`,
    name: tidyName(s(a.name)),
    category,
    type,
    address: [addr.address1, addr.address2, addr.address3].map(s).filter(Boolean).join(", "),
    city: s(addr.city),
    state: s(addr.state),
    zip: s(addr.zip).slice(0, 5),
    phone: tidyPhone(s(a.phone?.main)),
    website: s(a.website) || `https://www.va.gov/find-locations/facility/${f.id}`,
    lat, lng, miles,
    about,
    tags,
    ...(askFor ? { askFor } : {}),
    ...(category === "vetcenter" || desks.length ? { referralDesk: true } : {}),
    source: "VA",
    checkedOn: today,
  };
}

/** A search response as leads, using the API's own distances when it gives them. */
export function parseVaFacilities(j: VaResponse, center: FinderCenter | null, radius: number, today: string): FoundPlace[] {
  const dist = new Map((j.meta?.distances ?? []).map((d) => [d.id, d.distance]));
  const out: FoundPlace[] = [];
  for (const f of j.data ?? []) {
    if (!f?.id || !f.attributes) continue;
    const p = vaPlace(f, center, radius, today, dist.get(f.id));
    if (p) out.push(p);
  }
  return out;
}

/** The request for one kind of VA place around a point, or across a state for a name search. */
export function vaUrl(type: (typeof VA_TYPES)[VaCategory], where: { center: FinderCenter; radius: number } | { state: string }, base: string = vaBase()): string {
  const qs = new URLSearchParams({ type, mobile: "false", per_page: "100", page: "1" });
  if ("center" in where) {
    qs.set("lat", String(where.center.lat));
    qs.set("long", String(where.center.lng));
    qs.set("radius", String(where.radius));
  } else qs.set("state", where.state);
  return `${base}/facilities?${qs}`;
}

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/**
 * VA places of the kinds wanted. Returns null when there's no key (the source is skipped, nothing is sent).
 * Throws when the VA doesn't answer, so the search names it like any other directory.
 */
export async function vaFacilities(
  where: { center: FinderCenter; radius: number } | { state: string },
  kinds: VaCategory[],
  today: string,
  key: string = vaKey(),
  fetcher: Fetcher = (url, init) => fetch(url, init),
): Promise<FoundPlace[] | null> {
  if (!key) return null;
  const out: FoundPlace[] = [];
  for (const kind of kinds) {
    const r = await fetcher(vaUrl(VA_TYPES[kind], where), {
      headers: { apikey: key, Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`VA Facilities API ${r.status}`);
    const j = (await r.json()) as VaResponse;
    if ("center" in where) out.push(...parseVaFacilities(j, where.center, where.radius, today));
    else out.push(...parseVaFacilities(j, null, 0, today));
  }
  return out;
}

/** The VA's own record replaces the CMS copy of the same medical center (same ZIP code, both VA). */
export function withoutCmsVaCopies(places: FoundPlace[]): FoundPlace[] {
  const vaZips = new Set(places.filter((p) => p.source === "VA" && p.id.startsWith("va:vha_") && p.zip).map((p) => p.zip));
  return places.filter((p) => !(p.source === "CMS" && p.category === "va" && vaZips.has(p.zip)));
}
