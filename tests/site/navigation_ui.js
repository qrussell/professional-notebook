// Navigation (issues #9, #10, #12, #13): the notebook page as its own app screen (no theme
// header, a small link back to the site) or inside the theme; the branded sign-in card; one
// workspace bar with a switcher; the workspace home (no second folder list on a laptop);
// the grouped portal menu and Portal one tap away from a workspace and the Account sheet.
// Puts the page layout back to what it was.
// cp tests/site/navigation_ui.js /tmp/nav.js && node /tmp/nav.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const page = async (vp) => {
    const p = await (await b.newContext({ viewport: vp || { width: 1280, height: 900 }, serviceWorkers: 'block' })).newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
    return p;
  };
  const signIn = async (p, user) => {
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', user); await p.fill('#user_pass', user + '-pass-123');
    await Promise.all([p.waitForNavigation(), p.click('#wp-submit')]);
  };
  const open = async (p, hash) => { await p.goto('about:blank'); await p.goto(U + '/pro/' + hash); };
  const rest = (p) => async (path, data, method) => {
    const nonce = await p.evaluate(async () => (await fetch('/wp-admin/admin-ajax.php?action=rest-nonce')).text());
    return p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  };

  // Admin: remember the layout, then switch to the app screen.
  const a = await page();
  await a.goto(U + '/wp-login.php'); await a.fill('#user_login', 'admin'); await a.fill('#user_pass', 'admin-pass-123');
  await Promise.all([a.waitForNavigation(), a.click('#wp-submit')]);
  const settings = U + '/wp-admin/admin.php?page=professional-notebook&tab=page';
  const setLayout = async (v) => {
    await a.goto(settings);
    await a.locator(`#pronb-page-layout input[value="${v}"]`).check();
    await Promise.all([a.waitForNavigation(), a.locator('#pronb-page-layout [type=submit]').click()]);
  };
  await a.goto(settings);
  check('settings offer the page layout choice', await a.locator('#pronb-page-layout input[name="pronb_page_layout"]').count() === 2);
  const before = await a.locator('#pronb-page-layout input:checked').getAttribute('value');
  await setLayout('app');
  check('the layout is saved', await a.locator('#pronb-page-layout input[value="app"]').isChecked());

  const T = Date.now(); const N1 = 'Nav home ' + T, N2 = 'Nav second ' + T;
  // Owner sets the brand and business profile used by the sign-in card.
  const o = await page(); await signIn(o, 'owner'); const ownerApi = rest(o);
  await ownerApi('professional-notebook/v1/portal/brand', { app_name: 'Harbor Notebook', accent: '#0f766e', login_welcome: 'Welcome back to Harbor' });
  await ownerApi('professional-notebook/v1/portal/business', { business_name: 'Harbor Realty', person_name: 'Hana Harbor', phone: '555-0199' });
  const ws = await ownerApi('professional-notebook/v1/portal/workspaces', { name: N1, color: '#0f766e', pack: 'none', template: 'none' });
  const ws2 = await ownerApi('professional-notebook/v1/portal/workspaces', { name: N2, color: '#334155', pack: 'none', template: 'none' });
  const folder = await ownerApi('professional-notebook/v1/notes/create', { workspace_id: ws.id, title: 'Closing', parent_id: 0 });
  await ownerApi('professional-notebook/v1/notes/create', { workspace_id: ws.id, title: 'Inspection list', parent_id: folder.id });

  // Signed-out visitor on the app screen: branded card, no theme header, back link.
  const v = await page();
  await v.goto(U + '/pro/');
  check('app screen: no theme header or page title', await v.locator('header.wp-block-template-part, .wp-site-blocks > header').count() === 0 && await v.locator('h1.wp-block-post-title').count() === 0);
  check('app screen: a link back to the site', await v.locator('.pronb-screen-back a').count() === 1);
  check('sign-in card shows the app name and welcome text', (await v.locator('.pn-login-head').innerText()).includes('Harbor Notebook') && (await v.locator('.pn-login-welcome').innerText()).includes('Welcome back to Harbor'));
  const accent = await v.locator('.pn-login').evaluate(e => getComputedStyle(e).getPropertyValue('--pn-login-accent').trim());
  check('sign-in card uses the brand accent', accent.toLowerCase() === '#0f766e');
  check('sign-in card says who provides it', (await v.locator('.pn-login-by').innerText()).includes('Harbor Realty'));
  check('sign-in fields keep their ids', await v.locator('#user_login').count() === 1 && await v.locator('#user_pass').count() === 1 && await v.locator('#wp-submit').count() === 1);

  // Owner in a workspace on a laptop.
  await open(o, '#/w/' + ws.id); await o.waitForSelector('.pn-switch-btn'); await o.waitForSelector('.pn-home-section').catch(() => {});
  check('one workspace bar with the switcher', await o.locator('.pn-switch-btn').count() === 1 && (await o.locator('.pn-switch-btn').innerText()).includes(N1));
  check('no old "Switch Workspace" or "Workspaces" crumb buttons', await o.getByRole('button', { name: /^Switch Workspace$/ }).count() === 0);
  check('workspace home: no second folder list on a laptop', await o.locator('#pn-home-folders').count() === 0);
  check('workspace home: recently changed notes', (await o.locator('.pn-home-section').allInnerTexts()).join(' ').includes('Inspection list'));
  await o.locator('.pn-switch-btn').click();
  check('switcher lists other workspaces', await o.locator('.pn-switch-menu').getByText(N2).count() === 1);
  await o.locator('.pn-switch-menu').getByText(N2).click();
  await o.waitForFunction((id) => location.hash.includes('/w/' + id), ws2.id);
  check('switcher opens the other workspace', (await o.locator('.pn-switch-btn').innerText()).includes(N2));
  check('Manage Access is one icon button', await o.getByRole('button', { name: 'Manage Access' }).count() === 1);

  // Portal one tap away: from the workspace menu.
  await o.getByRole('button', { name: 'Workspace actions' }).click();
  await o.getByRole('menuitem', { name: /Portal/ }).click();
  await o.waitForFunction(() => location.hash.includes('portal'));
  await o.waitForSelector('.pn-portal-side', { timeout: 10000 }).catch(() => {}); // the portal loads on demand
  check('Portal from the workspace menu', await o.locator('.pn-portal-side').count() === 1);
  const groupsText = await o.locator('.pn-portal-group').allInnerTexts();
  check('portal side menu is grouped', groupsText.join('|').toLowerCase() === 'clients|your brand|settings');
  await o.locator('.pn-portal-side').getByRole('button', { name: /Branding/ }).click();
  check('side menu marks the open page', (await o.locator('.pn-portal-side [aria-current="page"]').innerText()).includes('Branding'));
  await o.getByRole('button', { name: 'Back to the notebook' }).click();
  await o.getByRole('button', { name: 'Account' }).click();
  await o.getByRole('button', { name: /Open the portal/ }).click();
  await o.waitForFunction(() => location.hash.includes('portal'));
  check('Portal from the Account sheet', await o.locator('.pn-portal-side').count() === 1);

  // Phone: one compact bar, back icon inside a folder, portal menu in a sheet.
  const ph = await page({ width: 390, height: 800 }); await signIn(ph, 'owner');
  await open(ph, '#/w/' + ws.id); await ph.waitForSelector('.pn-switch-btn');
  check('phone home shows the folders', await ph.waitForSelector('#pn-home-folders').then(() => true, () => false));
  await ph.locator('section[aria-labelledby="pn-home-folders"]').getByText('Closing', { exact: true }).click();
  check('phone folder has a back icon instead of the switcher', await ph.getByRole('button', { name: /^Back to / }).count() === 1 && await ph.locator('.pn-switch-btn').count() === 0);
  const sideways = await ph.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check('no sideways scrolling on a phone', !sideways);
  await open(ph, '#/portal/home'); await ph.waitForSelector('.pn-portal-menu-btn');
  check('phone portal: no side column', await ph.locator('.pn-portal-side').count() === 0);
  await ph.locator('.pn-portal-menu-btn').click();
  await ph.getByRole('button', { name: 'Clients', exact: true }).click();
  await ph.waitForFunction(() => location.hash.includes('members'));
  check('phone portal: menu sheet opens a page', (await ph.locator('.pn-portal-menu-btn').innerText()).includes('Clients'));

  // Inside my theme: the theme wraps the page again.
  await setLayout('theme');
  await v.goto(U + '/pro/');
  check('inside my theme: no app screen back link', await v.locator('.pronb-screen-back').count() === 0 && await v.locator('#user_login').count() === 1);
  if (before && before !== 'theme') await setLayout(before);

  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
