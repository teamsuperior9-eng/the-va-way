// The CoBunk helper's Zillow rules (extension/zrules.js, a classic script that sets globalThis.CoBunkZillowRules).
// The page data below follows the shape Zillow served on 2026-11-29 (a Houston rentals search: __NEXT_DATA__ with
// searchPageState.cat1.searchResults.listResults, and result cards article[data-testid="property-card"]).
import { beforeAll, describe, expect, it } from "vitest";
import { BOOK_SCRIPTS } from "./book-scripts-data";

type Listing = { zpid?: string; url?: string; address?: string; city?: string; state?: string; zip?: string; rent?: number; beds?: number; baths?: number; sqft?: number; homeType?: string; forRent?: boolean; building?: boolean; who: string; whoWords?: string; listedByName?: string; photo?: string; yearBuilt?: number };
type Rules = {
  detectBlock: (text: string, title?: string) => string | null;
  isCaptchaPage: (url: string, hasBox?: boolean) => boolean;
  isHumanCheck: (detail: string) => boolean;
  HUMAN_NOTE: string;
  isPrivatePath: (url: string) => boolean;
  pageKind: (url: string) => string;
  listingUrl: (href: string) => string | null;
  photoUrl: (raw: unknown) => string;
  whoListed: (text: string) => { who: string; words: string; name?: string };
  parseListing: (snap: unknown) => Listing | null;
  parseSearch: (snap: unknown) => Listing[];
  courseMisses: (l: Listing, f?: unknown) => string[];
  fillScript: (template: string, vars: Record<string, string | undefined>) => { text: string; missing: string[] };
  isSafeOpener: (b: { label: string; type?: string; inFormWithMessage?: boolean; href?: string }) => boolean;
  isSendLabel: (label: string) => boolean;
  contactField: (label: string) => string | null;
  isSentConfirmation: (text: string) => boolean;
  jobProblem: (job: unknown) => string | null;
  paceProblem: (pace: unknown, now: number, kind: string) => string | null;
  paceAfter: (pace: unknown, now: number, kind: string, n?: number) => Record<string, { day: string; count: number; lastAt: number }> & { halted?: string };
  leftToday: (pace: unknown, now: number, kind: string) => number;
  CAPS: Record<string, { gapMs: number; day: number }>;
};
let R: Rules;

beforeAll(async () => {
  // @ts-expect-error a plain script with no types
  await import("../../extension/common.js");
  // @ts-expect-error a plain script with no types
  await import("../../extension/zrules.js");
  R = (globalThis as unknown as { CoBunkZillowRules: Rules }).CoBunkZillowRules;
});

const HOME = "https://www.zillow.com/homedetails/1234-Birch-Ln-Houston-TX-77008/27846512_zpid/";
const property = {
  zpid: 27846512, hdpUrl: "/homedetails/1234-Birch-Ln-Houston-TX-77008/27846512_zpid/",
  address: { streetAddress: "1234 Birch Ln", city: "Houston", state: "TX", zipcode: "77008" },
  price: 1850, bedrooms: 3, bathrooms: 2, livingArea: 1420, homeType: "SINGLE_FAMILY", homeStatus: "FOR_RENT",
  attributionInfo: { agentName: null, brokerName: null },
};
// Zillow keeps the home's data as a JSON string inside its page data (gdpClientCache).
const homeNext = JSON.stringify({ props: { pageProps: { componentProps: { gdpClientCache: JSON.stringify({ 'ForRentDoubleScrollFullRenderQuery{"zpid":27846512}': { property } }) } } } });
const homeText = "1234 Birch Ln, Houston, TX 77008\n$1,850/mo\n3 beds 2 baths 1,420 sqft\nHouse for rent\nWhat's special\n…\nListed by property owner\nRequest a tour\nAsk a question";

