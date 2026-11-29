/*
 * CoBunk helper: background worker, for Facebook (below) and Zillow (the section at the end).
 *
 * CoBunk's page (Fill rooms › Post on Facebook) asks for one job when a person presses "Fill in on Facebook". The
 * job reaches this worker through bridge.js. The worker checks it (rules.js), opens Facebook in the helper's own
 * Chrome window, runs fill.js, and tells CoBunk "ready: press Post". Then it waits for the person to press Post
 * or Publish and tells CoBunk what happened, so CoBunk can record it.
 *
 * One job at a time. Its own pace on top of CoBunk's (a gap between fills and a daily cap). On any Facebook
 * warning it stops itself and refuses every job until CoBunk sends Resume (the person presses Resume).
 * It keeps no Facebook password, reads no messages, and never presses Post, Publish, Join, Send or Comment.
 */
importScripts('rules.js', 'zrules.js');

const R = globalThis.CoBunkFbRules;
const VERSION = chrome.runtime.getManifest().version;
const get = (keys) => chrome.storage.local.get(keys);
const set = (obj) => chrome.storage.local.set(obj);

let busy = null;

async function helperTab(url) {
  const { windowId, tabId } = await get(['windowId', 'tabId']);
  if (windowId && tabId) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab && tab.windowId === windowId) {
        await chrome.tabs.update(tabId, { url, active: true });
        await chrome.windows.update(windowId, { focused: true });
        return tabId;
      }
    } catch { /* the window was closed */ }
  }
  const win = await chrome.windows.create({ url, type: 'normal', width: 1100, height: 900, focused: true });
  const id = win.tabs && win.tabs[0] && win.tabs[0].id;
  await set({ windowId: win.id, tabId: id });
  return id;
}

function loaded(tabId, timeoutMs = 45_000, site = 'https://www.facebook.com/') {
  return new Promise((resolve) => {
    const done = (ok) => { chrome.tabs.onUpdated.removeListener(on); clearTimeout(t); resolve(ok); };
    const on = (id, info) => { if (id === tabId && info.status === 'complete') done(true); };
    const t = setTimeout(() => done(false), timeoutMs);
    chrome.tabs.onUpdated.addListener(on);
    chrome.tabs.get(tabId).then((tab) => { if (tab.status === 'complete' && tab.url && tab.url.startsWith(site)) done(true); }).catch(() => done(false));
  });
}

async function inTab(tabId, fnName, job) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ['rules.js', 'fill.js'] });
  const [res] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (name, j) => globalThis.CoBunkFill[name](j),
    args: [fnName, job],
  });
  return (res && res.result) || { outcome: 'failed', detail: 'The page script did not answer' };
}

function tell(senderTabId, msg) {
  if (senderTabId) chrome.tabs.sendMessage(senderTabId, { ...msg, version: VERSION }).catch(() => {});
}

async function halt(reason) {
  const { pace } = await get(['pace']);
  await set({ pace: { ...(pace || {}), halted: reason.slice(0, 200) } });
}

