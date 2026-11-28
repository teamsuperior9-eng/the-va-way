// Zillow saved-search alerts ("new listings") forwarded to the company's CoBunk address. They're
// not an owner's reply: each listing in one is filed as a New find (src/lib/inbound-email.ts), the
// same way a pasted listing is. Nothing here fetches zillow.com; everything comes from the email.
//
// The real alert format hasn't been checked against a live Zillow email. So an email counts as an
// alert only on its structure: from a Zillow address, two or more distinct zillow.com/homedetails/
// links (or one, with alert wording), and nothing that looks like a conversation. When in doubt it
// stays a reply. Details come from the link's own address (the slug) and from the text next to the
// link, and only when exactly one value is there; anything unclear is left blank.

import { decodeEntities, htmlToText, type InboundEmailDoc, type ReceivedEmail } from "./inbound";

export type AlertListing = {
  /** https://www.zillow.com/homedetails/{slug}/{zpid}_zpid/, with no tracking. */
  url: string;
  zpid: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  rent?: number;
  bedrooms?: number;
  bathrooms?: number;
  sqft?: number;
  /** The words next to the link, for the find's text. */
  snippet: string;
};

export const ALERT_MAX_LISTINGS = 25;

const STATES = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "));
const SUFFIX = new Set("st street ave avenue rd road dr drive ln lane ct court way blvd boulevard pl place cir circle ter terrace pkwy parkway hwy highway trl trail loop sq square row run pass path pike xing crossing walk aly alley cv cove pt point holw hollow bnd bend crk creek grv grove hts heights rdg ridge vw view".split(" "));
/** Street words that are also often part of a name or a city ("Quail Run", "Point Loma"). */
const NAMEY = new Set("run pass path pike walk row loop square point view crossing xing hollow holw bend creek crk grove grv heights hts ridge rdg cove cv trail trl park".split(" "));
const DIRS = new Set("n s e w ne nw se sw".split(" "));
const UNIT = new Set("apt unit ste suite lot spc".split(" "));

const HOMEDETAILS = /https?:\/\/(?:www\.)?zillow\.com\/homedetails\/([A-Za-z0-9-]{3,200})\/(\d{3,15})_zpid/gi;

function tryDecode(s: string): string {
  let out = s;
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(out);
      if (next === out) break;
      out = next;
    } catch {
      break;
    }
  }
  return out;
}