const searchNext = JSON.stringify({ props: { pageProps: { searchPageState: { cat1: { searchResults: { listResults: [
  { zpid: "29.757347--95.40812", detailUrl: "/apartments/houston-tx/alta-river-oaks/CkBJLY/", statusType: "FOR_RENT", address: "3636 W Dallas St, Houston, TX", addressStreet: "3636 W  Dallas St # 336", addressCity: "Houston", addressState: "TX", addressZipcode: "77019", units: [{ price: "$1,933+", beds: "1" }], buildingName: "Alta River Oaks", isBuilding: true },
  { zpid: "463222879", detailUrl: "https://www.zillow.com/apartments/houston-tx/fairmont-museum-district/5XhsFv/", statusType: "FOR_RENT", price: "$1,689+/mo", unformattedPrice: 1689, address: "Fairmont Museum District, 4310 Dunlavy St #89b2f30cb, Houston, TX 77006", addressStreet: "4310 Dunlavy St #89b2f30cb", addressCity: "Houston", addressState: "TX", addressZipcode: "77006", beds: 1, baths: 1, area: 609, hdpData: { homeInfo: { zpid: 463222879, price: 1689, bathrooms: 1, bedrooms: 1, livingArea: 609, homeType: "APARTMENT", homeStatus: "FOR_RENT" } } },
  { zpid: "27846512", detailUrl: "https://www.zillow.com/homedetails/1234-Birch-Ln-Houston-TX-77008/27846512_zpid/", statusType: "FOR_RENT", price: "$1,850/mo", unformattedPrice: 1850, addressStreet: "1234 Birch Ln", addressCity: "Houston", addressState: "TX", addressZipcode: "77008", beds: 3, baths: 2, area: 1420, hdpData: { homeInfo: { zpid: 27846512, homeType: "SINGLE_FAMILY", homeStatus: "FOR_RENT" } } },
] } } } } } });

describe("stopping on any Zillow check", () => {
  it("sees Zillow's Press & Hold page and other limits", () => {
    // Word for word what Zillow showed on 2026-11-29 (HTTP 403, title "Access to this page has been denied").
    const captcha = "Press & Hold to confirm you are\na human (and not a bot).\nReference ID 84c01b51-ec01-11f1-a8f5-d672fb45c8f8";
    expect(R.detectBlock(captcha, "Access to this page has been denied")).toMatch(/press & hold/i);
    expect(R.detectBlock("", "Access to this page has been denied")).toMatch(/denied/);
    expect(R.detectBlock("You've reached your daily message limit")).toBeTruthy();
    expect(R.detectBlock("Too many requests. Try again later")).toBeTruthy();
    expect(R.detectBlock(homeText, "1234 Birch Ln, Houston, TX 77008 | Zillow")).toBeNull();
    expect(R.isCaptchaPage("https://www.zillow.com/captchaPerimeterX/?url=x")).toBe(true);
    expect(R.isCaptchaPage(HOME, true)).toBe(true);
    expect(R.isCaptchaPage(HOME, false)).toBe(false);
  });

  it("stays out of messages, account and sign-in pages", () => {
    expect(R.isPrivatePath("https://www.zillow.com/inbox/")).toBe(true);
    expect(R.isPrivatePath("https://www.zillow.com/rental-manager/inbox/123")).toBe(true);
    expect(R.isPrivatePath("https://www.zillow.com/myzillow/account")).toBe(true);
    expect(R.isPrivatePath("https://www.zillow.com/user/acct/login")).toBe(true);
    expect(R.isPrivatePath(HOME)).toBe(false);
    expect(R.pageKind("https://www.zillow.com/inbox/")).toBe("other");
  });
});

