/*
 * CoBunk helper on zillow.com: a small CoBunk panel in the corner of Zillow's listing and search pages.
 *
 * It follows The Open Door, Chapter 3.1 and 3.2:
 *   - Save to Leads: reads the listing on screen (address, rent, beds, baths, size, who listed it) and adds it to
 *     CoBunk Leads. On a search page it saves the homes in the results. Listings already in Leads are skipped.
 *   - Fill in the landlord message: opens Zillow's message box and puts in Brandi's landlord script, word for word.
 *     You read it and press Send yourself. When Zillow says it went, CoBunk marks the lead messaged (it counts in today's owners).
 *
 * It acts only when you press one of its buttons (or press a button in CoBunk). It never presses Send, never opens
 * your Zillow messages or account pages, and never reads a password box. Zillow's "Press & Hold" check stops it and
 * asks you to do the hold yourself; once the page is normal again it carries on by itself. Any other block ("Access
 * denied", a limit) stops it until someone presses Resume in CoBunk.
 */
(function () {
  'use strict';
  if (globalThis.__cobunkZillow) return;
  globalThis.__cobunkZillow = true;
  const R = globalThis.CoBunkZillowRules;
  if (!R) return;
  const isPrivate = () => R.isPrivatePath(location.href);

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pause = (lo, hi) => sleep(lo + Math.random() * (hi - lo));
  async function waitFor(fn, timeoutMs, everyMs = 400) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      try { const v = fn(); if (v) return v; } catch { /* keep waiting */ }
      await sleep(everyMs);
    }
    return null;
  }
  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
  };
  const ask = (msg) => new Promise((resolve) => {
    try { chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; resolve(r || null); }); } catch { resolve(null); }
  });
  const pageText = () => (document.body ? document.body.innerText : '');

  // ---- reading the page ----------------------------------------------------------------------------------------

  /** Zillow's own page data, schema.org data and the visible text. Never the value of any input box. */
  function snapshot() {
    const nd = document.getElementById('__NEXT_DATA__');
    return {
      url: location.href,
      title: document.title,
      nextData: nd ? nd.textContent : '',
      ldJson: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).slice(0, 8),
      text: pageText().slice(0, 60000),
      ogImage: (document.querySelector('meta[property="og:image"]') || {}).content || '',
      cards: [...document.querySelectorAll('article[data-testid="property-card"], article[data-test="property-card"]')].slice(0, 120).map((a) => ({
        id: a.id,
        href: (a.querySelector('a[href*="/homedetails/"], a[href*="_zpid"], a[href]') || {}).href || '',
        label: a.getAttribute('aria-label') || (a.querySelector('address') || {}).innerText || '',
        text: (a.innerText || '').slice(0, 600),
      })),
    };
  }

  function checkStop() {
    const hasBox = !!document.getElementById('px-captcha') || !!document.querySelector('#px-captcha-wrapper, iframe[src*="captcha"]');
    const b = R.detectBlock(pageText(), document.title);
    if (R.isCaptchaPage(location.href, hasBox) || b) return `Zillow showed "${b || 'Press & Hold to confirm you are a human'}"`;
    return null;
  }

  // ---- the panel -----------------------------------------------------------------------------------------------

  let host = null;
  let ui = null;
  let state = { halted: null, human: false, connected: false, filters: null };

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
    .facts { color: #e7efee; }
    .miss { color: #ffd45e; font-size: 12.5px; }
    .ok { color: #8fe3bd; font-size: 12.5px; }
    .note { color: #bcd2cf; font-size: 12px; }
    .msg { background: rgba(255,255,255,.08); border-radius: 8px; padding: 7px 9px; font-size: 12.5px; }
    .msg.err { background: rgba(240,106,93,.18); }
    button.b { all: unset; box-sizing: border-box; text-align: center; cursor: pointer; border-radius: 9px; padding: 8px 10px; font-weight: 700; background: #ffd45e; color: #14252e; }
    button.b.sec { background: rgba(255,255,255,.12); color: #fff; }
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
    const dot = el('span', 'dot');
    const name = el('span', 'name', 'CoBunk');
    const x = el('button', 'x', '–');
    x.setAttribute('aria-label', 'Make the CoBunk panel smaller');
    head.append(dot, name, x);
    const body = el('div', 'body');
    box.append(head, body);
    shadow.append(style, box);
    const toggle = () => { box.classList.toggle('min'); x.textContent = box.classList.contains('min') ? '+' : '–'; };
    head.addEventListener('click', (e) => { if (e.target === head || e.target === name || e.target === dot) toggle(); });
    x.addEventListener('click', toggle);
    document.documentElement.appendChild(host);
    ui = { box, dot, body };
  }

  let lastMsg = null;
  function say(text, err) { lastMsg = text ? { text, err: !!err } : null; render(); }

  function render() {
    const kind = R.pageKind(location.href);
    if (kind === 'other' && !state.halted) { if (host) host.remove(); host = null; return; }
    mount();
    const { body, dot } = ui;
    body.textContent = '';
    dot.className = `dot${state.halted ? ' stop' : state.connected ? '' : ' off'}`;
    if (state.halted && state.human) {
      body.append(el('div', 'msg', R.HUMAN_NOTE));
      watchHuman();
      return;
    }
    if (state.halted) {
      body.append(el('div', 'msg err', `Stopped: ${state.halted}. Press Resume in CoBunk (Leads › What to look for) once Zillow is fine.`));
      return;
    }
    const s = snapshot();
    if (kind === 'listing') {
      const l = R.parseListing(s);
      if (!l) { body.append(el('div', 'note', 'CoBunk could not read this listing yet. Scroll down, then press Save again.')); }
      else {
        const facts = [l.beds && `${l.beds} bd`, l.baths && `${l.baths} ba`, l.sqft && `${l.sqft.toLocaleString('en-US')} sq ft`, l.rent && `$${l.rent.toLocaleString('en-US')}/mo`].filter(Boolean).join(' · ');
        body.append(el('div', 'facts', [l.address, facts].filter(Boolean).join(' · ')));
        body.append(el('div', l.who === 'owner' ? 'ok' : 'miss', l.who === 'owner' ? (l.whoWords || 'Listed by property owner') : l.who === 'manager' ? `${l.whoWords || 'Listed by a property manager'}. The book says message owners only.` : 'Scroll down to see who listed it.'));
        const misses = R.courseMisses(l, state.filters).filter((m) => !/property manager/.test(m));
        if (misses.length) body.append(el('div', 'miss', `Misses the search: ${misses.join('; ')}.`));
        const save = el('button', 'b sec', 'Save to Leads');
        save.addEventListener('click', () => saveListings([l], save));
        const fill = el('button', 'b', 'Fill in the landlord message');
        fill.addEventListener('click', () => fillHere(l, fill));
        body.append(save, fill);
      }
    } else if (kind === 'search') {
      const all = R.parseSearch(s).filter((l) => l.address);
      const fits = all.filter((l) => R.courseMisses(l, state.filters).length === 0);
      body.append(el('div', 'facts', `${all.length} homes on this page. ${fits.length} make the cut on size, type and rent.`));
      body.append(el('div', 'note', 'Saved from here, CoBunk doesn\'t know yet who listed each one. Open each before you message it.'));
      const save = el('button', 'b', fits.length ? `Save the ${fits.length} that make the cut` : 'Nothing here makes the cut');
      if (!fits.length) save.disabled = true;
      save.addEventListener('click', () => saveListings(fits, save));
      body.append(save);
    } else if (kind === 'building') {
      body.append(el('div', 'miss', 'This is an apartment community. The book looks for houses listed by a single owner.'));
    }
    if (!state.connected) body.append(el('div', 'note', 'Open CoBunk in another tab so saves go straight into Leads. Until then they wait in the helper.'));
    if (lastMsg) body.append(el('div', `msg${lastMsg.err ? ' err' : ''}`, lastMsg.text));
  }

  async function refresh() {
    if (isPrivate()) { if (host) host.remove(); host = null; return; }
    const stop = checkStop();
    if (stop) { await ask({ type: 'z-block', detail: stop }); }
    let r = await ask({ type: 'z-hello' });
    // The person did the Press & Hold and Zillow is back: carry on.
    if (!stop && r && r.halted && r.human) { await ask({ type: 'z-clear' }); r = await ask({ type: 'z-hello' }); }
    if (r) state = { halted: r.halted || null, human: !!r.human, connected: !!r.connected, filters: r.filters || null };
    render();
  }

  /** While Zillow's Press & Hold is up, looks every 2 seconds for the page to be normal again. Never touches the check. */
  let humanTimer = null;
  function watchHuman() {
    if (humanTimer) return;
    humanTimer = setInterval(() => {
      if (!(state.halted && state.human)) { clearInterval(humanTimer); humanTimer = null; return; }
      if (!checkStop()) { clearInterval(humanTimer); humanTimer = null; refresh(); }
    }, 2000);
  }

  // ---- Save to Leads -------------------------------------------------------------------------------------------

  async function saveListings(list, btn) {
    if (btn) btn.disabled = true;
    say('Saving to CoBunk…');
    const r = await ask({ type: 'z-save', listings: list });
    if (!r) say('The helper did not answer. Reload this page.', true);
    else if (r.refused) say(r.refused, true);
    else if (r.queued) say(`Waiting for CoBunk: ${list.length === 1 ? 'it goes' : 'they go'} into Leads when you open CoBunk.`);
    else say(r.detail || 'Saved.', r.outcome === 'failed');
    if (btn) btn.disabled = false;
  }

  // ---- the landlord message ------------------------------------------------------------------------------------

  function labelOf(e) {
    let label = e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.getAttribute('name') || '';
    if (e.id) { const l = document.querySelector(`label[for="${CSS.escape(e.id)}"]`); if (l) label = `${l.innerText} ${label}`; }
    if (!label) { const l = e.closest('label'); if (l) label = (l.innerText || '').split('\n')[0]; }
    if (e.getAttribute('aria-labelledby')) { const l = document.getElementById(e.getAttribute('aria-labelledby').split(' ')[0]); if (l) label = `${l.innerText} ${label}`; }
    return label.trim();
  }
  function messageBox() {
    const boxes = [...document.querySelectorAll('textarea')].filter((t) => visible(t) && !t.closest('[data-cobunk-helper]'));
    return boxes.find((t) => R.contactField(labelOf(t)) === 'message') || (boxes.length === 1 ? boxes[0] : null);
  }
  const buttonInfo = (b) => ({
    label: (b.getAttribute('aria-label') || b.innerText || b.textContent || '').trim(),
    type: (b.getAttribute('type') || (b.tagName === 'BUTTON' && b.closest('form') ? 'submit' : '')).toLowerCase(),
    inFormWithMessage: !!(b.closest('form') && b.closest('form').querySelector('textarea')),
    href: b.tagName === 'A' ? b.href : '',
  });
  const buttons = () => [...document.querySelectorAll('button, a[role="button"], [role="button"]')].filter((b) => visible(b) && !b.closest('[data-cobunk-helper]'));

  /** Opening the message box is like a person clicking "Ask a question". Never used on Send. */
  function open(b) {
    b.scrollIntoView({ block: 'center' });
    b.click();
  }
  function setNativeValue(e, value) {
    const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    e.focus();
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(e, value);
    e.dispatchEvent(new Event('input', { bubbles: true }));
    e.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function outline(b, note) {
    const tipId = 'cobunk-zillow-tip';
    if (b) { b.style.outline = '3px solid #e8a33d'; b.style.outlineOffset = '3px'; b.scrollIntoView({ block: 'center' }); }
    document.getElementById(tipId)?.remove();
    const tip = document.createElement('div');
    tip.id = tipId;
    tip.textContent = note;
    Object.assign(tip.style, { position: 'fixed', zIndex: 2147483647, left: '50%', top: '14px', transform: 'translateX(-50%)', background: '#14252e', color: '#fff', padding: '10px 14px', borderRadius: '10px', font: '600 14px system-ui, sans-serif', boxShadow: '0 6px 24px rgba(0,0,0,.25)', maxWidth: '520px', textAlign: 'center' });
    document.body.appendChild(tip);
    setTimeout(() => tip.remove(), 30_000);
  }

  /** Puts the text in Zillow's message box and outlines Send. Returns { outcome, detail }. */
  async function fillForm(text) {
    const stop = checkStop();
    if (stop) return { outcome: 'blocked', detail: stop };
    let box = messageBox();
    if (!box) {
      const opener = buttons().find((b) => R.isSafeOpener(buttonInfo(b)));
      if (!opener) return { outcome: 'failed', detail: 'Could not find "Ask a question" or "Contact" on this listing. Open the message box yourself, then press Fill in again.' };
      open(opener);
      await pause(900, 1600);
      box = await waitFor(messageBox, 10000);
    }
    const stopAfter = checkStop();
    if (stopAfter) return { outcome: 'blocked', detail: stopAfter };
    if (!box) return { outcome: 'failed', detail: 'The message box did not open. Open it yourself, then press Fill in again.' };
    await pause(400, 900);
    setNativeValue(box, text);
    await sleep(500);
    if (R.norm(box.value) !== R.norm(text)) return { outcome: 'failed', detail: 'The message did not go into Zillow\'s box. Paste it yourself.' };
    const scope = box.closest('form, [role="dialog"]') || document;
    const send = [...scope.querySelectorAll('button, [role="button"]')].filter(visible).find((b) => R.isSendLabel(buttonInfo(b).label));
    outline(send, 'CoBunk filled in the landlord script. Read it, then press Send yourself.');
    return { outcome: 'ready', detail: 'Filled in. Read it and press Send on Zillow.' };
  }

  /** Waits up to 20 minutes for the person to press Send (Zillow says it went) or close the box. Never presses anything. */
  async function watchSend(text) {
    const want = R.norm(text).slice(0, 40);
    const stillThere = () => { const b = messageBox(); return b && R.norm(b.value).startsWith(want); };
    const end = Date.now() + 20 * 60_000;
    while (Date.now() < end) {
      const stop = checkStop();
      if (stop) return { outcome: 'blocked', detail: stop };
      if (R.isSentConfirmation(pageText())) return { outcome: 'sent', detail: 'Zillow says your message was sent' };
      if (!stillThere()) break;
      await sleep(1500);
    }
    if (stillThere()) return { outcome: 'open', detail: 'The message is still waiting for you to press Send' };
    await pause(1500, 2500);
    if (R.isSentConfirmation(pageText())) return { outcome: 'sent', detail: 'Zillow says your message was sent' };
    return { outcome: 'closed', detail: 'The message box closed. CoBunk could not see Zillow say it was sent' };
  }

  let filling = false;
  async function fillHere(l, btn) {
    if (filling) return;
    filling = true;
    if (btn) btn.disabled = true;
    try {
      const go = await ask({ type: 'z-fill-ask', listing: l });
      if (!go) return say('The helper did not answer. Reload this page.', true);
      if (go.refused) return say(go.refused, true);
      const r = await fillForm(go.text);
      if (r.outcome === 'blocked') { await ask({ type: 'z-block', detail: r.detail }); await refresh(); return; }
      say(r.detail, r.outcome !== 'ready');
      if (r.outcome !== 'ready') return;
      const done = await watchSend(go.text);
      if (done.outcome === 'blocked') { await ask({ type: 'z-block', detail: done.detail }); await refresh(); return; }
      await ask({ type: 'z-messaged', listing: l, text: go.text, outcome: done.outcome });
      say(done.outcome === 'sent' ? "Sent. CoBunk marks this lead messaged and counts it in today's owners." : done.outcome === 'closed' ? 'If you sent it, press "I sent it" on the lead in CoBunk.' : done.detail, done.outcome === 'open');
    } finally {
      filling = false;
      if (btn) btn.disabled = false;
    }
  }

  // ---- jobs from CoBunk (the background worker opened this tab for one) ----------------------------------------

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || typeof msg.type !== 'string') return false;
    if (msg.type === 'z-ping') { reply({ ok: true, url: location.href }); return false; }
    if (isPrivate()) { reply({ outcome: 'refused', detail: 'The helper does not work on Zillow messages or account pages' }); return false; }
    if (msg.type === 'z-read') {
      const stop = checkStop();
      reply(stop ? { blocked: stop } : { listing: R.parseListing(snapshot()) });
      return false;
    }
    if (msg.type === 'z-fill') { fillForm(msg.text).then(reply); return true; }
    if (msg.type === 'z-watch') { watchSend(msg.text).then(reply); return true; }
    if (msg.type === 'z-state') { state = { ...state, ...msg.state }; render(); return false; }
    return false;
  });

  // Zillow is a single-page app: re-read when the address changes.
  let lastUrl = location.href;
  setInterval(() => {
    if (location.href !== lastUrl) { lastUrl = location.href; lastMsg = null; refresh(); }
  }, 1200);
  refresh();
})();