async function runJob(job, senderTabId) {
  const problem = R.jobProblem(job);
  if (problem) return tell(senderTabId, { type: 'result', jobId: job && job.id, stage: 'fill', outcome: 'refused', detail: problem });
  if (busy) return tell(senderTabId, { type: 'result', jobId: job.id, stage: 'fill', outcome: 'refused', detail: 'The helper is already filling something in. Finish that one first.' });
  const { pace } = await get(['pace']);
  const slow = R.paceProblem(pace, Date.now());
  if (slow) return tell(senderTabId, { type: 'result', jobId: job.id, stage: 'fill', outcome: 'refused', detail: slow });
  busy = job.id;
  // Chrome stops an idle extension worker after about 30 seconds, even while a page script runs. A cheap call every
  // 20 seconds keeps it awake until the job is reported.
  const awake = setInterval(() => { chrome.runtime.getPlatformInfo().catch(() => {}); }, 20_000);
  try {
    await set({ pace: R.paceAfter(pace, Date.now()) });
    const url = job.kind === 'group' ? job.url : R.MARKETPLACE_CREATE;
    const tabId = await helperTab(url);
    if (!(await loaded(tabId))) return tell(senderTabId, { type: 'result', jobId: job.id, stage: 'fill', outcome: 'failed', detail: 'Facebook did not load' });
    const filled = await inTab(tabId, 'fill', job);
    if (filled.outcome === 'blocked') await halt(filled.detail);
    tell(senderTabId, { type: 'result', jobId: job.id, stage: 'fill', ...filled });
    if (filled.outcome !== 'ready') return;
    const done = await inTab(tabId, 'watch', job).catch(() => ({ outcome: 'closed', detail: 'The helper window was closed' }));
    if (done.outcome === 'blocked') await halt(done.detail);
    tell(senderTabId, { type: 'result', jobId: job.id, stage: 'watch', ...done });
  } catch (err) {
    tell(senderTabId, { type: 'result', jobId: job.id, stage: 'fill', outcome: 'failed', detail: `Helper error: ${String((err && err.message) || err).slice(0, 160)}` });
  } finally {
    clearInterval(awake);
    busy = null;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || !sender.tab) return false;
  // Zillow tabs may only send the Zillow panel's own messages (z-…); CoBunk's pages (bridge.js) send the rest.
  const fromZillow = String(sender.tab.url || sender.url || '').startsWith('https://www.zillow.com/');
  if (fromZillow !== String(msg.type).startsWith('z-')) return false;
  if (fromZillow) return onZillowPanel(msg, sender, reply);
  if (msg.type === 'hello') {
    get(['pace', 'zpace']).then(({ pace, zpace }) => {
      reply({ version: VERSION, halted: (pace && pace.halted) || null, busy: !!busy, zillow: zStatus(zpace) });
      flushOutbox();
    });
    return true;
  }
  if (msg.type === 'resume' && msg.site === 'zillow') { zResume().then(() => reply({ ok: true })); return true; }
  if (msg.type === 'stop' && msg.site === 'zillow') { zHalt('Stopped in CoBunk').then(() => reply({ ok: true })); return true; }
  if (msg.type === 'zillow-listen' || msg.type === 'zillow-ack' || msg.type === 'zillow-job') return onZillowCobunk(msg, sender, reply);
  if (msg.type === 'fill') { runJob(msg.job, sender.tab.id); reply({ accepted: true }); return false; }
  if (msg.type === 'resume') {
    get(['pace']).then(({ pace }) => { const p = { ...(pace || {}) }; delete p.halted; return set({ pace: p }); }).then(() => reply({ ok: true }));
    return true;
  }
  if (msg.type === 'stop') {
    halt('Stopped in CoBunk').then(() => reply({ ok: true }));
    return true;
  }
  return false;
});

// ---- Zillow ------------------------------------------------------------------------------------------------------
//
// The Zillow panel (zillow.js) saves listings and fills in the landlord message when the person presses its buttons.
// CoBunk (Leads › Find leads) can also ask for a job: open a Zillow page, or open a listing and fill in the message.
// Saves and sent messages reach CoBunk as events; CoBunk answers each one (zillow-ack). If no CoBunk tab is open,
// events wait in the outbox (in this Chrome) until one is.
//
// Its own pace and stop, apart from Facebook's: zpace in storage, the caps in zrules.js. Any Zillow check page stops
// Zillow work until someone presses Resume in CoBunk. It never presses Send and never opens Zillow's messages.

const Z = globalThis.CoBunkZillowRules;
const ZILLOW = 'https://www.zillow.com/';
let zBusy = null;
const acks = new Map();

const zStatus = (zpace) => ({ halted: (zpace && zpace.halted) || null, messagesLeft: Z.leftToday(zpace, Date.now(), 'message'), busy: !!zBusy });

async function listeners() {
  const { zlisten } = await chrome.storage.session.get(['zlisten']);
  return Array.isArray(zlisten) ? zlisten : [];
}
async function setListeners(ids) { await chrome.storage.session.set({ zlisten: ids.slice(0, 10) }); }
chrome.tabs.onRemoved.addListener((id) => { listeners().then((ids) => { if (ids.includes(id)) setListeners(ids.filter((x) => x !== id)); }); });

async function zHalt(reason) {
  const { zpace } = await get(['zpace']);
  await set({ zpace: { ...(zpace || {}), halted: String(reason).slice(0, 200) } });
  await zBroadcast();
}
async function zResume() {
  const { zpace } = await get(['zpace']);
  const p = { ...(zpace || {}) };
  delete p.halted;
  await set({ zpace: p });
  await zBroadcast();
}
/** Tells every Zillow tab and CoBunk tab the helper's Zillow state (stopped or not). */
async function zBroadcast() {
  const { zpace } = await get(['zpace']);
  const st = zStatus(zpace);
  const ids = await listeners();
  const tabs = await chrome.tabs.query({ url: 'https://www.zillow.com/*' }).catch(() => []);
  for (const t of tabs) chrome.tabs.sendMessage(t.id, { type: 'z-state', state: { halted: st.halted, connected: ids.length > 0 } }).catch(() => {});
  for (const id of ids) chrome.tabs.sendMessage(id, { type: 'status', version: VERSION, zillow: st }).catch(() => {});
}

