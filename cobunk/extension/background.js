/*
 * CoBunk helper: background worker, for Facebook (below), then Zillow, Craigslist and LinkedIn (the sections at the end).
 *
 * Since 2.0.0 most Facebook work comes from CoBunk's server instead (core.js, loaded at the end): a paired computer
 * asks every minute for its next job and runs it in its own window. That includes approved group posts, which the
 * helper posts itself. The Marketplace fill below stays as it was: the person presses Publish.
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
importScripts('rules.js', 'common.js', 'zrules.js', 'crules.js', 'lrules.js', 'arules.js');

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
  // The popup (no tab): the server-driven core's pairing and on/off switch.
  if (msg && !sender.tab && sender.id === chrome.runtime.id && String(msg.type).startsWith('p-')) return CoBunkCore.onPopup(msg, reply);
  if (!msg || !sender.tab) return false;
  // Facebook tabs may only send the "CoBunk ▾" menu's messages (m-…) and, in the job window, the job's (a-…).
  const fromFacebook = String(sender.tab.url || sender.url || '').startsWith('https://www.facebook.com/');
  if (fromFacebook !== /^[ma]-/.test(String(msg.type))) return false;
  if (fromFacebook) return CoBunkCore.onFacebookTab(msg, sender, reply);
  if (String(msg.type).startsWith('core-')) {
    CoBunkCore.fromCobunkPage(msg, sender.origin || new URL(sender.tab.url).origin).then(reply);
    return true;
  }
  // Zillow tabs may only send the Zillow panel's messages (z-…), Craigslist tabs only the Craigslist panel's (c-…),
  // LinkedIn tabs only the LinkedIn panel's (l-…); CoBunk's pages (bridge.js) send the rest.
  const from = String(sender.tab.url || sender.url || '');
  const type = String(msg.type);
  const fromZillow = from.startsWith('https://www.zillow.com/');
  const fromCraigslist = CL.isCraigslist(from);
  const fromLinkedIn = LI.isLinkedIn(from);
  if (fromZillow !== type.startsWith('z-') || fromCraigslist !== type.startsWith('c-') || fromLinkedIn !== type.startsWith('l-')) return false;
  if (fromZillow) return onZillowPanel(msg, sender, reply);
  if (fromCraigslist) return onCraigslistPanel(msg, sender, reply);
  if (fromLinkedIn) return onLinkedInPanel(msg, sender, reply);
  if (msg.type === 'hello') {
    Promise.all([get(['pace', 'zpace', 'cpace', 'lpace']), CoBunkCore.coreState()]).then(([{ pace, zpace, cpace, lpace }, core]) => {
      reply({ version: VERSION, halted: (pace && pace.halted) || null, busy: !!busy, zillow: zStatus(zpace), craigslist: cStatus(cpace), linkedin: lStatus(lpace), core });
      flushOutbox();
    });
    return true;
  }
  if (msg.type === 'resume' && msg.site === 'zillow') { zResume().then(() => reply({ ok: true })); return true; }
  if (msg.type === 'stop' && msg.site === 'zillow') { zHalt('Stopped in CoBunk').then(() => reply({ ok: true })); return true; }
  if (msg.type === 'resume' && msg.site === 'craigslist') { cResume().then(() => reply({ ok: true })); return true; }
  if (msg.type === 'stop' && msg.site === 'craigslist') { cHalt('Stopped in CoBunk').then(() => reply({ ok: true })); return true; }
  if (msg.type === 'resume' && msg.site === 'linkedin') { lResume().then(() => reply({ ok: true })); return true; }
  if (msg.type === 'stop' && msg.site === 'linkedin') { lHalt('Stopped in CoBunk').then(() => reply({ ok: true })); return true; }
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

const zStatus = (zpace) => ({ halted: (zpace && zpace.halted) || null, human: !!(zpace && zpace.halted && zpace.human), messagesLeft: Z.leftToday(zpace, Date.now(), 'message'), busy: !!zBusy });

async function listeners() {
  const { zlisten } = await chrome.storage.session.get(['zlisten']);
  return Array.isArray(zlisten) ? zlisten : [];
}
async function setListeners(ids) { await chrome.storage.session.set({ zlisten: ids.slice(0, 10) }); }
chrome.tabs.onRemoved.addListener((id) => { listeners().then((ids) => { if (ids.includes(id)) setListeners(ids.filter((x) => x !== id)); }); });

async function zHalt(reason) {
  const { zpace } = await get(['zpace']);
  // A person check (Press & Hold) never replaces a stop already in place: a hard block or a stop from CoBunk stays.
  const human = Z.isHumanCheck(reason);
  if (human && zpace && zpace.halted) return zBroadcast();
  await set({ zpace: { ...(zpace || {}), halted: human ? Z.HUMAN_NOTE : String(reason).slice(0, 200), human } });
  await zBroadcast();
}
async function zResume() {
  const { zpace } = await get(['zpace']);
  const p = { ...(zpace || {}) };
  delete p.halted;
  delete p.human;
  await set({ zpace: p });
  await zBroadcast();
}
/** Tells every Zillow tab and CoBunk tab the helper's Zillow state (stopped or not). */
async function zBroadcast() {
  const { zpace } = await get(['zpace']);
  const st = zStatus(zpace);
  const ids = await listeners();
  const tabs = await chrome.tabs.query({ url: 'https://www.zillow.com/*' }).catch(() => []);
  for (const t of tabs) chrome.tabs.sendMessage(t.id, { type: 'z-state', state: { halted: st.halted, human: st.human, connected: ids.length > 0 } }).catch(() => {});
  const { cpace } = await get(['cpace']);
  const cst = cStatus(cpace);
  const cl = await chrome.tabs.query({ url: 'https://*.craigslist.org/*' }).catch(() => []);
  for (const t of cl) chrome.tabs.sendMessage(t.id, { type: 'c-state', state: { halted: cst.halted, connected: ids.length > 0 } }).catch(() => {});
  const { lpace } = await get(['lpace']);
  const lst = lStatus(lpace);
  const lt = await chrome.tabs.query({ url: 'https://www.linkedin.com/*' }).catch(() => []);
  for (const t of lt) chrome.tabs.sendMessage(t.id, { type: 'l-state', state: { halted: lst.halted, connected: ids.length > 0 } }).catch(() => {});
  for (const id of ids) chrome.tabs.sendMessage(id, { type: 'status', version: VERSION, zillow: st, craigslist: cst, linkedin: lst }).catch(() => {});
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
    photo: Z.photoUrl(l.photo) || undefined,
    yearBuilt: Number.isInteger(l.yearBuilt) && l.yearBuilt >= 1800 && l.yearBuilt <= 2100 ? l.yearBuilt : undefined,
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
    if (msg.type === 'z-hello') return reply({ halted: (zpace && zpace.halted) || null, human: !!(zpace && zpace.halted && zpace.human), connected: (await listeners()).length > 0, filters: (zconfig && zconfig.filters) || null });
    if (msg.type === 'z-block') { if (!(zpace && zpace.halted) || (zpace.human && !Z.isHumanCheck(msg.detail))) await zHalt(String(msg.detail || 'Zillow showed a check page')); return reply({ ok: true }); }
    // The person passed Zillow's Press & Hold and the page is normal again: carry on. Only a person check clears this way.
    if (msg.type === 'z-clear') { if (zpace && zpace.halted && zpace.human) await zResume(); return reply({ ok: true }); }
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
        filters: { minBeds: nr(f.minBeds), minSqft: nr(f.minSqft), maxRent: nr(f.maxRent), housesOnly: f.housesOnly !== false, ownersOnly: f.ownersOnly !== false },
        craigslist: { template: okText(c.craigslist && c.craigslist.template, 3000), subject: okText(c.craigslist && c.craigslist.subject, 120) },
        linkedin: linkedInConfig(c.linkedin),
      } });
      const ids = await listeners();
      await setListeners([sender.tab.id, ...ids.filter((x) => x !== sender.tab.id)]);
      const { zpace, cpace, lpace } = await get(['zpace', 'cpace', 'lpace']);
      reply({ ok: true, version: VERSION, zillow: zStatus(zpace), craigslist: cStatus(cpace), linkedin: lStatus(lpace) });
      zBroadcast();
      flushOutbox();
    })();
    return true;
  }
  if (msg.type === 'zillow-job') {
    if (msg.job && String(msg.job.kind).startsWith('cl-')) runCraigslistJob(msg.job, sender.tab.id);
    else if (msg.job && String(msg.job.kind).startsWith('li-')) runLinkedInJob(msg.job, sender.tab.id);
    else runZillowJob(msg.job, sender.tab.id);
    reply({ accepted: true });
    return false;
  }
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

