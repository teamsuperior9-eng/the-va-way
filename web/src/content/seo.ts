import type { Metadata } from "next";
import { HOUSE } from "@/content/house";
import { BRAND } from "@/content/site";

// Every page's search and share tags in one shape: title, description, canonical link, Open Graph and Twitter.
// Next replaces (doesn't merge) a parent's openGraph and twitter objects, so each page gets the full set from here.
// The share picture is app/opengraph-image.tsx, which Next adds to every page.
// Structured data (JSON-LD) lives here too: the business, the breadcrumb trail and the FAQ blocks, so every page
// describes the business the same way. Render any of them with components/seo/JsonLd.tsx.

export const SITE_URL = `https://${BRAND.domain}`;

/** The business's id in the structured data: other blocks point at it instead of repeating it. */
export const BUSINESS_ID = `${SITE_URL}/#business`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

/** The two cities, as schema.org places. */
const ROCK_HILL = { "@type": "City", name: "Rock Hill", containedInPlace: { "@type": "State", name: "South Carolina" } };
const CHARLOTTE = { "@type": "City", name: "Charlotte", containedInPlace: { "@type": "State", name: "North Carolina" } };
const CITIES = [ROCK_HILL, CHARLOTTE];

const DAYS: Record<string, string> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
};
const WEEK = Object.keys(DAYS);

/** "9 AM" → "09:00", "5 PM" → "17:00". */
function clock(h: string, ampm: string) {
  const hour = (Number(h) % 12) + (ampm.toUpperCase() === "PM" ? 12 : 0);
  return `${String(hour).padStart(2, "0")}:00`;
}

/** HOUSE.hours ("Mon–Fri, 9 AM – 5 PM") as schema.org opening hours, so the office hours are written in one place.
 *  If the wording there ever stops matching, the hours are left out rather than guessed. */
function openingHours() {
  const m = /^(\w{3})\s*[–-]\s*(\w{3}),\s*(\d{1,2})\s*(AM|PM)\s*[–-]\s*(\d{1,2})\s*(AM|PM)$/i.exec(HOUSE.hours);
  if (!m || !(m[1] in DAYS) || !(m[2] in DAYS)) return null;
  const days = WEEK.slice(WEEK.indexOf(m[1]), WEEK.indexOf(m[2]) + 1);
  const opens = clock(m[3], m[4]);
  const closes = clock(m[5], m[6]);
  return {
    text: `${m[1].slice(0, 2)}-${m[2].slice(0, 2)} ${opens}-${closes}`,
    spec: { "@type": "OpeningHoursSpecification", dayOfWeek: days.map((d) => DAYS[d]), opens, closes },
  };
}
const HOURS = openingHours();

/** The lowest rent, as a schema.org price: from $850 a month. */
const FROM_PRICE = {
  "@type": "UnitPriceSpecification",
  minPrice: HOUSE.fromMonthly,
  priceCurrency: "USD",
  unitText: "MONTH",
  unitCode: "MON",
};

/** The business, without "@context", so it can sit inside a @graph too. */
const BUSINESS_NODE = {
  "@type": "LocalBusiness",
  "@id": BUSINESS_ID,
  name: BRAND.name,
  legalName: BRAND.legalName,
  url: SITE_URL,
  logo: `${SITE_URL}/icon.svg`,
  image: `${SITE_URL}/opengraph-image`,
  telephone: BRAND.phoneE164,
  email: BRAND.email,
  description: `Furnished private and shared rooms in managed shared houses in Rock Hill, SC and Charlotte, NC. ${HOUSE.priceLine}. ${HOUSE.priceNote} Week to week or month to month.`,
  priceRange: `From $${HOUSE.fromMonthly}/mo`,
  currenciesAccepted: "USD",
  paymentAccepted: HOUSE.payMethods.join(", "),
  ...(HOURS ? { openingHours: HOURS.text, openingHoursSpecification: [HOURS.spec] } : {}),
  areaServed: CITIES,
  makesOffer: {
    "@type": "Offer",
    itemOffered: { "@type": "Service", name: "Furnished private and shared rooms", serviceType: "Furnished room rental" },
    priceSpecification: FROM_PRICE,
    areaServed: CITIES,
  },
  contactPoint: [
    {
      "@type": "ContactPoint",
      telephone: BRAND.phoneE164,
      email: BRAND.email,
      contactType: "customer service",
      areaServed: "US",
      availableLanguage: "English",
      ...(HOURS ? { hoursAvailable: HOURS.spec } : {}),
    },
  ],
};

/** Structured data for search engines: who we are and how to reach us. No street address (houses stay private). */
export const BUSINESS_JSON_LD = { "@context": "https://schema.org", ...BUSINESS_NODE };

/** The site and the business that publishes it. Rendered once for every page, from the root layout. */
export const SITE_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": WEBSITE_ID, url: SITE_URL, name: BRAND.name, inLanguage: "en-US", publisher: { "@id": BUSINESS_ID } },
    BUSINESS_NODE,
  ],
};

/** A site path as a full address. */
export const absoluteUrl = (path: string) => (/^https?:\/\//.test(path) ? path : `${SITE_URL}${path}`);

/** A breadcrumb trail, Home first. Pass every step including the page itself. */
export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: absoluteUrl(it.path) })),
  };
}

/** A page's questions and answers. The same questions and answers must be visible on the page. */
export function faqJsonLd(items: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

/** One search page's subject: the room rental, for one audience or one city, offered by the business. */
export function serviceJsonLd({
  name,
  description,
  path,
  audience,
  city,
}: {
  name: string;
  description: string;
  path: string;
  audience?: string;
  city?: "rock-hill" | "charlotte";
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name,
    description,
    url: absoluteUrl(path),
    serviceType: "Furnished room rental",
    provider: { "@id": BUSINESS_ID },
    areaServed: city === "rock-hill" ? ROCK_HILL : city === "charlotte" ? CHARLOTTE : CITIES,
    ...(audience ? { audience: { "@type": "Audience", audienceType: audience } } : {}),
    offers: { "@type": "Offer", priceSpecification: FROM_PRICE, url: absoluteUrl(path) },
  };
}

/** app/opengraph-image.tsx's address. The home page gets it on its own; other pages name it, since their own
 *  openGraph replaces the parent's. */
const IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: `${BRAND.name}: furnished rooms in ${BRAND.area}` };

export function pageMeta({ title, description, path }: { title?: string; description: string; path: string }): Metadata {
  const full = title ? `${title} · ${BRAND.name}` : `${BRAND.name} · Furnished rooms in ${BRAND.area}`;
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: BRAND.name,
      url: path,
      title: full,
      description,
      images: [IMAGE],
    },
    twitter: { card: "summary_large_image", title: full, description, images: [IMAGE] },
  };
}
