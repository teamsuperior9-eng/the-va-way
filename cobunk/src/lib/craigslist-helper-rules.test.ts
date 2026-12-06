// The CoBunk helper's Craigslist rules (extension/crules.js on top of extension/common.js, classic scripts that set
// globalThis.CoBunkCraigslistRules). The page shapes follow what Craigslist served on 2026-11-29: a Houston house for
// rent at www.craigslist.org/view/d/…, its .attrgroup ("3BR / 2Ba", "1811ft2", "house"), its reply panel (contact
// name, mailto and Gmail links), and the posting form at post.craigslist.org (?s=type → hcat → edit → … → preview).
import { beforeAll, describe, expect, it } from "vitest";
import { OUTSIDE_SCRIPT } from "./craigslist-helper";

type Listing = { postId?: string; url?: string; title?: string; address?: string; area?: string; city?: string; state?: string; zip?: string; rent?: number; beds?: number; baths?: number; sqft?: number; homeType?: string; who: string; whoWords?: string; poster?: string; photo?: string };
type Rules = {
  fillScript: (template: string, vars: Record<string, string | undefined>) => { text: string; missing: string[] };
  detectBlock: (text: string, title?: string) => string | null;
  isPrivate: (url: string) => boolean;
  isCraigslist: (url: string) => boolean;
  pageKind: (url: string) => string;
  postStep: (url: string, text?: string) => string;
  listingUrl: (href: string) => string | null;
  photoUrl: (raw: unknown) => string;
  whoListed: (contactName: string, body: string) => { who: string; words: string };
  parseListing: (snap: unknown) => Listing;
  courseMisses: (l: Listing, f?: unknown) => string[];
  ownerFirstName: (n?: string) => string;
  withMessage: (href: string, subject: string, body: string) => string | null;
  postFields: (job: unknown) => Record<string, string | boolean>;
  bathOption: (n: unknown) => string;
  mayPress: (step: string, label: string) => boolean;
  jobProblem: (job: unknown) => string | null;
  postStart: (site: string) => string;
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
  await import("../../extension/crules.js");
  R = (globalThis as unknown as { CoBunkCraigslistRules: Rules }).CoBunkCraigslistRules;
});

const LISTING = "https://www.craigslist.org/view/d/houston-3br-2ba-house-clear-lake/7891234567";
const OLD_LISTING = "https://houston.craigslist.org/hou/apa/d/houston-3br-2ba-house/7891234567.html";
const ld = JSON.stringify({ "@type": "House", numberOfBedrooms: 3, numberOfBathroomsTotal: 2, address: { "@type": "PostalAddress", streetAddress: "", addressLocality: "Houston", addressRegion: "TX", postalCode: "77062" } });
const snap = {
  url: `${LISTING}?lang=en&cc=us`, title: "$1,795 / 3br - 1811ft2 - 3BR 2BA house near Clear Lake (Clear Lake)", titleText: "3BR 2BA house near Clear Lake",
  area: "(Clear Lake)", price: "$1,795", attrs: ["3BR / 2Ba", "1811ft2", "available dec 15", "house", "w/d in unit", "attached garage"],
  body: "QR Code Link to This Post\n\nBeautiful 3 bedroom home at 1107 Peachford Ln, Houston 77062. I am the owner. No pets please.", contactName: "Dana",
  replyHref: "https://houston.craigslist.org/reply/hou/apa/7891234567", mapAddress: "", ldJson: [ld],
};