// ---- Craigslist --------------------------------------------------------------------------------------------------
//
// The Craigslist panel (craigslist.js) saves a housing listing to Leads and fills in the reply (Chapter 3.2) when the
// person presses its buttons. CoBunk can ask for two jobs: open a Craigslist page, or fill in a rooms & shares post
// from a real open room (Chapter 5.5). Saves and replies the person sent go to CoBunk as events, like Zillow's.
// Its own pace and stop: cpace in storage, the caps in crules.js. It never presses send, publish or the form's continue.

const CL = globalThis.CoBunkCraigslistRules;
let cBusy = null;
const cStatus = (cpace) => ({ halted: (cpace && cpace.halted) || null, messagesLeft: CL.leftToday(cpace, Date.now(), 'message'), postsLeft: CL.leftToday(cpace, Date.now(), 'post'), busy: !!cBusy });

async function cHalt(reason) {
  const { cpace } = await get(['cpace']);
  await set({ cpace: { ...(cpace || {}), halted: String(reason).slice(0, 200) } });
  await zBroadcast();
}
async function cResume() {
  const { cpace } = await get(['cpace']);
  const p = { ...(cpace || {}) };
  delete p.halted;
  await set({ cpace: p });
  await zBroadcast();
}

/** Only plain listing facts cross to CoBunk. */
function cleanCraigslist(l) {
  if (!l || typeof l !== 'object') return null;
  const str = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined);
  const nr = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e7 ? v : undefined);
  return {
    postId: str(l.postId, 14), url: CL.listingUrl(String(l.url || '')) || undefined, title: str(l.title, 120), address: str(l.address, 120), area: str(l.area, 80),
    city: str(l.city, 60), state: str(l.state, 2), zip: str(l.zip, 10), rent: nr(l.rent), beds: nr(l.beds), baths: nr(l.baths), sqft: nr(l.sqft), homeType: str(l.homeType, 20),
    who: ['owner', 'manager'].includes(l.who) ? l.who : 'unknown', whoWords: str(l.whoWords, 120), poster: str(l.poster, 80),
    photo: CL.photoUrl(l.photo) || undefined,
  };
}

