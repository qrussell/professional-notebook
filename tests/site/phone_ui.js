// Phone first (1.0.0 milestone): first screen with no REST call, tiles that say who a workspace
// is from, the workspace card header with Call and Email, the bottom tab bar on phones (hidden
// while typing), the + button inside the app on any layout, Install shown once then in Account,
// 16 px fields on phones, and the app's on-demand parts (loaded when needed, cached for offline).
// Puts the page layout and the offline setting back.
// cp tests/site/phone_ui.js /tmp/phone.js && node /tmp/phone.js
const { chromium, devices } = require('playwright');
const { execFileSync } = require('child_process');
const U = 'http://localhost:8099';
const ROOT = process.env.SITE_ROOT || '/tmp/pronb-site';
const php = (code) => execFileSync('php', ['-r', `$_SERVER["HTTP_HOST"]="localhost:8099"; $_SERVER["REQUEST_URI"]="/"; require "${ROOT}/site/wp-load.php"; ${code}`], { encoding: 'utf8' }).trim();
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c, info) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, c ? '' : (info === undefined ? '' : JSON.stringify(info))); };
  const errs = [];
  const phone = { ...devices['iPhone 13'] };
  const page = async (opts = {}) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', ...opts });
    const p = await ctx.newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
    return p;
  };
  const signIn = async (p, user) => {
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', user); await p.fill('#user_pass', user + '-pass-123');
    await Promise.all([p.waitForNavigation(), p.click('#wp-submit')]);
  };
  const closeSheet = async (p, name) => { const x = p.locator(`[role=dialog][aria-label="${name}"] [aria-label="Close"]`); if (await x.count()) await x.first().click(); await p.waitForSelector(`[role=dialog][aria-label="${name}"]`, { state: 'detached' }).catch(() => {}); };
  const open = async (p, hash) => { await p.goto('about:blank'); await p.goto(U + '/pro/' + (hash || '')); };
  const rest = (p) => async (path, data, method) => {
    const nonce = await p.evaluate(async () => (await fetch('/wp-admin/admin-ajax.php?action=rest-nonce')).text());
    return p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  };
  const layoutBefore = php('echo get_option("pronb_page_layout", "app");');
  const offlineBefore = php('echo get_option("pronb_offline_mode", "0");');

  // Owner: business profile, a shared workspace with a board note, a client, an invitation.
  const T = Date.now(); const WS = 'Phone ' + T;
  const o = await page(); await signIn(o, 'owner'); const api = rest(o);
  await api('professional-notebook/v1/portal/business', { business_name: 'Bay Realty', person_name: 'Bea Bay', title: 'Agent', phone: '(555) 010-0123', email: 'bea@example.test', website: 'https://bay.example.test/' });
  const ws = await api('professional-notebook/v1/portal/workspaces', { name: WS, color: '#0f766e', pack: 'none', template: 'none' });
  const folder = await api('professional-notebook/v1/notes/create', { workspace_id: ws.id, title: 'Closing', parent_id: 0 });
  const note = await api('professional-notebook/v1/notes/create', { workspace_id: ws.id, title: 'Steps board', parent_id: folder.id });
  await api('professional-notebook/v1/notes/' + note.id, { content: { tabs: [{ id: 't1', title: 'Main', blocks: [{ id: 'b1', type: 'board', title: 'Steps', columns: [{ id: 'c1', name: 'To do' }, { id: 'c2', name: 'Done' }], items: [{ id: 'i1', col: 'c1', text: 'Sign offer' }] }] }] }, last_modified: note.last_modified }, 'PUT');
  php(`global $wpdb; $wpdb->insert($wpdb->prefix."pronb_workspace_members", ["workspace_id"=>${ws.id},"user_id"=>get_user_by("login","client")->ID,"app_role"=>"viewer"]);`);
  await api('professional-notebook/v1/portal/invites', { emails: ['phone-wait-' + T + '@example.test'], workspace_ids: [ws.id], role: 'viewer' });

  // Client on a phone: the list draws from the data in the page.
  const c = await page(phone); await signIn(c, 'client');
  const calls = [];
  c.on('request', r => { const u = r.url(); if (/\/wp-json\/professional-notebook\/v1\/(me|workspaces|home)(\?|$)/.test(u)) calls.push(u); });
  await open(c); await c.waitForSelector('.pn-ws-tile');
  const tile = c.locator('.pn-ws-tile', { hasText: WS });
  check('first screen: no REST call for /me, /workspaces or /home', calls.length === 0, calls);
  check('client tile says who it is from', (await tile.locator('.pn-ws-from').innerText()).includes('From Bay Realty'));
  check('client tile says when it was updated, not "Viewer"', (await tile.innerText()).includes('Updated') && !(await tile.innerText()).includes('Viewer'));

  // Client inside the shared workspace.
  await tile.click(); await c.waitForSelector('.pn-ws-card');
  const call = c.locator('.pn-contact-btn', { hasText: 'Call' });
  check('card header: Call button dials the contact', await call.getAttribute('href') === 'tel:5550100123');
  check('card header: Email button', await c.locator('.pn-contact-btn', { hasText: 'Email' }).getAttribute('href') === 'mailto:bea@example.test');
  check('card header: contact name and title', (await c.locator('.pn-contact-who').innerText()).includes('Bea Bay') && (await c.locator('.pn-contact-who').innerText()).includes('Agent'));
  const btnBox = await call.boundingBox();
  check('Call and Email are big enough to tap (44 px)', btnBox && btnBox.height >= 44, btnBox);
  check('a cover band tops the shared card', await c.locator('.pn-ws-card-cover').count() === 1);
  const tabs = c.locator('.pn-tabs .pn-tab');
  check('phone: bottom tab bar with Home, Search, Upcoming, Account', await tabs.count() === 4 && (await c.locator('.pn-tabs').innerText()).replace(/\s+/g, ' ').includes('Home Search Upcoming Account'));
  check('phone: no Search or Upcoming icons left in the top bar', await c.locator('.pn-appbar .pn-upcoming-btn, .pn-appbar [aria-label="Search"]').count() === 0);
  const bar = await c.locator('.pn-tabs').boundingBox();
  check('tab bar sits at the bottom of the screen', bar && Math.abs(bar.y + bar.height - phone.viewport.height) <= 2, bar);
  await tabs.nth(1).click(); await c.waitForSelector('[role=dialog][aria-label="Search"]');
  check('Search tab opens search', true);
  await closeSheet(c, 'Search');
  await tabs.nth(2).click(); await c.waitForSelector('[role=dialog][aria-label="Upcoming"]');
  check('Upcoming tab opens upcoming dates', true);
  await closeSheet(c, 'Upcoming');
  await tabs.nth(3).click(); await c.waitForSelector('[role=dialog][aria-label="Account"]');
  check('Account tab opens the account sheet', true);
  await closeSheet(c, 'Account');

  // Open the board note: the editor and the board load on demand.
  const chunkCalls = [];
  c.on('request', r => { if (/\/build\/[a-z-]+\.[0-9a-f]{8}\.js$/.test(r.url())) chunkCalls.push(r.url().split('/').pop()); });
  await c.locator('text=Closing').first().click();
  await c.locator('text=Steps board').first().click();
  await c.waitForSelector('text=Sign offer', { timeout: 15000 }).catch(() => {});
  check('the board note opens (editor and board loaded on demand)', await c.locator('text=Sign offer').count() > 0);
  const loaded = await c.evaluate(() => performance.getEntriesByType('resource').map(e => e.name).filter(n => /\/build\/[a-z-]+\.[0-9a-f]{8}\.js$/.test(n)).map(n => n.split('/').pop()));
  check('note editor and board come from their own files', loaded.some(n => n.startsWith('note-editor.')) && loaded.some(n => n.startsWith('block-board.')), loaded);
  check('a client never downloads the portal', !loaded.some(n => n.startsWith('portal.')), loaded);
  check('tab bar stays in a note', await tabs.count() === 4);
  await tabs.nth(0).click(); await c.waitForSelector('.pn-ws-card');
  check('Home tab goes back to the workspace home', await c.locator('.pn-ws-card').count() === 1);

  // Owner on a phone: owner tile counts, new shared workspace tile, keyboard hides the tabs.
  const op = await page(phone); await signIn(op, 'owner');
  await open(op); await op.waitForSelector('.pn-ws-tile');
  const otile = op.locator('.pn-ws-tile', { hasText: WS });
  const otext = (await otile.innerText()).replace(/\s+/g, ' ');
  check('owner tile: clients and invitations waiting', otext.includes('1 client') && otext.includes('1 invitation waiting'), otext);
  await op.locator('.pn-ws-new', { hasText: 'New shared workspace' }).click();
  await op.waitForSelector('#pn-new-ws-name');
  check('"New shared workspace" opens the form with Share with clients ticked', await op.locator('[role=dialog] input[type=checkbox]').first().isChecked());
  const fs = await op.locator('#pn-new-ws-name').evaluate(e => getComputedStyle(e).fontSize);
  check('phone fields are 16 px (no zoom on iPhone)', fs === '16px', fs);
  await op.locator('[role=dialog] [aria-label="Close"]').first().click();
  await otile.click(); await op.waitForSelector('.pn-tabs');
  await op.locator('.pn-fab').click(); await op.waitForSelector('[role=dialog][aria-label="Quick Add"] input');
  await op.locator('[role=dialog][aria-label="Quick Add"] input[type=text]').first().focus();
  await op.waitForTimeout(150);
  check('tab bar hides while the keyboard is up', !(await op.locator('.pn-tabs').isVisible()) && await op.evaluate(() => document.body.classList.contains('pn-kbd')));
  await closeSheet(op, 'Quick Add');
  await op.waitForTimeout(150);
  check('tab bar comes back after typing', await op.locator('.pn-tabs').isVisible());
  const fab = await op.locator('.pn-fab').boundingBox();
  check('+ button sits above the tab bar', fab && fab.y + fab.height <= (await op.locator('.pn-tabs').boundingBox()).y, fab);

  // Laptop: no tab bar, Search and Upcoming back in the top bar.
  const ol = await page(); await signIn(ol, 'owner');
  await open(ol, '#/w/' + ws.id); await ol.waitForSelector('.pn-appbar');
  check('laptop: no tab bar', await ol.locator('.pn-tabs').count() === 0);
  check('laptop: Upcoming in the top bar', await ol.locator('.pn-appbar .pn-upcoming-btn').count() === 1);
  await ol.locator('.pn-switch-btn').click().catch(() => {});
  await ol.locator('text=Portal').first().click().catch(() => {});
  await open(ol, '#/portal/home'); await ol.waitForSelector('.pn-portal-nav, .pn-portal, nav', { timeout: 15000 });
  const pl = await ol.evaluate(() => performance.getEntriesByType('resource').map(e => e.name).filter(n => /\/build\/portal\.[0-9a-f]{8}\.js$/.test(n)).length);
  check('the portal loads as its own file', pl === 1);

  // Inside the theme on a laptop: the + button stays inside the app area.
  php('update_option("pronb_page_layout", "theme");');
  await open(ol, '#/w/' + ws.id); await ol.waitForSelector('.pn-fab');
  await ol.waitForTimeout(300);
  const box = await ol.evaluate(() => {
    const app = document.querySelector('.pn-app-container').getBoundingClientRect();
    const f = document.querySelector('.pn-fab').getBoundingClientRect();
    return { appRight: app.right, fabRight: f.right, width: window.innerWidth };
  });
  check('theme layout: + button inside the app area', box.fabRight <= box.appRight + 1 && box.appRight < box.width - 40, box);
  php(`update_option("pronb_page_layout", "${layoutBefore}");`);

  // Install: shown in the header on the first visit, then only in Account.
  const ip = await page(phone); await signIn(ip, 'client');
  const fakePrompt = () => { const e = new Event('beforeinstallprompt'); e.prompt = () => { window.__prompted = (window.__prompted || 0) + 1; }; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); };
  await ip.evaluate(() => localStorage.removeItem('pronb-install-seen')).catch(() => {});
  await open(ip); await ip.waitForSelector('.pn-ws-tile'); await ip.evaluate(fakePrompt);
  await ip.waitForTimeout(200);
  check('first visit: Install button in the header', await ip.locator('.pn-ios-install-btn').count() === 1);
  await open(ip); await ip.waitForSelector('.pn-ws-tile'); await ip.evaluate(fakePrompt);
  await ip.waitForTimeout(200);
  check('next visit: no Install button in the header', await ip.locator('.pn-ios-install-btn').count() === 0);
  await open(ip, '#/w/' + ws.id); await ip.waitForSelector('.pn-tabs'); await ip.evaluate(fakePrompt);
  await ip.locator('.pn-tabs .pn-tab').nth(3).click();
  await ip.waitForSelector('[role=dialog][aria-label="Account"]');
  const inst = ip.locator('.pn-account-install');
  check('Install the app is in the Account sheet', await inst.count() === 1);
  await inst.click(); await ip.waitForTimeout(150);
  check('it shows the browser\'s install prompt', await ip.evaluate(() => window.__prompted === 1));

  // Offline: the on-demand parts are kept with the app, so a board note opens with no connection.
  php('update_option("pronb_offline_mode", "1");');
  const offCtx = await b.newContext({ ...phone });
  const off = await offCtx.newPage();
  off.on('pageerror', e => errs.push(e.message));
  await signIn(off, 'client'); await open(off); await off.waitForSelector('.pronb-offline-btn, .pronb-offline-primary', { timeout: 15000 });
  await off.locator('.pronb-offline-btn, .pronb-offline-primary').first().click();
  await off.locator('text=Store data on this device').click();
  await off.waitForFunction(() => document.body.innerText.includes('Available offline') || document.querySelector('.pronb-offline-btn') && document.querySelector('.pronb-offline-btn').innerText.includes('Available'), null, { timeout: 30000 }).catch(() => {});
  await off.waitForTimeout(1500);
  const cached = await off.evaluate(async () => {
    const names = (await caches.keys()).filter(n => n.indexOf('pronb-shell-') === 0);
    const urls = [];
    for (const n of names) (await (await caches.open(n)).keys()).forEach(r => urls.push(r.url.split('/').pop()));
    return urls;
  });
  const chunks = await off.evaluate(() => (window.pronbAppConfig.chunks || []).map(u => u.split('/').pop()));
  check('offline copy keeps every on-demand part', chunks.length > 0 && chunks.every(n => cached.includes(n)), { chunks, cached });
  await offCtx.setOffline(true);
  await off.goto(U + '/pro/#/w/' + ws.id + '/f/' + folder.id + '/n/' + note.id).catch(() => {});
  await off.waitForSelector('text=Sign offer', { timeout: 20000 }).catch(() => {});
  check('offline: the board note opens', await off.locator('text=Sign offer').count() > 0);
  await offCtx.setOffline(false);
  php(`update_option("pronb_offline_mode", "${offlineBefore}");`);

  check('no script errors', errs.length === 0, errs);
  await b.close();
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`);
  process.exit(ok.every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
