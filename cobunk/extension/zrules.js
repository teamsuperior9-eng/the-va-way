/*
 * CoBunk helper, Zillow part: the pure rules (on top of common.js), shared by the background worker, the Zillow page script (zillow.js)
 * and the tests (src/lib/zillow-helper-rules.test.ts). A classic script that sets globalThis.CoBunkZillowRules,
 * so it works in a Zillow tab, in the service worker, and when a test imports it.
 *
 * It follows The Open Door, Chapter 3.1 (search Zillow the right way) and 3.2 (the landlord script).
 * Zillow's page text is read in English. Anything not recognised counts as "not sure", never as success.
 */
(function (root) {
  'use strict';

  const C = root.CoBunkCommon;
  const { norm, num, fillScript } = C;

  // ---- stopping ------------------------------------------------------------------------------------------------

  /** Words that mean Zillow is checking or limiting this browser. The helper stops until Resume in CoBunk. */
  const BLOCK_PATTERNS = [
    /press (?:&|and) hold to confirm you are\s+a human/i,
    /confirm you are\s+a human/i,
    /access to this page has been denied/i,
    /please verify you(?:'| a)re a human/i,
    /are you a (?:human|robot)/i,
    /unusual (?:traffic|activity)/i,
    /too many requests/i,
    /you(?:'ve| have) (?:reached|hit) (?:the|your) (?:daily |message )*limit/i,
    /you(?:'ve| have) sent too many messages/i,
    /your account (?:has been|is) (?:restricted|locked|suspended|disabled)/i,
  ];

  function detectBlock(text, title) {
    const t = `${String(title || '')}\n${String(text || '').slice(0, 20000)}`;
    for (const re of BLOCK_PATTERNS) {
      const m = t.match(re);
      if (m) return m[0].replace(/\s+/g, ' ');
    }
    return null;
  }
  /** Zillow's bot check has its own page parts and address. */
  const isCaptchaPage = (url, hasCaptchaBox) => !!hasCaptchaBox || /captcha|perimeterx/i.test(String(url || ''));

  /**
   * A check only a person can pass ("Press & Hold to confirm you are a human"). The helper never touches it: it stops,
   * asks the person to do it, and carries on by itself once the page is normal again. Any other block ("Access to this
   * page has been denied", a limit, a locked account) stays stopped until someone presses Resume in CoBunk.
   */
  const HUMAN_CHECKS = [/press (?:&|and) hold/i, /confirm you are\s+a human/i, /verify you(?:'| a)re a human/i, /are you a (?:human|robot)/i];
  const isHumanCheck = (detail) => HUMAN_CHECKS.some((re) => re.test(String(detail || '')));
  const HUMAN_NOTE = 'Zillow wants you to press & hold. Do it, then carry on.';

  /** Pages the helper never reads or touches: messages, account, sign-in, and the landlord tools. */
  const PRIVATE_PATH = /^\/(?:inbox|messages?|myzillow|user|account|login|signin|sign-in|register|rental-manager|renter-hub|rentals-network\/inbox)(?:\/|$)/i;
  function isPrivatePath(url) {
    try { return PRIVATE_PATH.test(new URL(url).pathname); } catch { return true; }
  }

  // ---- what page this is ---------------------------------------------------------------------------------------

  const ZILLOW_HOST = /^https:\/\/www\.zillow\.com\//;
  const zpidOf = (url) => (String(url || '').match(/\/(\d{4,12})_zpid\b/) || [])[1] || null;

  /** "listing" (one home), "building" (an apartment community), "search" (results), or "other". */
  function pageKind(url) {
    let u;
    try { u = new URL(url); } catch { return 'other'; }
    if (u.hostname !== 'www.zillow.com' || isPrivatePath(url)) return 'other';
    if (/^\/homedetails\//.test(u.pathname) || zpidOf(u.pathname)) return 'listing';
    if (/^\/(?:apartments|b)\//.test(u.pathname)) return 'building';
    if (/\/(?:rentals|for_rent|rent-houses|homes\/for_rent)\/?/.test(u.pathname) || /searchQueryState/.test(u.search)) return 'search';
    return 'other';
  }

  /** The listing's own link, with no tracking bits: https://www.zillow.com/homedetails/…/123_zpid/ */
  function listingUrl(href) {
    let u;
    try { u = new URL(href, 'https://www.zillow.com/'); } catch { return null; }
    if (u.hostname !== 'www.zillow.com') return null;
    const p = u.pathname.endsWith('/') ? u.pathname : `${u.pathname}/`;
    if (!/^\/(?:homedetails|apartments|b)\//.test(p)) return null;
    return `https://www.zillow.com${p}`;
  }

  // ---- reading a listing ---------------------------------------------------------------------------------------

  const HOME_TYPE = { SINGLE_FAMILY: 'House', TOWNHOUSE: 'Townhouse', CONDO: 'Condo', APARTMENT: 'Apartment', MULTI_FAMILY: 'Duplex', MANUFACTURED: 'Manufactured' };
  const typeFromText = (t) => {
    const s = norm(t);
    if (/\b(?:house|single family)\b/.test(s)) return 'House';
    if (/\btownho(?:use|me)\b/.test(s)) return 'Townhouse';
    if (/\bcondo\b/.test(s)) return 'Condo';
    if (/\b(?:duplex|multi family)\b/.test(s)) return 'Duplex';
    if (/\bapartment\b/.test(s)) return 'Apartment';
    return undefined;
  };

  /**
   * Who listed it, from the listing's own words (Chapter 3.1: scroll straight to "listed by property owner").
   * owner: a single property owner. manager: a property manager, management company, agent or broker.
   */
  function whoListed(text) {
    const t = String(text || '');
    const owner = t.match(/listed by (?:the )?(?:property )?owner\b|for rent by owner\b|listed by:?\s*owner\b/i);
    if (owner) return { who: 'owner', words: owner[0].trim() };
    const mgr = t.match(/listed by (?:a |the )?(?:property |rental |leasing )?(?:manager|management(?: company)?|agent|broker|landlord company)\b/i);
    if (mgr) return { who: 'manager', words: mgr[0].trim() };
    const named = t.match(/[Ll]isted [Bb]y:?[ \t]*\n?[ \t]*([A-Z][^\n]{1,70})/);
    if (named) return { who: 'manager', words: `Listed by ${named[1].trim()}`, name: named[1].trim().replace(/\s*[·|].*$/, '') };
    return { who: 'unknown', words: '' };
  }

  /** Numbers from a listing card or page text: "$1,850/mo", "3 bds", "2 ba", "1,450 sqft". */
  function numbersFromText(text) {
    const t = String(text || '').replace(/ /g, ' ');
    const rent = t.match(/\$\s?([\d,]{3,7})\+?\s*(?:\/\s?mo\b|per month|a month|\/month)/i);
    const beds = t.match(/\b(\d{1,2})\s*(?:bds?|beds?|bedrooms?|bd)\b/i);
    const baths = t.match(/\b(\d{1,2}(?:\.\d)?)\s*(?:ba|baths?|bathrooms?)\b/i);
    const sqft = t.match(/\b([\d,]{3,6})\s*(?:sqft|sq\.?\s?ft\.?|square feet)\b/i);
    return { rent: rent ? num(rent[1]) : undefined, beds: beds ? num(beds[1]) : undefined, baths: baths ? num(baths[1]) : undefined, sqft: sqft ? num(sqft[1]) : undefined };
  }

  /** "123 Main St, Houston, TX 77001" → its parts. */
  function splitAddress(a) {
    const s = String(a || '').replace(/\s+/g, ' ').trim();
    const m = s.match(/^(.*?),\s*([^,]+),\s*([A-Z]{2})(?:\s+(\d{5}))?$/);
    if (!m) return { address: s || undefined };
    return { address: m[1].trim(), city: m[2].trim(), state: m[3], zip: m[4] };
  }

  const MAX_JSON = 3_000_000;
  function safeParse(s) {
    if (typeof s !== 'string' || s.length > MAX_JSON) return null;
    const t = s.trim();
    if (!t.startsWith('{') && !t.startsWith('[')) return null;
    try { return JSON.parse(t); } catch { return null; }
  }

  /** Every object in Zillow's page data, reading JSON kept inside strings (gdpClientCache) too. */
  function walk(value, visit, depth = 0, seen = { n: 0 }) {
    if (depth > 14 || seen.n > 200_000 || value == null) return;
    seen.n++;
    if (typeof value === 'string') {
      if (value.length > 40 && /^\s*[{[]/.test(value) && /zpid/.test(value)) walk(safeParse(value), visit, depth + 1, seen);
      return;
    }
    if (typeof value !== 'object') return;
    if (Array.isArray(value)) { for (const v of value) walk(v, visit, depth + 1, seen); return; }
    visit(value);
    for (const k of Object.keys(value)) walk(value[k], visit, depth + 1, seen);
  }

  /** A listing photo's link, kept only when it's https on Zillow's photo host (*.zillowstatic.com). */
  function photoUrl(raw) {
    if (typeof raw !== 'string' || raw.length > 600) return '';
    try {
      const u = new URL(raw.trim());
      if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
      return /^(?:[a-z0-9-]+\.)*zillowstatic\.com$/.test(u.hostname.toLowerCase()) ? u.toString() : '';
    } catch { return ''; }
  }

  /** The first good photo link in a photo list: [{ url }] or [{ mixedSources: { jpeg: [{ url, width }] } }]. */
  function firstPhoto(list) {
    if (!Array.isArray(list)) return '';
    for (const p of list.slice(0, 5)) {
      if (!p || typeof p !== 'object') { const u = photoUrl(p); if (u) return u; continue; }
      const u = photoUrl(p.url);
      if (u) return u;
      const jpeg = p.mixedSources && Array.isArray(p.mixedSources.jpeg) ? p.mixedSources.jpeg : [];
      for (let i = jpeg.length - 1; i >= 0; i--) { const j = photoUrl(jpeg[i] && jpeg[i].url); if (j) return j; }
    }
    return '';
  }

  /** The main photo of one of Zillow's data objects. */
  function photoOf(o) {
    return photoUrl(o.hiResImageLink) || photoUrl(o.imgSrc) || firstPhoto(o.carouselPhotos) || firstPhoto(o.responsivePhotos)
      || firstPhoto(o.originalPhotos) || photoUrl(o.desktopWebHdpImageLink) || undefined;
  }

  /** One of Zillow's data objects (a home page's property, or a search result) as a CoBunk listing. */
  function fromData(o) {
    if (!o || typeof o !== 'object' || o.zpid == null) return null;
    const info = (o.hdpData && o.hdpData.homeInfo) || {};
    const addrObj = o.address && typeof o.address === 'object' ? o.address : null;
    const fromLine = typeof o.address === 'string' ? splitAddress(o.address) : {};
    const address = (addrObj && addrObj.streetAddress) || o.streetAddress || o.addressStreet || info.streetAddress || fromLine.address;
    const city = (addrObj && addrObj.city) || o.city || o.addressCity || info.city || fromLine.city;
    const state = (addrObj && addrObj.state) || o.state || o.addressState || info.state || fromLine.state;
    const zip = (addrObj && addrObj.zipcode) || o.zipcode || o.addressZipcode || info.zipcode || fromLine.zip;
    const rent = num(o.unformattedPrice) || (typeof o.price === 'number' ? o.price : undefined) || num(info.price) || num(o.price);
    const beds = num(o.bedrooms) || num(o.beds) || num(info.bedrooms);
    const baths = num(o.bathrooms) || num(o.baths) || num(info.bathrooms);
    const sqft = num(o.livingArea) || num(o.area) || num(info.livingArea) || num(o.livingAreaValue);
    const rawType = o.homeType || info.homeType;
    const built = yearOf(o.yearBuilt) || yearOf(o.resoFacts && o.resoFacts.yearBuilt) || yearOf(info.yearBuilt);
    const status = String(o.homeStatus || info.homeStatus || o.statusType || '').toUpperCase();
    if (!address && !beds && !rent) return null;
    const attr = o.attributionInfo || {};
    let who = 'unknown';
    let words = '';
    let name;
    if (o.isListedByOwner === true || o.isFRBO === true || (o.listingSubType && o.listingSubType.isFRBO === true) || (o.listing_sub_type && o.listing_sub_type.is_FRBO === true)) { who = 'owner'; words = 'Listed by property owner'; }
    else if (attr.brokerName || o.brokerageName) { who = 'manager'; name = attr.brokerName || o.brokerageName; words = `Listed by ${name}`; }
    return {
      zpid: String(o.zpid),
      url: listingUrl(o.hdpUrl || o.detailUrl || '') || undefined,
      address: address ? String(address).trim() : undefined,
      city, state, zip,
      rent, beds, baths, sqft,
      homeType: HOME_TYPE[String(rawType || '').toUpperCase()] || typeFromText(o.statusText || ''),
      forRent: !status || status.includes('RENT'),
      building: o.isBuilding === true,
      who, whoWords: words, listedByName: name,
      photo: photoOf(o),
      ...(built ? { yearBuilt: built } : {}),
    };
  }

  /** A year a house could have been built in (Zillow's "Built in 2018", its yearBuilt), else undefined. */
  function yearOf(v) {
    const y = Math.round(Number(String(v == null ? '' : v).trim()));
    return Number.isFinite(y) && y >= 1800 && y <= new Date().getFullYear() + 1 ? y : undefined;
  }

  /**
   * One home's page (Chapter 3.1: open the listing, scroll to who listed it). The snapshot is what zillow.js reads:
   * { url, title, nextData, ldJson: [string], text, ogImage } where text is the page's visible text and ogImage its share picture.
   */
  function parseListing(snap) {
    const s = snap || {};
    const want = zpidOf(s.url);
    let best = null;
    const tryObj = (o) => {
      if (o.zpid == null) return;
      if (want && String(o.zpid) !== want) return;
      const l = fromData(o);
      if (!l) return;
      const score = (l.address ? 2 : 0) + (l.beds ? 1 : 0) + (l.rent ? 1 : 0) + (l.sqft ? 1 : 0) + (l.who !== 'unknown' ? 1 : 0);
      if (!best || score > best.score) best = { score, l };
    };
    walk(safeParse(s.nextData), tryObj);
    let l = best ? { ...best.l } : { zpid: want || undefined, forRent: true, building: false, who: 'unknown', whoWords: '' };
    // The page's structured data (schema.org) for the address and size, when Zillow's own data is missing.
    for (const raw of s.ldJson || []) {
      walk(safeParse(raw), (o) => {
        const a = o.address && typeof o.address === 'object' ? o.address : null;
        if (a && a.streetAddress && !l.address) { l.address = a.streetAddress; l.city = l.city || a.addressLocality; l.state = l.state || a.addressRegion; l.zip = l.zip || a.postalCode; }
        if (!l.sqft && o.floorSize) l.sqft = num(o.floorSize.value || o.floorSize);
        if (!l.beds && o.numberOfRooms) l.beds = num(o.numberOfRooms);
        if (!l.yearBuilt && yearOf(o.yearBuilt)) l.yearBuilt = yearOf(o.yearBuilt);
        if (!l.homeType && o['@type']) l.homeType = typeFromText(o['@type'] === 'SingleFamilyResidence' ? 'house' : o['@type']);
        if (!l.photo && o.image) l.photo = photoUrl(typeof o.image === 'string' ? o.image : o.image.url) || firstPhoto(Array.isArray(o.image) ? o.image : []) || undefined;
      });
    }
    // The page's share picture, last.
    if (!l.photo) l.photo = photoUrl(s.ogImage) || undefined;
    const n = numbersFromText(s.text);
    l.rent = l.rent || n.rent;
    l.beds = l.beds || n.beds;
    l.baths = l.baths || n.baths;
    l.sqft = l.sqft || n.sqft;
    // How old the house is tells its area's class (Chapter 2.2): Zillow's facts say "Built in 2018".
    if (!l.yearBuilt) { const y = yearOf((String(s.text || '').match(/\bBuilt in (\d{4})\b/i) || [])[1]); if (y) l.yearBuilt = y; }
    if (!l.address && s.title) Object.assign(l, Object.fromEntries(Object.entries(splitAddress(String(s.title).split('|')[0].replace(/\s*-\s*Zillow.*$/i, ''))).filter(([, v]) => v)));
    // The listing's own words beat Zillow's flags: they are what the book says to read.
    const w = whoListed(s.text);
    if (w.who !== 'unknown') { l.who = w.who; l.whoWords = w.words; if (w.name) l.listedByName = w.name; }
    if (!l.homeType) l.homeType = typeFromText((String(s.text || '').match(/\b(?:house|townhouse|townhome|condo|apartment|duplex|single family)(?: residence)? for rent\b/i) || [''])[0]);
    l.url = l.url || listingUrl(s.url) || undefined;
    if (!l.address && !l.zpid) return null;
    return l;
  }

  /**
   * A search results page: every home Zillow put in its results data, then any card on screen it missed (Zillow
   * loads more cards as you scroll). cards: [{ id, href, label, text }] from the result cards.
   */
  function parseSearch(snap) {
    const s = snap || {};
    const out = new Map();
    walk(safeParse(s.nextData), (o) => {
      for (const key of ['listResults', 'mapResults', 'relaxedResults']) {
        if (!Array.isArray(o[key])) continue;
        for (const r of o[key]) {
          const l = fromData(r);
          if (l && l.zpid && !out.has(l.zpid)) out.set(l.zpid, l);
        }
      }
    });
    for (const c of s.cards || []) {
      const zpid = (String(c.id || '').match(/zpid_(\d{4,12})\b/) || [])[1] || zpidOf(c.href);
      const url = listingUrl(c.href || '');
      const key = zpid || url;
      if (!key || out.has(key)) continue;
      const n = numbersFromText(c.text);
      const label = String(c.label || '');
      const parts = splitAddress(label.includes('|') ? label.split('|').pop() : label);
      out.set(key, { zpid: zpid || undefined, url: url || undefined, ...parts, rent: n.rent, beds: n.beds, baths: n.baths, sqft: n.sqft, homeType: typeFromText((String(c.text || '').match(/\b\w+(?: \w+)? for rent\b/i) || [''])[0]), forRent: true, building: /^\/(?:apartments|b)\//.test(new URL(url || 'https://www.zillow.com/').pathname), who: 'unknown', whoWords: '' });
    }
    return [...out.values()];
  }

  /**
   * How a listing misses the book's search (Chapter 3.1): a house, 3 bedrooms, over 1,100 sq ft, at or under the
   * rent limit, listed by the property owner. Empty: it makes the cut. Unknowns are not misses. CoBunk's search
   * can turn off "houses only" (housesOnly: false) and "private owners" (ownersOnly: false); a blank limit is no limit.
   */
  function courseMisses(l, f) {
    const filters = { minBeds: 3, minSqft: 1100, maxRent: 2000, housesOnly: true, ownersOnly: true, ...(f || {}) };
    const out = [];
    if (!l) return ['Not a listing'];
    if (l.forRent === false) out.push('Not for rent');
    if (filters.housesOnly !== false) {
      if (l.building) out.push('An apartment community, not a house');
      else if (l.homeType && l.homeType !== 'House') out.push(`${l.homeType}, not a house`);
    }
    if (l.beds && filters.minBeds && l.beds < filters.minBeds) out.push(`${l.beds} bedrooms (under ${filters.minBeds})`);
    if (l.beds && filters.minBeds && filters.exactBeds === true && l.beds > filters.minBeds) out.push(`${l.beds} bedrooms (over ${filters.minBeds})`);
    if (l.sqft && filters.minSqft && l.sqft < filters.minSqft) out.push(`${l.sqft.toLocaleString('en-US')} sq ft (under ${filters.minSqft.toLocaleString('en-US')})`);
    if (l.rent && filters.maxRent && l.rent > filters.maxRent) out.push(`$${l.rent.toLocaleString('en-US')} rent (over $${filters.maxRent.toLocaleString('en-US')})`);
    if (l.who === 'manager' && filters.ownersOnly !== false) out.push('Listed by a property manager, not the owner');
    return out;
  }

  // The landlord script: fillScript (common.js) swaps Brandi's placeholders, the script stays word for word.

  // ---- Zillow's contact form -----------------------------------------------------------------------------------

  /** Buttons that open the message form. Never one that sends. */
  const OPENERS = ['ask a question', 'contact', 'contact owner', 'contact property', 'contact manager', 'contact landlord', 'message', 'send a message', 'message owner', 'request info', 'get more info', 'check availability'];
  const SENDS = ['send', 'send message', 'send question', 'send request', 'submit', 'contact', 'ask a question', 'request info'];
  const isOpenerLabel = (label) => OPENERS.includes(norm(String(label || '').split('\n')[0]));
  const isSendLabel = (label) => SENDS.includes(norm(String(label || '').split('\n')[0]));
  /**
   * The helper presses only an opener, and only one that cannot send: not a submit button, not inside a form that
   * already has a message box, not a link off Zillow.
   */
  function isSafeOpener(b) {
    if (!b || !isOpenerLabel(b.label)) return false;
    if (b.type === 'submit' || b.inFormWithMessage) return false;
    if (b.href && !/^https:\/\/www\.zillow\.com\//.test(b.href) && !/^#|^javascript:/.test(b.href)) return false;
    return true;
  }
  /** Which box of the contact form a label is (the message, or the sender's name, email or phone). */
  function contactField(label) {
    const l = norm(label);
    if (!l) return null;
    if (/password/.test(l)) return null;
    if (/\b(?:message|question|comments?|note|what would you like to (?:know|ask))\b/.test(l)) return 'message';
    if (/^(?:full |your |first )?name$/.test(l)) return 'name';
    if (/\bemail\b/.test(l)) return 'email';
    if (/\bphone\b/.test(l)) return 'phone';
    return null;
  }
  /** After Send: Zillow's own words that the message went. */
  const isSentConfirmation = (text) => /(?:your )?(?:message|question|request|inquiry) (?:was |has been |is )?sent\b|we(?:'ve| have) sent your (?:message|request|info)|thanks for (?:reaching out|contacting|your (?:interest|message|inquiry))|(?:the )?(?:owner|landlord|property|manager) will (?:be in touch|get back to you|contact you)/i.test(String(text || ''));

  // ---- jobs from CoBunk ----------------------------------------------------------------------------------------

  /** A job from CoBunk, checked before anything opens: open a Zillow page, or fill in the landlord message on one. */
  function jobProblem(job) {
    if (!job || typeof job !== 'object') return 'No job';
    if (typeof job.id !== 'string' || !/^[A-Za-z0-9_-]{4,80}$/.test(job.id)) return 'The job has no id';
    if (job.kind !== 'zillow-open' && job.kind !== 'zillow-message') return 'Unknown job';
    if (!ZILLOW_HOST.test(String(job.url || '')) || isPrivatePath(job.url)) return 'That is not a Zillow listing or search link';
    if (job.kind === 'zillow-message') {
      if (pageKind(job.url) !== 'listing') return 'Open a single Zillow home to message its owner';
      if (typeof job.text !== 'string' || !job.text.trim() || job.text.length > 1500) return 'The message must be 1 to 1500 characters';
    }
    return null;
  }

  /**
   * The helper's own pace on Zillow, kept in this Chrome. Messages: 20 in 20 is about one a minute, so at least 45
   * seconds apart and 25 a day. Pages it opens for you: 20 seconds apart, 80 a day. Listings saved: 150 a day.
   */
  const CAPS = {
    message: { gapMs: 45_000, day: 25, word: 'filled in' },
    open: { gapMs: 20_000, day: 80, word: 'opened' },
    save: { gapMs: 0, day: 150, word: 'saved' },
  };
  const { paceProblem, paceAfter, leftToday } = C.pacer(CAPS, 'Zillow');

  root.CoBunkZillowRules = {
    norm, detectBlock, isCaptchaPage, isHumanCheck, HUMAN_NOTE, isPrivatePath, pageKind, zpidOf, listingUrl, photoUrl, whoListed, numbersFromText, splitAddress,
    parseListing, parseSearch, courseMisses, fillScript, isOpenerLabel, isSendLabel, isSafeOpener, contactField, isSentConfirmation,
    jobProblem, paceProblem, paceAfter, leftToday, CAPS,
  };
})(globalThis);
