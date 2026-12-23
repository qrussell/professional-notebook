// Notebook page box on the settings page: shows the page with the shortcode; with no such
// page, the Plugins screen reminds the admin and "Create the notebook page" makes one and
// saves App Login URL; "Use this page" points App Login URL back at an existing page.
// Puts /pro/ back as the notebook page at the end.
// cp tests/site/app_page_ui.js /tmp/ap.js && node /tmp/ap.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const ctx = async () => (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage();
  const a = await ctx();
  a.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
  await a.goto(U + '/wp-login.php'); await a.fill('#user_login', 'admin'); await a.fill('#user_pass', 'admin-pass-123'); await a.click('#wp-submit'); await a.waitForLoadState('networkidle');
  const nonce = await (await a.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
  const wp = (path, data, method) => a.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/wp/v2' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  const settings = U + '/wp-admin/admin.php?page=professional-notebook&tab=page';
  const box = a.locator('#pronb-app-page-box');
  const loginUrl = async () => { await a.goto(settings); return a.locator('input[name="pronb_app_login_url"]').inputValue(); };

  await a.goto(settings);
  check('settings show the page that has the shortcode', (await box.locator('a', { hasText: 'Pro' }).first().getAttribute('href') || '').endsWith('/pro/'));
  check('no Create button while that page exists', await box.getByRole('button', { name: 'Create the notebook page' }).count() === 0);
  await a.goto(U + '/wp-admin/plugins.php');
  check('no reminder on the Plugins screen', await a.locator('.notice', { hasText: 'Add it to a page' }).count() === 0);

  const pro = (await wp('/pages?slug=pro&status=publish'))[0];
  await wp('/pages/' + pro.id, { status: 'draft' });
  await a.goto(U + '/wp-admin/plugins.php');
  check('Plugins screen reminds the admin when no published page shows the notebook', await a.locator('.notice', { hasText: 'Add it to a page' }).count() === 1);
  await a.goto(settings);
  check('settings offer Create the notebook page and show the shortcode', await box.getByRole('button', { name: 'Create the notebook page' }).count() === 1 && (await box.innerText()).includes('[professional_notebook_app]'));
  await Promise.all([a.waitForNavigation(), box.getByRole('button', { name: 'Create the notebook page' }).click()]);
  check('success notice', (await box.innerText()).includes('Notebook page created'));
  const created = (await wp('/pages?search=professional_notebook_app&status=publish&context=edit')).find(p => p.id !== pro.id);
  check('a published page with the shortcode was created', !!created && created.content.raw.includes('[professional_notebook_app]'));
  const url = await loginUrl();
  check('App Login URL is the new page', !!created && url === created.link);
  const v = await ctx(); await v.goto(url);
  check('the new page shows the sign-in card to visitors', await v.locator('#user_login').count() === 1);
  await a.goto(url); await a.waitForTimeout(2000);
  check('and the app to a signed-in person', await a.locator('#professional-notebook-root').count() === 1);
  await a.goto(settings);
  check('clicking Create again is no longer offered', await box.getByRole('button', { name: 'Create the notebook page' }).count() === 0);

  // Put /pro/ back: publish it, delete the new page; App Login URL now points at a missing page.
  await wp('/pages/' + pro.id, { status: 'publish' });
  if (created) await wp('/pages/' + created.id + '?force=true', null, 'DELETE');
  await a.goto(settings);
  check('App Login URL pointing elsewhere offers Use this page', await box.getByRole('button', { name: 'Use this page as App Login URL' }).count() === 1);
  await Promise.all([a.waitForNavigation(), box.getByRole('button', { name: 'Use this page as App Login URL' }).click()]);
  check('Use this page saves /pro/ as App Login URL', (await loginUrl()).endsWith('/pro/') && await box.getByRole('button', { name: 'Use this page as App Login URL' }).count() === 0);

  const s = await ctx(); await s.goto(U + '/wp-login.php'); await s.fill('#user_login', 'member'); await s.fill('#user_pass', 'member-pass-123'); await s.click('#wp-submit'); await s.waitForLoadState('networkidle');
  const res = await s.request.post(U + '/wp-admin/admin-post.php', { form: { action: 'pronb_app_page', do: 'create' } });
  check('members cannot create the page', res.status() === 403 && (await wp('/pages?search=professional_notebook_app&status=publish')).length === 1);

  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
