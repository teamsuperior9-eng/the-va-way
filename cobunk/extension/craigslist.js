/*
 * CoBunk helper on craigslist.org.
 *
 * On a housing listing (Chapter 3.2), a small CoBunk panel in the corner:
 *   - Save to Leads: the address or area, rent, beds, baths, size, link and who posted it. Saved once.
 *   - Fill in the reply: opens Craigslist's reply, then its email links (your default mail app, Gmail, Outlook,
 *     Yahoo, AOL) open with Brandi's outreach script for landlords outside Zillow already written in, word for word.
 *     You pick your email and press Send there. Then press "Yes, I sent it" and it counts in your 20 on 20.
 *
 * On the posting form (Chapter 5.5), only when CoBunk started a room post: picks housing offered › rooms & shares,
 * fills in the title, rent, description and room details, and adds the photos on the images step. You check it, add
 * your contact details and press continue and publish yourself.
 *
 * It never presses send, publish, or the form's continue, and never opens the sign-in or account pages. Any block,
 * flag or verification page stops Craigslist work until someone presses Resume in CoBunk.
 */
(function () {
  'use strict';
  if (globalThis.__cobunkCraigslist) return;
  globalThis.__cobunkCraigslist = true;
  const R = globalThis.CoBunkCraigslistRules;
  if (!R) return;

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
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };
  const ask = (msg) => new Promise((resolve) => {
    try { chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; resolve(r || null); }); } catch { resolve(null); }
  });
  const pageText = () => (document.body ? document.body.innerText : '');
  const hasCaptcha = () => !!document.querySelector('.h-captcha, iframe[src*="hcaptcha"], iframe[src*="captcha"], #captcha');

  function checkStop() {
    const b = R.detectBlock(pageText(), document.title);
    return b ? `Craigslist said "${b}"` : null;
  }

  function tip(note) {
    document.getElementById('cobunk-cl-tip')?.remove();
    const t = document.createElement('div');
    t.id = 'cobunk-cl-tip';
    t.textContent = note;
    Object.assign(t.style, { position: 'fixed', zIndex: 2147483647, left: '50%', top: '14px', transform: 'translateX(-50%)', background: '#14252e', color: '#fff', padding: '10px 14px', borderRadius: '10px', font: '600 14px system-ui, sans-serif', boxShadow: '0 6px 24px rgba(0,0,0,.25)', maxWidth: '560px', textAlign: 'center' });
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 45_000);
  }
  function outline(el, note) {
    if (el) { el.style.outline = '3px solid #e8a33d'; el.style.outlineOffset = '3px'; el.scrollIntoView({ block: 'center' }); }
    if (note) tip(note);
  }

  // ---- reading a listing ---------------------------------------------------------------------------------------

  function snapshot() {
    const q = (s) => document.querySelector(s);
    const contact = q('.reply-contact-name');
    return {
      url: location.href,
      title: document.title,
      titleText: (q('#titletextonly') || {}).innerText || '',
      area: ((q('.postingtitletext small') || {}).innerText || '').trim(),
      price: (q('.postingtitletext .price') || q('.price') || {}).innerText || '',
      attrs: [...document.querySelectorAll('.attrgroup .attr, .attrgroup span')].map((e) => e.innerText),
      body: ((q('#postingbody') || {}).innerText || '').replace(/^QR Code Link to This Post\s*/i, '').slice(0, 8000),
      contactName: contact ? contact.innerText.replace(/^contact name:\s*/i, '') : '',
      replyHref: (q('button.reply-button') || { getAttribute: () => '' }).getAttribute('data-href') || '',
      mapAddress: ((q('.mapaddress') || {}).innerText || '').trim(),
      ldJson: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).slice(0, 6),
      ogImage: (q('meta[property="og:image"]') || {}).content || '',
    };
  }

  // ---- the panel -----------------------------------------------------------------------------------------------

  let host = null;
  let ui = null;
  let state = { halted: null, connected: false, filters: null };
  let lastMsg = null;
  let askSent = false;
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
    .facts { color: #e7efee; } .miss { color: #ffd45e; font-size: 12.5px; } .ok { color: #8fe3bd; font-size: 12.5px; } .note { color: #bcd2cf; font-size: 12px; }
    .msg { background: rgba(255,255,255,.08); border-radius: 8px; padding: 7px 9px; font-size: 12.5px; } .msg.err { background: rgba(240,106,93,.18); }
    .row { display: flex; gap: 6px; }
    button.b { all: unset; box-sizing: border-box; flex: 1; text-align: center; cursor: pointer; border-radius: 9px; padding: 8px 10px; font-weight: 700; background: #ffd45e; color: #14252e; }
    button.b.sec { background: rgba(255,255,255,.12); color: #fff; }
    button.b[disabled] { opacity: .45; cursor: default; }
    button.b:focus-visible, .x:focus-visible { outline: 2px solid #ffd45e; outline-offset: 2px; }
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

  function render() {
    if (R.pageKind(location.href) !== 'listing') { if (host) host.remove(); host = null; return; }
    mount();
    const { body, dot } = ui;
    body.textContent = '';
    dot.className = `dot${state.halted ? ' stop' : state.connected ? '' : ' off'}`;
    if (state.halted) { body.append(el('div', 'msg err', `Stopped: ${state.halted}. Press Resume in CoBunk once Craigslist is fine.`)); return; }
    const l = R.parseListing(snapshot());
    const facts = [l.beds && `${l.beds} br`, l.baths && `${l.baths} ba`, l.sqft && `${l.sqft.toLocaleString('en-US')} sq ft`, l.rent && `$${l.rent.toLocaleString('en-US')}/mo`].filter(Boolean).join(' · ');
    body.append(el('div', 'facts', [l.address || l.area, facts].filter(Boolean).join(' · ')));
    body.append(el('div', l.who === 'owner' ? 'ok' : 'miss', l.who === 'owner' ? `Owner: ${l.whoWords}` : l.who === 'manager' ? `${l.whoWords}. The book messages owners first.` : (l.poster ? `Posted by ${l.poster}` : 'Press Fill in the reply to see who posted it.')));
    const misses = R.courseMisses(l, state.filters).filter((m) => !/manager/.test(m));
    if (misses.length) body.append(el('div', 'miss', `Misses the search: ${misses.join('; ')}.`));
    const save = el('button', 'b sec', 'Save to Leads');
    save.addEventListener('click', () => saveListing(save));
    const fill = el('button', 'b', 'Fill in the reply');
    fill.addEventListener('click', () => fillReply(fill));
    body.append(save, fill);
    if (askSent) {
      body.append(el('div', 'note', 'Sent it from your email?'));
      const row = el('div', 'row');
      const yes = el('button', 'b', 'Yes, I sent it');
      const no = el('button', 'b sec', 'Not yet');
      yes.addEventListener('click', async () => {
        askSent = false;
        const r = await ask({ type: 'c-messaged', listing: R.parseListing(snapshot()) });
        say(r && r.detail ? r.detail : r && r.queued ? 'Logged. It goes into Leads when you open CoBunk.' : 'Logged.', !r);
      });
      no.addEventListener('click', () => { askSent = false; render(); });
      row.append(yes, no);
      body.append(row);
    }
    if (!state.connected) body.append(el('div', 'note', 'Open CoBunk in another tab so saves go straight into Leads. Until then they wait in the helper.'));
    if (lastMsg) body.append(el('div', `msg${lastMsg.err ? ' err' : ''}`, lastMsg.text));
  }

  async function refresh() {
    if (R.isPrivate(location.href)) { if (host) host.remove(); host = null; return; }
    const stop = checkStop();
    if (stop) await ask({ type: 'c-block', detail: stop });
    const r = await ask({ type: 'c-hello' });
    if (r) state = { halted: r.halted || null, connected: !!r.connected, filters: r.filters || null };
    render();
  }

  async function saveListing(btn) {
    btn.disabled = true;
    say('Saving to CoBunk…');
    const r = await ask({ type: 'c-save', listings: [R.parseListing(snapshot())] });
    if (!r) say('The helper did not answer. Reload this page.', true);
    else if (r.refused) say(r.refused, true);
    else if (r.queued) say('Waiting for CoBunk: it goes into Leads when you open CoBunk.');
    else say(r.detail || 'Saved.', r.outcome === 'failed');
  }

  /** Opens the reply and puts the message into Craigslist's email links. Never sends anything. */
  async function fillReply(btn) {
    btn.disabled = true;
    try {
      let stop = checkStop();
      if (stop) { await ask({ type: 'c-block', detail: stop }); return refresh(); }
      if (!visible(document.querySelector('.reply-options'))) {
        const opener = document.querySelector('button.reply-button');
        if (!opener) return say('Could not find Craigslist\'s reply button on this listing.', true);
        opener.click();
        await pause(800, 1400);
        const opened = await waitFor(() => visible(document.querySelector('.reply-options')) || hasCaptcha(), 10000);
        if (!opened) return say('The reply did not open. Press reply on the listing yourself, then press Fill in again.', true);
      }
      if (hasCaptcha() && !visible(document.querySelector('.reply-options'))) return say('Craigslist wants you to confirm you\'re a person. Do that yourself, then press Fill in again.', true);
      const listing = R.parseListing(snapshot());
      const go = await ask({ type: 'c-fill-ask', listing });
      if (!go) return say('The helper did not answer. Reload this page.', true);
      if (go.refused) return say(go.refused, true);
      let section = document.querySelector('.reply-content-email');
      if (!visible(section)) {
        const head = [...document.querySelectorAll('.reply-option-header')].find((b) => /email/i.test(b.innerText));
        if (!head) return say('This poster takes calls or texts only. The script is copied: send it as a text yourself.', false);
        head.click();
        section = await waitFor(() => { const s = document.querySelector('.reply-content-email'); return visible(s) ? s : null; }, 10000);
      }
      stop = checkStop();
      if (stop) { await ask({ type: 'c-block', detail: stop }); return refresh(); }
      if (!section) return say(hasCaptcha() ? 'Craigslist wants you to confirm you\'re a person. Do that yourself, then press Fill in again.' : 'The email choices did not open. Press email on the listing yourself, then Fill in again.', true);
      let n = 0;
      for (const a of section.querySelectorAll('a[href]')) {
        const href = R.withMessage(a.getAttribute('href'), go.subject, go.text);
        if (href) { a.setAttribute('href', href); n++; }
      }
      try { await navigator.clipboard.writeText(go.text); } catch { /* the links carry it anyway */ }
      if (!n) return say('Craigslist\'s email links looked different. The script is copied: paste it into your email.', true);
      outline(section, 'CoBunk put the landlord script into these email links. Pick your email, read it, and press Send there.');
      askSent = true;
      say(go.missing && go.missing.length ? `Filled in. Before you send, fill in: ${go.missing.join(', ')}.` : 'Filled in. Pick your email below the reply button and press Send there.');
    } finally {
      btn.disabled = false;
    }
  }

  // ---- the posting form (a job from CoBunk; background.js calls c-step after each page load) --------------------

  function setNative(e, value) {
    if (e.type === 'checkbox') { if (e.checked !== !!value) e.click(); return; }
    const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : e.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(e, value);
    e.dispatchEvent(new Event('input', { bubbles: true }));
    e.dispatchEvent(new Event('change', { bubbles: true }));
    // Craigslist dresses its selects up (jQuery UI). Its own select is what it submits; keep the shown one in step.
    if (e.tagName === 'SELECT' && e.id) {
      const shown = document.getElementById(`${e.id}-button`);
      const opt = e.options[e.selectedIndex];
      const label = shown && shown.querySelector('.ui-selectmenu-text');
      if (label && opt) label.textContent = opt.text;
    }
  }

  async function pick(valueOrLabel) {
    const radios = [...document.querySelectorAll('form.picker input[type="radio"]')];
    const r = radios.find((x) => x.value === valueOrLabel) || radios.find((x) => R.norm((x.closest('label') || {}).innerText || '').startsWith(R.norm(valueOrLabel)));
    if (!r) return false;
    r.click();
    await pause(500, 1000);
    const go = [...document.querySelectorAll('form.picker button')].find((b) => R.mayPress('type', b.innerText) || R.mayPress('category', b.innerText));
    if (go) go.click();
    return true;
  }

  function filesOf(images) {
    return (images || []).map((im) => {
      const bin = atob(im.base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new File([bytes], im.name || 'photo.jpg', { type: im.type });
    });
  }

  async function step(job) {
    const stop = checkStop();
    if (stop) return { outcome: 'blocked', detail: stop };
    const where = R.postStep(location.href, pageText());
    if (hasCaptcha()) return { outcome: 'blocked', step: where, detail: 'Craigslist asked to verify you\'re a person' };
    if (where === 'type') return (await pick('ho')) ? { step: where, outcome: 'moving' } : { step: where, outcome: 'yours', detail: 'Pick "housing offered" and press continue.' };
    if (where === 'category') return (await pick('18') || await pick('rooms & shares')) ? { step: where, outcome: 'moving' } : { step: where, outcome: 'yours', detail: 'Pick "rooms & shares" and press continue.' };
    if (where === 'subarea') { tip('Pick your part of town and press continue. CoBunk fills in the rest.'); return { step: where, outcome: 'yours', detail: 'Pick your part of town on Craigslist' }; }
    if (where === 'edit') {
      if (job.skipFill) return { step: where, outcome: 'yours' };
      await waitFor(() => document.querySelector('#PostingTitle'), 15000);
      const fields = R.postFields(job);
      const done = [];
      for (const [name, value] of Object.entries(fields)) {
        const e = document.querySelector(`[name="${CSS.escape(name)}"]`);
        if (!e || e.type === 'password' || e.type === 'email' || /mail|phone|contact/i.test(name)) continue;
        e.focus();
        setNative(e, value);
        done.push(name);
        await pause(250, 600);
      }
      const go = [...document.querySelectorAll('button')].find((b) => /^continue$/i.test(b.innerText.trim()));
      outline(go, 'CoBunk filled in the room. Check it, add your email and contact details, then press continue yourself.');
      return { step: where, outcome: 'ready', filled: done, detail: 'Filled in. Check it, add your contact details and press continue on Craigslist.' };
    }
    if (where === 'map') { outline([...document.querySelectorAll('button')].find((b) => /^continue$/i.test(b.innerText.trim())), 'Check the map spot (the area, not the exact house), then press continue.'); return { step: where, outcome: 'yours' }; }
    if (where === 'images') {
      if (job.skipPhotos || !(job.images && job.images.length)) {
        outline([...document.querySelectorAll('button')].find((b) => /done with images/i.test(b.innerText)), 'Add or check the photos, then press "done with images".');
        return { step: where, outcome: 'yours' };
      }
      const input = await waitFor(() => document.querySelector('input[type="file"]'), 10000);
      if (!input) return { step: where, outcome: 'yours', detail: 'Add the photos yourself' };
      const dt = new DataTransfer();
      filesOf(job.images).forEach((f) => dt.items.add(f));
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await pause(3000 + job.images.length * 1200, 5000 + job.images.length * 1500);
      outline([...document.querySelectorAll('button')].find((b) => /done with images/i.test(b.innerText)), 'CoBunk added the photos. Check them, then press "done with images".');
      return { step: where, outcome: 'yours', photos: job.images.length };
    }
    if (where === 'preview') {
      outline([...document.querySelectorAll('button')].find((b) => /^publish$/i.test(b.innerText.trim())), 'Read your post. When it looks right, press publish yourself.');
      return { step: where, outcome: 'yours' };
    }
    if (where === 'posted') {
      const link = [...document.querySelectorAll('a[href]')].map((a) => a.href).find((h) => R.pageKind(h) === 'listing');
      return { step: where, outcome: 'posted', url: link || '' };
    }
    if (where === 'email') return { step: where, outcome: 'pending', detail: 'Craigslist emailed you a link to publish the post. Open it from your email.' };
    return { step: where, outcome: 'yours' };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || typeof msg.type !== 'string') return false;
    if (msg.type === 'c-ping') { reply({ ok: true, url: location.href }); return false; }
    if (R.isPrivate(location.href)) { reply({ outcome: 'refused', detail: 'The helper does not work on Craigslist sign-in or account pages' }); return false; }
    if (msg.type === 'c-step') { step(msg.job || {}).then(reply, (err) => reply({ outcome: 'failed', detail: `Helper error: ${String((err && err.message) || err).slice(0, 160)}` })); return true; }
    if (msg.type === 'c-state') { state = { ...state, ...msg.state }; render(); return false; }
    return false;
  });

  refresh();
})();