describe("reading Zillow pages", () => {
  it("knows a listing, an apartment community and a search", () => {
    expect(R.pageKind(HOME)).toBe("listing");
    expect(R.pageKind("https://www.zillow.com/apartments/houston-tx/alta-river-oaks/CkBJLY/")).toBe("building");
    expect(R.pageKind("https://www.zillow.com/houston-tx/rentals/")).toBe("search");
    expect(R.pageKind("https://www.zillow.com/houston-tx/rentals/?searchQueryState=%7B%7D")).toBe("search");
    expect(R.pageKind("https://www.facebook.com/marketplace/")).toBe("other");
    expect(R.listingUrl("/homedetails/1234-Birch-Ln-Houston-TX-77008/27846512_zpid/?utm=x#photos")).toBe(HOME);
    expect(R.listingUrl("https://evil.example/homedetails/x/1_zpid/")).toBeNull();
  });

  it("parses a home's page: address, rent, beds, baths, size, link and who listed it", () => {
    const l = R.parseListing({ url: `${HOME}?rtoken=abc`, title: "1234 Birch Ln, Houston, TX 77008 | Zillow", nextData: homeNext, ldJson: [], text: homeText })!;
    expect(l).toMatchObject({ zpid: "27846512", url: HOME, address: "1234 Birch Ln", city: "Houston", state: "TX", zip: "77008", rent: 1850, beds: 3, baths: 2, sqft: 1420, homeType: "House", forRent: true, building: false, who: "owner", whoWords: "Listed by property owner" });
    expect(R.courseMisses(l)).toEqual([]);
  });

  it("reads the page text when Zillow's data is missing", () => {
    const l = R.parseListing({ url: HOME, title: "1234 Birch Ln, Houston, TX 77008 | Zillow", nextData: "", ldJson: [JSON.stringify({ "@type": "SingleFamilyResidence", address: { streetAddress: "1234 Birch Ln", addressLocality: "Houston", addressRegion: "TX", postalCode: "77008" }, floorSize: { value: "1,420" } })], text: "$1,850/mo\n3 bds | 2 ba | 1,420 sqft\nListed by management company\nAsk a question" })!;
    expect(l).toMatchObject({ address: "1234 Birch Ln", city: "Houston", rent: 1850, beds: 3, baths: 2, sqft: 1420, who: "manager" });
    expect(R.courseMisses(l)).toEqual(["Listed by a property manager, not the owner"]);
  });

  it("reads the listing's main photo, and only from Zillow's photo host", () => {
    const pic = "https://photos.zillowstatic.com/fp/8a1b2c3d-cc_ft_1536.jpg";
    const withPhotos = (extra: object) => JSON.stringify({ props: { pageProps: { componentProps: { gdpClientCache: JSON.stringify({ q: { property: { ...property, ...extra } } }) } } } });
    const read = (nextData: string, more: object = {}) => R.parseListing({ url: HOME, title: "", nextData, ldJson: [], text: homeText, ...more })!.photo;
    expect(read(withPhotos({ hiResImageLink: pic }))).toBe(pic);
    expect(read(withPhotos({ responsivePhotos: [{ mixedSources: { jpeg: [{ url: "https://photos.zillowstatic.com/fp/a-cc_ft_384.jpg", width: 384 }, { url: pic, width: 1536 }] } }] }))).toBe(pic);
    expect(read(withPhotos({ carouselPhotos: [{ url: pic }] }))).toBe(pic);
    expect(read(homeNext, { ogImage: pic })).toBe(pic);
    expect(read(withPhotos({ hiResImageLink: "http://photos.zillowstatic.com/fp/x.jpg", imgSrc: "https://evil.example/zillowstatic.com/x.jpg" }), { ogImage: "https://zillowstatic.com.evil.example/x.jpg" })).toBeUndefined();
    const search = JSON.stringify({ props: { pageProps: { searchPageState: { cat1: { searchResults: { listResults: [{ zpid: "27846512", detailUrl: HOME, statusType: "FOR_RENT", unformattedPrice: 1850, addressStreet: "1234 Birch Ln", beds: 3, imgSrc: pic }] } } } } } });
    expect(R.parseSearch({ url: "https://www.zillow.com/houston-tx/rentals/", nextData: search, cards: [] })[0].photo).toBe(pic);
    expect(R.photoUrl(pic)).toBe(pic);
    expect(R.photoUrl("javascript:alert(1)")).toBe("");
  });

  it("reads the year the house was built", () => {
    const withYear = JSON.stringify({ props: { pageProps: { componentProps: { gdpClientCache: JSON.stringify({ q: { property: { ...property, yearBuilt: 2018 } } }) } } } });
    expect(R.parseListing({ url: HOME, title: "", nextData: withYear, ldJson: [], text: homeText })!.yearBuilt).toBe(2018);
    expect(R.parseListing({ url: HOME, title: "", nextData: homeNext, ldJson: [], text: `${homeText}
Facts & features
Built in 2016` })!.yearBuilt).toBe(2016);
    expect(R.parseListing({ url: HOME, title: "", nextData: homeNext, ldJson: [], text: `${homeText}
Built in 0` })!.yearBuilt).toBeUndefined();
  });

  it("tells Zillow's Press & Hold from a hard block", () => {
    expect(R.isHumanCheck('Zillow showed "Press & Hold to confirm you are a human"')).toBe(true);
    expect(R.isHumanCheck("Please verify you're a human")).toBe(true);
    expect(R.isHumanCheck('Zillow showed "Access to this page has been denied"')).toBe(false);
    expect(R.isHumanCheck("too many requests")).toBe(false);
    expect(R.HUMAN_NOTE).toBe("Zillow wants you to press & hold. Do it, then carry on.");
  });

  it("tells a property owner from a property manager", () => {
    expect(R.whoListed("Listed by property owner")).toMatchObject({ who: "owner" });
    expect(R.whoListed("For Rent by Owner")).toMatchObject({ who: "owner" });
    expect(R.whoListed("Listed by property manager")).toMatchObject({ who: "manager" });
    expect(R.whoListed("Listed by management company")).toMatchObject({ who: "manager" });
    expect(R.whoListed("Listed by:\nBayou City Leasing LLC")).toMatchObject({ who: "manager", name: "Bayou City Leasing LLC" });
    expect(R.whoListed("3 beds 2 baths")).toMatchObject({ who: "unknown" });
  });

  it("parses a search page and keeps only what makes the cut", () => {
    const cards = [
      { id: "zpid_27846512", href: HOME, label: "1234 Birch Ln, Houston, TX 77008", text: "$1,850/mo\n3 bds 2 ba 1,420 sqft - House for rent" },
      { id: "zpid_27990011", href: "https://www.zillow.com/homedetails/88-Oak-St-Houston-TX-77009/27990011_zpid/", label: "88 Oak St, Houston, TX 77009", text: "$1,650/mo\n3 bds 1 ba 1,180 sqft - House for rent" },
    ];
    const all = R.parseSearch({ url: "https://www.zillow.com/houston-tx/rentals/", nextData: searchNext, cards });
    expect(all.map((l) => l.zpid)).toEqual(["29.757347--95.40812", "463222879", "27846512", "27990011"]);
    const card = all.find((l) => l.zpid === "27990011")!;
    expect(card).toMatchObject({ address: "88 Oak St", city: "Houston", state: "TX", zip: "77009", rent: 1650, beds: 3, baths: 1, sqft: 1180, homeType: "House", who: "unknown" });
    const fits = all.filter((l) => R.courseMisses(l).length === 0).map((l) => l.address);
    expect(fits).toEqual(["1234 Birch Ln", "88 Oak St"]);
    expect(R.courseMisses(all[0])).toContain("An apartment community, not a house");
    expect(R.courseMisses(all[1])).toEqual(expect.arrayContaining(["Apartment, not a house", "1 bedrooms (under 3)"]));
    expect(R.courseMisses({ ...card, rent: 2300 }, { maxRent: 2000 })).toEqual(["$2,300 rent (over $2,000)"]);
    // "Any home" and "Anyone" in CoBunk's search turn those checks off.
    expect(R.courseMisses(all[1], { minBeds: 1, minSqft: 500, housesOnly: false })).toEqual([]);
    expect(R.courseMisses({ ...card, who: "manager" }, { ownersOnly: false })).toEqual([]);
    expect(R.courseMisses({ ...card, who: "manager" })).toEqual(["Listed by a property manager, not the owner"]);
    // "Exactly 3" turns bigger homes away too.
    expect(R.courseMisses({ ...card, beds: 4 }, { exactBeds: true })).toEqual(["4 bedrooms (over 3)"]);
    expect(R.courseMisses({ ...card, beds: 4 })).toEqual([]);
    expect(R.courseMisses(card, { exactBeds: true })).toEqual([]);
  });
});

