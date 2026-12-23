// Block type settings in the browser (from Family Notebook !62): the admin unticks Meal Plan and
// Board in Settings > Blocks; they leave Add Block; ticking them again brings them back.
// cp tests/site/block_settings_ui.js /tmp/bs.js && node /tmp/bs.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const login = async (u) => { const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage(); p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); await p.goto(U + '/wp-login.php'); await p.fill('#user_login', u); await p.fill('#user_pass', `${u}-pass-123`); await p.click('#wp-submit'); await p.waitForLoadState('networkidle'); return p; };
  const a = await login('admin');
  const settings = U + '/wp-admin/admin.php?page=professional-notebook&tab=notes';
  const box = (t) => a.locator(`input[name="pronb_disabled_blocks[on][]"][value="${t}"]`);
  const save = async () => { await Promise.all([a.waitForNavigation(), a.locator('form[action="options.php"] [type="submit"]').first().click()]); await a.goto(settings); };
  await a.goto(settings);
  check('Settings lists block types, all ticked', await box('table').isChecked() && await box('meal-plan').isChecked() && await box('photos').isChecked());
  await box('meal-plan').uncheck(); await box('board').uncheck(); await save();
  check('unticked types stay unticked after saving', !(await box('meal-plan').isChecked()) && !(await box('board').isChecked()) && await box('table').isChecked());
  const p = await login('member');
  const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
  const api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  const ws = await api('/workspaces/create', { name: 'UI blocks', color: '#0f766e' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'Work', parent_id: 0 });
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Plan', parent_id: f.id });
  const tiles = async () => { await p.goto('about:blank'); await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await p.waitForTimeout(2500); await p.getByRole('button', { name: '+ Add Block' }).click({ timeout: 30000 }); await p.locator('.pn-add-tile').first().waitFor({ timeout: 30000 }); return p.locator('.pn-add-tile').allInnerTexts(); };
  let t = await tiles();
  check('Meal Plan and Board are not offered', !t.some(x => x.includes('Meal Plan')) && !t.some(x => x.includes('Board')));
  check('other blocks still are', t.some(x => x.includes('Table')) && t.some(x => x.includes('Text')));
  await box('meal-plan').check(); await box('board').check(); await save();
  t = await tiles();
  check('ticking them again brings them back', t.some(x => x.includes('Meal Plan')) && t.some(x => x.includes('Board')));
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
