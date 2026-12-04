/*
 * CoBunk helper: the page work for the jobs CoBunk's server hands out. core.js opens the job's page in the helper's
 * own window, injects rules.js, fill.js, arules.js and this file, and calls CoBunkActions.run(job, ctx).
 *
 * A job that needs another page answers { goto, ctx }: core.js opens it and calls run again with that ctx. The last
 * answer is { outcome, detail, result }.
 *
 * Pressing. Only four jobs press something people see: an approved post, an approved weekly-thread comment,
 * approved join answers and an approved reply. Each asks core.js first (a-submit), which asks CoBunk's server; the
 * server says yes once per job, and core.js marks the job pressed before saying yes here. No yes, no press.
 * Reading jobs press only what reading needs (opening a menu, "View more comments"). Join, Cancel request and Leave
 * press those buttons only.
 *
 * Any sign that Facebook is limiting the account answers "blocked", and CoBunk stops every computer.
 */
(function (root) {
  'use strict';
  const R = root.CoBunkFbRules;
  const J = root.CoBunkJobRules;
  const U = root.CoBunkFill.util;
  const { sleep, pause, waitFor, visible, labelOf, clickables, pageText, openDialogs, open, typeInto, attachPhotos, checkStop, postBlocks, findOwnPostUrl } = U;

  const ask = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);
  /** A long wait, timed by the background (timers in a background window can be slowed down). */
  const longWait = (ms) => ask({ type: 'a-wait', ms: Math.min(ms, J.PAGE_WAIT_MAX_MS) });
  const button = (scope, kind, mode = 'is') => clickables(scope).find((el) => (mode === 'is' ? J.buttonIs(labelOf(el), kind) : J.buttonStarts(labelOf(el), kind))) || null;
  const ready = () => waitFor(() => document.readyState === 'complete' && pageText().length > 200, 30000);
  const done = (outcome, detail, result) => ({ outcome, detail, result });

  async function settle() {
    await ready();
    await pause(1500, 3000);
    return checkStop();
  }

  /** Asks to press. Yes only once per job, from CoBunk's server. */
  async function mayPress(job) {
    const r = await ask({ type: 'a-submit', jobId: job.id });
    return r && r.ok ? null : (r && r.message) || 'CoBunk did not say yes';
  }

  function press(el) {
    el.scrollIntoView({ block: 'center' });
    el.click();
  }

  function pressEnter(editor) {
    editor.focus();
    for (const type of ['keydown', 'keypress', 'keyup']) editor.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  }

  async function scrollSome(times) {
    for (let i = 0; i < times; i++) {
      window.scrollBy({ top: window.innerHeight * 0.9, behavior: 'smooth' });
      await pause(1800, 3200);
      const stop = checkStop();
      if (stop) return stop;
    }
    return null;
  }

  /** Group links on a list page (search results, your groups), with the facts on each card. */
  function groupCards(limit) {
    const main = document.querySelector('[role="main"]') || document.body;
    const seen = new Map();
    for (const a of main.querySelectorAll('a[href*="/groups/"]')) {
      const url = J.groupOf(a.href);
      if (!url || seen.has(url)) continue;
      const name = (a.innerText || '').split('\n')[0].trim();
      if (!name || name.length < 2) continue;
      let card = a;
      for (let i = 0; i < 8 && card.parentElement && (card.innerText || '').length < 40; i++) card = card.parentElement;
      seen.set(url, { url, name: name.slice(0, 160), ...J.readGroupFacts(card.innerText) });
      if (seen.size >= limit) break;
    }
    return [...seen.values()];
  }

  function membership() {
    if (button(document, 'joined')) return 'member';
    if (button(document, 'cancelRequest')) return 'requested';
    if (button(document, 'join')) return 'not_member';
    return R.labelStarts && clickables(document).some((el) => R.labelStarts(labelOf(el), 'composer')) ? 'member' : 'unknown';
  }

  // ---- reading ------------------------------------------------------------------------------------------------

  async function profile() {
    await ready();
    const html = [...document.querySelectorAll('script')].map((s) => s.textContent || '').join('\n');
    const p = J.readProfile(html);
    return p ? done('found', `Signed in as ${p.name || p.id}`, p) : done('failed', 'Could not read which Facebook profile is signed in');
  }

  async function search() {
    const stop = (await settle()) || (await scrollSome(4));
    if (stop) return stop;
    const results = groupCards(30);
    return done('read', `${results.length} groups found`, { results });
  }

  async function importGroups() {
    const stop = (await settle()) || (await scrollSome(6));
    if (stop) return stop;
    const groups = groupCards(200);
    return done('imported', `${groups.length} groups read`, { groups });
  }

  async function check(job, ctx) {
    const stop = await settle();
    if (stop) return stop;
    if (!ctx.about) {
      const main = (document.querySelector('[role="main"]') || document.body).innerText || '';
      return { goto: job.payload.url, ctx: { about: { ...J.readGroupFacts(main), rulesText: J.readRules(main), aboutText: main.slice(0, 1500) } } };
    }
    const blocks = postBlocks().slice(0, 6);
    const recent = blocks.filter((b) => /\b(?:\d{1,2}\s?(?:m|h|min|mins|hr|hrs)|just now)\b/i.test((b.innerText || '').slice(0, 300))).length;
    return done('checked', 'Group checked', {
      ...ctx.about,
      membership: membership(),
      postsToday: recent,
      samples: blocks.slice(0, 3).map((b) => (b.innerText || '').slice(0, 300)),
    });
  }

  function commentsOn() {
    const out = [];
    for (const el of document.querySelectorAll('[role="article"][aria-label]')) {
      const label = el.getAttribute('aria-label') || '';
      const m = /^(?:comment|reply) by (.+?)(?: \d+ \w+ ago)?$/i.exec(label);
      if (!m || !visible(el)) continue;
      const link = [...el.querySelectorAll('a[href]')].map((a) => J.commentIdOf(a.href)).find(Boolean);
      const lines = (el.innerText || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const text = lines.filter((l) => l !== m[1] && !/^(?:like|reply|share|edited|author|top fan|\d+[smhdwy])$/i.test(l)).join(' ').slice(0, 500);
      out.push({ id: link || null, author: m[1].slice(0, 120), text, reply: /^reply by/i.test(label) });
      if (out.length >= 60) break;
    }
    return out;
  }

  async function expandComments(times) {
    for (let i = 0; i < times; i++) {
      const more = button(document, 'moreComments', 'starts');
      if (!more) break;
      press(more);
      await pause(1500, 2600);
      const stop = checkStop();
      if (stop) return stop;
    }
    return null;
  }

  async function watch() {
    const stop = (await settle()) || (await expandComments(5));
    if (stop) return stop;
    const comments = commentsOn();
    return done('read', `${comments.length} comments read`, { comments });
  }

  async function notifs() {
    const stop = await settle();
    if (stop) return stop;
    const main = document.querySelector('[role="main"]') || document.body;
    const items = [];
    const seen = new Set();
    for (const a of main.querySelectorAll('a[href]')) {
      const text = (a.innerText || '').replace(/\s+/g, ' ').trim();
      if (text.length < 12 || seen.has(a.href)) continue;
      seen.add(a.href);
      const row = a.closest('[role="row"], [role="gridcell"], [role="listitem"]') || a;
      const unread = /\bunread\b/i.test(row.getAttribute('aria-label') || '') || !!row.querySelector('[aria-label="Mark as read"]');
      items.push({ href: a.href.split('&notif_')[0], text: text.slice(0, 300), unread });
      if (items.length >= 30) break;
    }
    return done('read', `${items.length} notifications read`, { items });
  }

  // ---- joining and leaving ---------------------------------------------------------------------------------------

  function questionsIn(dialog) {
    const qs = [];
    for (const box of dialog.querySelectorAll('textarea, input[type="text"], [contenteditable="true"]')) {
      let el = box;
      let q = box.getAttribute('aria-label') || '';
      for (let i = 0; i < 5 && !q && el.parentElement; i++) {
        el = el.parentElement;
        const t = (el.innerText || '').split('\n').map((x) => x.trim()).find((x) => x.length > 8 && x.endsWith('?'));
        if (t) q = t;
      }
      qs.push({ box, question: (q || 'Question').slice(0, 300) });
    }
    return qs;
  }

  async function join() {
    const stop = await settle();
    if (stop) return stop;
    const now = membership();
    if (now === 'member') return done('joined', 'Already a member');
    if (now === 'requested') return done('requested', 'The request is waiting for the admins');
    const btn = button(document, 'join');
    if (!btn) return done('failed', 'Could not find "Join group"');
    press(btn);
    await pause(2500, 4000);
    const stop2 = checkStop();
    if (stop2) return stop2;
    const dialog = openDialogs().find((d) => questionsIn(d).length);
    if (dialog) {
      const questions = questionsIn(dialog).map((q) => q.question);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return done('needs_answers', 'The group asks questions before it lets you in', { questions });
    }
    const st = J.joinState(pageText()) || membership();
    if (st === 'requested' || st === 'joined') return done(st, st === 'joined' ? 'Joined' : 'Request sent');
    return done('not_sent', 'Facebook did not show that the request went');
  }

  async function answers(job) {
    const stop = await settle();
    if (stop) return stop;
    if (membership() === 'member') return done('joined', 'Already a member');
    let dialog = openDialogs().find((d) => questionsIn(d).length);
    if (!dialog) {
      const btn = button(document, 'join') || clickables(document).find((el) => /^answer questions$/i.test(labelOf(el)));
      if (!btn) return done('failed', 'Could not find "Join group"');
      press(btn);
      dialog = await waitFor(() => openDialogs().find((d) => questionsIn(d).length), 10000);
    }
    if (!dialog) return done('failed', 'The questions did not open');
    const qs = questionsIn(dialog);
    const want = job.payload.answers || [];
    for (let i = 0; i < qs.length && i < want.length; i++) {
      if (!want[i]) continue;
      const box = qs[i].box;
      if (box.isContentEditable) await typeInto(box, want[i]);
      else { box.focus(); U.setNativeValue(box, want[i]); }
      await pause(500, 1100);
    }
    const submit = button(dialog, 'submit');
    if (!submit) return done('failed', 'Could not find Submit');
    const no = await mayPress(job);
    if (no) return done('failed', no);
    press(submit);
    await pause(2500, 4000);
    const stop2 = checkStop();
    if (stop2) return stop2;
    return done('answered', 'Answers sent. The request is waiting for the admins');
  }

  async function cancel() {
    const stop = await settle();
    if (stop) return stop;
    const btn = button(document, 'cancelRequest');
    if (!btn) return membership() === 'member' ? done('failed', 'Already a member: use Leave instead') : done('canceled', 'No request to cancel');
    press(btn);
    const confirm = await waitFor(() => openDialogs().map((d) => button(d, 'cancelRequest')).find(Boolean), 6000);
    if (confirm) press(confirm);
    await pause(2000, 3000);
    return checkStop() || (button(document, 'cancelRequest') ? done('failed', 'The request is still there') : done('canceled', 'Request canceled'));
  }

  async function leave() {
    const stop = await settle();
    if (stop) return stop;
    const joined = button(document, 'joined');
    if (!joined) return done('not_member', 'Not a member of this group');
    press(joined);
    const item = await waitFor(() => [...document.querySelectorAll('[role="menuitem"]')].filter(visible).find((el) => J.buttonIs(labelOf(el), 'leave')), 6000);
    if (!item) return done('failed', 'Could not find "Leave group" in the menu');
    press(item);
    const confirm = await waitFor(() => openDialogs().map((d) => button(d, 'leaveConfirm')).find(Boolean), 6000);
    if (!confirm) return done('failed', 'Facebook did not ask to confirm');
    press(confirm);
    await pause(2500, 4000);
    return checkStop() || (button(document, 'joined') ? done('failed', 'Still a member') : done('left', 'Left the group'));
  }

  // ---- posting (approved in CoBunk) ------------------------------------------------------------------------------

  async function post(job) {
    const stop = await settle();
    if (stop) return stop;
    window.scrollTo({ top: 0 });
    const opener = await waitFor(() => clickables(document).find((el) => R.labelStarts(labelOf(el), 'composer')), 15000);
    if (!opener) return membership() === 'not_member' || membership() === 'requested' ? done('not_member', 'Not a member of this group yet') : done('failed', 'Could not find the "Write something…" box');
    open(opener);
    const editor = await waitFor(() => openDialogs().map((d) => d.querySelector('[contenteditable="true"][role="textbox"]')).find(Boolean), 15000);
    if (!editor) return done('failed', 'The post box did not open');
    const dialog = editor.closest('[role="dialog"]');
    await pause(700, 1400);
    if (!(await attachPhotos(dialog, job.photos))) return done('failed', 'Could not add the photos');
    if (!(await typeInto(editor, job.payload.text))) return done('failed', 'The text did not go into the post box');
    const stop2 = checkStop();
    if (stop2) return stop2;
    const btn = clickables(dialog).find((el) => R.labelIs(labelOf(el), 'post'));
    if (!btn || btn.getAttribute('aria-disabled') === 'true') return done('failed', 'The Post button is not ready');
    const no = await mayPress(job);
    if (no) return done('failed', no);
    press(btn);
    const closed = await waitFor(() => !openDialogs().some((d) => d.querySelector('[contenteditable="true"][role="textbox"]')), 60000, 1000);
    await pause(2500, 4000);
    const stop3 = checkStop();
    if (stop3) return stop3;
    if (R.isPendingApproval(pageText())) return done('pending_approval', 'The group holds posts for an admin to approve');
    if (!closed) return done('unsure', 'The post box stayed open after Post. Look in the group');
    const url = findOwnPostUrl(job.payload.text);
    return url ? done('posted', 'Posted', { postUrl: url }) : done('unsure', 'Post was pressed, but CoBunk could not see the post in the group. Look in the group');
  }

  function commentBox(scope) {
    return [...(scope || document).querySelectorAll('[contenteditable="true"][role="textbox"]')].filter(visible)
      .find((el) => /^(?:write a (?:public )?comment|comment as|write an answer|reply to|write a reply)/i.test(el.getAttribute('aria-label') || '')) || null;
  }

  async function thread(job, ctx) {
    const stop = await settle();
    if (stop) return stop;
    if (!ctx.onThread) {
      if (job.payload.threadUrl) return { goto: job.payload.threadUrl, ctx: { onThread: true } };
      await scrollSome(2);
      const t = postBlocks().find((b) => J.isThreadPost((b.innerText || '').slice(0, 600)));
      const link = t && [...t.querySelectorAll('a[href]')].map((a) => J.postLink(a.href)).find(Boolean);
      if (!link) return done('no_thread', 'No weekly thread found in this group');
      return { goto: link, ctx: { onThread: true } };
    }
    const want = R.norm(R.snippetOf(job.payload.text));
    if (want && commentsOn().some((c) => R.norm(c.text).includes(want))) return done('already_there', 'This week\'s comment is there already');
    const box = await waitFor(() => commentBox(document), 10000);
    if (!box) return done('failed', 'Could not find the comment box');
    if (!(await typeInto(box, job.payload.text))) return done('failed', 'The text did not go into the comment box');
    const no = await mayPress(job);
    if (no) return done('failed', no);
    pressEnter(box);
    await longWait(5000);
    const stop2 = checkStop();
    if (stop2) return stop2;
    return commentsOn().some((c) => R.norm(c.text).includes(want)) ? done('posted', 'Commented', { postUrl: location.href.split('?')[0] }) : done('unsure', 'Comment was sent, but CoBunk could not see it. Look on the thread');
  }

  async function reply(job) {
    const stop = (await settle()) || (await expandComments(5));
    if (stop) return stop;
    const p = job.payload;
    const articles = [...document.querySelectorAll('[role="article"][aria-label]')].filter(visible);
    const target = articles.find((el) => p.commentId && [...el.querySelectorAll('a[href]')].some((a) => J.commentIdOf(a.href) === p.commentId))
      || articles.find((el) => p.commentAuthor && (el.getAttribute('aria-label') || '').toLowerCase().includes(String(p.commentAuthor).toLowerCase()) && (!p.commentText || R.norm(el.innerText).includes(R.norm(String(p.commentText).slice(0, 40)))));
    if (!target) return done('not_found', 'Could not find that comment. It may have been deleted');
    const btn = button(target, 'reply');
    if (!btn) return done('not_found', 'That comment has no Reply button');
    press(btn);
    const box = await waitFor(() => commentBox(target.parentElement) || [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].filter(visible).find((el) => /^reply to/i.test(el.getAttribute('aria-label') || '')), 8000);
    if (!box) return done('failed', 'The reply box did not open');
    if (!(await typeInto(box, p.text))) return done('failed', 'The text did not go into the reply box');
    const no = await mayPress(job);
    if (no) return done('failed', no);
    pressEnter(box);
    await longWait(4000);
    return checkStop() || done('replied', 'Replied');
  }

  const RUN = { profile, search, import: importGroups, check, post, thread, join, answers, cancel, leave, watch, reply, notifs };

  async function run(job, ctx) {
    try {
      const fn = RUN[job.kind];
      if (!fn) return done('failed', 'This helper doesn\'t know that job');
      return await fn(job, ctx || {});
    } catch (err) {
      return done('failed', `Helper error: ${String((err && err.message) || err).slice(0, 200)}`);
    }
  }

  root.CoBunkActions = { run };
  void sleep;
})(globalThis);