function onCraigslistPanel(msg, sender, reply) {
  (async () => {
    const { cpace, zconfig } = await get(['cpace', 'zconfig']);
    const now = Date.now();
    if (msg.type === 'c-hello') return reply({ halted: (cpace && cpace.halted) || null, connected: (await listeners()).length > 0, filters: (zconfig && zconfig.filters) || null });
    if (msg.type === 'c-block') { if (!(cpace && cpace.halted)) await cHalt(String(msg.detail || 'Craigslist showed a check page')); return reply({ ok: true }); }
    if (cpace && cpace.halted) return reply({ refused: CL.paceProblem(cpace, now, 'save') });
    if (msg.type === 'c-save') {
      const list = (Array.isArray(msg.listings) ? msg.listings : []).map(cleanCraigslist).filter((l) => l && l.url).slice(0, 5);
      if (!list.length) return reply({ refused: 'CoBunk could not read this listing.' });
      const slow = CL.paceProblem(cpace, now, 'save');
      if (slow) return reply({ refused: slow });
      await set({ cpace: CL.paceAfter(cpace, now, 'save', list.length) });
      const event = { id: eventId(), site: 'craigslist', kind: 'save', listings: list, at: now };
      const r = await deliver(event);
      if (!r) { await queue(event); return reply({ queued: true }); }
      return reply(r);
    }
    if (msg.type === 'c-fill-ask') {
      const slow = CL.paceProblem(cpace, now, 'message');
      if (slow) return reply({ refused: slow });
      const c = zconfig && zconfig.craigslist;
      if (!c || !c.template) return reply({ refused: 'Open CoBunk once (Leads › Find leads) so the helper has your landlord script.' });
      const l = cleanCraigslist(msg.listing) || {};
      const filled = CL.fillScript(c.template, { ...(zconfig.vars || {}), ownerName: CL.ownerFirstName(l.poster), city: l.area || l.city, address: l.address || l.area });
      await set({ cpace: CL.paceAfter(cpace, now, 'message') });
      return reply({ text: filled.text, missing: filled.missing, subject: c.subject });
    }
    if (msg.type === 'c-messaged') {
      const listing = cleanCraigslist(msg.listing);
      if (!listing || !listing.url) return reply({ refused: 'CoBunk could not read this listing.' });
      const c = (zconfig && zconfig.craigslist) || {};
      const text = CL.fillScript(c.template || '', { ...((zconfig && zconfig.vars) || {}), ownerName: CL.ownerFirstName(listing.poster), city: listing.area || listing.city, address: listing.address || listing.area }).text;
      const event = { id: eventId(), site: 'craigslist', kind: 'message', listing, text, at: now };
      const r = await deliver(event);
      if (!r) { await queue(event); return reply({ queued: true }); }
      return reply(r);
    }
    return reply(null);
  })().catch((err) => reply({ refused: `Helper error: ${String((err && err.message) || err).slice(0, 160)}` }));
  return true;
}

