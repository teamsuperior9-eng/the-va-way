/*
 * CoBunk helper: the server-driven core, loaded by background.js. Modeled on the Cycle Leads FB Group Helper.
 *
 *   Pairing   In CoBunk (Settings › CoBunk helper) an owner makes a one-time code. The popup (or CoBunk's page,
 *             through bridge.js) sends it to CoBunk's server, which gives this computer a key. The key stays in
 *             chrome.storage.local. If the server ever answers 401 (the computer was removed), the key is dropped.
 *   The tick  Every minute: check for a newer helper in its folder (and reload into it), then ask CoBunk's server
 *             for the next job (/next). The server decides what and when: its order, its pace (5–10 minutes apart,
 *             6 an hour, nothing at night in the business's time), its daily limits.
 *   A job     Runs in the helper's own window, opened without taking the focus and reused. rules.js, fill.js,
 *             arules.js and actions.js go into the page. Every 20 seconds the core asks /job-check (should it
 *             stop?), which also keeps this worker awake. Each job has a time limit.
 *   Pressing  For an approved post, thread comment, join answers or reply, the page asks here first. This asks
 *             /submit; on yes it marks the job "pressed" in storage, then lets the page press. A job found marked
 *             when it starts is never run again: it's reported "maybe sent" so someone looks on Facebook.
 *
 * It keeps no Facebook password and reads no messages.
 */
/* global get, set, VERSION, loaded */
const CJ = globalThis.CoBunkJobRules;

const PROD_SERVER = 'https://us-central1-cobunk-app.cloudfunctions.net/helperApi';
/** The local Firebase emulator, for CoBunk's own development. */
const DEV_SERVER = /^http:\/\/(?:127\.0\.0\.1|localhost):5101\/[a-z0-9-]{3,40}\/us-central1\/helperApi$/;
const okServer = (u) => u === PROD_SERVER || DEV_SERVER.test(String(u || ''));

let jobBusy = null;
let jobTabId = null;
let ticking = false;

async function serverUrl() {
  const { server } = await get(['server']);
  return okServer(server) ? server : PROD_SERVER;
}

