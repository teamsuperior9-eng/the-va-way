/*
 * CoBunk helper, Craigslist part: the pure rules (on top of common.js), shared by the background worker, the
 * Craigslist page script (craigslist.js) and the tests (src/lib/craigslist-helper-rules.test.ts). Sets
 * globalThis.CoBunkCraigslistRules.
 *
 * The Open Door uses Craigslist twice:
 *   Chapter 3.2  a house for rent found on Craigslist: save it to Leads, and send the owner Brandi's outreach script
 *                for landlords outside Zillow, word for word, from the person's own email (Craigslist's reply links).
 *   Chapter 5.5  post the open room on Craigslist (housing offered › rooms & shares), written from the real room.
 * Craigslist's page text is read in English. Anything not recognised counts as "not sure", never as success.
 *
 * Page shapes as Craigslist served them on 2026-11-29: listings at www.craigslist.org/view/d/<slug>/<id> (and the
 * older <site>.craigslist.org/<area>/apa/d/<slug>/<postid>.html), with #titletextonly, .price, .attrgroup ("3BR /
 * 2Ba", "1811ft2", "house"), #postingbody, schema.org House data, and a reply button that opens .reply-options
 * (contact name, then mailto and webmail links). Posting: post.craigslist.org/k/<key>/<id>?s=type → hcat → (subarea)
 * → edit (PostingTitle, geographic_area, postal, PostingBody, price, rent_period, private_room, housing_type,
 * private_bath, bedrooms, bathrooms…) → geoverify → editimage → preview.
 */