describe("what page this is", () => {
  it("knows a listing (both link shapes), a search, the posting form and the private pages", () => {
    expect(R.pageKind(LISTING)).toBe("listing");
    expect(R.pageKind(OLD_LISTING)).toBe("listing");
    expect(R.pageKind("https://houston.craigslist.org/search/apa?postal=77062")).toBe("search");
    expect(R.pageKind("https://post.craigslist.org/k/AbC123/xyz?s=edit")).toBe("post");
    expect(R.pageKind("https://accounts.craigslist.org/login")).toBe("other");
    expect(R.isPrivate("https://accounts.craigslist.org/login/home")).toBe(true);
    expect(R.isPrivate("https://houston.craigslist.org/login")).toBe(true);
    expect(R.isPrivate(LISTING)).toBe(false);
    expect(R.isCraigslist("https://evil.example/houston.craigslist.org")).toBe(false);
    expect(R.isCraigslist("http://houston.craigslist.org/")).toBe(false);
  });

  it("keeps a listing's own link, with no tracking bits", () => {
    expect(R.listingUrl(`${LISTING}?lang=en&cc=us`)).toBe(LISTING);
    expect(R.listingUrl("https://craigslist.org.example.com/view/d/x/7891234567")).toBeNull();
  });

  it("reads the posting step from the address, and the posted page from its words", () => {
    const at = (s: string) => `https://post.craigslist.org/k/AbC123/xyz?s=${s}`;
    expect(R.postStep(at("type"))).toBe("type");
    expect(R.postStep(at("hcat"))).toBe("category");
    expect(R.postStep(at("subarea"))).toBe("subarea");
    expect(R.postStep(at("edit"))).toBe("edit");
    expect(R.postStep(at("geoverify"))).toBe("map");
    expect(R.postStep(at("editimage"))).toBe("images");
    expect(R.postStep(at("preview"))).toBe("preview");
    expect(R.postStep(at("mailoop"))).toBe("email");
    expect(R.postStep(at("redirect"), "Thanks for posting! Your posting can be seen at https://houston.craigslist.org/…")).toBe("posted");
    expect(R.postStep(R.postStart("houston"))).toBe("start");
  });
});

describe("reading a Craigslist listing", () => {
  it("reads the rent, beds, baths, size, type, area and street address, and that the owner posted it", () => {
    const l = R.parseListing(snap);
    expect(l).toMatchObject({
      postId: "7891234567", url: LISTING, title: "3BR 2BA house near Clear Lake", address: "1107 Peachford Ln", area: "Clear Lake",
      city: "Houston", state: "TX", zip: "77062", rent: 1795, beds: 3, baths: 2, sqft: 1811, homeType: "House", who: "owner", poster: "Dana",
    });
    expect(R.courseMisses(l)).toEqual([]);
  });

  it("reads the listing's main photo, and only from Craigslist's photo host", () => {
    const pic = "https://images.craigslist.org/00a0a_kQx1_600x450.jpg";
    const withImage = (image: unknown) => [JSON.stringify({ ...JSON.parse(ld), image })];
    expect(R.parseListing({ ...snap, ldJson: withImage([pic, "https://images.craigslist.org/00b0b_x_600x450.jpg"]) }).photo).toBe(pic);
    expect(R.parseListing({ ...snap, ldJson: withImage(pic) }).photo).toBe(pic);
    expect(R.parseListing({ ...snap, ldJson: withImage({ url: pic }) }).photo).toBe(pic);
    expect(R.parseListing({ ...snap, ogImage: pic }).photo).toBe(pic);
    expect(R.parseListing({ ...snap, ldJson: withImage("http://images.craigslist.org/x.jpg"), ogImage: "https://evil.example/images.craigslist.org/x.jpg" }).photo).toBeUndefined();
    expect(R.parseListing(snap).photo).toBeUndefined();
    expect(R.photoUrl("https://images.craigslist.org.evil.example/x.jpg")).toBe("");
  });

  it("says a company posted it from the contact name or the post's words", () => {
    expect(R.whoListed("GMG Residential", "Nice home.").who).toBe("manager");
    expect(R.whoListed("Dana", "Apply online at https://gmg.appfolio.com").who).toBe("manager");
    expect(R.whoListed("", "Nice home.")).toEqual({ who: "unknown", words: "" });
    const l = R.parseListing({ ...snap, contactName: "GMG Residential", body: "Nice home." });
    expect(l.who).toBe("manager");
    expect(R.courseMisses(l)).toContain("Posted by a company or manager, not the owner");
  });

  it("flags what misses the book's search", () => {
    const l = R.parseListing({ ...snap, price: "$2,350", attrs: ["2BR / 1Ba", "900ft2", "apartment"] });
    expect(R.courseMisses(l)).toEqual(["Apartment, not a house", "2 bedrooms (under 3)", "900 sq ft (under 1,100)", "$2,350 rent (over $2,000)"]);
    const big = R.parseListing({ ...snap, price: "$1,800", attrs: ["5BR / 2Ba", "2000ft2", "house"] });
    expect(R.courseMisses(big, { exactBeds: true })).toEqual(["5 bedrooms (over 3)"]);
    expect(R.courseMisses(big)).toEqual([]);
  });

  it("uses a person's first name for Hi [Owner's Name], never a company's", () => {
    expect(R.ownerFirstName("dana smith")).toBe("Dana");
    expect(R.ownerFirstName("GMG Residential")).toBe("");
    expect(R.ownerFirstName("owner@example.com")).toBe("");
    expect(R.ownerFirstName(undefined)).toBe("");
  });
});

