/*
 * CoBunk helper: the pure rules for Facebook Marketplace rental searches (market.js shows the panel). A classic
 * script that sets globalThis.CoBunkMarketRules, so it works in a Facebook tab and in the tests
 * (src/lib/marketplace-helper-rules.test.ts).
 *
 * The shapes follow what Marketplace served on 2026-12-06 for Charlotte rentals: each result is a link to
 * /marketplace/item/<id>/ whose aria-label reads "<title>, <price>, <city>, <ST>, listing <id>", sometimes after
 * "Just listed, ". Marketplace writes rental titles itself: "3 Beds 1 Bath - House", "Private room for rent", and in
 * Spanish "10 habitaciones 0 baños - Casa" or "Habitación privada en alquiler". Its own "House" and "3+ bedrooms"
 * filters let rooms through, which is why the panel sorts them. Its category pages work too: "Houses for Rent"
 * (/marketplace/charlotte/houses-for-rent/) and "3 Bedroom Houses" (/marketplace/charlotte/3-bedroom-houses/).
 *
 * A listing's own page (/marketplace/item/<id>/) shows the unit details, the whole description behind "See more",
 * and the seller. readItem cuts that out of the page's text so CoBunk can read who really lists it.
 */
(function (root) {
  'use strict';

  /** A Marketplace rentals search: a place's /propertyrentals, or a rentals category ("houses-for-rent", "3-bedroom-houses"). */
  function isRentalsPage(url) {
    try {
      const u = new URL(url);
      return u.hostname === 'www.facebook.com' && /^\/marketplace\/(?:[^/]+\/)?(?:propertyrentals|[a-z]+-for-rent|\d{1,2}-bedroom-[a-z]+)\/?$/.test(u.pathname);
    } catch { return false; }
  }

  /** The listing's id on its own page, or ''. */
  function itemId(url) {
    try {
      const u = new URL(url);
      const m = u.hostname === 'www.facebook.com' && /^\/marketplace\/item\/(\d{5,25})\/?$/.exec(u.pathname);
      return m ? m[1] : '';
    } catch { return ''; }
  }

  /** "Listings from individuals only" is on in the page's link. */
  function ownersOnly(url) {
    try { return new URL(url).searchParams.get('isC2CListingOnly') === '1'; } catch { return false; }
  }

  const KINDS = [
    [/\b(?:private\s+room|room\s+for\s+rent|habitaci[oó]n\s+privada|shared\s+room)\b/i, 'Room'],
    [/\b(?:house|casa|home)\b/i, 'House'],
    [/\b(?:townhouse|townhome)\b/i, 'Townhouse'],
    [/\b(?:apartment|apartamento|apt)\b/i, 'Apartment'],
    [/\b(?:condo|condominio)\b/i, 'Condo'],
  ];

  function kindOf(title) {
    const t = String(title || '');
    const tail = (/-\s*([^-]+)$/.exec(t) || [])[1] || '';
    for (const [re, k] of KINDS) if (re.test(tail)) return k;
    for (const [re, k] of KINDS) if (re.test(t)) return k;
    return '';
  }

  /** One result card from its aria-label. Null when it isn't one. */
  function parseCard(label) {
    let s = String(label || '').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    const justListed = /^just listed,\s*/i.test(s);
    s = s.replace(/^just listed,\s*/i, '');
    const m = /^(.*),\s*(\$[\d,]+(?:\.\d+)?|free|gratis)[^,]*,\s*([^,]+?),\s*([A-Z]{2}),\s*listing\s+(\d{5,25})$/i.exec(s);
    if (!m) return null;
    const title = m[1].trim().slice(0, 200);
    const price = Number(m[2].replace(/[$,]/g, ''));
    const beds = /(\d{1,2})\s*-?\s*(?:beds?|bedrooms?|bd|br|habitaci(?:ó|o)n(?:es)?|dormitorios?)(?![a-z])/i.exec(title);
    const baths = /(\d{1,2}(?:\.\d)?)\s*(?:full\s+)?(?:baths?|bathrooms?|ba|baños?|banos?)(?![a-z])/i.exec(title);
    return {
      id: m[5],
      url: `https://www.facebook.com/marketplace/item/${m[5]}/`,
      title,
      rent: Number.isFinite(price) && price > 0 ? price : undefined,
      city: m[3].trim(),
      state: m[4].toUpperCase(),
      beds: beds ? Number(beds[1]) : undefined,
      baths: baths ? Number(baths[1]) : undefined,
      kind: kindOf(title),
      justListed,
    };
  }

  /**
   * How a result misses the company's search: a whole house, the bedrooms (at least, or exactly), the rent limit.
   * Empty: it makes the cut. Unknowns are not misses; a room always is.
   */
  function courseMisses(l, f) {
    const filters = { minBeds: 3, maxRent: 2000, housesOnly: true, exactBeds: false, ...(f || {}) };
    const out = [];
    if (!l) return ['Not a listing'];
    if (l.kind === 'Room') return ['A room, not a whole home'];
    if (filters.housesOnly !== false && l.kind && l.kind !== 'House') out.push(`${l.kind}, not a house`);
    if (l.beds && filters.minBeds && l.beds < filters.minBeds) out.push(`${l.beds} bedrooms (under ${filters.minBeds})`);
    if (l.beds && filters.minBeds && filters.exactBeds === true && l.beds > filters.minBeds) out.push(`${l.beds} bedrooms (over ${filters.minBeds})`);
    if (l.rent && filters.maxRent && l.rent > filters.maxRent) out.push(`$${l.rent.toLocaleString('en-US')} rent (over $${filters.maxRent.toLocaleString('en-US')})`);
    return out;
  }

  /** What the panel says about the results seen so far. */
  function tally(list, f) {
    const fits = list.filter((l) => courseMisses(l, f).length === 0);
    const rooms = list.filter((l) => l.kind === 'Room').length;
    return { seen: list.length, fits, rooms, other: list.length - fits.length - rooms };
  }

  /** Where a listing's page text ends: the seller's box is the last part that is the listing's own. */
  const ITEM_END = /\n(?:Report this listing|Send seller a message|Today's picks|Related listings|Similar listings)/;
  /** Parts of the page that aren't the listing: Walk Score, and Facebook's own buttons. */
  const NOT_LISTING = [
    /\nGetting Around\n[\s\S]*?(?=\nSeller info|\nSeller details|$)/,
    /\n(?:Ad|Message|Save|Share|See less|See more|Location is approximate)(?=\n|$)/g,
    / ?See (?:less|more)(?=\n|$)/g,
  ];

  /**
   * The listing out of its page's text (document.body.innerText): from its title to the seller's box, without the
   * menus around it. seller: the name under "Seller details". Empty text: the page hadn't shown the listing yet.
   */
  function readItem(pageText, title) {
    const t = String(pageText || '').replace(/\r/g, '');
    const want = String(title || '').trim();
    let start = want ? t.indexOf(`\n${want}\n`) : -1;
    if (start < 0) {
      const d = t.search(/\n(?:Unit Details|Description)\n/);
      start = d < 0 ? -1 : Math.max(0, t.lastIndexOf('\n', Math.max(0, d - 300)));
    }
    if (start < 0) return { text: '', seller: '' };
    let body = t.slice(start);
    const end = body.search(ITEM_END);
    if (end > 0) body = body.slice(0, end);
    for (const re of NOT_LISTING) body = body.replace(re, '');
    const seller = (/\nSeller details\n([^\n]{2,80})/.exec(body) || [])[1] || '';
    const text = body.replace(/\n{3,}/g, '\n\n').trim().slice(0, 6000);
    return { text: /\n(?:Description|Unit Details|Seller)/.test(`\n${text}`) ? text : '', seller: seller.trim() };
  }

  /** The most listings one press opens and reads, and the pause between two (milliseconds), so it goes at a person's pace. */
  const READ_MAX = 15;
  const pause = () => 4000 + Math.floor(Math.random() * 5000);
  /** How long a listing tab behind yours gets to draw the listing; core.js gives the whole look 15 seconds more. */
  const READ_WAIT_MS = 60000;

  /**
   * The houses this computer already checked, as kept between visits: id → { o: what happened, t: when (ms) }. Drops
   * the ones older than 30 days (a listing can change hands or words) and keeps at most the newest 3000.
   */
  const CHECKED_DAYS = 30;
  const CHECKED_MAX = 3000;
  function keepChecked(raw, now) {
    const list = [];
    for (const [id, v] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
      if (!/^\d{5,25}$/.test(id) || !v || typeof v.o !== 'string' || v.o === 'unread' || !Number.isFinite(v.t)) continue;
      if (now - v.t > CHECKED_DAYS * 86400000 || v.t > now + 86400000) continue;
      list.push([id, { o: v.o, t: v.t }]);
    }
    list.sort((a, b) => b[1].t - a[1].t);
    return Object.fromEntries(list.slice(0, CHECKED_MAX));
  }

  root.CoBunkMarketRules = { isRentalsPage, itemId, ownersOnly, kindOf, parseCard, courseMisses, tally, readItem, keepChecked, READ_MAX, READ_WAIT_MS, pause };
})(globalThis);
