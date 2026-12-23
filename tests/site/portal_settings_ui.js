// Portal Blocks and storage page in the browser (#6): the notebook owner unticks Meal Plan;
// it leaves Add Block; ticking it again brings it back. Staff don't get the page.
// cp tests/site/portal_settings_ui.js /tmp/ps.js && node /tmp/ps.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const login = async (u) => { const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage(); p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); await p.goto(U + '/wp-login.php'); await p.fill('#user_login', u); await p.fill('#user_pass', `${u}-pass-123`); await p.click('#wp-submit'); await p.waitForLoadState('networkidle'); return p; };
  const o = await login('owner');
  const box = (label) => o.locator('.pn-check-row', { hasText: label }).locator('input[type="checkbox"]').first();
  const openPage = async () => { await o.goto(U + '/pro/#/portal/blocks'); await o.reload(); await o.getByRole('heading', { name: 'Blocks and storage' }).waitFor({ timeout: 30000 }); };
  await openPage();
  check('the owner opens Blocks and storage from the portal', await o.getByRole('heading', { name: 'Blocks people can add' }).count() === 1);
  check('every block is ticked, and uploads are on', await box('Meal Plan').isChecked() && await box('Table').isChecked() && await box('People can upload photos and files').isChecked());
  await box('Meal Plan').uncheck(); await o.getByText('Saved.').waitFor({ timeout: 15000 });
  await openPage();
  check('Meal Plan stays unticked after a reload', !(await box('Meal Plan').isChecked()) && await box('Board').isChecked());
  const nonce = await (await o.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
  const api = (path, data, method) => o.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  const ws = await api('/workspaces/create', { name: 'UI portal blocks', color: '#0f766e' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'Work', parent_id: 0 });
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Plan', parent_id: f.id });
  const tiles = async () => { await o.goto('about:blank'); await o.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await o.getByRole('button', { name: '+ Add Block' }).click({ timeout: 30000 }); await o.locator('.pn-add-tile').first().waitFor({ timeout: 30000 }); const t = await o.locator('.pn-add-tile').allInnerTexts(); await o.keyboard.press('Escape'); return t; };
  let t = await tiles();
  check('Meal Plan is not offered in Add Block', !t.some(x => x.includes('Meal Plan')) && t.some(x => x.includes('Board')));
  await openPage(); await box('Meal Plan').check(); await o.getByText('Saved.').waitFor({ timeout: 15000 });
  t = await tiles();
  check('ticking it again brings it back', t.some(x => x.includes('Meal Plan')));
  await api(`/workspaces/${ws.id}`, null, 'DELETE');
  const st = await login('staff');
  await st.goto(U + '/pro/#/portal/home'); await st.reload(); await st.waitForTimeout(1500);
  check('staff have no Blocks and storage page in the portal menu', await st.getByText('Blocks and storage').count() === 0);
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
