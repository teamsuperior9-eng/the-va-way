/*
 * CoBunk helper: the "CoBunk ▾" menu on Facebook posts, in your own Facebook tabs (never in the helper's job
 * window). Shown only once this computer is paired with CoBunk.
 *
 *   Share to groups   sends the post's words to CoBunk; you pick the groups and approve it there
 *   Save as lead      files the post in Leads › Find leads
 *   Suggest a reply   the same, with a first message written for you to read and send
 *   Add this group    adds the post's group to your groups in CoBunk
 *
 * It reads only the post you open the menu on, and presses nothing on Facebook.
 */
(function () {
  'use strict';
  const J = globalThis.CoBunkJobRules;
  const ITEMS = [['share', 'Share to groups'], ['lead', 'Save as lead'], ['reply', 'Suggest a reply'], ['group', 'Add this group']];
  const MARK = 'data-cobunk-menu';
  let on = false;

  const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

  /** Top-level posts (not comments) with a Like or Comment button row. */
  function posts() {
    return [...document.querySelectorAll('[role="article"]')].filter((el) => {
      const label = el.getAttribute('aria-label') || '';
      if (/^(?:comment|reply) by/i.test(label)) return false;
      if (el.parentElement && el.parentElement.closest('[role="article"]')) return false;
      return !el.hasAttribute(MARK) && visible(el);
    });
  }

  function actionRow(post) {
    const btn = [...post.querySelectorAll('[role="button"], button')].find((b) => /^(?:like|comment)$/i.test((b.getAttribute('aria-label') || b.innerText || '').trim()));
    if (!btn) return null;
    let row = btn;
    for (let i = 0; i < 5 && row.parentElement && row.parentElement !== post; i++) {
      row = row.parentElement;
      if ((row.innerText || '').includes('Share') || row.querySelectorAll('[role="button"]').length >= 3) break;
    }
    return row;
  }

  function readPost(post) {
    const links = [...post.querySelectorAll('a[href]')].map((a) => a.href);
    const postUrl = links.map((h) => J.postLink(h)).find(Boolean) || '';
    const head = post.querySelector('h2 a[href], h3 a[href], h4 a[href], strong a[href]');
    const msg = post.querySelector('[data-ad-preview="message"], [data-ad-comet-preview="message"]');
    const text = ((msg && msg.innerText) || (post.innerText || '').split('\n').filter((l) => l.trim().length > 2).slice(1, 40).join('\n')).trim().slice(0, 3000);
    const groupUrl = J.groupOf(location.href) || links.map((h) => J.groupOf(h)).find(Boolean) || '';
    const h1 = document.querySelector('[role="main"] h1');
    const groupName = J.groupOf(location.href) && h1 ? h1.innerText.split('\n')[0].trim() : '';
    return { postUrl, author: head ? head.innerText.trim() : '', authorUrl: head ? head.href.split('?')[0] : '', text, groupUrl, groupName };
  }

  function addMenu(post) {
    post.setAttribute(MARK, '1');
    const row = actionRow(post);
    if (!row) return;
    const host = document.createElement('div');
    host.style.cssText = 'display:flex;justify-content:flex-end;padding:2px 12px 6px';
    const shadow = host.attachShadow({ mode: 'closed' });
    shadow.innerHTML = `
      <style>
        .b{font:600 13px system-ui,sans-serif;color:#14252e;background:#e8f3ef;border:1px solid #b9d9cd;border-radius:8px;padding:4px 10px;cursor:pointer}
        .m{position:absolute;z-index:2147483646;background:#fff;border:1px solid #d6dde0;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:4px;min-width:190px}
        .m button{display:block;width:100%;text-align:left;font:500 14px system-ui,sans-serif;background:none;border:0;padding:8px 10px;border-radius:6px;cursor:pointer;color:#14252e}
        .m button:hover{background:#f1f5f4}
        .t{font:500 13px system-ui,sans-serif;color:#14252e;margin-top:6px;max-width:340px}
        .t a{color:#1d6b55;font-weight:600;cursor:pointer;margin-left:6px}
        .w{position:relative;text-align:right}
      </style>
      <div class="w"><button class="b" type="button" aria-haspopup="menu" aria-expanded="false">CoBunk ▾</button><div class="t" role="status" aria-live="polite"></div></div>`;
    const wrap = shadow.querySelector('.w');
    const btn = shadow.querySelector('.b');
    const note = shadow.querySelector('.t');
    let menu = null;
    const close = () => { if (menu) { menu.remove(); menu = null; btn.setAttribute('aria-expanded', 'false'); } };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (menu) return close();
      menu = document.createElement('div');
      menu.className = 'm';
      menu.setAttribute('role', 'menu');
      menu.style.right = '0';
      for (const [action, label] of ITEMS) {
        const it = document.createElement('button');
        it.type = 'button';
        it.setAttribute('role', 'menuitem');
        it.textContent = label;
        it.addEventListener('click', async (ev) => {
          ev.stopPropagation();
          close();
          note.textContent = 'Sending to CoBunk…';
          const r = await send({ type: 'm-action', action, post: readPost(post) });
          note.textContent = (r && r.message) || 'CoBunk didn\'t answer. Try again in a minute.';
          if (r && r.openPath) {
            const a = document.createElement('a');
            a.textContent = 'Open in CoBunk';
            a.addEventListener('click', () => send({ type: 'm-open', path: r.openPath }));
            note.appendChild(a);
          }
        });
        menu.appendChild(it);
      }
      wrap.appendChild(menu);
      btn.setAttribute('aria-expanded', 'true');
    });
    shadow.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    document.addEventListener('click', close);
    row.after(host);
  }

  let timer = null;
  function scan() {
    clearTimeout(timer);
    timer = setTimeout(() => { if (on) posts().slice(0, 20).forEach(addMenu); }, 800);
  }

  send({ type: 'm-hello' }).then((r) => {
    if (!r || !r.paired || r.helperTab) return;
    on = true;
    scan();
    new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  });
})();