describe("the landlord script", () => {
  const book = BOOK_SCRIPTS.find((b) => b.id === "bk-3-02-1")!.body;

  it("keeps Brandi's Zillow script word for word", () => {
    const r = R.fillScript(book, { company: "Riverside Homes", yourName: "Dana", address: "1234 Birch Ln", city: "Houston" });
    expect(r.text).toBe("Hi, I run an organization that houses veterans. This property looks perfect for our needs. Are you open to an organization being the leaseholder?");
    expect(r.missing).toEqual([]);
  });

  it("fills her placeholders from the listing and the company, and leaves an unknown one showing", () => {
    const tpl = "Hi [Owner’s Name],\nMy name is [Your Name], and I’m reaching out because I’m looking for a well-kept home in [City/Neighborhood].\nI came across your property at [address or neighborhood].\nBest,\n[Your Full Name]\n[Your Contact Info]";
    const r = R.fillScript(tpl, { yourName: "Dana Reyes", city: "Houston", address: "1234 Birch Ln", contact: "" });
    expect(r.text).toBe("Hi [Owner’s Name],\nMy name is Dana Reyes, and I’m reaching out because I’m looking for a well-kept home in Houston.\nI came across your property at 1234 Birch Ln.\nBest,\nDana Reyes\n[Your Contact Info]");
    expect(r.missing).toEqual(["[Owner’s Name]", "[Your Contact Info]"]);
  });
});

