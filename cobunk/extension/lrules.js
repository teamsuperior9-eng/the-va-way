/*
 * CoBunk helper, LinkedIn part: the pure rules (on top of common.js), shared by the background worker, the LinkedIn
 * page script (linkedin.js) and the tests (src/lib/linkedin-helper-rules.test.ts). Sets globalThis.CoBunkLinkedInRules.
 *
 * The Open Door, Chapter 4.4: before you call a hospital or agency, search LinkedIn for "[Hospital name] discharge
 * planner" (and homeless housing navigator, housing navigator, caseworker), and write down each name and title. The
 * helper opens those searches from CoBunk's Referral network, and saves the one person you click, with their name,
 * title, workplace and profile link, to that place. Chapter 4.6: Email 1 is the intro message to each one; the helper
 * can write it into a LinkedIn message box you opened, word for word. You press Send.
 *
 * Never on its own: no paging through results, no visiting profiles in the background, no bulk saving. It never
 * presses Send, Connect or Follow, and it never touches the sign-in page or the password.
 */
(function (root) {
  'use strict';
  const C = root.CoBunkCommon;
  const { norm, fillScript } = C;

  // ---- stopping ------------------------------------------------------------------------------------------------

  /** Words that mean LinkedIn is warning, limiting, restricting or checking this account. Stops until Resume. */
  const BLOCK_PATTERNS = [
    /let['’]s do a quick (?:security )?check/i,
    /quick security check/i,
    /security verification/i,
    /(?:your account|we['’]ve|we have)(?: has been| have)? (?:temporarily )?restricted/i,
    /account (?:is |has been )?(?:temporarily )?(?:restricted|suspended|locked)/i,
    /weekly invitation limit/i,
    /commercial use limit/i,
    /(?:you['’]ve |you have )?reached the (?:monthly |weekly )?limit for (?:profile )?searches/i,
    /unusual activity (?:on|from) (?:your|this) account/i,
    /verify (?:it['’]s you|your identity)/i,
    /prove you['’]re not a robot|are you a (?:human|robot)\b/i,
  ];
  function detectBlock(text, title) {
    const t = `${String(title || '')}\n${String(text || '').slice(0, 20000)}`;
    for (const re of BLOCK_PATTERNS) {
      const m = t.match(re);
      if (m) return m[0].replace(/\s+/g, ' ');
    }
    return null;
  }

  // ---- what page this is ---------------------------------------------------------------------------------------

  const HOST = 'www.linkedin.com';
  const isLinkedIn = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && (u.hostname === HOST || u.hostname === 'linkedin.com'); } catch { return false; } };

  /**
   * "search" (people search results), "profile" (someone's profile), "signin" (sign-in, checkpoint or the wall
   * LinkedIn shows when you're signed out), "private" (messages, invitations, settings), or "other".
   */
  function pageKind(url) {
    let u;
    try { u = new URL(url); } catch { return 'other'; }
    if (!isLinkedIn(u.href)) return 'other';
    const p = u.pathname;
    if (/^\/(?:login|checkpoint|authwall|uas|signup|reg|start\/join)(?:[/-]|$)/i.test(p)) return 'signin';
    if (/^\/(?:messaging|mynetwork\/invitation[a-z-]*|psettings|mypreferences|settings|notifications|premium|jobs\/application)(?:\/|$)/i.test(p)) return 'private';
    if (/^\/search\/results\/people\/?$/.test(p)) return 'search';
    if (/^\/in\/[^/]+\/?$/.test(p)) return 'profile';
    return 'other';
  }

  /** A profile's own link, with no tracking bits. Keeps the case: LinkedIn's member ids (ACoAA…) need it. */
  function profileUrl(href) {
    let u;
    try { u = new URL(href, `https://${HOST}/`); } catch { return null; }
    if (!isLinkedIn(u.href)) return null;
    const m = u.pathname.match(/^\/in\/([^/?#]{2,100})\/?/);
    return m ? `https://${HOST}/in/${m[1]}/` : null;
  }
  /** The same person, whatever the case or tracking. */
  const profileKey = (href) => { const p = profileUrl(href); return p ? p.toLowerCase() : null; };

  // ---- the book's searches (Chapter 4.4) -----------------------------------------------------------------------

  /** "Titles to search", as the book's table lists them. */
  const TITLES = ['discharge planner', 'homeless housing navigator', 'housing navigator', 'caseworker'];
  const searchUrl = (query) => `https://${HOST}/search/results/people/?keywords=${encodeURIComponent(String(query || '').trim())}&origin=GLOBAL_SEARCH_HEADER`;
  /** "[Hospital name] discharge planner" and the others, for one place. */
  const queriesFor = (place) => {
    const name = String(place || '').replace(/\s+/g, ' ').trim();
    return name ? TITLES.map((t) => ({ title: t, query: `${name} ${t}`, url: searchUrl(`${name} ${t}`) })) : [];
  };
  function isSearchUrl(url) {
    if (pageKind(url) !== 'search') return false;
    const k = new URL(url).searchParams.get('keywords');
    return !!(k && k.trim().length >= 3 && k.length <= 200);
  }

  // ---- reading a person ----------------------------------------------------------------------------------------

  /** "Lindsey Brown, LMSW 🏡" → "Lindsey Brown". Drops credentials after a comma, pronouns and emoji. */
  function cleanName(raw) {
    let n = String(raw || '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '');
    n = n.replace(/\((?:she|he|they)\/[a-z/]+\)/gi, '').split(/,|\s[|·–-]\s/)[0];
    return n.replace(/\s+/g, ' ').trim().slice(0, 100);
  }
  /** "Lindsey" from "Dr. Lindsey Brown". Empty when it doesn't look like a first name. */
  function firstName(name) {
    const parts = cleanName(name).split(' ').filter((p) => !/^(?:dr|mr|mrs|ms|mx)\.?$/i.test(p));
    const f = parts[0] || '';
    return /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’-]{1,24}$/.test(f) ? f : '';
  }
  /**
   * "Discharge Planner at Baptist Health | RN, BSN" → title "Discharge Planner", workplace "Baptist Health".
   * "Housing Navigator - Salvation Army" counts too. With no "at", the headline is the title.
   */
  function splitHeadline(raw) {
    const h = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!h) return { title: '', workplace: '' };
    const first = h.split(/\s[|•·]\s|\s\|\s?/)[0].trim();
    let m = first.match(/^(.{2,120}?)\s+(?:at|@)\s+(.{2,120})$/i);
    if (!m) m = first.match(/^(.{2,120}?)\s+[-–—]\s+(.{2,120})$/);
    if (m) return { title: m[1].trim(), workplace: m[2].replace(/[,;].*$/, '').trim() };
    return { title: first.slice(0, 120), workplace: '' };
  }

  const NOISE = [
    /^view .{0,120}profile$/i,
    /^[•·]?\s*(?:1st|2nd|3rd\+?)(?:\s+degree connection)?$/i,
    /degree connection$/i,
    /^(?:connect|message|follow|following|pending|invite|send inmail|more)$/i,
    /^status is /i,
    /mutual connection/i,
    /followers?$/i,
    /^(?:premium|open to work|hiring)$/i,
    /^[•·]$/,
  ];
  /**
   * One result card on a people search, as linkedin.js reads it: { url, lines: [the card's lines of text] }.
   * LinkedIn writes the name twice (one for screen readers); the "Current:" line, when it's there, wins.
   */
  function parseResult(snap) {
    const s = snap || {};
    const url = profileUrl(s.url || '');
    if (!url) return null;
    const lines = [];
    for (const raw of s.lines || []) {
      const l = String(raw || '').replace(/\s+/g, ' ').trim();
      if (!l || NOISE.some((re) => re.test(l)) || lines.includes(l)) continue;
      lines.push(l);
    }
    const name = cleanName(s.name || lines[0]);
    if (!name || name.length < 2 || /^linkedin member$/i.test(name)) return null;
    const rest = lines.filter((l) => cleanName(l) !== name && l !== s.name);
    const current = rest.find((l) => /^current:\s/i.test(l));
    const headline = rest.find((l) => !/^(?:current|past|summary|skills):\s/i.test(l)) || '';
    const location = rest.filter((l) => l !== headline && !/^(?:current|past|summary|skills):\s/i.test(l))[0] || '';
    const fromCurrent = current ? splitHeadline(current.replace(/^current:\s*/i, '')) : { title: '', workplace: '' };
    const fromHead = splitHeadline(headline);
    return {
      url, name, firstName: firstName(name), headline: headline.slice(0, 200),
      title: (fromCurrent.workplace ? fromCurrent.title : fromHead.title || fromCurrent.title).slice(0, 120),
      workplace: (fromCurrent.workplace || fromHead.workplace).slice(0, 120),
      location: location.slice(0, 80),
    };
  }
  /** A profile page: { url, name, headline, company (LinkedIn's "Current company: …"), location }. */
  function parseProfile(snap) {
    const s = snap || {};
    const url = profileUrl(s.url || '');
    const name = cleanName(s.name);
    if (!url || !name) return null;
    const head = splitHeadline(s.headline);
    const company = String(s.company || '').replace(/^current company:\s*/i, '').replace(/\.\s*click to skip.*$/i, '').trim();
    return {
      url, name, firstName: firstName(name), headline: String(s.headline || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      title: head.title.slice(0, 120), workplace: (company || head.workplace).slice(0, 120), location: String(s.location || '').trim().slice(0, 80),
    };
  }

  /** The place this person most likely works at, from CoBunk's list: their workplace names it, or it names theirs. */
  function matchPlace(places, workplace) {
    const w = norm(workplace);
    if (!w) return null;
    const list = (places || []).filter((p) => p && p.id && p.name);
    return list.find((p) => norm(p.name) === w) || list.find((p) => { const n = norm(p.name); return n.length >= 4 && (w.includes(n) || n.includes(w)); }) || null;
  }

  // ---- Email 1 (Chapter 4.6) -----------------------------------------------------------------------------------

  /**
   * Email 1, word for word, with Brandi's brackets filled: their first name, your name, your city, your phone and
   * website. Her note to you after the greeting ("(if you know the first name)") is for you, not them, so it goes;
   * when the first name isn't known, the bracket stays for you to fill. Brackets CoBunk can't know (who you've
   * placed, from which org) stay too, and are listed.
   */
  function fillEmail1(template, person, vars) {
    const v = vars || {};
    const t = String(template || '').replace(/(\[first name\],?)\s*\(if you know the first name\)/i, '$1');
    return fillScript(t, { ...v, ownerName: (person && person.firstName) || '' });
  }

  /** The only button the helper ever presses on LinkedIn: "Message", which opens an empty message box. */
  const mayPress = (label) => /^message$/i.test(String(label || '').trim());
  /** Buttons it never presses. */
  const isSendLike = (label) => /^(?:send|send now|connect|follow|invite|send invitation|send without a note|add a note|post|submit)$/i.test(String(label || '').trim());
  /** LinkedIn's connection note holds 300 characters; Email 1 does not fit. */
  const NOTE_MAX = 300;

  // ---- jobs from CoBunk ----------------------------------------------------------------------------------------

  function jobProblem(job) {
    if (!job || typeof job !== 'object') return 'No job';
    if (typeof job.id !== 'string' || !/^[A-Za-z0-9_-]{4,80}$/.test(job.id)) return 'The job has no id';
    if (job.agencyId != null && (typeof job.agencyId !== 'string' || job.agencyId.length > 60)) return 'Unknown place';
    if (job.agencyName != null && (typeof job.agencyName !== 'string' || job.agencyName.length > 160)) return 'Unknown place';
    if (job.kind === 'li-search') return isSearchUrl(job.url) ? null : 'That is not a LinkedIn people search';
    if (job.kind === 'li-open') return pageKind(job.url) === 'profile' ? null : 'That is not a LinkedIn profile link';
    return 'Unknown job';
  }

  /**
   * The helper's own pace on LinkedIn. Searches it opens: 30 seconds apart, 30 a day. Contacts saved: 8 seconds
   * apart, 40 a day. Intro messages filled in: 90 seconds apart, 10 a day.
   */
  const CAPS = {
    open: { gapMs: 30_000, day: 30, word: 'opened' },
    save: { gapMs: 8_000, day: 40, word: 'saved' },
    message: { gapMs: 90_000, day: 10, word: 'filled in' },
  };
  const { paceProblem, paceAfter, leftToday } = C.pacer(CAPS, 'LinkedIn');

  root.CoBunkLinkedInRules = {
    norm, detectBlock, isLinkedIn, pageKind, profileUrl, profileKey, TITLES, searchUrl, queriesFor, isSearchUrl, cleanName, firstName, splitHeadline,
    parseResult, parseProfile, matchPlace, fillEmail1, mayPress, isSendLike, NOTE_MAX, jobProblem, paceProblem, paceAfter, leftToday, CAPS,
  };
})(globalThis);
