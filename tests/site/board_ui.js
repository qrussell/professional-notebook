// Board block in the browser (from Family Notebook !59): add a Board, add a card with a person and
// a due date, move it along, and see it in Upcoming.
// cp tests/site/board_ui.js /tmp/bd.js && node /tmp/tb.js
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
  const ws = await api('/workspaces/create', { name: 'UI board', color: '#0f766e' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'Work', parent_id: 0 });
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Kitchen', parent_id: f.id });
  await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await p.waitForTimeout(2500);
  await p.getByRole('button', { name: '+ Add Block' }).click();
  check('Add Block offers Board', await p.locator('.pn-add-tile', { hasText: 'Board' }).count() === 1);
  await p.locator('.pn-add-tile', { hasText: 'Board' }).click(); await p.waitForTimeout(800);
  check('a new board has To do, Doing and Done', (await p.locator('.pn-board-col').count()) === 3);
  await Promise.all([p.waitForResponse(r => r.request().method() !== 'GET' && r.url().includes(`/notes/${n.id}`)), p.getByRole('button', { name: 'Save Changes' }).click()]);
  await p.waitForTimeout(800);
  await p.locator('.pn-board-col').first().getByRole('button', { name: '+ Add Card' }).click();
  await p.fill('#pn-card-text', 'Order tiles');
  const opts = await p.locator('#pn-card-who option').allInnerTexts();
  check('the person picker lists workspace members', opts.length >= 2);
  await p.selectOption('#pn-card-who', { index: 1 });
  const due = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
  await p.fill('#pn-card-due', due);
  await p.locator('button[type="submit"]', { hasText: 'Add Card' }).click(); await p.waitForTimeout(500);
  check('the card shows in To do', (await p.locator('.pn-board-col').first().innerText()).includes('Order tiles'));
  await p.locator('.pn-board-next').first().click(); await p.waitForTimeout(500);
  check('the arrow moves it to Doing', (await p.locator('.pn-board-col').nth(1).innerText()).includes('Order tiles'));
  await p.waitForTimeout(3500);
  const up = await api(`/upcoming?workspace_id=${ws.id}`);
  check('the due card is in Upcoming', Array.isArray(up) && up.some(u => u.title === 'Order tiles' && u.date === due));
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
