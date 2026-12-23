// Workspace card in the browser (from Family Notebook !55): set up from the card, emoji logo,
// about line, pin a note and open it; the logo shows on the workspace tile.
// cp tests/site/card_ui.js /tmp/k.js && node /tmp/k.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage();
  p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
  await p.goto(U + '/wp-login.php'); await p.fill('#user_login', 'member'); await p.fill('#user_pass', 'member-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
  const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
  const api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  const name = 'UI card ' + Date.now();
  const ws = await api('/workspaces/create', { name, color: '#0f766e' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'Papers', parent_id: 0 });
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Insurance', parent_id: f.id });
  await api(`/notes/${n.id}`, { title: 'Insurance', content: { tabs: [{ id: 't1', title: 'Page 1', blocks: [{ id: 'b1', type: 'rich-text', content: '<p>Policy 123</p>' }] }] } }, 'PUT');
  await p.goto(`${U}/pro/#/w/${ws.id}`); await p.waitForTimeout(2500);
  check('the workspace shows its card', await p.locator('.pn-ws-card').count() === 1);
  await p.locator('.pn-ws-card-edit').click(); await p.waitForTimeout(400);
  await p.locator('.pn-emoji-btn').nth(1).click();
  await p.fill('#pn-card-about', 'Everything about the house');
  await p.locator('.pn-pin-opt input').first().check();
  await p.getByRole('button', { name: 'Save Card' }).click(); await p.waitForTimeout(1200);
  check('the card shows the about line and the pinned note', (await p.locator('.pn-ws-card-about').innerText()).includes('Everything about the house') && (await p.locator('.pn-pin').count()) === 1);
  check('the emoji logo is shown', (await p.locator('.pn-ws-card .pn-logo-emoji').innerText()) === '🏢');
  await p.locator('.pn-pin').click(); await p.waitForTimeout(2000);
  check('a pinned note opens', p.url().includes(`/n/${n.id}`));
  await p.goto(`${U}/pro/`); await p.waitForTimeout(2500);
  const tile = p.locator('.pn-ws-tile', { hasText: name });
  check('the workspace tile shows the logo', (await tile.locator('.pn-ws-tile-logo').count()) === 1);
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
