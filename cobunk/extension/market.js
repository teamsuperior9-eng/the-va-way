/*
 * CoBunk helper on Facebook Marketplace rental searches: a small CoBunk panel in the corner.
 *
 * Marketplace's own "House" and bedroom filters let private rooms through, so the panel reads the results as you
 * scroll (each one's title, rent and town), counts the whole houses that fit your CoBunk search, and saves those to
 * Leads › Find leads in one press. You open each one and message the owner on Facebook yourself.
 *
 * It reads only the result links on the page and presses nothing on Facebook. It shows only in your own tabs once
 * this computer is paired with CoBunk, never in the helper's job window.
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

  let host = null;
  let ui = null;
  let hello = null;
  let pageUrl = '';
  let seen = new Map();
  let saved = new Set();
  let note = null;
  let busy = false;

  const STYLE = `
    :host { all: initial; }
    .box { position: fixed; right: 18px; bottom: 18px; z-index: 2147483646; width: 290px; background: #14252e; color: #fff; border-radius: 14px; box-shadow: 0 10px 34px rgba(0,0,0,.3); font: 500 13px/1.4 system-ui, -apple-system, Segoe UI, sans-serif; }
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
    button.b { all: unset; box-sizing: border-box; text-align: center; cursor: pointer; border-radius: 9px; padding: 8px 10px; font-weight: 700; background: #ffd45e; color: #14252e; }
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
    const fresh = t.fits.filter((l) => !saved.has(l.id));
    if (t.seen) {
      const bars = el('div', 'bars');
      for (const [cls, n] of [['fit', t.fits.length], ['other', t.other], ['room', t.rooms]]) {
        if (!n) continue;
        const i = el('i', cls);
        i.style.width = `${(n / t.seen) * 100}%`;
        bars.append(i);
      }
      body.append(bars);
      body.append(el('div', 'facts', `${t.seen} listings read. ${t.fits.length} ${t.fits.length === 1 ? 'is a whole house that fits' : 'are whole houses that fit'} your search.`));
      const key = el('div', 'key');
      for (const [cls, label] of [['fit', `${t.fits.length} fit`], ['other', `${t.other} miss the search`], ['room', `${t.rooms} rooms`]]) {
        const s = el('span');
        const b = el('b', cls);
        s.append(b, document.createTextNode(label));
        key.append(s);
      }
      body.append(key);
    } else {
      body.append(el('div', 'facts', 'Reading the listings…'));
    }
    body.append(el('div', 'note', 'Scroll down to read more. Facebook adds them as you go.'));
    // The book messages owners only: with "Private owners" on in CoBunk, Marketplace's own owners filter must be on too.
    const needOwners = !(f && f.ownersOnly === false) && !R.ownersOnly(location.href);
    const save = el('button', 'b', needOwners ? 'Turn on owners only first' : fresh.length ? `Save ${fresh.length === 1 ? 'it' : `the ${fresh.length}`} to Leads` : t.fits.length ? 'All saved' : 'Nothing fits yet');
    if (needOwners || !fresh.length || busy) save.disabled = true;
    save.addEventListener('click', () => saveFits(fresh));
    body.append(save);
    if (needOwners) body.append(el('div', 'note', 'Your CoBunk search is private owners only. Turn on "Listings from individuals only" in Facebook\'s filters, then save.'));
    if (note) body.append(el('div', `msg${note.err ? ' err' : ''}`, note.text));
  }

  async function saveFits(list) {
    if (!list.length || busy) return;
    busy = true;
    note = { text: 'Saving to CoBunk…' };
    render();
    const owners = R.ownersOnly(location.href);
    const r = await ask({ type: 'm-market', listings: list.slice(0, 40).map((l) => ({ ...l, owners })) });
    busy = false;
    if (r && r.ok) list.slice(0, 40).forEach((l) => saved.add(l.id));
    note = { text: (r && r.message) || 'CoBunk didn\'t answer. Try again in a minute.', err: !(r && r.ok) };
    render();
  }

  async function tick() {
    const url = location.href;
    if (!R.isRentalsPage(url)) { if (host) unmount(); pageUrl = ''; return; }
    if (url !== pageUrl) {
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
