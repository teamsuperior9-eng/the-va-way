/*
 * CoBunk Facebook helper: what it does inside the Facebook tab. Injected by background.js after rules.js; the
 * background then calls globalThis.CoBunkFill.fill(job) and, once the person has had the chance to press Post,
 * CoBunkFill.watch(job).
 *
 * The helper fills in. The person publishes. It opens a group's post box, adds the photos and the text, and
 * outlines the Post button. On Marketplace it fills in the "Property for rent" fields it recognises, as the book
 * lists them (For rent, House, Private room in a shared property on, people, price, furnished, the public address
 * with Keep rental address private on), and outlines
 * Next / Publish. It never presses Post, Publish, Join or Send, and never comments or messages anyone.
 *
 * Facebook's page has no stable ids, so every step finds controls by their visible or ARIA label and waits for
 * them. Any sign that Facebook is limiting the account returns "blocked", and CoBunk stops all Facebook work
 * until someone presses Resume.
 */
(function (root) {
  'use strict';
  const R = root.CoBunkFbRules;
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
  const labelOf = (el) => (el.getAttribute('aria-label') || el.innerText || el.textContent || '').trim();
  const clickables = (scope) => [...(scope || document).querySelectorAll('[role="button"], button, [tabindex="0"]')].filter(visible);
  const findByLabel = (scope, kind, mode = 'is') => clickables(scope).find((el) => (mode === 'is' ? R.labelIs(labelOf(el), kind) : R.labelStarts(labelOf(el), kind))) || null;
  const pageText = () => (document.body ? document.body.innerText : '');
  const openDialogs = () => [...document.querySelectorAll('[role="dialog"]')].filter(visible);

  /** Opening a box is like a person clicking into it. Used only on "Write something…" and form fields, never on Post. */
  function open(el) {
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  /** Shows the person which button is theirs to press. */
  function outline(el, note) {
    if (!el) return;
    el.style.outline = '3px solid #e8a33d';
    el.style.outlineOffset = '3px';
    el.scrollIntoView({ block: 'center' });
    const tip = document.createElement('div');
    tip.textContent = note;
    tip.setAttribute('data-cobunk-tip', '1');
    Object.assign(tip.style, { position: 'fixed', zIndex: 2147483647, left: '50%', top: '14px', transform: 'translateX(-50%)', background: '#14252e', color: '#fff', padding: '10px 14px', borderRadius: '10px', font: '600 14px system-ui, sans-serif', boxShadow: '0 6px 24px rgba(0,0,0,.25)', maxWidth: '520px', textAlign: 'center' });
    document.querySelectorAll('[data-cobunk-tip]').forEach((x) => x.remove());
    document.body.appendChild(tip);
    setTimeout(() => tip.remove(), 30_000);
  }

  /** Types text into a Facebook editor (Lexical): a paste first, then plain insertText. */
  async function typeInto(editor, text) {
    editor.focus();
    await pause(300, 700);
    try {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    } catch { /* fall back below */ }
    await sleep(800);
    const want = R.norm(R.snippetOf(text));
    if (want && R.norm(editor.innerText).includes(want)) return true;
    editor.focus();
    String(text).split('\n').forEach((line, i, all) => {
      if (line) document.execCommand('insertText', false, line);
      if (i < all.length - 1) document.execCommand('insertLineBreak');
    });
    await sleep(800);
    return !want || R.norm(editor.innerText).includes(want);
  }

  function setNativeValue(el, value) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function filesOf(images) {
    return (images || []).map((im) => {
      const bin = atob(im.base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new File([bytes], im.name || 'photo.jpg', { type: im.type });
    });
  }

  async function attachPhotos(scope, images) {
    if (!images || !images.length) return true;
    const pick = () => (scope || document).querySelector('input[type="file"][accept*="image"]') || document.querySelector('[role="dialog"] input[type="file"][accept*="image"]');
    let input = pick();
    if (!input) {
      const btn = findByLabel(scope || document, 'photo', 'starts');
      if (btn) { open(btn); await pause(1200, 2000); }
      input = await waitFor(pick, 8000);
    }
    if (!input) return false;
    const dt = new DataTransfer();
    filesOf(images).forEach((f) => dt.items.add(f));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await pause(2000 + images.length * 1000, 3500 + images.length * 1300);
    return true;
  }

  function checkStop() {
    const text = pageText();
    if (R.isLoginPage(location.href, text)) return { outcome: 'blocked', detail: 'Signed out of Facebook in this window' };
    const b = R.detectBlock(text);
    if (b) return { outcome: 'blocked', detail: `Facebook said: "${b}"` };
    return null;
  }

  // ---- a group post ----------------------------------------------------------------------------------------------

  async function fillGroup(job) {
    await waitFor(() => document.readyState === 'complete' && pageText().length > 200, 30000);
    await pause(1500, 3000);
    const stop = checkStop();
    if (stop) return stop;
    window.scrollTo({ top: 0 });
    const opener = await waitFor(() => findByLabel(document, 'composer', 'starts'), 15000);
    if (!opener) {
      if (findByLabel(document, 'join')) return { outcome: 'not_member', detail: 'Facebook shows "Join group": join it yourself first, then try again' };
      return { outcome: 'failed', detail: 'Could not find the "Write something…" box in this group' };
    }
    open(opener);
    const editor = await waitFor(() => openDialogs().map((d) => d.querySelector('[contenteditable="true"][role="textbox"]')).find(Boolean), 15000);
    if (!editor) return { outcome: 'failed', detail: 'The post box did not open' };
    const dialog = editor.closest('[role="dialog"]');
    await pause(700, 1400);
    if (!(await attachPhotos(dialog, job.images))) return { outcome: 'failed', detail: 'Could not add the photos. Add them yourself, or try again' };
    if (!(await typeInto(editor, job.text))) return { outcome: 'failed', detail: 'The text did not go into the post box' };
    const stopAfter = checkStop();
    if (stopAfter) return stopAfter;
    outline(findByLabel(dialog, 'post'), 'CoBunk filled this in. Read it, then press Post yourself.');
    return { outcome: 'ready', detail: 'Filled in. Press Post on Facebook.' };
  }

  function postBlocks() {
    const out = [...document.querySelectorAll('[role="feed"] > div, [role="article"]')];
    return out.filter((el) => !out.some((o) => o !== el && o.contains(el)));
  }
  const POST_LINK = /facebook\.com\/groups\/[^/]+\/(?:posts|permalink)\/\d+/;
  function findOwnPostUrl(text) {
    const want = R.norm(R.snippetOf(text));
    if (!want) return '';
    const el = postBlocks().find((b) => R.norm(b.innerText).includes(want));
    const a = el && [...el.querySelectorAll('a[href]')].find((x) => POST_LINK.test(x.href));
    return a ? a.href.split('?')[0] : '';
  }

  /** Waits for the person to press Post (or close the box), up to 20 minutes. Never presses anything. */
  async function watchGroup(job) {
    const editorOpen = () => openDialogs().some((d) => d.querySelector('[contenteditable="true"][role="textbox"]'));
    const end = Date.now() + 20 * 60_000;
    while (Date.now() < end) {
      const stop = checkStop();
      if (stop) return stop;
      if (!editorOpen()) break;
      await sleep(1500);
    }
    if (editorOpen()) return { outcome: 'open', detail: 'The post box is still open' };
    await pause(2500, 4000);
    const stop = checkStop();
    if (stop) return stop;
    if (R.isPendingApproval(pageText())) return { outcome: 'pending', detail: 'The group holds posts for an admin to approve' };
    const url = findOwnPostUrl(job.text);
    if (url) return { outcome: 'posted', detail: 'Posted', url };
    return { outcome: 'closed', detail: 'The post box closed. CoBunk could not see the post in the feed' };
  }

  // ---- a Marketplace listing -------------------------------------------------------------------------------------

  function labelledFields() {
    const out = [];
    // Not the switches: choose() would click one off. labelledToggles() handles those.
    const els = [...document.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, [role="combobox"], [contenteditable="true"]')].filter(visible);
    for (const el of els) {
      let label = el.getAttribute('aria-label') || '';
      if (!label && el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) label = l.innerText; }
      if (!label) { const l = el.closest('label'); if (l) label = (l.innerText || '').split('\n')[0]; }
      if (!label && el.getAttribute('aria-labelledby')) { const l = document.getElementById(el.getAttribute('aria-labelledby').split(' ')[0]); if (l) label = l.innerText; }
      const key = R.fieldOf(label);
      if (key && !out.some((x) => x.key === key)) out.push({ key, el, label });
    }
    return out;
  }

  /** The form's on/off switches, with the label each sits next to. */
  function labelledToggles() {
    const out = [];
    const els = [...document.querySelectorAll('[role="switch"], [role="checkbox"], input[type="checkbox"]')];
    for (const el of els) {
      const box = visible(el) ? el : el.closest('label') || el.parentElement;
      if (!visible(box)) continue;
      let label = el.getAttribute('aria-label') || '';
      if (!label && el.getAttribute('aria-labelledby')) { const l = document.getElementById(el.getAttribute('aria-labelledby').split(' ')[0]); if (l) label = l.innerText; }
      // Otherwise the nearest row's own short text.
      for (let up = el.parentElement, i = 0; !label && up && i < 5; up = up.parentElement, i++) {
        const t = (up.innerText || '').trim();
        if (t && t.length < 160) label = t.split('\n')[0];
      }
      const key = R.toggleOf(label);
      if (key && !out.some((x) => x.key === key)) out.push({ key, el, box, label });
    }
    return out;
  }
  const isOn = (el) => el.getAttribute('aria-checked') === 'true' || el.checked === true;

  /** Turns a switch on (never off). True when it is on. */
  async function switchOn(t) {
    if (isOn(t.el)) return true;
    open(t.box);
    await pause(500, 900);
    return isOn(t.el);
  }

  /** The address box suggests places as you type: type it, then take Facebook's first suggestion. */
  async function pickPlace(el, text) {
    open(el);
    await pause(300, 600);
    setNativeValue(el, text);
    const opt = await waitFor(() => [...document.querySelectorAll('[role="option"]')].filter(visible)[0], 6000);
    if (!opt) return false;
    await pause(400, 800);
    open(opt);
    await pause(600, 1000);
    return true;
  }

  async function choose(el, wanted) {
    open(el);
    await pause(600, 1100);
    const opt = await waitFor(() => [...document.querySelectorAll('[role="option"], [role="menuitemradio"], [role="menuitem"]')].filter(visible).find((o) => wanted.some((w) => R.norm(o.innerText).startsWith(R.norm(w)))), 4000);
    if (!opt) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return false; }
    open(opt);
    await pause(500, 900);
    return true;
  }

  async function fillMarketplace(job) {
    await waitFor(() => document.readyState === 'complete' && pageText().length > 200, 30000);
    await pause(1500, 3000);
    const stop = checkStop();
    if (stop) return stop;
    if (!/\/marketplace\/create/.test(location.pathname)) return { outcome: 'failed', detail: 'Facebook did not open the "Property for rent" form' };
    await waitFor(() => labelledFields().length >= 2, 15000);
    const filled = [];
    const form = job.form || null;
    // With the book's form (CoBunk 2.0.6 and later): a house, with a private room in it. Without: a room.
    const want = form ? {
      saleOrRent: { choose: ['For rent', 'Rent'] },
      rentalType: { choose: ['House'] },
      bedrooms: { value: form.bedrooms ? String(form.bedrooms) : '' },
      bathrooms: { value: job.bathrooms ? String(job.bathrooms) : '' },
      people: { value: form.people ? String(form.people) : '' },
      price: { value: job.price ? String(job.price) : '' },
      furnished: { choose: ['Yes', 'Furnished'] },
      description: { value: job.text },
      title: { value: job.title || '' },
    } : {
      saleOrRent: { choose: ['Rent', 'For rent'] },
      rentalType: { choose: ['Room only', 'Room', 'Private room'] },
      bedrooms: { value: '1' },
      bathrooms: { value: job.bathrooms ? String(job.bathrooms) : '' },
      price: { value: job.price ? String(job.price) : '' },
      description: { value: job.text },
      title: { value: job.title || '' },
    };
    if (job.images && job.images.length && !(await attachPhotos(document, job.images))) filled.push('!photos');
    else if (job.images && job.images.length) filled.push('photos');
    for (const key of Object.keys(want)) {
      const f = labelledFields().find((x) => x.key === key);
      const w = want[key];
      if (!f) continue;
      if (w.choose) { if (await choose(f.el, w.choose)) filled.push(key); continue; }
      if (!w.value) continue;
      if (f.el.isContentEditable) { if (await typeInto(f.el, w.value)) filled.push(key); }
      else { f.el.focus(); setNativeValue(f.el, w.value); filled.push(key); }
      await pause(400, 900);
    }
    if (form) {
      // The switches the book turns on, then the public address (the nearest post office or Kroger).
      for (const key of ['privateRoom', 'furnished', 'addressPrivate']) {
        if (filled.includes(key)) continue;
        const t = labelledToggles().find((x) => x.key === key);
        if (t && (await switchOn(t))) filled.push(key);
      }
      const a = form.address && labelledFields().find((x) => x.key === 'address');
      if (a && (await pickPlace(a.el, form.address))) filled.push('address');
      const t = labelledToggles().find((x) => x.key === 'addressPrivate');
      if (t && !filled.includes('addressPrivate') && (await switchOn(t))) filled.push('addressPrivate');
    }
    const stopAfter = checkStop();
    if (stopAfter) return stopAfter;
    const names = {
      saleOrRent: 'For rent', rentalType: 'Rental type', bedrooms: 'Bedrooms', bathrooms: 'Bathrooms', people: 'People living here', price: 'Price',
      furnished: 'Furnished', privateRoom: 'Private room in a shared property', address: 'The address', addressPrivate: 'Keep rental address private',
      description: 'Description', title: 'Title', photos: 'Photos', date: 'The move-in date',
    };
    const must = form ? ['photos', 'rentalType', 'privateRoom', 'people', 'price', 'furnished', 'address', 'addressPrivate', 'description', 'date']
      : ['address', 'date', 'photos', 'price', 'description', 'rentalType'];
    const left = must.filter((k) => !filled.includes(k) && (form || k !== 'photos' || (job.images && job.images.length)));
    outline(findByLabel(document, 'publish'), 'CoBunk filled in what it could. Check every field, add anything missing, then press Next and Publish yourself.');
    const list = (ks) => ks.map((k) => names[k] || k).join(', ');
    return {
      outcome: 'ready',
      detail: `Filled in: ${list(filled.filter((k) => names[k])) || 'nothing'}. Left for you: ${list(left) || 'nothing'}.`,
      filled,
    };
  }

  /** Waits for the person to press Publish (the form goes away), up to 30 minutes. Never presses anything. */
  async function watchMarketplace() {
    const end = Date.now() + 30 * 60_000;
    while (Date.now() < end) {
      const stop = checkStop();
      if (stop) return stop;
      if (!/\/marketplace\/create/.test(location.pathname)) break;
      await sleep(2000);
    }
    if (/\/marketplace\/create/.test(location.pathname)) return { outcome: 'open', detail: 'The listing form is still open' };
    await pause(2000, 3500);
    const stop = checkStop();
    if (stop) return stop;
    const m = R.LISTING_URL.exec(location.href);
    return m ? { outcome: 'posted', detail: 'Published', url: m[0] } : { outcome: 'posted', detail: 'Published. Paste the listing link in CoBunk to track renewals' };
  }

  async function fill(job) {
    try {
      return job.kind === 'group' ? await fillGroup(job) : await fillMarketplace(job);
    } catch (err) {
      return { outcome: 'failed', detail: `Helper error: ${String((err && err.message) || err).slice(0, 200)}` };
    }
  }
  async function watch(job) {
    try {
      return job.kind === 'group' ? await watchGroup(job) : await watchMarketplace(job);
    } catch (err) {
      return { outcome: 'closed', detail: `Helper error: ${String((err && err.message) || err).slice(0, 200)}` };
    }
  }

  // The page tools, shared with actions.js (the server's jobs). It's injected after this file.
  const util = { sleep, pause, waitFor, visible, labelOf, clickables, findByLabel, pageText, openDialogs, open, outline, typeInto, setNativeValue, attachPhotos, checkStop, postBlocks, findOwnPostUrl };
  root.CoBunkFill = { fill, watch, util };
})(globalThis);