async function cContentReady(tabId) {
  for (let i = 0; i < 20; i++) {
    const r = await chrome.tabs.sendMessage(tabId, { type: 'c-ping' }).catch(() => null);
    if (r && r.ok) return true;
    await new Promise((x) => setTimeout(x, 700));
  }
  return false;
}

async function runCraigslistJob(job, senderTabId) {
  const res = (stage, r) => tell(senderTabId, { type: 'result', jobId: job && job.id, stage, ...r });
  const problem = CL.jobProblem(job);
  if (problem) return res('fill', { outcome: 'refused', detail: problem });
  if (cBusy) return res('fill', { outcome: 'refused', detail: 'The helper is already working on Craigslist. Finish that one first.' });
  const kind = job.kind === 'cl-open' ? 'open' : 'post';
  const { cpace } = await get(['cpace']);
  const slow = CL.paceProblem(cpace, Date.now(), kind);
  if (slow) return res('fill', { outcome: 'refused', detail: slow });
  cBusy = job.id;
  const awake = setInterval(() => { chrome.runtime.getPlatformInfo().catch(() => {}); }, 20_000);
  try {
    await set({ cpace: CL.paceAfter(cpace, Date.now(), kind) });
    const url = kind === 'open' ? job.url : CL.postStart(job.site);
    const tabId = await helperTab(url);
    const site = new URL(url).origin + '/';
    if (kind === 'open') {
      if (!(await loaded(tabId, 45_000, 'https://')) || !(await cContentReady(tabId))) return res('fill', { outcome: 'failed', detail: 'Craigslist did not load' });
      return res('fill', { outcome: 'ready', detail: 'Opened on Craigslist' });
    }
    // The posting form: one step per page. After each page load, the page script does its part of that step.
    let lastUrl = '';
    let filled = false;
    let photos = false;
    let told = false;
    const end = Date.now() + 40 * 60_000;
    while (Date.now() < end) {
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (!tab) return res('watch', { outcome: 'closed', detail: 'The helper window was closed' });
      if (tab.status === 'complete' && tab.url && tab.url.startsWith(site) && tab.url !== lastUrl && (await cContentReady(tabId))) {
        lastUrl = tab.url;
        const r = (await chrome.tabs.sendMessage(tabId, { type: 'c-step', job: { ...job, skipFill: filled, skipPhotos: photos } }).catch(() => null)) || { outcome: 'yours' };
        if (r.outcome === 'blocked') { await cHalt(r.detail || 'Craigslist showed a check page'); return res('fill', { outcome: 'blocked', detail: r.detail }); }
        if (r.outcome === 'failed') return res('fill', r);
        if (r.step === 'edit' && r.outcome === 'ready') { filled = true; if (!told) { told = true; res('fill', { outcome: 'ready', detail: r.detail }); } }
        if (r.step === 'images' && r.photos) photos = true;
        if (r.outcome === 'posted') return res('watch', { outcome: 'posted', detail: 'Published on Craigslist', url: r.url || undefined });
        if (r.outcome === 'pending') return res('watch', { outcome: 'pending', detail: r.detail });
      }
      await new Promise((x) => setTimeout(x, 2000));
    }
    return res('watch', { outcome: 'open', detail: 'The post is still waiting for you on Craigslist' });
  } catch (err) {
    res('fill', { outcome: 'failed', detail: `Helper error: ${String((err && err.message) || err).slice(0, 160)}` });
  } finally {
    clearInterval(awake);
    cBusy = null;
  }
}

