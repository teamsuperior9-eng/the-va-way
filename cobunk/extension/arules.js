/*
 * CoBunk helper: the pure rules for the jobs CoBunk's server hands out (core.js runs them, actions.js does the page
 * work). A classic script that sets globalThis.CoBunkJobRules, so it works in the service worker, in a Facebook tab
 * and in the tests (src/lib/helper-jobs-rules.test.ts).
 *
 * Facebook's page text is read in English. Anything not recognised counts as "not sure", never as success.
 */
(function (root) {
  'use strict';

  const KINDS = ['profile', 'search', 'import', 'check', 'post', 'thread', 'join', 'answers', 'cancel', 'leave', 'watch', 'reply', 'notifs'];
  /** Jobs that press something people see. The server's /submit must say yes first, once. */
  const PRESSES = ['post', 'thread', 'answers', 'reply'];

  const GROUP = /^https:\/\/www\.facebook\.com\/groups\/([A-Za-z0-9._-]{2,100})\/$/;
  const FB_POST = /^https:\/\/www\.facebook\.com\/[^?#]{3,300}$/;

  /** A job from the server, checked again before anything opens. */
  function jobProblem(j) {
    if (!j || typeof j !== 'object') return 'No job';
    if (typeof j.id !== 'string' || !/^[A-Za-z0-9_-]{4,80}$/.test(j.id)) return 'The job has no id';
    if (!KINDS.includes(j.kind)) return 'This helper doesn\'t know that job. Load the new one.';
    const p = j.payload || {};
    if (['check', 'post', 'thread', 'join', 'answers', 'cancel', 'leave'].includes(j.kind) && !GROUP.test(String(p.url || ''))) return 'That is not a Facebook group link';
    if ((j.kind === 'watch' || j.kind === 'reply') && !FB_POST.test(String(p.postUrl || ''))) return 'That is not a Facebook post link';
    if (j.kind === 'search' && !String(p.query || '').trim()) return 'Nothing to search for';
    if ((j.kind === 'post' || j.kind === 'thread' || j.kind === 'reply') && (typeof p.text !== 'string' || !p.text.trim() || p.text.length > 2000)) return 'The words must be 1 to 2000 characters';
    for (const im of j.photos || []) {
      if (!im || typeof im.base64 !== 'string' || !/^image\/(?:jpeg|png|webp|gif)$/.test(String(im.type)) || im.base64.length > 11_000_000) return 'Photos must be images under 8 MB';
    }
    return null;
  }

  /**
   * Before a job runs: was it marked pressed on this computer already? Then it may be up on Facebook. It's never run
   * again; the server is told "maybe sent" so someone looks.
   */
  function startDecision(marks, jobId) {
    return marks && marks[`pressed:${jobId}`] ? 'maybeSent' : 'run';
  }

  /** a > b, for "1.10.0"-style versions. */
  function newer(a, b) {
    const pa = String(a || '0').split('.').map((x) => parseInt(x, 10) || 0);
    const pb = String(b || '0').split('.').map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0;
    }
    return false;
  }

  /** The group's link from any link inside it, or null (a post, the About page, a member list…). */
  function groupOf(href) {
    const m = /^https:\/\/(?:www\.|m\.|web\.)?facebook\.com\/groups\/([A-Za-z0-9._-]{2,100})(?:[/?#]|$)/.exec(String(href || ''));
    if (!m || /^(?:feed|discover|joins|create|search|notifications?)$/i.test(m[1])) return null;
    return `https://www.facebook.com/groups/${m[1]}/`;
  }

  /** "12K" → 12000, "1.2M" → 1200000, "845" → 845. */
  function count(s) {
    const m = /([\d.,]+)\s*([KkMm])?/.exec(String(s || ''));
    if (!m) return null;
    const n = parseFloat(m[1].replace(/,/g, ''));
    if (!isFinite(n)) return null;
    return Math.round(m[2] ? n * (/k/i.test(m[2]) ? 1000 : 1_000_000) : n);
  }

  /** A group card's text in search results or the About page: privacy, members, posts a day. */
  function readGroupFacts(text) {
    const t = String(text || '');
    const privacy = /\bprivate group\b|\bprivate\b/i.test(t) ? 'private' : /\bpublic group\b|\bpublic\b/i.test(t) ? 'public' : null;
    const members = /([\d.,]+\s*[KkMm]?)\s+(?:members|member)\b/.exec(t);
    const perDay = /([\d.,]+\+?)\s+posts? (?:a|per) day/i.exec(t);
    const perWeek = /([\d.,]+\+?)\s+posts? (?:a|per) week/i.exec(t);
    return {
      privacy,
      memberCount: members ? count(members[1]) : null,
      postsPerDay: perDay ? count(perDay[1]) : perWeek ? Math.round((count(perWeek[1]) || 0) / 7) : null,
    };
  }

  /** The group's rules as the admins wrote them, from the About page's text. */
  function readRules(text) {
    const t = String(text || '');
    const m = /(?:group rules from the admins|rules from the admins|group rules)\s*\n([\s\S]{10,3000}?)(?:\n(?:members|activity|recent media|see all|about)\b|$)/i.exec(t);
    return m ? m[1].trim().slice(0, 2000) : '';
  }

  /** Is a post the group's weekly thread (where members comment instead of posting)? */
  function isThreadPost(text) {
    return /\b(?:weekly|monthly|daily)\b[\s\S]{0,40}\b(?:thread|post|promo|promotion|ad|ads|advertis\w*|housing|rentals?|listings?)\b|\b(?:promo|advertis\w*|housing|rentals?|listings?|vendor)\s+thread\b|\bcomment (?:your|below with your) (?:ads?|listings?|rentals?|rooms?)\b/i.test(String(text || ''));
  }

  /** The signed-in profile from Facebook's own page data (CurrentUserInitialData). */
  function readProfile(html) {
    const s = String(html || '');
    const id = /"USER_ID":"(\d{3,25})"/.exec(s) || /"actorID":"(\d{3,25})"/.exec(s);
    if (!id || id[1] === '0') return null;
    const name = /"NAME":"((?:[^"\\]|\\.){1,120})"/.exec(s);
    let n = '';
    if (name) { try { n = JSON.parse(`"${name[1]}"`); } catch { n = name[1]; } }
    return { id: id[1], name: n };
  }

  /** A comment's id from its link ("…?comment_id=123…"), or null. */
  function commentIdOf(href) {
    const m = /[?&](?:reply_comment_id|comment_id)=(\d{3,30})/.exec(String(href || ''));
    return m ? m[1] : null;
  }

  /** A post's own link, with no tracking: groups/…/posts/…, groups/…/permalink/…, or a story link. */
  function postLink(href) {
    const s = String(href || '');
    const g = /^https:\/\/(?:www\.)?facebook\.com\/groups\/([^/?#]+)\/(?:posts|permalink)\/(\d{3,30})/.exec(s);
    if (g) return `https://www.facebook.com/groups/${g[1]}/posts/${g[2]}/`;
    const p = /^https:\/\/(?:www\.)?facebook\.com\/(?:[^/?#]+\/posts\/[^/?#]+|permalink\.php\?story_fbid=\d+&id=\d+)/.exec(s);
    return p ? p[0] : null;
  }

  /** Which button a label is, for the jobs (lower-case, whole label). */
  const BUTTONS = {
    join: ['join group', 'join'],
    joined: ['joined'],
    cancelRequest: ['cancel request'],
    leave: ['leave group'],
    leaveConfirm: ['leave group', 'leave'],
    submit: ['submit'],
    post: ['post'],
    reply: ['reply'],
    moreComments: ['view more comments', 'view previous comments', 'see more comments', 'view more replies'],
  };
  const norm = (s) => String(s || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  function buttonIs(label, kind) {
    const l = norm(String(label || '').split('\n')[0]);
    return (BUTTONS[kind] || []).some((x) => x === l);
  }
  function buttonStarts(label, kind) {
    const l = norm(label);
    return (BUTTONS[kind] || []).some((x) => l.startsWith(x));
  }

  /** After Join: what the page says. */
  function joinState(text) {
    const t = String(text || '');
    if (/\bcancel request\b|\brequest sent\b|\bpending\b[\s\S]{0,30}\brequest\b/i.test(t)) return 'requested';
    if (/\banswer questions\b|\bmembership questions\b|\bparticipant questions\b/i.test(t)) return 'needs_answers';
    if (/\bjoined\b/i.test(t)) return 'joined';
    return null;
  }

  /** The page a job starts on. */
  function startUrl(job) {
    const p = job.payload || {};
    switch (job.kind) {
      case 'profile': return 'https://www.facebook.com/';
      case 'search': return `https://www.facebook.com/search/groups/?q=${encodeURIComponent(p.query)}`;
      case 'import': return 'https://www.facebook.com/groups/joins/?nav_source=tab';
      case 'check': return `${p.url}about/`;
      case 'watch': case 'reply': return p.postUrl;
      case 'notifs': return 'https://www.facebook.com/notifications';
      default: return p.url;
    }
  }

  /** A page a job may move on to: Facebook only. */
  function okGoto(url) {
    return /^https:\/\/www\.facebook\.com\//.test(String(url || ''));
  }

  /** Limits and timing the helper keeps by itself, on top of the server's pace. */
  const TICK_MINUTES = 1;
  const CHECK_EVERY_MS = 20_000;
  const PAGE_WAIT_MAX_MS = 60_000;

  root.CoBunkJobRules = {
    KINDS, PRESSES, GROUP, jobProblem, startDecision, newer, groupOf, count, readGroupFacts, readRules, isThreadPost, readProfile, commentIdOf, postLink,
    BUTTONS, buttonIs, buttonStarts, joinState, startUrl, okGoto, TICK_MINUTES, CHECK_EVERY_MS, PAGE_WAIT_MAX_MS,
  };
})(globalThis);
