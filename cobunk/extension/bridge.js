/*
 * CoBunk helper (Facebook, Zillow, Craigslist and LinkedIn): the bridge on CoBunk's own pages (the only pages it runs on, see manifest.json).
 *
 * CoBunk's page talks to it with window.postMessage({ source: 'cobunk', type, ... }); the bridge passes the
 * message to the background worker and posts the answers back as { source: 'cobunk-helper', ... }.
 * Only messages from this same window are taken.
 */
(function () {
  'use strict';
  const say = (msg) => window.postMessage({ source: 'cobunk-helper', ...msg }, window.location.origin);
  const hello = () => {
    try {
      chrome.runtime.sendMessage({ type: 'hello' }, (r) => { void chrome.runtime.lastError; if (r) say({ type: 'ready', ...r }); });
    } catch { /* the helper was updated: reload the page */ }
  };

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== window.location.origin) return;
    const m = e.data;
    if (!m || m.source !== 'cobunk') return;
    if (m.type === 'ping') return hello();
    if (m.type === 'zillow-listen' || m.type === 'zillow-ack' || m.type === 'zillow-job') {
      try {
        chrome.runtime.sendMessage({ type: m.type, config: m.config, id: m.id, result: m.result, job: m.job }, (r) => {
          void chrome.runtime.lastError;
          if (m.type === 'zillow-listen' && r) say({ type: 'zillow-status', version: r.version, zillow: r.zillow, craigslist: r.craigslist, linkedin: r.linkedin });
          if (m.type === 'zillow-job' && !r) say({ type: 'result', jobId: m.job && m.job.id, stage: 'fill', outcome: 'failed', detail: 'The helper did not answer. Reload this page.' });
        });
      } catch {
        if (m.type === 'zillow-job') say({ type: 'result', jobId: m.job && m.job.id, stage: 'fill', outcome: 'failed', detail: 'The helper was updated. Reload this page.' });
      }
      return;
    }
    // The server-driven core (core.js): which CoBunk server to use, pairing with a code from this page, its state.
    if (m.type === 'core-server' || m.type === 'core-pair' || m.type === 'core-state') {
      try {
        chrome.runtime.sendMessage({ type: m.type, url: m.url, code: m.code, name: m.name }, (r) => {
          void chrome.runtime.lastError;
          say({ type: 'core', reply: m.type, ...(r || { ok: false, message: 'The helper did not answer. Reload this page.' }) });
        });
      } catch {
        say({ type: 'core', reply: m.type, ok: false, message: 'The helper was updated. Reload this page.' });
      }
      return;
    }
    if (m.type === 'fill' || m.type === 'resume' || m.type === 'stop') {
      try {
        chrome.runtime.sendMessage({ type: m.type, job: m.job, site: ['zillow', 'craigslist', 'linkedin'].includes(m.site) ? m.site : undefined }, (r) => {
          void chrome.runtime.lastError;
          if (m.type !== 'fill') hello();
          else if (!r) say({ type: 'result', jobId: m.job && m.job.id, stage: 'fill', outcome: 'failed', detail: 'The helper did not answer. Reload this page.' });
        });
      } catch {
        say({ type: 'result', jobId: m.job && m.job.id, stage: 'fill', outcome: 'failed', detail: 'The helper was updated. Reload this page.' });
      }
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'result') say(msg);
    if (msg && msg.type === 'zillow-event' && msg.event) say({ type: 'zillow-event', event: msg.event });
    if (msg && msg.type === 'status') say({ type: 'zillow-status', version: msg.version, zillow: msg.zillow, craigslist: msg.craigslist, linkedin: msg.linkedin });
  });

  hello();
})();