const cap = (w: string) => (w.length <= 2 && /^[a-z]+$/i.test(w) && DIRS.has(w.toLowerCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

/**
 * The address in a homedetails slug, "1450-W-Elm-St-Riverside-CA-92501". The street ends at its
 * suffix (St, Ave…), plus a direction or a unit; the rest before the state is the city. With no
 * suffix, where the street ends isn't clear, so only the state and ZIP are kept.
 */
export function slugAddress(slug: string): Pick<AlertListing, "address" | "city" | "state" | "zip"> {
  const t = slug.split("-").filter(Boolean);
  if (t.length < 3) return {};
  let end = t.length;
  let zip: string | undefined;
  if (/^\d{5}$/.test(t[end - 1])) zip = t[--end];
  const st = t[end - 1]?.toUpperCase();
  if (!st || !STATES.has(st)) return zip ? { zip } : {};
  end -= 1;
  const out: Pick<AlertListing, "address" | "city" | "state" | "zip"> = { state: st, ...(zip ? { zip } : {}) };
  if (!/^\d+[a-z]?$/i.test(t[0])) return out;
  const hits: number[] = [];
  for (let i = 2; i < end - 1; i++) if (SUFFIX.has(t[i].toLowerCase())) hits.push(i);
  // "Quail-Run-Dr" is one street (Run can be part of a name, Dr can't); "Main-St-Point-Loma"
  // could end at St or at Point: not clear, so no street or city.
  if (!hits.length) return out;
  if (hits.length > 1 && (hits.some((h, k) => k > 0 && h !== hits[k - 1] + 1) || NAMEY.has(t[hits[hits.length - 1]].toLowerCase()))) return out;
  const s = hits[hits.length - 1];
  let stop = s + 1;
  if (stop < end - 1 && DIRS.has(t[stop].toLowerCase())) stop++;
  if (stop < end - 2 && (UNIT.has(t[stop].toLowerCase()) || t[stop] === "#")) stop += 2;
  if (stop >= end) return out;
  const street = t.slice(0, stop).map((w) => (/^\d/.test(w) ? w.toUpperCase() : cap(w))).join(" ");
  const city = t.slice(stop, end).map(cap).join(" ");
  return { ...out, address: street, city };
}

/** One value, if exactly one is there; otherwise none. */
function only(text: string, re: RegExp, read: (m: RegExpExecArray) => number | undefined): number | undefined {
  const seen = new Set<number>();
  re.lastIndex = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const v = read(m);
    if (v !== undefined) seen.add(v);
  }
  return seen.size === 1 ? [...seen][0] : undefined;
}

export function detailsNear(text: string): Pick<AlertListing, "rent" | "bedrooms" | "bathrooms" | "sqft"> {
  const num = (s: string) => Number(s.replace(/,/g, ""));
  const rent = only(text, /\$\s?(\d{1,2},\d{3}|\d{3,5})(?:\.\d{2})?\+?(?:\s*\/\s*mo(?:nth)?\b)?/gi, (m) => { const v = num(m[1]); return v >= 300 && v <= 20000 ? v : undefined; });
  // "3-4 bds" or "3 or 4 beds" is a range: not one value.
  const bedrooms = /\d\s*(?:-|–|or|to)\s*\d{1,2}\s*(?:bds?|beds?|bedrooms?|br)\b/i.test(text) ? undefined : only(text, /\b(\d{1,2})\s*(?:bds?|beds?|bedrooms?|br)\b/gi, (m) => { const v = num(m[1]); return v > 0 && v < 20 ? v : undefined; });
  const bathrooms = only(text, /\b(\d{1,2}(?:\.5)?)\s*(?:ba|baths?|bathrooms?)\b/gi, (m) => { const v = Number(m[1]); return v > 0 && v < 20 ? v : undefined; });
  const sqft = only(text, /\b(\d{1,2},\d{3}|\d{3,5})\s*(?:sq\.?\s*ft\.?|sqft|square feet)/gi, (m) => { const v = num(m[1]); return v >= 200 && v < 30000 ? v : undefined; });
  return { ...(rent ? { rent } : {}), ...(bedrooms ? { bedrooms } : {}), ...(bathrooms ? { bathrooms } : {}), ...(sqft ? { sqft } : {}) };
}

/** Signs a person wrote it: a quoted reply, "sent you a message", "Re:" and the like. */
const CONVERSATION = /\bwrote:|\bsent you a (?:new )?message\b|\breplied to\b|\bnew message from\b|(?<!(?:not|n't|never) )\breply to this (?:email|message)\b|\byour inquiry\b|^>|\bhas responded\b/im;
const ALERT_WORDS = /\bnew listings?\b|\bsaved search\b|\bmatch(?:es|ing)? your search\b|\bnew homes? for rent\b|\bprice (?:cut|drop)\b|\bjust listed\b/i;

/**
 * The listings in a Zillow alert, or null when it isn't clearly one. `html` and `text` are the
 * email's own parts; links are read from the HTML's hrefs (Zillow's tracking links are decoded,
 * never followed) and from the text.
 */
export function readZillowAlert(e: { from: string; subject: string; html?: string; text?: string }): AlertListing[] | null {
  const domain = e.from.slice(e.from.lastIndexOf("@") + 1);
  if (!(domain === "zillow.com" || domain.endsWith(".zillow.com"))) return null;
  if (/^\s*re\s*:/i.test(e.subject)) return null;

  // Each link becomes a marker in the text, so the words around it can be read.
  const urls: { url: string; zpid: string; slug: string }[] = [];
  const mark = (raw: string) => {
    HOMEDETAILS.lastIndex = 0;
    const m = HOMEDETAILS.exec(tryDecode(decodeEntities(raw)));
    if (!m) return " ";
    let i = urls.findIndex((u) => u.zpid === m[2]);
    if (i < 0) { urls.push({ url: `https://www.zillow.com/homedetails/${m[1]}/${m[2]}_zpid/`, zpid: m[2], slug: m[1] }); i = urls.length - 1; }
    return ` [[zl${i}]] `;
  };
  let body: string;
  if (e.html && e.html.trim()) {
    const linked = e.html.slice(0, 300_000).replace(/<a\b[^>]*?\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi, (all, _q, a, b, c) => `${all}${mark(a ?? b ?? c ?? "")}`);
    body = htmlToText(linked);
  } else body = e.text ?? "";
  body = body.replace(/(?:https?:\/\/|<https?:\/\/)[^\s<>"']+/gi, (u) => mark(u.replace(/^</, "")));
  if (!urls.length) return null;
  const plain = body.replace(/\[\[zl\d+\]\]/g, " ");
  if (CONVERSATION.test(plain)) return null;
  if (urls.length < 2 && !ALERT_WORDS.test(`${e.subject}\n${plain}`)) return null;

  return urls.slice(0, ALERT_MAX_LISTINGS).map((u, i) => {
    // The text from this listing's first link to the next listing's first link.
    const start = body.indexOf(`[[zl${i}]]`);
    const nexts = urls.map((_, j) => (j === i ? -1 : body.indexOf(`[[zl${j}]]`, start + 1))).filter((x) => x > start);
    const near = body.slice(start, nexts.length ? Math.min(...nexts) : start + 600).replace(/\[\[zl\d+\]\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 600);
    return { url: u.url, zpid: u.zpid, ...slugAddress(u.slug), ...detailsNear(near), snippet: near };
  });
}

/** The saved email, with its listings when it's a Zillow alert (then it isn't logged as a reply). */
export function withAlert(d: InboundEmailDoc, e: ReceivedEmail): InboundEmailDoc {
  const listings = readZillowAlert({ from: d.from, subject: d.subject, html: typeof e.html === "string" ? e.html : undefined, text: typeof e.text === "string" ? e.text : undefined });
  return listings?.length ? { ...d, alert: listings, text: d.text.slice(0, 1500) } : d;
}
