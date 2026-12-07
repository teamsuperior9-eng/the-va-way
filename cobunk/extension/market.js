/*
 * CoBunk helper on Facebook Marketplace rentals: a small CoBunk panel in the corner of a rentals search
 * ("3 Bedroom Houses", "Houses for Rent" or a /propertyrentals search).
 *
 * Marketplace's own "House" and bedroom filters let private rooms through, so the panel reads the results as you
 * scroll (each one's title, rent and town) and counts the whole houses that fit your CoBunk search. One press then
 * opens each of those houses in a background tab, one at a time at a person's pace, reads the whole listing (the
 * description behind "See more" and the seller), and closes it. CoBunk's server reads who really lists each one and
 * saves only the owners to Leads › Find leads; a realtor, broker, manager or rental company, or a room, is skipped
 * with the words that gave it away. You open each saved one and message the owner on Facebook yourself.
 *
 * In those background tabs this same script is the reader: it waits for the listing, presses "See more" on the
 * description, and hands the text back. It presses nothing else on Facebook. The panel shows only in your own tabs
 * once this computer is paired with CoBunk, never in the helper's job window.
 */
(function () {
  'use strict';
  if (globalThis.__cobunkMarket) return;
  globalThis.__cobunkMarket = true;
  const R = globalThis.CoBunkMarketRules;
  if (!R) return;

  const ask = (msg) => new Promise((resolve) => {
    try { chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; resolve(r || null); }); } catch { resolve(null); }
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- the reader, in a listing tab the helper opened ----------

  /** The listing's title, from the tab's title ("Marketplace - 3 Beds 2 Baths - House | Facebook"). */
  const itemTitle = () => (/^(?:\(\d+\)\s*)?Marketplace - (.+?) \| Facebook$/.exec(document.title) || [])[1] || '';

  async function readThisListing(id) {
    // Facebook draws the listing after the page loads, and slowly in a tab behind yours (Chrome gives those little
    // time): wait by the clock, not by count, for its description and seller box.
    const until = Date.now() + R.READ_WAIT_MS;
    while (Date.now() < until && !/\nSeller details\n/.test(document.body.innerText)) await sleep(500);
    for (const b of document.querySelectorAll('[role="button"]')) {
      if (b.textContent.trim() === 'See more') { try { b.click(); } catch { /* keep going */ } }
    }
    await sleep(900);
    const r = R.readItem(document.body.innerText, itemTitle());
    await ask({ type: 'm-read', id, text: r.text, seller: r.seller });
  }

  let readerAsked = 0;
  async function readerTick() {
    const id = R.itemId(location.href);
    if (!id || readerAsked > 3) return false;
    readerAsked += 1;
    const r = await ask({ type: 'm-reader' });
    if (r && r.read) { readerAsked = 99; await readThisListing(id); }
    return true;
  }

  // ---------- the panel, on a rentals search ----------

  let host = null;
  let ui = null;
  let hello = null;
  let pageUrl = '';
  let seen = new Map();
  /** id → what happened when it was read: saved, already, agent, room, miss. Kept on this computer between visits. */
  const done = new Map();
  const CHECKED_KEY = 'mchecked';
  let checkedLoaded = false;

  async function loadChecked() {
    try {
      const got = await chrome.storage.local.get([CHECKED_KEY]);
      for (const [id, v] of Object.entries(R.keepChecked(got[CHECKED_KEY], Date.now()))) done.set(id, v.o);
    } catch { /* starts fresh */ }
    checkedLoaded = true;
  }

  async function saveChecked(results) {
    try {
      const now = Date.now();
      const got = await chrome.storage.local.get([CHECKED_KEY]);
      const all = { ...(got[CHECKED_KEY] || {}) };
      for (const v of results) if (v.outcome !== 'unread') all[String(v.id)] = { o: String(v.outcome), t: now };
      await chrome.storage.local.set({ [CHECKED_KEY]: R.keepChecked(all, now) });
    } catch { /* remembered for this visit only */ }
  }
  let note = null;
  let busy = false;
  let stopAsked = false;

  const STYLE = `
    :host { all: initial; }
    .box { position: fixed; right: 18px; bottom: 18px; z-index: 2147483646; width: 300px; background: #14252e; color: #fff; border-radius: 14px; box-shadow: 0 10px 34px rgba(0,0,0,.3); font: 500 13px/1.4 system-ui, -apple-system, Segoe UI, sans-serif; }
    .head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; cursor: pointer; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #3ecf8e; flex: none; }
    .name { font-weight: 700; margin-right: auto; }
    .x { background: none; border: 0; color: #bcd2cf; font: inherit; cursor: pointer; padding: 0 4px; }
    .body { padding: 0 12px 12px; display: flex; flex-direction: column; gap: 8px; }
    .min .body { display: none; }
    .bars { display: flex; height: 8px; border-radius: 99px; overflow: hidden; background: rgba(255,255,255,.1); }
    .bars i { display: block; height: 100%; }
    .fit { background: #3ecf8e; } .room { background: #f06a5d; } .other { background: #ffd45e; }
    .facts { color: #e7efee; }
    .key { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 12px; color: #bcd2cf; }
    .key b { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 4px; }
    .note { color: #bcd2cf; font-size: 12px; }
    .msg { background: rgba(255,255,255,.08); border-radius: 8px; padding: 7px 9px; font-size: 12.5px; }
    .msg.err { background: rgba(240,106,93,.18); }
    .skips { margin: 4px 0 0; padding-left: 16px; font-size: 12px; color: #bcd2cf; }
    .row { display: flex; gap: 6px; }
    button.b { all: unset; box-sizing: border-box; flex: 1; text-align: center; cursor: pointer; border-radius: 9px; padding: 8px 10px; font-weight: 700; background: #ffd45e; color: #14252e; }
    button.b.ghost { flex: none; background: rgba(255,255,255,.12); color: #fff; }
    button.b[disabled] { opacity: .45; cursor: default; }
    button.b:focus-visible, .x:focus-visible { outline: 2px solid #ffd45e; outline-offset: 2px; }
  `;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function mount() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.setAttribute('data-cobunk-helper', '1');
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    const box = el('div', 'box');
    const head = el('div', 'head');
    const name = el('span', 'name', 'CoBunk');
    const x = el('button', 'x', '–');
    x.setAttribute('aria-label', 'Make the CoBunk panel smaller');
    head.append(el('span', 'dot'), name, x);
    const body = el('div', 'body');
    box.append(head, body);
    shadow.append(style, box);
    const toggle = () => { box.classList.toggle('min'); x.textContent = box.classList.contains('min') ? '+' : '–'; };
    head.addEventListener('click', (e) => { if (e.target === head || e.target === name) toggle(); });
    x.addEventListener('click', toggle);
    document.documentElement.appendChild(host);
    ui = { body };
  }

  function unmount() { if (host) host.remove(); host = null; ui = null; }

  /** Reads the result links on screen into `seen` (Marketplace drops them from the page as you scroll on). */
  function read() {
    let added = 0;
    for (const a of document.querySelectorAll('a[href*="/marketplace/item/"][aria-label]')) {
      const l = R.parseCard(a.getAttribute('aria-label'));
      if (l && !seen.has(l.id)) { seen.set(l.id, l); added += 1; }
    }
    return added;
  }

  function render() {
    mount();
    const { body } = ui;
    body.textContent = '';
    const f = hello && hello.filters;
    const t = R.tally([...seen.values()], f);
    const fresh = t.fits.filter((l) => !done.has(l.id));
    if (t.seen) {
      const bars = el('div', 'bars');
      for (const [cls, n] of [['fit', t.fits.length], ['other', t.other], ['room', t.rooms]]) {
        if (!n) continue;
        const i = el('i', cls);
        i.style.width = `${(n / t.seen) * 100}%`;
        bars.append(i);
      }
      body.append(bars);
      const before = t.fits.length - fresh.length;
      body.append(el('div', 'facts', `${t.seen} listings read. ${t.fits.length} ${t.fits.length === 1 ? 'is a whole house that fits' : 'are whole houses that fit'} your search.${before ? ` ${before} checked already.` : ''}`));
      const key = el('div', 'key');
      for (const [cls, label] of [['fit', `${t.fits.length} fit`], ['other', `${t.other} miss the search`], ['room', `${t.rooms} rooms`]]) {
        const s = el('span');
        s.append(el('b', cls), document.createTextNode(label));
        key.append(s);
      }
      body.append(key);
    } else {
      body.append(el('div', 'facts', 'Reading the listings…'));
    }
    if (!busy) body.append(el('div', 'note', 'Scroll down to read more. Facebook adds them as you go.'));
    const n = Math.min(fresh.length, R.READ_MAX);
    const row = el('div', 'row');
    const go = el('button', 'b', busy ? 'Reading…' : n ? `Check ${n === 1 ? 'it' : `the ${n}`} and save the owners` : t.fits.length ? 'All checked' : 'Nothing fits yet');
    if (!n || busy) go.disabled = true;
    go.addEventListener('click', () => checkAndSave(fresh.slice(0, R.READ_MAX)));
    row.append(go);
    if (busy) {
      const stop = el('button', 'b ghost', stopAsked ? 'Stopping…' : 'Stop');
      if (stopAsked) stop.disabled = true;
      stop.addEventListener('click', () => { stopAsked = true; render(); });
      row.append(stop);
    }
    body.append(row);
    if (!busy && n) body.append(el('div', 'note', 'CoBunk opens each one in a tab behind this one, reads the whole listing, and saves only the ones the owner lists.'));
    if (note) {
      const m = el('div', `msg${note.err ? ' err' : ''}`, note.text);
      if (note.skips && note.skips.length) {
        const ul = el('ul', 'skips');
        for (const s of note.skips.slice(0, 6)) ul.append(el('li', null, s));
        m.append(ul);
      }
      body.append(m);
    }
  }

  async function checkAndSave(list) {
    if (!list.length || busy) return;
    busy = true;
    stopAsked = false;
    const read = [];
    const unread = [];
    for (let i = 0; i < list.length && !stopAsked; i += 1) {
      const l = list[i];
      note = { text: `Reading ${i + 1} of ${list.length}: ${l.title}, $${(l.rent || 0).toLocaleString('en-US')}.` };
      render();
      const r = await ask({ type: 'm-look', id: l.id });
      if (r && r.ok && r.text) read.push({ ...l, text: r.text, seller: r.seller || '' });
      else unread.push(l);
      if (i < list.length - 1 && !stopAsked) await sleep(R.pause());
    }
    // The ones that didn't open in time stay unchecked, so the next press tries them again.
    if (!read.length) {
      busy = false;
      note = { text: stopAsked ? 'Stopped. Nothing was saved.' : 'CoBunk couldn\'t open those listings. Try again in a minute.', err: !stopAsked };
      render();
      return;
    }
    note = { text: 'Saving the owners to CoBunk…' };
    render();
    const owners = R.ownersOnly(location.href);
    const r = await ask({ type: 'm-market', listings: read.map((l) => ({ ...l, owners })) });
    busy = false;
    if (r && r.ok) {
      for (const v of r.results || []) if (v.outcome !== 'unread') done.set(String(v.id), String(v.outcome));
      await saveChecked(r.results || []);
      const skips = (r.results || []).filter((v) => v.outcome !== 'saved' && v.outcome !== 'already').map((v) => {
        const l = seen.get(String(v.id));
        return `${l ? l.title : 'A listing'}: ${v.why || 'skipped'}`;
      });
      if (unread.length) skips.push(`${unread.length} didn't open in time. Press the button again to check ${unread.length === 1 ? 'it' : 'them'}.`);
      note = { text: r.message || 'Saved.', skips };
    } else {
      note = { text: (r && r.message) || 'CoBunk didn\'t answer. Try again in a minute.', err: true };
    }
    render();
  }

  async function tick() {
    if (await readerTick()) return;
    const url = location.href;
    if (!R.isRentalsPage(url)) { if (host && !busy) unmount(); pageUrl = ''; return; }
    if (!checkedLoaded) await loadChecked();
    if (url !== pageUrl && !busy) {
      // A new search (Facebook changes the link without loading a page): start over.
      pageUrl = url;
      seen = new Map();
      note = null;
      hello = await ask({ type: 'm-hello' });
    }
    if (!hello || !hello.paired || hello.helperTab) { if (host) unmount(); return; }
    if (read() || !host) render();
  }

  tick();
  setInterval(tick, 2000);
})();