(function (root) {
  'use strict';
  const C = root.CoBunkCommon;
  const { norm, num, fillScript } = C;

  // ---- stopping ------------------------------------------------------------------------------------------------

  /** Words that mean Craigslist is blocking, flagging or checking this browser or account. Stops until Resume. */
  const BLOCK_PATTERNS = [
    /this ip has been automatically blocked/i,
    /your ip (?:address )?(?:has been|is) blocked/i,
    /temporarily blocked/i,
    /(?:this|your) (?:posting|post|ad) (?:has been|was) (?:flagged|removed|deleted)/i,
    /flagged for removal/i,
    /(?:please )?verify (?:your )?(?:phone(?: number)?|email(?: address)?|account)/i,
    /phone (?:number )?verification/i,
    /we need to verify/i,
    /(?:account|posting privileges) (?:has been |have been |is |are )?(?:suspended|terminated|disabled|restricted)/i,
    /you(?:'ve| have) (?:posted|reached) too many/i,
    /posting limit/i,
    /could not be accepted|was not accepted/i,
    /unusual activity|suspicious activity/i,
    /are you a (?:human|robot)/i,
  ];
  function detectBlock(text, title) {
    const t = `${String(title || '')}\n${String(text || '').slice(0, 20000)}`;
    for (const re of BLOCK_PATTERNS) {
      const m = t.match(re);
      if (m) return m[0].replace(/\s+/g, ' ');
    }
    return null;
  }

  /** Pages the helper never touches: sign-in and the account (where the email and password live). */
  function isPrivate(url) {
    let u;
    try { u = new URL(url); } catch { return true; }
    if (u.hostname === 'accounts.craigslist.org') return true;
    return /^\/(?:login|account|signup|forgot)(?:\/|$)/i.test(u.pathname);
  }

  // ---- what page this is ---------------------------------------------------------------------------------------

  const CL_HOST = /(?:^|\.)craigslist\.org$/;
  const isCraigslist = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && CL_HOST.test(u.hostname); } catch { return false; } };

  /** "listing", "search", "post" (the posting form), or "other". */
  function pageKind(url) {
    let u;
    try { u = new URL(url); } catch { return 'other'; }
    if (!CL_HOST.test(u.hostname) || isPrivate(url)) return 'other';
    if (u.hostname === 'post.craigslist.org') return 'post';
    if (/^\/view\/d\/[^/]+\/[A-Za-z0-9]+\/?$/.test(u.pathname) || /\/d\/[^/]+\/\d{8,12}\.html$/.test(u.pathname)) return 'listing';
    if (/^\/search\//.test(u.pathname) || /^\/search$/.test(u.pathname)) return 'search';
    return 'other';
  }

  /** The step of the posting form, from its address (?s=…) and words. "posted" once Craigslist says it's up. */
  function postStep(url, text) {
    const t = String(text || '');
    if (/your posting can be seen at|thanks for posting|your posting is (?:now )?(?:live|published)|posting (?:is )?published/i.test(t)) return 'posted';
    let s = '';
    try { s = new URL(url).searchParams.get('s') || ''; } catch { return 'other'; }
    const map = { type: 'type', hcat: 'category', cat: 'category', subarea: 'subarea', hood: 'subarea', edit: 'edit', geoverify: 'map', editimage: 'images', preview: 'preview', redirect: 'posted', mailoop: 'email' };
    return map[s] || (s ? 'other' : 'start');
  }

  /** A listing's own link, with no tracking bits. */
  function listingUrl(href) {
    let u;
    try { u = new URL(href, 'https://www.craigslist.org/'); } catch { return null; }
    if (u.protocol !== 'https:' || !CL_HOST.test(u.hostname)) return null;
    if (pageKind(u.href) !== 'listing') return null;
    return `https://${u.hostname}${u.pathname}`;
  }

  // ---- reading a listing ---------------------------------------------------------------------------------------

  const TYPE = { house: 'House', townhouse: 'Townhouse', condo: 'Condo', apartment: 'Apartment', duplex: 'Duplex', manufactured: 'Manufactured', flat: 'Apartment', loft: 'Apartment', 'cottage/cabin': 'House', 'in-law': 'House' };
  /** Words in a contact name that mean a company, not one owner. */
  const COMPANY = /\b(?:llc|inc|corp|co\.|company|realty|real estate|properties|property|management|mgmt|leasing|residential|homes|rentals|group|partners|associates|investments|apartments|communities)\b/i;
  const MANAGER_WORDS = /\b(?:property manage(?:r|ment)|management company|leasing (?:office|agent)|realtor|real estate agent|broker(?:age)?|managebuilding|appfolio|rentvine|buildium|tenant ?turner|apply (?:online )?at https?:)/i;
  const OWNER_WORDS = /\b(?:by owner|i am the owner|i'm the owner|owner managed|owner-managed|private (?:owner|landlord)|no (?:property )?management company)\b/i;

  /** Who listed it: owner (the person who owns it), manager (a company, agent or broker), or unknown. */
  function whoListed(contactName, body) {
    const name = String(contactName || '').trim();
    const b = String(body || '');
    if (OWNER_WORDS.test(b)) return { who: 'owner', words: (b.match(OWNER_WORDS) || [''])[0] };
    if (name && COMPANY.test(name)) return { who: 'manager', words: `Posted by ${name}` };
    if (MANAGER_WORDS.test(b)) return { who: 'manager', words: (b.match(MANAGER_WORDS) || [''])[0] };
    return { who: 'unknown', words: name ? `Posted by ${name}` : '' };
  }

  /** A street address written in the post ("at 1107 Peachford Ln, Houston 77062"). */
  const STREET = /\b(\d{2,6} (?:[NSEW]\.? )?(?:[A-Z][a-z]+|\d+(?:st|nd|rd|th))(?: [A-Z][a-z]+){0,3} (?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Ct|Court|Blvd|Way|Pl|Place|Cir|Circle|Trl|Trail|Pkwy|Ter|Terrace|Loop))\b\.?/;

  /**
   * One listing. The snapshot is what craigslist.js reads: { url, title, titleText, area, price, attrs: [string],
   * body, contactName, replyHref, ldJson: [string], mapAddress, ogImage }.
   */
  function parseListing(snap) {
    const s = snap || {};
    let ld = {};
    for (const raw of s.ldJson || []) {
      try { const o = JSON.parse(raw); if (o && o.address && o['@type'] !== 'BreadcrumbList') ld = o; } catch { /* not JSON */ }
    }
    const a = ld.address || {};
    const attrs = (s.attrs || []).map((x) => String(x).replace(/\s+/g, ' ').trim());
    const joined = attrs.join(' | ');
    const bb = joined.match(/(\d+)\s*BR\s*\/\s*(\d+(?:\.\d)?)\s*Ba/i);
    const sq = joined.match(/(\d[\d,]{2,6})\s*ft/i);
    const typeWord = attrs.map((x) => x.toLowerCase()).find((x) => TYPE[x]);
    const body = String(s.body || '');
    const street = (s.mapAddress && /\d/.test(s.mapAddress) ? s.mapAddress : '') || a.streetAddress || ((body.match(STREET) || [])[1]) || '';
    const pid = (String(s.replyHref || '').match(/\/(\d{8,12})(?:\/|$)/) || String(s.url || '').match(/\/(\d{8,12})\.html/) || [])[1];
    const area = String(s.area || '').replace(/^\(|\)$/g, '').trim();
    const w = whoListed(s.contactName, body);
    const title = String(s.titleText || '').trim() || String(s.title || '').split(' - ')[0].trim();
    return {
      postId: pid || undefined,
      url: listingUrl(s.url) || undefined,
      title: title || undefined,
      address: street.trim() || undefined,
      area: area || undefined,
      city: a.addressLocality || undefined,
      state: a.addressRegion || undefined,
      zip: a.postalCode || undefined,
      rent: num(s.price),
      beds: bb ? num(bb[1]) : num(ld.numberOfBedrooms),
      baths: bb ? num(bb[2]) : num(ld.numberOfBathroomsTotal),
      sqft: sq ? num(sq[1]) : undefined,
      homeType: typeWord ? TYPE[typeWord] : (ld['@type'] && TYPE[String(ld['@type']).toLowerCase()]) || undefined,
      who: w.who,
      whoWords: w.words,
      poster: String(s.contactName || '').trim() || undefined,
      photo: firstPhoto(ld.image) || photoUrl(s.ogImage) || undefined,
    };
  }

  /** A listing photo's link, kept only when it's https on Craigslist's photo host (images.craigslist.org). */
  function photoUrl(raw) {
    if (typeof raw !== 'string' || raw.length > 600) return '';
    try {
      const u = new URL(raw.trim());
      if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
      return u.hostname.toLowerCase() === 'images.craigslist.org' ? u.toString() : '';
    } catch { return ''; }
  }

  /** The first good photo in schema.org's image: a link, a list of links, or { url } objects. */
  function firstPhoto(image) {
    const list = Array.isArray(image) ? image.slice(0, 5) : [image];
    for (const p of list) {
      const u = photoUrl(p && typeof p === 'object' ? p.url || p.contentUrl : p);
      if (u) return u;
    }
    return '';
  }

  /** How a listing misses the book's search (Chapter 3.1): a house, 3 bedrooms, over 1,100 sq ft, under the rent limit, an owner. */
  function courseMisses(l, f) {
    const filters = { minBeds: 3, minSqft: 1100, maxRent: 2000, housesOnly: true, ownersOnly: true, ...(f || {}) };
    const out = [];
    if (!l) return ['Not a listing'];
    if (l.homeType && l.homeType !== 'House' && filters.housesOnly !== false) out.push(`${l.homeType}, not a house`);
    if (l.beds && filters.minBeds && l.beds < filters.minBeds) out.push(`${l.beds} bedrooms (under ${filters.minBeds})`);
    if (l.beds && filters.minBeds && filters.exactBeds === true && l.beds > filters.minBeds) out.push(`${l.beds} bedrooms (over ${filters.minBeds})`);
    if (l.sqft && filters.minSqft && l.sqft < filters.minSqft) out.push(`${l.sqft.toLocaleString('en-US')} sq ft (under ${filters.minSqft.toLocaleString('en-US')})`);
    if (l.rent && filters.maxRent && l.rent > filters.maxRent) out.push(`$${l.rent.toLocaleString('en-US')} rent (over $${filters.maxRent.toLocaleString('en-US')})`);
    if (l.who === 'manager' && filters.ownersOnly !== false) out.push('Posted by a company or manager, not the owner');
    return out;
  }

  /** The owner's name for "Hi [Owner's Name]": a person's first name from the contact name, never a company's. */
  function ownerFirstName(contactName) {
    const n = String(contactName || '').trim();
    if (!n || COMPANY.test(n) || /\d|@/.test(n)) return '';
    const first = n.split(/\s+/)[0];
    return /^[A-Za-z][A-Za-z'-]{1,20}$/.test(first) ? first[0].toUpperCase() + first.slice(1) : '';
  }

  // ---- the reply (Chapter 3.2) ---------------------------------------------------------------------------------

  /**
   * Craigslist's reply links (mailto, Gmail, Outlook, Yahoo, AOL) with the message put in. The person sends it from
   * their own email. Craigslist's own link to the listing stays at the end, as Craigslist writes it.
   */
  function withMessage(href, subject, body) {
    const h = String(href || '');
    if (/^mailto:/i.test(h)) {
      const [addr, query = ''] = h.slice(7).split('?');
      if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(decodeURIComponent(addr))) return null;
      const q = new URLSearchParams(query);
      const link = (q.get('body') || '').trim();
      const enc = (v) => encodeURIComponent(v);
      return `mailto:${addr}?subject=${enc(subject || q.get('subject') || '')}&body=${enc(link ? `${body}\n\n${link}` : body)}`;
    }
    let u;
    try { u = new URL(h); } catch { return null; }
    const hosts = { 'mail.google.com': ['su', 'body'], 'outlook.live.com': ['subject', 'body'], 'compose.mail.yahoo.com': ['subj', 'body'], 'mail.aol.com': ['subject', 'body'] };
    const keys = hosts[u.hostname];
    if (!keys) return null;
    const link = (u.searchParams.get(keys[1]) || '').trim();
    if (subject) u.searchParams.set(keys[0], subject);
    u.searchParams.set(keys[1], link ? `${body}\n\n${link}` : body);
    u.protocol = 'https:';
    return u.href;
  }

  // ---- posting a room (Chapter 5.5) ----------------------------------------------------------------------------

  const TITLE_MAX = 70;
  /** Craigslist's bathrooms list: 1 → "1" (3), 1.5 → 4 … 9+ → 19. */
  function bathOption(n) {
    const x = Number(n);
    if (!Number.isFinite(x) || x <= 0) return '';
    if (x >= 9) return '19';
    return String(Math.round(x * 2) + 1);
  }
  /**
   * The rooms & shares form, filled from the real open room. Field name → value. Selects use Craigslist's own
   * option values. Contact details (email, phone) are left for the person.
   */
  function postFields(job) {
    const j = job || {};
    const f = {
      PostingTitle: String(j.title || '').slice(0, TITLE_MAX),
      PostingBody: String(j.text || ''),
      geographic_area: String(j.area || '').slice(0, 60),
      postal: /^\d{5}$/.test(String(j.zip || '')) ? String(j.zip) : '',
      price: j.price ? String(Math.round(Number(j.price))) : '',
      rent_period: '3',
      private_room: '1',
      housing_type: '6',
      private_bath: j.privateBath === true ? '1' : j.privateBath === false ? '0' : '',
      bedrooms: j.bedrooms ? String(Math.min(8, Math.round(Number(j.bedrooms)))) : '',
      bathrooms: bathOption(j.bathrooms),
      is_furnished: j.furnished === true,
    };
    return Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v !== undefined));
  }

  /**
   * The only button the helper presses while posting: "continue" on the type and category pickers. Never the form's
   * continue, the map's, "done with images", publish or send.
   */
  const isPickerStep = (step) => step === 'type' || step === 'category';
  const mayPress = (step, label) => isPickerStep(step) && /^continue$/i.test(String(label || '').trim());

  // ---- jobs from CoBunk ----------------------------------------------------------------------------------------

  const SITE = /^[a-z]{2,30}$/;
  /** A job from CoBunk: open a Craigslist page, or fill in a rooms & shares post. Checked before anything opens. */
  function jobProblem(job) {
    if (!job || typeof job !== 'object') return 'No job';
    if (typeof job.id !== 'string' || !/^[A-Za-z0-9_-]{4,80}$/.test(job.id)) return 'The job has no id';
    if (job.kind === 'cl-open') return isCraigslist(job.url) && !isPrivate(job.url) && pageKind(job.url) !== 'post' ? null : 'That is not a Craigslist search or listing link';
    if (job.kind !== 'cl-post') return 'Unknown job';
    if (!SITE.test(String(job.site || ''))) return 'Add your area\'s Craigslist site (like houston) in Leads › Find leads first';
    if (typeof job.title !== 'string' || !job.title.trim() || job.title.length > TITLE_MAX) return `The title must be 1 to ${TITLE_MAX} characters`;
    if (typeof job.text !== 'string' || !job.text.trim() || job.text.length > 4000) return 'The description must be 1 to 4000 characters';
    if (!(Number(job.price) > 0)) return 'Add the room\'s rent';
    const images = job.images || [];
    if (!Array.isArray(images) || images.length > 12) return 'Up to 12 photos';
    for (const im of images) {
      if (!im || typeof im.base64 !== 'string' || !/^image\/(?:jpeg|png|webp|gif)$/.test(String(im.type)) || im.base64.length > 11_000_000) return 'Photos must be images under 8 MB';
    }
    return null;
  }
  const postStart = (site) => `https://post.craigslist.org/c/${site}?lang=en`;

  /**
   * The helper's own pace on Craigslist. Replies: 45 seconds apart, 25 a day. Room posts: 30 minutes apart, 3 a
   * day (Craigslist removes repeat posts). Pages opened: 20 seconds apart, 60 a day. Listings saved: 100 a day.
   */
  const CAPS = {
    message: { gapMs: 45_000, day: 25, word: 'filled in' },
    post: { gapMs: 30 * 60_000, day: 3, word: 'filled in' },
    open: { gapMs: 20_000, day: 60, word: 'opened' },
    save: { gapMs: 0, day: 100, word: 'saved' },
  };
  const { paceProblem, paceAfter, leftToday } = C.pacer(CAPS, 'Craigslist');

  root.CoBunkCraigslistRules = {
    norm, fillScript, detectBlock, isPrivate, isCraigslist, pageKind, postStep, listingUrl, photoUrl, whoListed, parseListing, courseMisses, ownerFirstName,
    withMessage, postFields, bathOption, mayPress, jobProblem, postStart, paceProblem, paceAfter, leftToday, CAPS, TITLE_MAX,
  };
})(globalThis);