describe("the reply (Chapter 3.2)", () => {
  it("fills in Brandi's outreach script word for word, leaving what CoBunk doesn't know", () => {
    const r = R.fillScript(OUTSIDE_SCRIPT.body, { ownerName: "Dana", yourName: "Sam Lee", company: "Bright Homes", city: "Clear Lake", address: "1107 Peachford Ln" });
    expect(r.text.startsWith("Hi Dana,\nMy name is Sam Lee, and I’m reaching out because I’m looking for a well-kept home in Clear Lake for a unique housing program I run.")).toBe(true);
    expect(r.text).toContain("I came across your property at 1107 Peachford Ln and wanted to ask");
    expect(r.text).toContain("Best,\nSam Lee\n[Your Contact Info]");
    expect(r.text).toContain("[veterans, healthcare workers, or other groups your students serve]");
    expect(r.missing).toEqual(expect.arrayContaining(["[Your Contact Info]", "[veterans, healthcare workers, or other groups your students serve]"]));
    // Only the placeholders change.
    const back = OUTSIDE_SCRIPT.body.replace("[Owner’s Name]", "Dana").replace("[Your Name]", "Sam Lee").replace("[City/Neighborhood]", "Clear Lake").replace("[address or neighborhood]", "1107 Peachford Ln").replace("[Your Full Name]", "Sam Lee");
    expect(r.text).toBe(back);
  });

  it("puts the message into Craigslist's mailto and webmail links, keeping its listing link", () => {
    const mail = R.withMessage(`mailto:abc123@hous.craigslist.org?subject=3BR%202BA%20house&body=${encodeURIComponent(LISTING)}`, "Quick question about your rental property", "Hi Dana,");
    expect(mail).toBe(`mailto:abc123@hous.craigslist.org?subject=Quick%20question%20about%20your%20rental%20property&body=${encodeURIComponent(`Hi Dana,\n\n${LISTING}`)}`);
    const g = new URL(R.withMessage(`https://mail.google.com/mail/?view=cm&fs=1&to=abc123@hous.craigslist.org&su=3BR&body=${encodeURIComponent(LISTING)}`, "Quick question", "Hi Dana,")!);
    expect(g.searchParams.get("su")).toBe("Quick question");
    expect(g.searchParams.get("body")).toBe(`Hi Dana,\n\n${LISTING}`);
    expect(g.searchParams.get("to")).toBe("abc123@hous.craigslist.org");
    expect(R.withMessage("https://evil.example/compose?body=x", "s", "b")).toBeNull();
    expect(R.withMessage("mailto:not an address", "s", "b")).toBeNull();
    expect(R.withMessage("javascript:alert(1)", "s", "b")).toBeNull();
  });
});

