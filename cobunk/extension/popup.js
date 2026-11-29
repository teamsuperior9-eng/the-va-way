// The CoBunk helper's popup: pair this computer, turn it on or off, unpair. The background (core.js) does the work.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);

  function show(s) {
    if (!s) return;
    $('unpaired').hidden = !!s.paired;
    $('paired').hidden = !s.paired;
    if (s.paired) {
      $('device').textContent = s.paired.deviceName || 'This computer';
      $('business').textContent = s.paired.businessName || 'your company';
      $('running').checked = s.running;
    }
    note(s.busy ? 'Working on a job now.' : s.status, false);
    $('version').textContent = `Version ${s.version}`;
  }

  function note(text, err) {
    $('status').hidden = !text;
    $('status').textContent = text || '';
    $('status').classList.toggle('err', !!err);
  }

  $('pair').addEventListener('click', async () => {
    const code = $('code').value.trim();
    if (!code) return note('Type the code from CoBunk first.', true);
    $('pair').disabled = true;
    note('Pairing…', false);
    const r = await send({ type: 'p-pair', code, name: $('name').value.trim() });
    $('pair').disabled = false;
    if (!r || !r.ok) return note((r && r.message) || 'That didn\'t work. Try again.', true);
    show(await send({ type: 'p-state' }));
  });
  $('running').addEventListener('change', async () => { await send({ type: 'p-running', running: $('running').checked }); show(await send({ type: 'p-state' })); });
  $('now').addEventListener('click', async () => { note('Checking…', false); show(await send({ type: 'p-tick' })); });
  $('unpair').addEventListener('click', async () => {
    if (!confirm('Unpair this computer? It stops doing CoBunk work until it\'s paired again.')) return;
    await send({ type: 'p-unpair' });
    show(await send({ type: 'p-state' }));
  });

  send({ type: 'p-state' }).then(show);
})();