/** One call to CoBunk's server. A 401 means this computer was removed: the key is dropped. */
async function api(path, body) {
  const { key } = await get(['key']);
  if (!key && path !== 'pair') return { success: false, unpaired: true, message: 'This computer isn\'t paired.' };
  let res;
  try {
    res = await fetch(`${await serverUrl()}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key && path !== 'pair' ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify(body || {}),
    });
  } catch {
    return { success: false, offline: true, message: 'Can\'t reach CoBunk. Check the internet connection.' };
  }
  if (res.status === 401 && path !== 'pair') {
    await set({ key: null, paired: null, running: false, coreStatus: 'This computer was removed from CoBunk. Pair it again.' });
    return { success: false, unpaired: true, message: 'This computer was removed from CoBunk. Pair it again.' };
  }
  let data;
  try { data = await res.json(); } catch { data = { success: false, message: `CoBunk answered ${res.status}` }; }
  return { ...data, httpStatus: res.status };
}

async function pairWith(code, name) {
  const r = await api('pair', { code, name, version: VERSION });
  if (!r.success || !r.key) return { ok: false, message: r.message || 'That didn\'t work. Make a new code and try again.' };
  await set({ key: r.key, paired: { deviceName: r.deviceName, businessName: r.businessName }, running: true, coreStatus: 'Paired. Waiting for the first job.' });
  tick();
  return { ok: true, deviceName: r.deviceName, businessName: r.businessName };
}

async function unpair() {
  await api('unpair', {});
  await set({ key: null, paired: null, running: false, coreStatus: 'Not paired.' });
  return { ok: true };
}

async function setRunning(running) {
  await set({ running: !!running, coreStatus: running ? 'Running.' : 'Stopped on this computer. Nothing runs until you turn it back on.' });
  await api('hello', { version: VERSION, running: !!running });
  if (running) tick();
  return { ok: true };
}

async function coreState() {
  const { key, paired, running, coreStatus, lastCheck } = await get(['key', 'paired', 'running', 'coreStatus', 'lastCheck']);
  return { paired: key ? paired || {} : null, running: running !== false, status: coreStatus || '', lastCheck: lastCheck || null, busy: jobBusy, version: VERSION };
}

/** The helper's own window for jobs: opened without taking the focus, then reused. */
async function jobTab(url) {
  const { jobWindowId, jobTab: savedTab } = await get(['jobWindowId', 'jobTab']);
  if (jobWindowId && savedTab) {
    try {
      const tab = await chrome.tabs.get(savedTab);
      if (tab && tab.windowId === jobWindowId) {
        await chrome.tabs.update(savedTab, { url });
        jobTabId = savedTab;
        return savedTab;
      }
    } catch { /* the window was closed */ }
  }
  const win = await chrome.windows.create({ url, type: 'normal', width: 1200, height: 900, focused: false });
  const id = win.tabs && win.tabs[0] && win.tabs[0].id;
  await set({ jobWindowId: win.id, jobTab: id });
  jobTabId = id;
  return id;
}

async function selfUpdate() {
  try {
    const m = await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json();
    if (CJ.newer(m.version, VERSION) && !jobBusy) { chrome.runtime.reload(); return true; }
  } catch { /* keep going */ }
  return false;
}

async function tick() {
  if (ticking || jobBusy) return;
  ticking = true;
  try { await tickOnce(); } finally { ticking = false; }
}

async function tickOnce() {
  if (await selfUpdate()) return;
  const { key, running, pendingReport } = await get(['key', 'running', 'pendingReport']);
  if (!key) return;
  if (pendingReport) {
    const r = await api('report', pendingReport);
    if (r.success || r.httpStatus === 409 || r.unpaired) await set({ pendingReport: null });
    else return;
  }
  if (running === false) { await api('hello', { version: VERSION, running: false }); return; }
  const r = await api('next', { version: VERSION, running: true });
  const lastCheck = { at: Date.now(), halted: r.halted || null, wait: r.wait || null, error: r.success === false ? r.message || null : null };
  await set({ lastCheck, coreStatus: r.halted ? `Stopped: ${r.halted}. An owner can resume it in CoBunk.` : r.job ? `Working: ${r.job.label || r.job.kind}.` : r.wait || lastCheck.error || 'Waiting.' });
  if (r.job) await runServerJob(r.job);
}

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((resolve) => setTimeout(() => resolve({ outcome: 'failed', detail: 'It took too long, so the helper stopped it.' }), ms))]);
}

async function inJobTab(tabId, job, ctx) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['rules.js', 'fill.js', 'arules.js', 'actions.js'], injectImmediately: true });
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: (j, c) => globalThis.CoBunkActions.run(j, c), args: [job, ctx] });
  return (res && res.result) || { outcome: 'failed', detail: 'The page script did not answer' };
}

async function report(job, res) {
  const mark = (await get([`pressed:${job.id}`]))[`pressed:${job.id}`];
  const body = { jobId: job.id, outcome: res.outcome, detail: res.detail, result: res.result, maybeSent: !!mark && !['posted', 'pending_approval', 'already_there', 'answered', 'replied'].includes(res.outcome) };
  const r = await api('report', body);
  if (r.success || r.httpStatus === 409) {
    if (mark) await chrome.storage.local.remove(`pressed:${job.id}`);
  } else if (!r.unpaired) {
    await set({ pendingReport: body });
  }
}

async function runServerJob(job) {
  const problem = CJ.jobProblem(job);
  if (problem) return report(job, { outcome: 'failed', detail: problem });
  if (CJ.startDecision(await get([`pressed:${job.id}`]), job.id) === 'maybeSent') {
    return report(job, { outcome: 'failed', detail: 'This computer may have pressed it already. Look on Facebook before doing it again.' });
  }
  jobBusy = job.id;
  let stopped = null;
  // Every 20 seconds: should it stop? The call also keeps this worker awake for the whole job.
  const checker = setInterval(async () => {
    chrome.runtime.getPlatformInfo().catch(() => {});
    const c = await api('job-check', { jobId: job.id });
    if (c.stop && !stopped) {
      stopped = c.reason || 'Stopped in CoBunk';
      if (jobTabId) chrome.tabs.update(jobTabId, { url: 'about:blank' }).catch(() => {});
    }
  }, CJ.CHECK_EVERY_MS);
  let result = null;
  try {
    const tabId = await jobTab(CJ.startUrl(job));
    let ctx = {};
    const limit = Math.max(30_000, (job.timeoutMs || 5 * 60_000) - 15_000);
    const until = Date.now() + limit;
    for (let step = 0; step < 6 && !stopped; step++) {
      if (!(await loaded(tabId, 45_000))) { result = { outcome: 'failed', detail: 'Facebook did not load' }; break; }
      const res = await withTimeout(inJobTab(tabId, job, ctx), Math.max(5_000, until - Date.now()));
      if (stopped) break;
      if (res && res.goto) {
        if (!CJ.okGoto(res.goto)) { result = { outcome: 'failed', detail: 'The job tried to leave Facebook' }; break; }
        ctx = res.ctx || {};
        await chrome.tabs.update(tabId, { url: res.goto });
        continue;
      }
      result = res;
      break;
    }
    if (stopped) result = { outcome: 'stopped', detail: stopped };
    if (!result) result = { outcome: 'failed', detail: 'The job didn\'t finish' };
  } catch (err) {
    result = stopped ? { outcome: 'stopped', detail: stopped } : { outcome: 'failed', detail: `Helper error: ${String((err && err.message) || err).slice(0, 160)}` };
  } finally {
    clearInterval(checker);
  }
  await report(job, result);
  if (jobTabId) chrome.tabs.update(jobTabId, { url: 'about:blank' }).catch(() => {});
  jobBusy = null;
  await set({ coreStatus: `Last job: ${job.label || job.kind}: ${result.detail || result.outcome}.` });
}

/** The page asks to press (an approved post, thread comment, answers or reply). Yes only from CoBunk's server. */
async function submitFor(jobId, tabId) {
  if (!jobBusy || jobId !== jobBusy || tabId !== jobTabId) return { ok: false, message: 'That isn\'t the job the helper is doing.' };
  const r = await api('submit', { jobId });
  if (!r.ok) return { ok: false, message: r.message || 'CoBunk did not say yes' };
  await set({ [`pressed:${jobId}`]: Date.now() });
  return { ok: true };
}

/** Messages from a Facebook tab: the "CoBunk ▾" menu (m-…) anywhere, the job's page (a-…) only in the job's tab. */
/** Marketplace listings the helper opened to read for the panel (market.js): tab id → hands back what it read. */
const readers = new Map();

/** Opens one Marketplace listing in a tab behind the person's, waits for market.js there to read it, and closes it. */
async function lookAt(id, from) {
  if (!/^\d{5,25}$/.test(id)) return { ok: false };
  let tabId = null;
  try {
    const tab = await chrome.tabs.create({ url: `https://www.facebook.com/marketplace/item/${id}/`, active: false, windowId: from.windowId, index: from.index + 1 });
    tabId = tab.id;
    return await new Promise((resolve) => {
      readers.set(tabId, resolve);
      setTimeout(() => resolve({ ok: false }), 75000);
    });
  } catch {
    return { ok: false };
  } finally {
    if (tabId != null) {
      readers.delete(tabId);
      chrome.tabs.remove(tabId).catch(() => {});
    }
  }
}

function onFacebookTab(msg, sender, reply) {
  const type = String(msg.type);
  if (type.startsWith('a-')) {
    if (sender.tab.id !== jobTabId) return false;
    if (type === 'a-submit') { submitFor(String(msg.jobId || ''), sender.tab.id).then(reply); return true; }
    if (type === 'a-wait') { setTimeout(() => reply({ ok: true }), Math.min(Number(msg.ms) || 0, CJ.PAGE_WAIT_MAX_MS)); return true; }
    return false;
  }
  if (type === 'm-hello') {
    // filters: the company's search as it is now in CoBunk (Marketplace's panel sorts results by it); the copy from
    // the last time CoBunk was open if the server can't be reached.
    Promise.all([get(['key', 'jobTab', 'zconfig']), api('market-search', {})]).then(([{ key, jobTab: t, zconfig }, r]) => reply({
      paired: !!key, helperTab: sender.tab.id === (jobTabId || t) || readers.has(sender.tab.id), filters: (r && r.success && r.filters) || (zconfig && zconfig.filters) || null,
    }));
    return true;
  }
  if (type === 'm-look') {
    if (sender.tab.id === jobTabId || readers.has(sender.tab.id)) return false;
    lookAt(String(msg.id || ''), sender.tab).then(reply);
    return true;
  }
  if (type === 'm-reader') { reply({ read: readers.has(sender.tab.id) }); return false; }
  if (type === 'm-read') {
    const done = readers.get(sender.tab.id);
    if (done) done({ ok: true, text: String(msg.text || '').slice(0, 8000), seller: String(msg.seller || '').slice(0, 80) });
    reply({ ok: true });
    return false;
  }
  if (type === 'm-action') {
    api('post-action', { action: msg.action, post: msg.post }).then((r) => reply({ ok: !!r.success, message: r.message || (r.success ? 'Done.' : 'That didn\'t work.'), openPath: r.openPath || null }));
    return true;
  }
  if (type === 'm-market') {
    if (sender.tab.id === jobTabId) return false;
    api('market-save', { listings: Array.isArray(msg.listings) ? msg.listings.slice(0, 40) : [] }).then((r) => reply({ ok: !!r.success, message: r.message || (r.success ? 'Saved.' : 'That didn\'t work.'), results: Array.isArray(r.results) ? r.results : [] }));
    return true;
  }
  if (type === 'm-open') {
    get(['appOrigin']).then(({ appOrigin }) => {
      const path = String(msg.path || '/');
      if (/^\/[A-Za-z0-9/_-]{0,80}$/.test(path)) chrome.tabs.create({ url: `${appOrigin || 'https://app.cobunk.com'}${path}` });
      reply({ ok: true });
    });
    return true;
  }
  return false;
}

/** Messages from the popup (p-…). */
function onPopup(msg, reply) {
  const type = String(msg.type);
  if (type === 'p-state') { coreState().then(reply); return true; }
  if (type === 'p-pair') { pairWith(String(msg.code || ''), String(msg.name || '')).then(reply); return true; }
  if (type === 'p-unpair') { unpair().then(reply); return true; }
  if (type === 'p-running') { setRunning(!!msg.running).then(reply); return true; }
  if (type === 'p-tick') { tick().then(() => coreState()).then(reply); return true; }
  return false;
}

/** From CoBunk's page (bridge.js): the server to use (only CoBunk's own, or its local emulator), and a code to pair with. */
async function fromCobunkPage(msg, origin) {
  if (/^https:\/\/(?:app\.cobunk\.com|cobunk\.com|cobunk-app\.web\.app)$|^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin)) await set({ appOrigin: origin });
  if (msg.type === 'core-server') {
    if (okServer(msg.url)) await set({ server: msg.url });
    return coreState();
  }
  if (msg.type === 'core-pair') return pairWith(String(msg.code || ''), String(msg.name || ''));
  if (msg.type === 'core-state') return coreState();
  return null;
}

chrome.alarms.create('tick', { periodInMinutes: CJ.TICK_MINUTES });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'tick') tick(); });
chrome.runtime.onStartup.addListener(() => { tick(); });
chrome.runtime.onInstalled.addListener(() => { tick(); });

globalThis.CoBunkCore = { api, tick, onFacebookTab, onPopup, fromCobunkPage, coreState, okServer, PROD_SERVER };