describe("posting a room (Chapter 5.5)", () => {
  const job = { id: "cj-abc123", kind: "cl-post", site: "houston", title: "Private room in a shared home near Clear Lake", text: "A clean, furnished room.", price: 750, area: "Peachford Ln, Houston", zip: "77062", bedrooms: 3, bathrooms: 2, images: [] };

  it("fills the rooms & shares form from the real room, with Craigslist's own option values, and no contact details", () => {
    expect(R.postFields(job)).toEqual({
      PostingTitle: job.title, PostingBody: job.text, geographic_area: "Peachford Ln, Houston", postal: "77062", price: "750",
      rent_period: "3", private_room: "1", housing_type: "6", bedrooms: "3", bathrooms: "5", is_furnished: false,
    });
    expect(R.postFields({ ...job, title: "x".repeat(90) }).PostingTitle).toHaveLength(70);
    expect(R.bathOption(1)).toBe("3");
    expect(R.bathOption(1.5)).toBe("4");
    expect(R.bathOption(12)).toBe("19");
    expect(R.bathOption(0)).toBe("");
  });

  it("presses only the pickers' continue, never the form's continue, publish or send", () => {
    expect(R.mayPress("type", "continue")).toBe(true);
    expect(R.mayPress("category", "continue")).toBe(true);
    for (const [step, label] of [["edit", "continue"], ["map", "continue"], ["images", "done with images"], ["preview", "publish"], ["email", "send"], ["type", "publish"]]) {
      expect(R.mayPress(step, label)).toBe(false);
    }
  });

  it("checks every job before anything opens", () => {
    expect(R.jobProblem(job)).toBeNull();
    expect(R.jobProblem({ id: "cj-abc123", kind: "cl-open", url: LISTING })).toBeNull();
    expect(R.jobProblem({ id: "cj-abc123", kind: "cl-open", url: "https://accounts.craigslist.org/login" })).toMatch(/not a Craigslist/);
    expect(R.jobProblem({ id: "cj-abc123", kind: "cl-open", url: "https://example.com/" })).toMatch(/not a Craigslist/);
    expect(R.jobProblem({ ...job, site: "" })).toMatch(/Craigslist site/);
    expect(R.jobProblem({ ...job, site: "evil.com/x" })).toMatch(/Craigslist site/);
    expect(R.jobProblem({ ...job, title: "x".repeat(71) })).toMatch(/1 to 70/);
    expect(R.jobProblem({ ...job, price: 0 })).toMatch(/rent/);
    expect(R.jobProblem({ ...job, images: [{ name: "a.svg", type: "image/svg+xml", base64: "" }] })).toMatch(/Photos/);
    expect(R.jobProblem({ ...job, kind: "cl-publish" })).toBe("Unknown job");
    expect(R.postStart("houston")).toBe("https://post.craigslist.org/c/houston?lang=en");
  });
});

describe("staying safe", () => {
  it("stops on Craigslist's block, flag and verification pages", () => {
    expect(R.detectBlock("This IP has been automatically blocked. If you have questions, please email…")).toMatch(/blocked/i);
    expect(R.detectBlock("Your posting has been flagged for removal.")).toBeTruthy();
    expect(R.detectBlock("Please verify your phone number to continue posting.")).toBeTruthy();
    expect(R.detectBlock("", "are you a human?")).toBeTruthy();
    expect(R.detectBlock("3BR 2BA house near Clear Lake. I am the owner.")).toBeNull();
  });

  it("keeps a slow pace, a daily cap for each kind, and stays stopped until Resume", () => {
    const t = new Date("2026-11-29T15:00:00Z").getTime();
    const p1 = R.paceAfter(undefined, t, "message");
    expect(R.paceProblem(p1, t + 10_000, "message")).toMatch(/Wait 35 more seconds/);
    expect(R.paceProblem(p1, t + R.CAPS.message.gapMs, "message")).toBeNull();
    const posted = R.paceAfter(undefined, t, "post");
    expect(R.paceProblem(posted, t + 60_000, "post")).toMatch(/Wait 29 more minutes/);
    let full: unknown = undefined;
    for (let i = 0; i < 3; i++) full = R.paceAfter(full, t + i, "post");
    expect(R.paceProblem(full, t + 3 * 60 * 60_000, "post")).toMatch(/3 on Craigslist today/);
    expect(R.leftToday(full, t, "post")).toBe(0);
    expect(R.leftToday(full, t + 24 * 60 * 60_000, "post")).toBe(3);
    expect(R.paceProblem({ halted: "Craigslist showed a check page" }, t, "save")).toMatch(/Stopped: Craigslist showed a check page/);
  });
});
