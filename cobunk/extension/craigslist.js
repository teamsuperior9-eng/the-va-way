/*
 * CoBunk helper on craigslist.org.
 *
 * Room posts only: CoBunk doesn't look for houses on Craigslist any more (2.0.4 took the panel off listings).
 * You can still paste a Craigslist listing into Find leads › Drop in any listing.
 *
 * On the posting form (Chapter 5.5), only when CoBunk started a room post: picks housing offered › rooms & shares,
 * fills in the title, rent, description and room details, and adds the photos on the images step. You check it, add
 * your contact details and press continue and publish yourself.
 *
 * It never presses publish or the form's continue, and never opens the sign-in or account pages. Any block,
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
    return false;
  });

  // A block or verification page stops Craigslist work until someone presses Resume in CoBunk.
  if (!R.isPrivate(location.href)) { const stop = checkStop(); if (stop) ask({ type: 'c-block', detail: stop }); }
})();
