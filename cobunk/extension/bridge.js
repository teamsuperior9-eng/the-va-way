/*
 * CoBunk Facebook helper: the bridge on CoBunk's own pages (the only pages it runs on, see manifest.json).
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
    } catch (_) { /* the helper was updated: reload the page */ }
  };

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== window.location.origin) return;
    const m = e.data;
    if (!m || m.source !== 'cobunk') return;
    if (m.type === 'ping') return hello();
    if (m.type === 'fill' || m.type === 'resume' || m.type === 'stop') {
      try {
        chrome.runtime.sendMessage({ type: m.type, job: m.job }, (r) => {
          void chrome.runtime.lastError;
          if (m.type !== 'fill') hello();
          else if (!r) say({ type: 'result', jobId: m.job && m.job.id, stage: 'fill', outcome: 'failed', detail: 'The helper did not answer. Reload this page.' });
        });
      } catch (_) {
        say({ type: 'result', jobId: m.job && m.job.id, stage: 'fill', outcome: 'failed', detail: 'The helper was updated. Reload this page.' });
      }
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'result') say(msg);
  });

  hello();
})();
