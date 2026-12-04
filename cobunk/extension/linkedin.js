/*
 * CoBunk helper on linkedin.com (The Open Door, Chapter 4.4).
 *
 * On a people search, each result gets a small "Save to CoBunk" button. On a profile, a CoBunk panel in the corner
 * has "Save to Referral network". Only the person you click is saved: name, title, workplace and profile link, to
 * the place you picked (the one you opened the search from in CoBunk, by default).
 *
 * LinkedIn is only for finding who to ask for. Email 1 and every follow-up go by email, call or text from CoBunk.
 *
 * It never presses a button on LinkedIn (no Message, Send, Connect or Follow), never pages through results or opens profiles by itself, and never runs
 * on the sign-in, messages or settings pages (manifest.json). Any LinkedIn warning, limit or security check stops
 * LinkedIn work until someone presses Resume in CoBunk.
 */
(function () {
  'use strict';
  if (globalThis.__cobunkLinkedIn) return;
  globalThis.__cobunkLinkedIn = true;
  const R = globalThis.CoBunkLinkedInRules;
  if (!R) return;

  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };
  const ask = (msg) => new Promise((resolve) => {
    try { chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; resolve(r || null); }); } catch { resolve(null); }
  });

  /** LinkedIn's warnings show in dialogs, banners and the page title; a profile's own words are not read. */
  function checkStop() {
    const kind = R.pageKind(location.href);
    if (kind === 'signin') return 'LinkedIn asked you to sign in';
    const bits = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="alert"], .artdeco-modal, .artdeco-toast-item, .search-reusables__no-results, .search-results__cluster-bottom-banner')].map((e) => e.innerText).join('\n');
    const b = R.detectBlock(bits, document.title);
    return b ? `LinkedIn said "${b}"` : null;
  }
  async function stopIfWarned() {
    const why = checkStop();
    if (!why) return false;
    await ask({ type: 'l-block', detail: why });
    state.halted = why;
    say(`Stopped: ${why}. Check LinkedIn, then press Resume in CoBunk.`, true);
    return true;
  }

  // ---- reading people ------------------------------------------------------------------------------------------

  /** Result cards on a people search: the list item around each profile link in the results. */
  function resultCards() {
    const main = document.querySelector('main') || document.body;
    const out = [];
    for (const a of main.querySelectorAll('a[href*="/in/"]')) {
      if (!R.profileUrl(a.href)) continue;
      const card = a.closest('li') || a.closest('[data-chameleon-result-urn]') || a.closest('div.entity-result');
      if (card && !out.includes(card) && main.contains(card)) out.push(card);
    }
    return out;
  }
  function readCard(card) {
    const link = [...card.querySelectorAll('a[href*="/in/"]')].find((a) => R.profileUrl(a.href));
    const named = link && (link.querySelector('span[aria-hidden="true"]') || link);
    return R.parseResult({ url: link ? link.href : '', name: named ? named.innerText : '', lines: String(card.innerText || '').split('\n') });
  }
  function readProfile() {
    const main = document.querySelector('main') || document.body;
    const h1 = main.querySelector('h1');
    const top = h1 ? (h1.closest('section') || main) : main;
    const headline = top.querySelector('.text-body-medium') || [...top.querySelectorAll('div')].find((d) => d.children.length === 0 && d.innerText.trim().length > 3 && d !== h1);
    const company = top.querySelector('button[aria-label^="Current company"], a[aria-label^="Current company"]');
    const loc = top.querySelector('.text-body-small.inline');
    return R.parseProfile({ url: location.href, name: h1 ? h1.innerText : '', headline: headline ? headline.innerText : '', company: company ? company.getAttribute('aria-label') : '', location: loc ? loc.innerText : '' });
  }

  // ---- the panel -----------------------------------------------------------------------------------------------

  let host = null;
  let ui = null;
  let state = { halted: null, connected: false, places: [], place: null };
  let lastMsg = null;
  let working = false;
  let shown = false;
  const STYLE = `
    :host { all: initial; }
    .box { position: fixed; right: 18px; bottom: 18px; z-index: 2147483646; width: 300px; background: #14252e; color: #fff; border-radius: 14px; box-shadow: 0 10px 34px rgba(0,0,0,.3); font: 500 13px/1.4 system-ui, -apple-system, Segoe UI, sans-serif; }
    .head { display: flex; align-items: center; gap: 8px; padding: 10px 12px; cursor: pointer; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: #3ecf8e; flex: none; }
    .dot.off { background: #e8a33d; } .dot.stop { background: #f06a5d; }
    .name { font-weight: 700; margin-right: auto; }
    .x { background: none; border: 0; color: #bcd2cf; font: inherit; cursor: pointer; padding: 0 4px; }
    .body { padding: 0 12px 12px; display: flex; flex-direction: column; gap: 8px; }
    .min .body { display: none; }
    .facts { color: #e7efee; } .miss { color: #ffd45e; font-size: 12.5px; } .note { color: #bcd2cf; font-size: 12px; }
    .msg { background: rgba(255,255,255,.08); border-radius: 8px; padding: 7px 9px; font-size: 12.5px; } .msg.err { background: rgba(240,106,93,.18); }
    label { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: #bcd2cf; }
    select { font: inherit; color: #14252e; border-radius: 7px; padding: 5px; border: 0; }
    .row { display: flex; gap: 6px; }
    button.b { all: unset; box-sizing: border-box; flex: 1; text-align: center; cursor: pointer; border-radius: 9px; padding: 8px 10px; font-weight: 700; background: #ffd45e; color: #14252e; }
    button.b.sec { background: rgba(255,255,255,.12); color: #fff; }
    button.b[disabled] { opacity: .45; cursor: default; }
    button.b:focus-visible, .x:focus-visible, select:focus-visible { outline: 2px solid #ffd45e; outline-offset: 2px; }
  `;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function mount() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.setAttribute('data-cobunk-helper', '1');
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = el('style');
    style.textContent = STYLE;
    const box = el('div', 'box');
    const head = el('div', 'head');
    const dot = el('span', 'dot');
    const name = el('span', 'name', 'CoBunk');
    const x = el('button', 'x', '–');
    x.setAttribute('aria-label', 'Make the CoBunk panel smaller');
    head.append(dot, name, x);
    const body = el('div', 'body');
    box.append(head, body);
    shadow.append(style, box);
    const toggle = () => { box.classList.toggle('min'); x.textContent = box.classList.contains('min') ? '+' : '–'; };
    head.addEventListener('click', (e) => { if (e.target !== x) toggle(); });
    x.addEventListener('click', toggle);
    document.documentElement.appendChild(host);
    ui = { dot, body };
  }
  function say(text, err) { lastMsg = text ? { text, err: !!err } : null; render(); }

  function placeSelect() {
    const wrap = el('label', null, 'Save to this place in your Referral network');
    const sel = el('select');
    sel.append(el('option', null, state.places.length ? 'Pick the place they work at' : 'Add the place in CoBunk first'));
    sel.firstChild.value = '';
    for (const p of state.places) { const o = el('option', null, p.name); o.value = p.id; sel.append(o); }
    sel.value = state.place || '';
    sel.addEventListener('change', () => { state.place = sel.value || null; ask({ type: 'l-place', agencyId: state.place }); });
    wrap.append(sel);
    return wrap;
  }

  function render() {
    const kind = R.pageKind(location.href);
    if (kind !== 'search' && kind !== 'profile') { if (host) host.remove(); host = null; return; }
    mount();
    const { body, dot } = ui;
    body.textContent = '';
    dot.className = `dot${state.halted ? ' stop' : state.connected ? '' : ' off'}`;
    if (state.halted) {
      body.append(el('div', 'msg err', `Stopped: ${state.halted}. Check LinkedIn, then press Resume in CoBunk (Referral network).`));
      return;
    }
    body.append(placeSelect());
    if (kind === 'search') {
      body.append(el('div', 'note', 'Press "Save to CoBunk" on the people you want. Only those are saved. CoBunk never opens their profiles or the next page by itself.'));
    } else {
      const p = readProfile();
      shown = !!p;
      body.append(el('div', 'facts', p ? [p.name, [p.title, p.workplace].filter(Boolean).join(' at ')].filter(Boolean).join(' · ') : 'Reading this profile…'));
      const row = el('div', 'row');
      const save = el('button', 'b', 'Save to Referral network');
      save.disabled = working || !p;
      save.addEventListener('click', () => p && savePerson(p));
      row.append(save);
      body.append(row);
      body.append(el('div', 'note', 'Reach them by email, call or text from CoBunk, not on LinkedIn.'));
    }
    if (!state.connected) body.append(el('div', 'note', 'Open CoBunk in a tab so saves go straight in. Until then they wait in the helper.'));
    if (lastMsg) body.append(el('div', lastMsg.err ? 'msg err' : 'msg', lastMsg.text));
  }

  // ---- buttons on search results -------------------------------------------------------------------------------

  function decorate() {
    if (R.pageKind(location.href) !== 'search' || state.halted) {
      for (const b of document.querySelectorAll('button[data-cobunk-save]')) b.remove();
      return;
    }
    for (const card of resultCards()) {
      if (card.querySelector('button[data-cobunk-save]')) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-cobunk-save', '1');
      b.textContent = 'Save to CoBunk';
      Object.assign(b.style, { margin: '6px 0 4px', padding: '4px 12px', borderRadius: '14px', border: '1px solid #0f5e4d', background: '#e6f4ee', color: '#0f5e4d', font: '600 13px system-ui, sans-serif', cursor: 'pointer' });
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const p = readCard(card);
        if (!p) { b.textContent = 'Could not read this one'; return; }
        savePerson(p, b);
      });
      card.appendChild(b);
    }
  }

  // ---- actions -------------------------------------------------------------------------------------------------

  async function savePerson(p, button) {
    if (working) return;
    if (await stopIfWarned()) return;
    working = true;
    if (button) button.textContent = 'Saving…';
    say(`Saving ${p.name}…`);
    const r = await ask({ type: 'l-save', person: p, agencyId: state.place });
    working = false;
    const text = !r ? 'The helper did not answer. Reload this page.' : r.refused ? r.refused : r.queued ? `${p.name} is saved in the helper. It goes into CoBunk the next time CoBunk is open.` : r.detail || 'Saved.';
    const bad = !r || !!r.refused || r.outcome === 'skipped' || r.outcome === 'failed';
    if (button) button.textContent = bad ? 'Not saved' : r.outcome === 'already' ? 'Already in CoBunk' : 'Saved to CoBunk';
    say(text, bad);
  }

  // ---- talking to the helper -----------------------------------------------------------------------------------

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg) return false;
    if (msg.type === 'l-ping') { reply({ ok: true, kind: R.pageKind(location.href) }); return false; }
    if (msg.type === 'l-state') {
      state = { ...state, ...msg.state };
      render();
      decorate();
      return false;
    }
    return false;
  });

  async function hello() {
    const r = await ask({ type: 'l-hello' });
    if (r) state = { ...state, halted: r.halted || null, connected: !!r.connected, places: Array.isArray(r.places) ? r.places : [], place: state.place || r.place || null };
    // In the helper's own window, a warning stops LinkedIn work straight away; elsewhere, before any action.
    if (r && r.helper && !state.halted) await stopIfWarned();
    render();
    decorate();
  }

  // LinkedIn changes pages without reloading: look again when the address or the results change.
  let lastUrl = location.href;
  let timer = null;
  const again = () => { clearTimeout(timer); timer = setTimeout(() => { if (location.href !== lastUrl) { lastUrl = location.href; lastMsg = null; shown = false; hello(); } else { decorate(); if (!shown && R.pageKind(location.href) === 'profile') render(); } }, 600); };
  new MutationObserver(again).observe(document.documentElement, { childList: true, subtree: true });
  hello();
})();
