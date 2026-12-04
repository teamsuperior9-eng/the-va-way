/*
 * CoBunk helper: rules every site shares (Zillow, Craigslist…). A classic script that sets globalThis.CoBunkCommon,
 * loaded before each site's rules in the service worker, in the site's tabs, and in the tests.
 */
(function (root) {
  'use strict';

  const norm = (s) => String(s || '').toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const num = (v) => {
    if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : undefined;
    const m = String(v || '').replace(/,/g, '').match(/\d+(?:\.\d+)?/);
    const x = m ? Number(m[0]) : NaN;
    return Number.isFinite(x) && x > 0 ? x : undefined;
  };

  /**
   * Brandi's placeholders, filled from the listing and the company. The script itself stays word for word: only a
   * bracketed placeholder (or her "YOUR NAME HERE" style) is swapped, and one with no value is left as it is so the
   * person sees it before sending.
   */
  const PLACEHOLDERS = [
    [/\[(?:owner['’]?s|landlord['’]?s|homeowner['’]?s) (?:first )?name\]/gi, 'ownerName'],
    [/\[first name\]/gi, 'ownerName'],
    [/\[your full name\]|\[your name\]|\byour name here\b|\byour name\b(?= *$)/gim, 'yourName'],
    [/\[(?:your )?(?:organization|organisation|company|business)(?: name)?\]|\borganization name here\b|\bname of organization\b/gi, 'company'],
    [/\[your contact info\]|\[your phone\]|\[phone\]/gi, 'contact'],
    [/\[website or profile\]|\[your website\]|\[website\]/gi, 'website'],
    [/\[address or neighborhood\]|\[property address\]|\[address\]/gi, 'address'],
    [/\[city\/neighborhood\]|\[city\]|\[neighborhood\]/gi, 'city'],
  ];
  function fillScript(template, vars) {
    const v = vars || {};
    const missing = [];
    let text = String(template || '');
    for (const [re, key] of PLACEHOLDERS) {
      text = text.replace(re, (m) => {
        const val = String(v[key] || '').trim();
        if (val) return val;
        if (!missing.includes(m)) missing.push(m);
        return m;
      });
    }
    // Any other bracketed placeholder is left for the person, and named.
    for (const m of text.match(/\[[^\]\n]{2,80}\]/g) || []) if (!missing.includes(m)) missing.push(m);
    return { text, missing };
  }

  /**
   * A site's own pace, kept in this Chrome: per kind of action, a gap and a daily cap.
   * caps: { kind: { gapMs, day, word } }. site: "Zillow", "Craigslist"… for the messages.
   */
  function pacer(caps, site) {
    const dayOf = (now) => new Date(now).toISOString().slice(0, 10);
    function paceProblem(pace, now, kind) {
      const p = pace || {};
      const cap = caps[kind];
      if (p.halted) return `Stopped: ${p.halted}. Press Resume in CoBunk once ${site} is fine.`;
      if (!cap) return 'Unknown action';
      const k = p[kind] || {};
      if (k.day === dayOf(now) && (k.count || 0) >= cap.day) return `The helper has ${cap.word} ${cap.day} on ${site} today. More tomorrow.`;
      if (cap.gapMs && k.lastAt && now - k.lastAt < cap.gapMs) {
        const s = Math.ceil((cap.gapMs - (now - k.lastAt)) / 1000);
        return `Wait ${s >= 120 ? `${Math.ceil(s / 60)} more minutes` : `${s} more seconds`}. Going slowly keeps your ${site} account safe.`;
      }
      return null;
    }
    function paceAfter(pace, now, kind, n = 1) {
      const p = pace || {};
      const k = p[kind] || {};
      return { ...p, [kind]: { day: dayOf(now), count: (k.day === dayOf(now) ? k.count || 0 : 0) + n, lastAt: now } };
    }
    function leftToday(pace, now, kind) {
      const cap = caps[kind];
      if (!cap) return 0;
      const k = (pace || {})[kind] || {};
      return Math.max(0, cap.day - (k.day === dayOf(now) ? k.count || 0 : 0));
    }
    return { paceProblem, paceAfter, leftToday };
  }

  root.CoBunkCommon = { norm, num, fillScript, pacer };
})(globalThis);
