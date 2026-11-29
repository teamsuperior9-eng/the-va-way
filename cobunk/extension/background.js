/*
 * CoBunk Facebook helper: background worker.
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
importScripts('rules.js');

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
    } catch (_) { /* the window was closed */ }
  }
  const win = await chrome.windows.create({ url, type: 'normal', width: 1100, height: 900, focused: true });
  const id = win.tabs && win.tabs[0] && win.tabs[0].id;
  await set({ windowId: win.id, tabId: id });
  return id;
}

function loaded(tabId, timeoutMs = 45_000) {
  return new Promise((resolve) => {
    const done = (ok) => { chrome.tabs.onUpdated.removeListener(on); clearTimeout(t); resolve(ok); };
    const on = (id, info) => { if (id === tabId && info.status === 'complete') done(true); };
    const t = setTimeout(() => done(false), timeoutMs);
    chrome.tabs.onUpdated.addListener(on);
    chrome.tabs.get(tabId).then((tab) => { if (tab.status === 'complete' && tab.url && tab.url.startsWith('https://www.facebook.com/')) done(true); }).catch(() => done(false));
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
  if (msg.type === 'hello') {
    get(['pace']).then(({ pace }) => reply({ version: VERSION, halted: (pace && pace.halted) || null, busy: !!busy }));
    return true;
  }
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
