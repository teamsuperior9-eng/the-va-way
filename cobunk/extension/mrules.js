/*
 * CoBunk helper: the pure rules for Facebook Marketplace rental searches (market.js shows the panel). A classic
 * script that sets globalThis.CoBunkMarketRules, so it works in a Facebook tab and in the tests
 * (src/lib/marketplace-helper-rules.test.ts).
 *
 * The shapes follow what Marketplace served on 2026-12-06 for Charlotte rentals: each result is a link to
 * /marketplace/item/<id>/ whose aria-label reads "<title>, <price>, <city>, <ST>, listing <id>", sometimes after
 * "Just listed, ". Marketplace writes rental titles itself: "3 Beds 1 Bath - House", "Private room for rent", and in
 * Spanish "10 habitaciones 0 baños - Casa" or "Habitación privada en alquiler". Its own "House" and "3+ bedrooms"
 * filters let rooms through, which is why the panel sorts them.
 */
(function (root) {
  'use strict';

  /** A Marketplace rentals search (its own search pages or a place's /propertyrentals). */
  function isRentalsPage(url) {
    try {
      const u = new URL(url);
      return u.hostname === 'www.facebook.com' && /^\/marketplace\/(?:[^/]+\/)?propertyrentals\/?$/.test(u.pathname);
    } catch { return false; }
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
    const bb = /(\d+)\s*(?:beds?|bedrooms?|habitaci(?:ó|o)n(?:es)?)\s+(\d+(?:\.\d+)?)\s*(?:baths?|bathrooms?|baños?|banos?)/i.exec(title);
    return {
      id: m[5],
      url: `https://www.facebook.com/marketplace/item/${m[5]}/`,
      title,
      rent: Number.isFinite(price) && price > 0 ? price : undefined,
      city: m[3].trim(),
      state: m[4].toUpperCase(),
      beds: bb ? Number(bb[1]) : undefined,
      baths: bb ? Number(bb[2]) : undefined,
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

  root.CoBunkMarketRules = { isRentalsPage, ownersOnly, kindOf, parseCard, courseMisses, tally };
})(globalThis);