// ---- LinkedIn ----------------------------------------------------------------------------------------------------
//
// CoBunk's Referral network asks for one job: open a LinkedIn people search (or a profile) in the helper's window,
// for one place (Chapter 4.4). The LinkedIn panel (linkedin.js) saves the person you click to that place, and fills
// Email 1 into a message box you opened (Chapter 4.6). Saves and "I sent it" go to CoBunk as events, like Zillow's.
// Its own pace and stop: lpace in storage, the caps in lrules.js. It never presses Send, Connect or Follow.

const LI = globalThis.CoBunkLinkedInRules;
let lBusy = null;
const lStatus = (lpace) => ({ halted: (lpace && lpace.halted) || null, messagesLeft: LI.leftToday(lpace, Date.now(), 'message'), savesLeft: LI.leftToday(lpace, Date.now(), 'save'), searchesLeft: LI.leftToday(lpace, Date.now(), 'open'), busy: !!lBusy });

async function lHalt(reason) {
  const { lpace } = await get(['lpace']);
  await set({ lpace: { ...(lpace || {}), halted: String(reason).slice(0, 200) } });
  await zBroadcast();
}
async function lResume() {
  const { lpace } = await get(['lpace']);
  const p = { ...(lpace || {}) };
  delete p.halted;
  await set({ lpace: p });
  await zBroadcast();
}

/** Only what the person clicked, and only these facts, cross to CoBunk. */
function cleanPerson(p) {
  if (!p || typeof p !== 'object') return null;
  const str = (v, n) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, n) : undefined);
  const url = LI.profileUrl(String(p.url || ''));
  const name = str(p.name, 100);
  if (!url || !name) return null;
  return { url, name, firstName: str(p.firstName, 30), title: str(p.title, 120), workplace: str(p.workplace, 120), headline: str(p.headline, 200), location: str(p.location, 80) };
}
const okPlace = (places, id) => (typeof id === 'string' && (places || []).some((x) => x.id === id) ? id : undefined);

/** Email 1, the company's details for its brackets, and the places in the Referral network (for "save to"). */
function linkedInConfig(l) {
  const x = l && typeof l === 'object' ? l : {};
  const okText = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const v = x.vars || {};
  const places = (Array.isArray(x.places) ? x.places : [])
    .filter((p) => p && typeof p.id === 'string' && p.id.length <= 60 && typeof p.name === 'string' && p.name.trim())
    .slice(0, 300).map((p) => ({ id: p.id, name: p.name.slice(0, 120) }));
  return { template: okText(x.template, 3000), subject: okText(x.subject, 160), vars: { city: okText(v.city, 80), contact: okText(v.contact, 80), website: okText(v.website, 200) }, places };
}

