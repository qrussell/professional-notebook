// The installed app (Add to Home Screen / Install app): always the notebook on its own screen,
// even when the site shows the notebook inside its theme or App Login URL is empty or the front
// page; coloured top bar and status bar, no WordPress toolbar, sign-in keeps the app screen, and
// the offline copy opens for both addresses. A normal browser tab keeps the site's own layout.
// Puts the page layout, App Login URL, brand and offline setting back.
// cp tests/site/installed_app_ui.js /tmp/inst.js && node /tmp/inst.js
const { chromium, devices } = require('playwright');
const { execFileSync } = require('child_process');
const U = 'http://localhost:8099';
const ROOT = process.env.SITE_ROOT || '/tmp/pronb-site';
const php = (code) => execFileSync('php', ['-r', `$_SERVER["HTTP_HOST"]="localhost:8099"; $_SERVER["REQUEST_URI"]="/"; require "${ROOT}/site/wp-load.php"; ${code}`], { encoding: 'utf8' }).trim();
const KEYS = '["pronb_page_layout","pronb_app_login_url","pronb_brand","pronb_offline_mode"]';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c, info) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, c || info === undefined ? '' : JSON.stringify(info)); };
  const errs = [];
  const before = php(`echo base64_encode(serialize(array_map("get_option", ${KEYS})));`);
  const page = async (installed, opts = {}) => {
    const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block', ...opts });
    if (installed) await ctx.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
    const p = await ctx.newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
    return p;
  };
  const signInCard = async (p, user, pass) => {
    await p.fill('#user_login', user); await p.fill('#user_pass', pass);
    await Promise.all([p.waitForNavigation(), p.click('#wp-submit')]);
    await p.waitForSelector('.pn-app-container');
  };
  const themeParts = (p) => p.locator('.wp-site-blocks, header.wp-block-template-part, footer.wp-block-template-part').count();
  const manifest = async () => (await fetch(U + '/pronb-manifest.json')).json();
  try {
    php('update_option("pronb_page_layout", "theme"); update_option("pronb_brand", array_merge(pronb_get_brand(), ["app_name" => "Harbor Lane Client Notebook", "accent" => "#0f766e"]));');

    // The manifest.
    const start = U + '/pro/?pronb_app=1';
    for (const [name, value] of [['empty', ''], ['the front page', U], ['the notebook page', U + '/pro/']]) {
      php(`update_option("pronb_app_login_url", "${value}");`);
      const m = await manifest();
      check(`App Login URL ${name}: the installed app opens the notebook page`, m.start_url === start && m.scope === '/pro/', m);
      if (value !== U + '/pro/') check(`App Login URL ${name}: links in emails go to the notebook page`, php('echo pronb_app_url();') === U + '/pro/');
    }
    check('manifest has the brand accent and the app id people already installed', (m => m.theme_color === '#0f766e' && m.id === 'professional-notebook-app-v1' && m.display === 'standalone')(await manifest()));

    // A browser tab keeps the site's layout.
    const t = await page(false); await t.goto(U + '/pro/');
    check('browser tab: still inside the theme', await themeParts(t) > 0 && !t.url().includes('pronb_app'));
    check('browser tab: manifest linked before signing in', (await t.locator('link[rel="manifest"]').first().getAttribute('href')).endsWith('/pronb-manifest.json'));
    await signInCard(t, 'admin', 'admin-pass-123');
    check('browser tab: signing in stays inside the theme', await themeParts(t) > 0 && !t.url().includes('pronb_app'));

    // Android: always a way to install, on the workspace list too (no workspace opened).
    const android = async (prompt, device = devices['Pixel 7']) => {
      const p = await page(false, device);
      await p.goto(U + '/pro/'); await signInCard(p, 'admin', 'admin-pass-123');
      if (prompt) await p.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => { window.prompted = true; }; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); });
      await p.getByRole('button', { name: 'Account' }).first().click();
      await p.locator('.pn-account-install').click();
      return p;
    };
    const d = await android(false);
    check('Android without a prompt: Account has Install, with the browser menu steps', await d.locator('.pn-modal-content').innerText().then(x => x.includes('Add to Home screen') && !x.includes('Safari'), () => false));
    const dp = await android(true);
    check("Android with Chrome's prompt: Install opens it", await dp.evaluate(() => window.prompted === true) && await dp.locator('.pn-modal-content').count() === 0);

    // Install progress. On Android appinstalled comes before the app is on the phone, so Chrome is asked.
    const installing = async (device, onPhone) => {
      const p = await page(false, device); await p.clock.install();
      await p.addInitScript(() => { window.onPhone = []; navigator.getInstalledRelatedApps = async () => window.onPhone; });
      await p.goto(U + '/pro/'); await signInCard(p, 'admin', 'admin-pass-123');
      await p.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => {}; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); });
      await p.getByRole('button', { name: 'Account' }).first().click();
      await p.locator('.pn-account-install').click();
      await p.waitForSelector('.pn-install-card');
      return p;
    };
    const says = async (p, t) => (await p.locator('.pn-install-status').innerText()).includes(t);
    const g = await installing(devices['Pixel 7']);
    await g.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await g.clock.runFor(10000);
    check('Android: says Installing until the app is on the phone', await says(g, 'Installing the app'));
    await g.getByRole('button', { name: 'Account' }).first().click();
    check('Android: no second Install meanwhile', await g.locator('.pn-account-install').count() === 0);
    await g.locator('[role=dialog] [aria-label="Close"]').first().click();
    await g.evaluate(() => { window.onPhone = [{ platform: 'webapp' }]; }); await g.clock.runFor(4000);
    check('Android: then says it is installed', await says(g, 'The app is installed'));
    await g.locator('.pn-install-card [aria-label="Close"]').click();
    check('the message can be closed', await g.locator('.pn-install-card').count() === 0);
    const gs = await installing(devices['Pixel 7']); await gs.clock.runFor(190000);
    check('Android: after three minutes it points to the list of apps', await says(gs, 'list of apps') && !await says(gs, 'Installing'));
    const gd = await installing(devices['Desktop Chrome']); await gd.evaluate(() => window.dispatchEvent(new Event('appinstalled'))); await gd.waitForTimeout(200);
    check('computer: installed as soon as the browser says so', await says(gd, 'The app is installed'));
    const rel = (await manifest()).related_applications[0];
    check('manifest names the app itself, so Chrome can be asked', rel.platform === 'webapp' && rel.url === U + '/pronb-manifest.json' && rel.id === U + '/professional-notebook-app-v1', rel);

    // Computers: Install too, with the browser's own way to do it.
    const dc = await android(false, devices['Desktop Chrome']);
    check('computer without a prompt: Account has Install, with the steps', await dc.locator('.pn-modal-content').innerText().then(x => x.includes('address bar') && !x.includes('Home Screen'), () => false));
    const ds = await android(false, devices['Desktop Safari']);
    check('Safari on a Mac: Install says Add to Dock', await ds.locator('.pn-modal-content').innerText().then(x => x.includes('Add to Dock') && !x.includes('address bar'), () => false));

    // Installed app, from an address without the parameter (installed before this version).
    const a = await page(true); await a.goto(U + '/pro/#/w/none'); await a.waitForURL(/pronb_app=1/);
    check('installed: moves to the app screen and keeps the place', a.url() === start + '#/w/none', a.url());
    check('installed: nothing of the theme, no link back to the site', await themeParts(a) === 0 && !await a.locator('.pronb-screen-back').isVisible());
    const card = await a.locator('.pn-login').boundingBox();
    check('installed: the sign-in card fills the screen', card.x === 0 && card.y === 0 && card.width === a.viewportSize().width && card.height >= a.viewportSize().height, card);
    await signInCard(a, 'admin', 'admin-pass-123');
    check('installed: signing in stays on the app screen', a.url().startsWith(start) && await themeParts(a) === 0, a.url());
    check('installed: no WordPress toolbar for an administrator', await a.locator('#wpadminbar').count() === 0);
    const bar = await a.locator('.pn-app-header-padding').evaluate(e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return { x: r.x, y: r.y, w: r.width, h: r.height, bg: s.backgroundColor, pos: s.position }; });
    check('installed: one top bar in the brand colour, edge to edge', bar.x === 0 && bar.y === 0 && bar.w === a.viewportSize().width && bar.h < 80 && bar.bg === 'rgb(15, 118, 110)' && bar.pos === 'sticky', bar);
    check('installed: the app name is shown once', await a.getByText('Harbor Lane Client Notebook', { exact: true }).count() === 1);
    const color = () => a.locator('meta[name="theme-color"]').first().getAttribute('content');
    check('installed: status bar in the brand colour', await color() === '#0f766e');
    check('installed: no sideways scrolling', !await a.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1));

    await a.getByRole('button', { name: 'Account' }).first().click();
    check('installed: Account says it is the installed app and has no Install', await a.locator('.pn-account-installed').count() === 1 && await a.locator('.pn-account-install').count() === 0);
    await a.locator('[role=dialog] [aria-label="Close"]').first().click();

    const ai = await page(true, devices['Pixel 7']); await ai.goto(start); await signInCard(ai, 'admin', 'admin-pass-123');
    await ai.getByRole('button', { name: 'Account' }).first().click();
    check('installed on Android: Account says how to put the icon back', (await ai.locator('.pn-account-installed').innerText()).includes('list of apps'));

    // In a workspace the status bar follows its colour.
    await a.evaluate(async () => {
      const nonce = await (await fetch('/wp-admin/admin-ajax.php?action=rest-nonce')).text();
      const r = await fetch('/wp-json/professional-notebook/v1/workspaces/create', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: JSON.stringify({ name: 'Installed app', color: '#1d4ed8' }) });
      window.wsId = (await r.json()).id;
    });
    const ws = await a.evaluate(() => window.wsId);
    await a.goto('about:blank'); await a.goto(start + '#/w/' + ws); await a.waitForSelector('.pn-appbar');
    check('installed: status bar follows the workspace colour', await color() === '#1d4ed8', await color());
    check('installed: the workspace bar is at the very top', (await a.locator('.pn-appbar').boundingBox()).y === 0);
    await a.reload(); await a.waitForSelector('.pn-appbar');
    check('installed: a reload opens the same place', a.url() === start + '#/w/' + ws);

    // Offline copy made in a browser tab opens in the installed app too.
    php('update_option("pronb_offline_mode", "1");');
    const f = await page(false, { serviceWorkers: 'allow' });
    await f.goto(U + '/pro/'); await signInCard(f, 'admin', 'admin-pass-123');
    await f.waitForSelector('.pronb-offline-btn, .pronb-offline-primary');
    await f.locator('.pronb-offline-btn, .pronb-offline-primary').first().click();
    await f.locator('text=Store data on this device').click();
    await f.waitForFunction(async () => { for (const n of await caches.keys()) if (n.startsWith('pronb-shell-') && (await (await caches.open(n)).keys()).some(r => r.url.endsWith('/pro/'))) return !!navigator.serviceWorker.controller; return false; }, null, { timeout: 20000, polling: 300 }).catch(() => {});
    await f.waitForTimeout(1000);
    await f.context().setOffline(true);
    await f.goto(start).catch(() => {});
    check('offline: the installed address opens from the copy a browser tab stored', await f.waitForSelector('.pn-app-container', { timeout: 10000 }).then(() => true, () => false));
    await f.context().setOffline(false);
    check('no script errors', errs.length === 0, errs);
  } finally {
    php(`$v = unserialize(base64_decode("${before}")); foreach (${KEYS} as $i => $k) { if (false === $v[$i]) delete_option($k); else update_option($k, $v[$i]); }`);
    await b.close();
  }
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1;
})();
