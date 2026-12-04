/*
 * CoBunk Facebook helper: the pure rules, shared by the background worker, the Facebook page script and the tests
 * (src/lib/fb-helper-rules.test.ts). A classic script that sets globalThis.CoBunkFbRules, so it works when Chrome
 * injects it into a Facebook tab, in the service worker, and when a test imports it.
 *
 * Facebook's page text is read in English. Anything not recognised counts as "not sure", never as success.
 */
(function (root) {
  'use strict';

  const norm = (s) => String(s || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

  /** Words that mean Facebook is limiting or checking the account. The helper stops everything until Resume in CoBunk. */
  const BLOCK_PATTERNS = [
    /you'?re temporarily blocked/i,
    /temporarily (?:restricted|blocked)/i,
    /your account (?:has been|is) (?:restricted|locked|suspended|disabled)/i,
    /we limit how often you can (?:post|do)/i,
    /you can'?t (?:post|join|comment|use this feature) (?:right now|for)/i,
    /(?:go|goes|went) against our community standards/i,
    /confirm (?:it'?s you|your identity)/i,
    /security check/i,
    /suspicious activity/i,
    /misusing this feature/i,
    /your (?:post|listing) (?:was|has been) (?:removed|marked as spam|rejected)/i,
    /this content (?:was|has been) removed/i,
    /you can'?t (?:sell|list) on marketplace/i,
    /your access to marketplace/i,
  ];

  function detectBlock(text) {
    const t = String(text || '');
    for (const re of BLOCK_PATTERNS) {
      const m = t.match(re);
      if (m) return m[0];
    }
    return null;
  }

  function isLoginPage(url, text) {
    return /facebook\.com\/(?:login|checkpoint)/i.test(String(url || '')) || /log in to facebook|log into facebook/i.test(String(text || '').slice(0, 4000));
  }

  /** After Post: the group holds posts for an admin. */
  function isPendingApproval(text) {
    return /(?:post|posts) (?:is|are) pending|pending (?:admin )?approval|submitted (?:it )?for (?:admin )?(?:approval|review)|an admin (?:will )?(?:need to )?(?:review|approve)/i.test(String(text || ''));
  }

  /** Facebook's button and box wording (lower-case, whole label). */
  const LABELS = {
    composer: ['write something', 'write something...', 'create a public post', 'create a public post...', "what's on your mind", 'start a discussion', 'create post'],
    post: ['post'],
    publish: ['publish', 'next'],
    photo: ['photo/video', 'photo', 'add photos/videos', 'add photos'],
    join: ['join group', 'join'],
  };

  function labelIs(label, kind) {
    const l = norm(label.split('\n')[0]);
    return (LABELS[kind] || []).some((x) => norm(x) === l);
  }
  function labelStarts(label, kind) {
    const l = norm(label);
    return (LABELS[kind] || []).some((x) => l.startsWith(norm(x)));
  }

  /**
   * The Marketplace "Property for rent" form: which field a label is. Facebook changes this form; any field not
   * recognised is left for the person, and CoBunk says which.
   */
  const FIELDS = [
    ['saleOrRent', /^home for sale or rent$|^sale or rent$/],
    ['rentalType', /^(?:rental|property) type$|^type of (?:rental|property)$/],
    ['bedrooms', /^(?:number of )?bedrooms$|^beds$/],
    ['bathrooms', /^(?:number of )?bathrooms$|^baths$/],
    ['price', /^price(?: per month)?$|^rent(?: per month)?$|^monthly rent$/],
    ['address', /^(?:rental )?address$|^property address$|^location$/],
    ['description', /^(?:rental |property )?description$|^describe your (?:rental|property|place)$/],
    ['sqft', /^square (?:feet|footage)$|^sq ?ft$/],
    ['date', /^date available$|^available (?:from|date)$/],
    ['title', /^title$|^listing title$/],
    ['people', /^how many people live here$|^number of people(?: living here)?$|^people living here$|^occupants$/],
    ['furnished', /^(?:is the room |is this room |is it )?furnished$|^furnishing$|^furnished or unfurnished$/],
  ];

  function fieldOf(label) {
    const l = norm(label);
    for (const [key, re] of FIELDS) if (re.test(l)) return key;
    return null;
  }

  /**
   * The form's on/off switches the book turns on (Chapter 4.1): "Private room in a shared property" and "Keep
   * rental address private". Some forms ask "furnished" as a switch too.
   */
  const TOGGLES = [
    ['privateRoom', /private room in (?:a )?shared (?:property|home|house|space)/],
    ['addressPrivate', /(?:keep|make) (?:the |my |your )?(?:rental |exact )?address private|hide (?:the |my )?(?:exact )?address/],
    ['furnished', /^(?:is the room )?furnished$/],
  ];
  function toggleOf(label) {
    const l = norm(label);
    for (const [key, re] of TOGGLES) if (re.test(l)) return key;
    return null;
  }

  /** The first words of a post, to find it in the feed after Post. */
  function snippetOf(text) {
    const first = String(text || '').split('\n').map((x) => x.trim()).find((x) => x.length >= 12) || String(text || '');
    return first.slice(0, 60);
  }

  const GROUP_URL = /^https:\/\/www\.facebook\.com\/groups\/[A-Za-z0-9._-]{2,100}\/$/;
  const MARKETPLACE_CREATE = 'https://www.facebook.com/marketplace/create/rental';
  const LISTING_URL = /^https:\/\/www\.facebook\.com\/marketplace\/item\/\d{5,25}\/?/;

  /**
   * A job from CoBunk, checked before anything opens. Only two kinds: fill in a group post, fill in a Marketplace
   * listing. Neither ever presses Post or Publish.
   */
  function jobProblem(job) {
    if (!job || typeof job !== 'object') return 'No job';
    if (typeof job.id !== 'string' || !/^[A-Za-z0-9_-]{4,80}$/.test(job.id)) return 'The job has no id';
    if (job.kind !== 'group' && job.kind !== 'marketplace') return 'Unknown job';
    if (job.kind === 'group' && !GROUP_URL.test(String(job.url || ''))) return 'That is not a Facebook group link';
    if (typeof job.text !== 'string' || !job.text.trim() || job.text.length > 2000) return 'The post must be 1 to 2000 characters';
    if (job.title !== undefined && (typeof job.title !== 'string' || job.title.length > 100)) return 'The title is too long';
    if (job.form !== undefined) {
      const f = job.form;
      if (!f || typeof f !== 'object' || job.kind !== 'marketplace') return 'The form is for Marketplace listings';
      if (f.people !== undefined && !(Number.isInteger(f.people) && f.people >= 1 && f.people <= 20)) return 'People living here: 1 to 20';
      if (f.address !== undefined && (typeof f.address !== 'string' || !f.address.trim() || f.address.length > 200)) return 'The address must be 1 to 200 characters';
      if (f.bedrooms !== undefined && !(Number.isInteger(f.bedrooms) && f.bedrooms >= 1 && f.bedrooms <= 20)) return 'Bedrooms: 1 to 20';
    }
    const images = job.images || [];
    if (!Array.isArray(images) || images.length > 10) return 'Up to 10 photos';
    for (const im of images) {
      if (!im || typeof im.base64 !== 'string' || !/^image\/(?:jpeg|png|webp|gif)$/.test(String(im.type)) || im.base64.length > 11_000_000) return 'Photos must be images under 8 MB';
    }
    return null;
  }

  /** The helper's own pace, on top of CoBunk's: a gap between fills and a daily cap, kept in this Chrome. */
  const MIN_GAP_MS = 3 * 60_000;
  const DAY_CAP = 15;
  function paceProblem(pace, now) {
    const p = pace || {};
    const day = new Date(now).toISOString().slice(0, 10);
    if (p.halted) return `Stopped: ${p.halted}. Press Resume in CoBunk once Facebook is fine.`;
    if (p.day === day && (p.count || 0) >= DAY_CAP) return `The helper has filled in ${DAY_CAP} today. More tomorrow.`;
    if (p.lastAt && now - p.lastAt < MIN_GAP_MS) return `Wait ${Math.ceil((MIN_GAP_MS - (now - p.lastAt)) / 60_000)} more minutes. Going slowly keeps the account safe.`;
    return null;
  }
  function paceAfter(pace, now) {
    const p = pace || {};
    const day = new Date(now).toISOString().slice(0, 10);
    return { ...p, day, count: (p.day === day ? p.count || 0 : 0) + 1, lastAt: now };
  }

  root.CoBunkFbRules = {
    norm, detectBlock, isLoginPage, isPendingApproval, LABELS, labelIs, labelStarts, fieldOf, toggleOf, snippetOf, jobProblem, paceProblem, paceAfter,
    GROUP_URL, MARKETPLACE_CREATE, LISTING_URL, MIN_GAP_MS, DAY_CAP,
  };
})(globalThis);