function onLinkedInPanel(msg, sender, reply) {
  (async () => {
    const { lpace, zconfig } = await get(['lpace', 'zconfig']);
    const li = (zconfig && zconfig.linkedin) || {};
    const places = Array.isArray(li.places) ? li.places : [];
    const vars = { ...((zconfig && zconfig.vars) || {}), ...(li.vars || {}) };
    const now = Date.now();
    if (msg.type === 'l-hello') {
      const { lplace } = await chrome.storage.session.get(['lplace']);
      const { tabId } = await get(['tabId']);
      return reply({ halted: (lpace && lpace.halted) || null, connected: (await listeners()).length > 0, places, place: okPlace(places, lplace) || null, helper: sender.tab.id === tabId });
    }
    if (msg.type === 'l-place') { await chrome.storage.session.set({ lplace: okPlace(places, msg.agencyId) || null }); return reply({ ok: true }); }
    if (msg.type === 'l-block') { if (!(lpace && lpace.halted)) await lHalt(String(msg.detail || 'LinkedIn showed a warning')); return reply({ ok: true }); }
    if (lpace && lpace.halted) return reply({ refused: LI.paceProblem(lpace, now, 'save') });
    if (msg.type === 'l-save') {
      const person = cleanPerson(msg.person);
      if (!person) return reply({ refused: 'CoBunk could not read this person.' });
      const slow = LI.paceProblem(lpace, now, 'save');
      if (slow) return reply({ refused: slow });
      await set({ lpace: LI.paceAfter(lpace, now, 'save') });
      const agencyId = okPlace(places, msg.agencyId) || (LI.matchPlace(places, person.workplace) || {}).id;
      const event = { id: eventId(), site: 'linkedin', kind: 'save', person, agencyId, at: now };
      const r = await deliver(event);
      if (!r) { await queue(event); return reply({ queued: true }); }
      return reply(r);
    }
    if (msg.type === 'l-note-ask') {
      const slow = LI.paceProblem(lpace, now, 'message');
      if (slow) return reply({ refused: slow });
      if (!li.template) return reply({ refused: 'Open CoBunk once (Referral network) so the helper has Email 1.' });
      const filled = LI.fillEmail1(li.template, cleanPerson(msg.person) || {}, vars);
      await set({ lpace: LI.paceAfter(lpace, now, 'message') });
      return reply({ text: filled.text, missing: filled.missing, subject: li.subject });
    }
    if (msg.type === 'l-sent') {
      const person = cleanPerson(msg.person);
      if (!person) return reply({ refused: 'CoBunk could not read this person.' });
      const agencyId = okPlace(places, msg.agencyId) || (LI.matchPlace(places, person.workplace) || {}).id;
      const text = LI.fillEmail1(li.template || '', person, vars).text;
      const event = { id: eventId(), site: 'linkedin', kind: 'message', person, agencyId, text, at: now };
      const r = await deliver(event);
      if (!r) { await queue(event); return reply({ queued: true }); }
      return reply(r);
    }
    return reply(null);
  })().catch((err) => reply({ refused: `Helper error: ${String((err && err.message) || err).slice(0, 160)}` }));
  return true;
}

async function runLinkedInJob(job, senderTabId) {
  const res = (stage, r) => tell(senderTabId, { type: 'result', jobId: job && job.id, stage, ...r });
  const problem = LI.jobProblem(job);
  if (problem) return res('fill', { outcome: 'refused', detail: problem });
  if (lBusy) return res('fill', { outcome: 'refused', detail: 'The helper is already opening LinkedIn. Wait a moment.' });
  const { lpace, zconfig } = await get(['lpace', 'zconfig']);
  const slow = LI.paceProblem(lpace, Date.now(), 'open');
  if (slow) return res('fill', { outcome: 'refused', detail: slow });
  lBusy = job.id;
  try {
    await set({ lpace: LI.paceAfter(lpace, Date.now(), 'open') });
    const places = (zconfig && zconfig.linkedin && zconfig.linkedin.places) || [];
    await chrome.storage.session.set({ lplace: okPlace(places, job.agencyId) || null });
    const tabId = await helperTab(job.url);
    if (!(await loaded(tabId, 45_000, 'https://www.linkedin.com/'))) return res('fill', { outcome: 'failed', detail: 'LinkedIn did not load' });
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (tab && LI.pageKind(tab.url || '') === 'signin') {
      await lHalt('LinkedIn asked you to sign in');
      return res('fill', { outcome: 'blocked', detail: 'LinkedIn asked you to sign in. Sign in yourself in that window, then press Resume.' });
    }
    return res('fill', { outcome: 'ready', detail: 'Opened on LinkedIn. Press "Save to CoBunk" on the people you want.' });
  } catch (err) {
    res('fill', { outcome: 'failed', detail: `Helper error: ${String((err && err.message) || err).slice(0, 160)}` });
  } finally {
    lBusy = null;
  }
}

// ---- the server-driven core (core.js) ---------------------------------------------------------------------------
// Loaded last: it uses get, set, VERSION and loaded from above.
importScripts('core.js');