describe("Zillow's message form", () => {
  it("presses only a button that opens the form, never one that sends", () => {
    expect(R.isSafeOpener({ label: "Ask a question" })).toBe(true);
    expect(R.isSafeOpener({ label: "Contact" })).toBe(true);
    expect(R.isSafeOpener({ label: "Send" })).toBe(false);
    expect(R.isSafeOpener({ label: "Contact", type: "submit" })).toBe(false);
    expect(R.isSafeOpener({ label: "Ask a question", inFormWithMessage: true })).toBe(false);
    expect(R.isSafeOpener({ label: "Request a tour" })).toBe(false);
    expect(R.isSafeOpener({ label: "Contact", href: "https://evil.example/" })).toBe(false);
    expect(R.isSendLabel("Send message")).toBe(true);
  });

  it("knows the message box, and never a password box", () => {
    expect(R.contactField("Message")).toBe("message");
    expect(R.contactField("What would you like to know?")).toBe("message");
    expect(R.contactField("Email")).toBe("email");
    expect(R.contactField("Password")).toBeNull();
    expect(R.isSentConfirmation("Your message was sent! The owner will get back to you.")).toBe(true);
    expect(R.isSentConfirmation("Ask a question\nSend")).toBe(false);
  });
});

describe("the jobs it takes", () => {
  it("opens Zillow pages and fills in only on a single home", () => {
    const job = { id: "zj-abc123", kind: "zillow-message", url: HOME, text: "Hi" };
    expect(R.jobProblem(job)).toBeNull();
    expect(R.jobProblem({ id: "zj-abc123", kind: "zillow-open", url: "https://www.zillow.com/houston-tx/rentals/" })).toBeNull();
    expect(R.jobProblem({ ...job, kind: "zillow-send" })).toBe("Unknown job");
    expect(R.jobProblem({ ...job, url: "https://www.zillow.com/inbox/" })).toMatch(/not a Zillow/);
    expect(R.jobProblem({ ...job, url: "https://evil.example/homedetails/x/1_zpid/" })).toMatch(/not a Zillow/);
    expect(R.jobProblem({ ...job, url: "https://www.zillow.com/houston-tx/rentals/" })).toMatch(/single Zillow home/);
    expect(R.jobProblem({ ...job, text: "" })).toMatch(/1 to 1500/);
    expect(R.jobProblem({ ...job, id: "../x" })).toMatch(/id/);
  });

  it("keeps a slow pace, a daily cap for each kind, and stays stopped until Resume", () => {
    const t = Date.UTC(2026, 10, 29, 17);
    expect(R.paceProblem(undefined, t, "message")).toBeNull();
    const p1 = R.paceAfter(undefined, t, "message");
    expect(p1.message).toMatchObject({ day: "2026-11-29", count: 1, lastAt: t });
    expect(R.paceProblem(p1, t + 10_000, "message")).toMatch(/Wait 35 more seconds/);
    expect(R.paceProblem(p1, t + R.CAPS.message.gapMs, "message")).toBeNull();
    // Each kind has its own count: a message doesn't slow down a save.
    expect(R.paceProblem(p1, t + 1000, "save")).toBeNull();
    const full = { message: { day: "2026-11-29", count: R.CAPS.message.day, lastAt: t - 3_600_000 } };
    expect(R.paceProblem(full, t, "message")).toMatch(/25 on Zillow today/);
    expect(R.paceProblem(full, t + 86_400_000, "message")).toBeNull();
    expect(R.paceAfter(full, t + 86_400_000, "message").message.count).toBe(1);
    // A search page saves many at once, up to what's left today.
    const saves = R.paceAfter(undefined, t, "save", 140);
    expect(R.leftToday(saves, t, "save")).toBe(10);
    expect(R.leftToday(saves, t + 86_400_000, "save")).toBe(150);
    expect(R.paceProblem({ halted: 'Zillow showed "Press & Hold"' }, t, "save")).toMatch(/^Stopped.*Resume/);
  });
});
