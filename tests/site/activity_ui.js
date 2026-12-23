// Portal Activity page in the browser (#49): a client opens a shared workspace and comments;
// the owner sees it on Activity, filters by person, downloads the CSV and changes how long
// the log is kept. Staff see the page too (their own workspaces); clients don't.
// cp tests/site/activity_ui.js /tmp/au.js && node /tmp/au.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const login = async (u) => { const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block', acceptDownloads: true })).newPage(); p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); await p.goto(U + '/wp-login.php'); await p.fill('#user_login', u); await p.fill('#user_pass', `${u}-pass-123`); await p.click('#wp-submit'); await p.waitForLoadState('networkidle'); return p; };
  const apiOf = async (p) => {
    const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
    return (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  };
  const o = await login('owner'); const oapi = await apiOf(o);
  const ws = await oapi('/portal/workspaces', { name: 'UI activity', color: '#0f766e', pack: 'none', template: 'none' });
  await oapi(`/workspaces/${ws.id}/users`, { email: 'client2@example.test', role: 'contributor' });
  const f = await oapi('/notes/create', { workspace_id: ws.id, title: 'Work', parent_id: 0 });
  const n = await oapi('/notes/create', { workspace_id: ws.id, title: 'Move-in plan', parent_id: f.id });

  const c = await login('client2'); const capi = await apiOf(c);
  await c.goto('about:blank'); await c.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`);
  await c.getByText('Move-in plan').first().waitFor({ timeout: 30000 });
  await capi(`/notes/${n.id}/comments`, { content: 'Thanks!', page_id: '', mentions: [] });

  const open = async () => { await o.goto(U + '/pro/#/portal/activity'); await o.reload(); await o.getByRole('heading', { name: 'Activity', exact: true }).waitFor({ timeout: 30000 }); await o.locator('.pn-activity-item').first().waitFor({ timeout: 30000 }); };
  await open();
  check('Activity is in the portal menu under Clients', await o.locator('ul[aria-labelledby="pn-portal-group-clients"]').getByText('Activity').count() === 1);
  const texts = await o.locator('.pn-activity-item').allInnerTexts();
  check('the client\'s comment and open show with the note title', texts.some(t => t.includes('Client2') && t.includes('commented on') && t.includes('Move-in plan')) && texts.some(t => t.includes('Client2') && t.includes('opened')));
  await o.selectOption('#pn-activity-person', { label: 'Client2' });
  await o.waitForTimeout(800); await o.locator('.pn-activity-item').first().waitFor();
  const only = await o.locator('.pn-activity-item').allInnerTexts();
  check('filtering by person shows only them (and what was done to them)', only.length > 0 && only.every(t => t.includes('Client2')));
  const [dl] = await Promise.all([o.waitForEvent('download', { timeout: 15000 }), o.getByRole('button', { name: 'Download CSV' }).click()]);
  const csv = require('fs').readFileSync(await dl.path(), 'utf8');
  check('Download CSV gives the filtered log', dl.suggestedFilename().startsWith('activity-') && csv.startsWith('"Time (UTC)"') && csv.includes('Move-in plan'));
  await o.selectOption('#pn-activity-keep', '6'); await o.getByText('Saved.').waitFor({ timeout: 15000 });
  await open();
  check('the keep setting is saved', await o.locator('#pn-activity-keep').inputValue() === '6' && await o.getByText('Entries are kept 6 months.', { exact: false }).count() === 1);
  await o.selectOption('#pn-activity-keep', '12'); await o.getByText('Saved.').waitFor({ timeout: 15000 });

  const st = await login('staff');
  await st.goto(U + '/pro/#/portal/activity'); await st.reload();
  await st.getByRole('heading', { name: 'Activity', exact: true }).waitFor({ timeout: 30000 }); await st.waitForTimeout(1000);
  check('staff open Activity without the owner\'s workspaces or the keep setting', await st.getByText('Move-in plan').count() === 0 && await st.locator('#pn-activity-keep').count() === 0);
  await c.goto(U + '/pro/#/portal/activity'); await c.reload(); await c.waitForTimeout(2000);
  check('a client has no Activity page', await c.locator('.pn-activity-item').count() === 0 && await c.getByRole('heading', { name: 'Activity', exact: true }).count() === 0);
  await oapi(`/workspaces/${ws.id}`, null, 'DELETE');
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