/** Sends one event to CoBunk and waits for its answer. null: no CoBunk tab answered, so it waits in the outbox. */
async function deliver(event, timeoutMs = 8000) {
  const ids = await listeners();
  for (const id of ids) {
    const answer = new Promise((resolve) => {
      const t = setTimeout(() => { acks.delete(event.id); resolve(null); }, timeoutMs);
      acks.set(event.id, (r) => { clearTimeout(t); acks.delete(event.id); resolve(r); });
    });
    const sent = await chrome.tabs.sendMessage(id, { type: 'zillow-event', event }).then(() => true).catch(() => false);
    if (!sent) { const a = acks.get(event.id); if (a) a(null); continue; }
    const r = await answer;
    if (r) return r;
  }
  return null;
}
async function queue(event) {
  const { zoutbox } = await get(['zoutbox']);
  await set({ zoutbox: [...(zoutbox || []), event].slice(-200) });
}
let flushing = false;
async function flushOutbox() {
  if (flushing) return;
  flushing = true;
  try {
    const { zoutbox } = await get(['zoutbox']);
    if (!zoutbox || !zoutbox.length) return;
    const left = [];
    for (const e of zoutbox) if (!(await deliver(e, 6000))) left.push(e);
    const now = await get(['zoutbox']);
    const added = (now.zoutbox || []).filter((e) => !zoutbox.some((x) => x.id === e.id));
    await set({ zoutbox: [...left, ...added] });
  } finally {
    flushing = false;
  }
}
const eventId = () => `ze-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
/** Only plain listing facts cross to CoBunk. */
function cleanListing(l) {
  if (!l || typeof l !== 'object') return null;
  const str = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined);
  const nr = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e7 ? v : undefined);
  const url = Z.listingUrl(String(l.url || ''));
  return {
    zpid: str(l.zpid, 20), url: url || undefined, address: str(l.address, 120), city: str(l.city, 60), state: str(l.state, 2), zip: str(l.zip, 10),
    rent: nr(l.rent), beds: nr(l.beds), baths: nr(l.baths), sqft: nr(l.sqft), homeType: str(l.homeType, 20),
    forRent: l.forRent !== false, building: l.building === true, who: ['owner', 'manager'].includes(l.who) ? l.who : 'unknown', whoWords: str(l.whoWords, 120), listedByName: str(l.listedByName, 80),
  };
}
async function scriptFor(listing) {
  const { zconfig } = await get(['zconfig']);
  if (!zconfig || !zconfig.template) return null;
  return Z.fillScript(zconfig.template, { ...(zconfig.vars || {}), address: listing && listing.address, city: listing && listing.city }).text;
}

function onZillowPanel(msg, sender, reply) {
  (async () => {
    const { zpace, zconfig } = await get(['zpace', 'zconfig']);
    const now = Date.now();
    if (msg.type === 'z-hello') return reply({ halted: (zpace && zpace.halted) || null, connected: (await listeners()).length > 0, filters: (zconfig && zconfig.filters) || null });
    if (msg.type === 'z-block') { if (!(zpace && zpace.halted)) await zHalt(String(msg.detail || 'Zillow showed a check page')); return reply({ ok: true }); }
    if (zpace && zpace.halted) return reply({ refused: Z.paceProblem(zpace, now, 'save') });
    if (msg.type === 'z-save') {
      const list = (Array.isArray(msg.listings) ? msg.listings : []).map(cleanListing).filter((l) => l && l.address).slice(0, 60);
      if (!list.length) return reply({ refused: 'CoBunk could not read an address on this page.' });
      const left = Z.leftToday(zpace, now, 'save');
      if (!left) return reply({ refused: Z.paceProblem(zpace, now, 'save') });
      const take = list.slice(0, left);
      await set({ zpace: Z.paceAfter(zpace, now, 'save', take.length) });
      const event = { id: eventId(), kind: 'save', listings: take, at: now };
      const r = await deliver(event);
      if (!r) { await queue(event); return reply({ queued: true }); }
      return reply(r);
    }
    if (msg.type === 'z-fill-ask') {
      if (zBusy) return reply({ refused: 'The helper is already filling in a message. Finish that one first.' });
      const slow = Z.paceProblem(zpace, now, 'message');
      if (slow) return reply({ refused: slow });
      const text = await scriptFor(cleanListing(msg.listing));
      if (!text) return reply({ refused: 'Open CoBunk once (Leads › Find leads) so the helper has your landlord script.' });
      await set({ zpace: Z.paceAfter(zpace, now, 'message') });
      return reply({ text });
    }
    if (msg.type === 'z-messaged') {
      const listing = cleanListing(msg.listing);
      if (msg.outcome !== 'sent' || !listing) return reply({ ok: true });
      const event = { id: eventId(), kind: 'message', listing, text: String(msg.text || '').slice(0, 1500), at: now };
      if (!(await deliver(event))) await queue(event);
      return reply({ ok: true });
    }
    return reply(null);
  })().catch((err) => reply({ refused: `Helper error: ${String((err && err.message) || err).slice(0, 160)}` }));
  return true;
}

function onZillowCobunk(msg, sender, reply) {
  if (msg.type === 'zillow-ack') {
    const done = msg.id && acks.get(msg.id);
    if (done) done(msg.result || { outcome: 'saved' });
    reply({ ok: true });
    return false;
  }
  if (msg.type === 'zillow-listen') {
    (async () => {
      const c = msg.config || {};
      const okText = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
      const nr = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
      const vars = c.vars || {};
      const f = c.filters || {};
      await set({ zconfig: {
        template: okText(c.template, 1500),
        vars: { company: okText(vars.company, 120), yourName: okText(vars.yourName, 120), contact: okText(vars.contact, 200) },
        filters: { minBeds: nr(f.minBeds), minSqft: nr(f.minSqft), maxRent: nr(f.maxRent) },
      } });
      const ids = await listeners();
      await setListeners([sender.tab.id, ...ids.filter((x) => x !== sender.tab.id)]);
      const { zpace } = await get(['zpace']);
      reply({ ok: true, version: VERSION, zillow: zStatus(zpace) });
      zBroadcast();
      flushOutbox();
    })();
    return true;
  }
  if (msg.type === 'zillow-job') { runZillowJob(msg.job, sender.tab.id); reply({ accepted: true }); return false; }
  return false;
}

async function contentReady(tabId) {
  for (let i = 0; i < 20; i++) {
    const r = await chrome.tabs.sendMessage(tabId, { type: 'z-ping' }).catch(() => null);
    if (r && r.ok) return true;
    await new Promise((x) => setTimeout(x, 700));
  }
  return false;
}

async function runZillowJob(job, senderTabId) {
  const res = (stage, r) => tell(senderTabId, { type: 'result', jobId: job && job.id, stage, ...r });
  const problem = Z.jobProblem(job);
  if (problem) return res('fill', { outcome: 'refused', detail: problem });
  if (zBusy) return res('fill', { outcome: 'refused', detail: 'The helper is already working on Zillow. Finish that one first.' });
  const kind = job.kind === 'zillow-open' ? 'open' : 'message';
  const { zpace } = await get(['zpace']);
  const slow = Z.paceProblem(zpace, Date.now(), kind);
  if (slow) return res('fill', { outcome: 'refused', detail: slow });
  zBusy = job.id;
  const awake = setInterval(() => { chrome.runtime.getPlatformInfo().catch(() => {}); }, 20_000);
  try {
    await set({ zpace: Z.paceAfter(zpace, Date.now(), kind) });
    const tabId = await helperTab(job.url);
    if (!(await loaded(tabId, 45_000, ZILLOW)) || !(await contentReady(tabId))) return res('fill', { outcome: 'failed', detail: 'Zillow did not load' });
    const read = await chrome.tabs.sendMessage(tabId, { type: 'z-read' }).catch(() => null);
    if (read && read.blocked) { await zHalt(read.blocked); return res('fill', { outcome: 'blocked', detail: read.blocked }); }
    if (kind === 'open') return res('fill', { outcome: 'ready', detail: 'Opened on Zillow' });
    const listing = cleanListing(read && read.listing);
    const { zconfig } = await get(['zconfig']);
    const text = Z.fillScript(job.text, { ...((zconfig && zconfig.vars) || {}), address: listing && listing.address, city: listing && listing.city }).text;
    const filled = (await chrome.tabs.sendMessage(tabId, { type: 'z-fill', text }).catch(() => null)) || { outcome: 'failed', detail: 'The Zillow page did not answer' };
    if (filled.outcome === 'blocked') await zHalt(filled.detail);
    res('fill', filled);
    if (filled.outcome !== 'ready') return;
    const done = (await chrome.tabs.sendMessage(tabId, { type: 'z-watch', text }).catch(() => null)) || { outcome: 'closed', detail: 'The helper window was closed' };
    if (done.outcome === 'blocked') await zHalt(done.detail);
    if (done.outcome === 'sent') {
      const event = { id: eventId(), kind: 'message', listing: listing || { url: job.url, who: 'unknown' }, leadId: typeof job.leadId === 'string' ? job.leadId.slice(0, 80) : undefined, text, at: Date.now() };
      if (!(await deliver(event))) await queue(event);
    }
    res('watch', done);
  } catch (err) {
    res('fill', { outcome: 'failed', detail: `Helper error: ${String((err && err.message) || err).slice(0, 160)}` });
  } finally {
    clearInterval(awake);
    zBusy = null;
  }
}
