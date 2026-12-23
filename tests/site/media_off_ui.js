// Storage switch in the browser: the admin turns "Let people add photos and files" off in
// Settings; Photos and Files leave Add Block, existing blocks lose their upload buttons.
// cp tests/site/media_off_ui.js /tmp/mo.js && node /tmp/mo.js   (turns storage back on at the end)
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const login = async (u) => { const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage(); p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); await p.goto(U + '/wp-login.php'); await p.fill('#user_login', u); await p.fill('#user_pass', `${u}-pass-123`); await p.click('#wp-submit'); await p.waitForLoadState('networkidle'); return p; };
  const setStorage = async (a, on) => {
    await a.goto(U + '/wp-admin/admin.php?page=professional-notebook&tab=notes');
    const box = a.locator('input[type="checkbox"][name="pronb_media_enabled"]');
    if (on) await box.check(); else await box.uncheck();
    await Promise.all([a.waitForNavigation(), a.locator('form[action="options.php"] [type="submit"]').first().click()]);
    await a.goto(U + '/wp-admin/admin.php?page=professional-notebook&tab=notes');
    return a.locator('input[type="checkbox"][name="pronb_media_enabled"]').isChecked();
  };
  const a = await login('admin');
  await a.goto(U + '/wp-admin/admin.php?page=professional-notebook&tab=notes');
  check('Settings has the storage switch, on by default', await a.locator('input[type="checkbox"][name="pronb_media_enabled"]').isChecked());
  const p = await login('member');
  const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
  const api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  const ws = await api('/workspaces/create', { name: 'UI storage off', color: '#0f766e' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'Work', parent_id: 0 });
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Docs', parent_id: f.id });
  await api(`/notes/${n.id}`, { title: 'Docs', content: { tabs: [{ id: 't1', title: 'Main', blocks: [{ id: 'f1', type: 'files', title: '', items: [] }, { id: 'p1', type: 'photos', title: '', items: [] }] }] } }, 'PUT');
  check('saving with the switch off keeps it off', (await setStorage(a, false)) === false);
  await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await p.getByText('turned off on this site').first().waitFor({ timeout: 20000 }).catch(() => {});
  check('no Add Files or Add Photos buttons', await p.getByRole('button', { name: '+ Add Files' }).count() === 0 && await p.getByRole('button', { name: '+ Add Photos' }).count() === 0);
  check('blocks say adding is turned off', (await p.locator('body').innerText()).includes('turned off on this site'));
  check('album links still offered', await p.getByRole('button', { name: '+ Album Link' }).count() === 1);
  await p.getByRole('button', { name: /Edit Layout/ }).first().click().catch(() => {});
  await p.waitForTimeout(500);
  await p.getByRole('button', { name: '+ Add Block' }).click(); await p.waitForTimeout(300);
  check('Add Block has no Photos and Files group', await p.locator('.pn-add-group h4', { hasText: 'Photos and Files' }).count() === 0 && await p.locator('.pn-add-tile', { hasText: 'Table' }).count() === 1);
  check('turning it back on works', (await setStorage(a, true)) === true);
  await p.goto('about:blank'); await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`);
  await p.getByRole('button', { name: '+ Add Files' }).first().waitFor({ timeout: 20000 }).catch(() => {});
  check('uploads are offered again', await p.getByRole('button', { name: '+ Add Files' }).count() === 1);
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
