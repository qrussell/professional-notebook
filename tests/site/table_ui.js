// Table block in the browser (from Family Notebook !58): add a Table, type cells, add a row,
// filter rows, sort, and the cells are saved.
// cp tests/site/table_ui.js /tmp/tb.js && node /tmp/tb.js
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
  const ws = await api('/workspaces/create', { name: 'UI table', color: '#0f766e' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'Work', parent_id: 0 });
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Quotes', parent_id: f.id });
  await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await p.waitForTimeout(2500);
  await p.getByRole('button', { name: '+ Add Block' }).click();
  check('Add Block offers Table', await p.locator('.pn-add-tile', { hasText: 'Table' }).count() === 1);
  await p.locator('.pn-add-tile', { hasText: 'Table' }).click(); await p.waitForTimeout(500);
  check('a new table has Name and Notes columns', (await p.locator('.pn-table thead').innerText()).includes('NAME'));
  const cells = p.locator('.pn-table tbody .pn-cell-input');
  await cells.nth(0).fill('Zinc roof'); await cells.nth(1).fill('Quote sent');
  await p.getByRole('button', { name: '+ Add Row' }).click(); await p.waitForTimeout(300);
  await p.locator('.pn-table tbody .pn-cell-input').nth(2).fill('Attic');
  check('two rows', await p.locator('.pn-table tbody tr').count() === 2);
  await p.locator('.pn-th-sort').first().click(); await p.waitForTimeout(300);
  check('sorting by Name puts Attic first', (await p.locator('.pn-table tbody .pn-cell-input').first().inputValue()) === 'Attic');
  check('no filter box for a short table', await p.getByLabel('Filter rows').count() === 0);
  for (let i = 0; i < 4; i++) { await p.getByRole('button', { name: '+ Add Row' }).click(); await p.waitForTimeout(150); }
  await p.getByLabel('Filter rows').fill('zinc'); await p.waitForTimeout(300);
  check('the filter leaves one row', await p.locator('.pn-table tbody tr').count() === 1);
  await p.getByLabel('Filter rows').fill(''); await p.waitForTimeout(300);
  await Promise.all([p.waitForResponse(r => r.request().method() !== 'GET' && r.url().includes(`/notes/${n.id}`)), p.getByRole('button', { name: 'Save Changes' }).click()]);
  await p.waitForTimeout(1500);
  const saved = await api(`/notes/${n.id}`);
  const t = saved.content.tabs[0].blocks.find(x => x.type === 'table');
  check('cells are saved', t && JSON.stringify(t.rows).includes('Zinc roof') && JSON.stringify(t.rows).includes('Attic'));
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
