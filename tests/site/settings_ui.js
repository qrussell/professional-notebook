// WordPress settings in tabs with a health check (UI13, #27): each part on its tab, links and
// #anchors open the right one, a save on one tab keeps the other tabs' settings and comes back to
// it, a refused field opens its tab, the tabs work without JavaScript; Overview's checks (page,
// owner, email with a test email, jobs, two-factor, service worker). Puts its settings back.
// cp tests/site/settings_ui.js /tmp/set.js && node /tmp/set.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const U = 'http://localhost:8099';
const ROOT = process.env.SITE_ROOT || '/tmp/pronb-site';
const SHOTS = process.env.SHOTS || '';
const php = (code) => execFileSync('php', ['-r', `$_SERVER["HTTP_HOST"]="localhost:8099"; $_SERVER["REQUEST_URI"]="/"; require "${ROOT}/site/wp-load.php"; ${code}`], { encoding: 'utf8' }).trim();
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c, i) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, c || i === undefined ? '' : JSON.stringify(i).slice(0, 400)); };
  const errs = [];
  const KEYS = ['pronb_brand', 'pronb_app_login_url', 'pronb_starter_workspace_id', 'pronb_offline_mode', 'pronb_offline_notice', 'pronb_toolbar_roles', 'pronb_disabled_blocks', 'pronb_media_enabled', 'pronb_media_quota_mb', 'pronb_media_file_mb', 'pronb_email_alerts', 'pronb_delete_data', 'pronb_proxy_header', 'pronb_mail_failed'];
  const saved = php(`$o = []; foreach (json_decode('${JSON.stringify(KEYS)}') as $k) $o[$k] = get_option($k, null); echo base64_encode(serialize($o));`);
  const values = () => JSON.parse(php(`$o = []; foreach (json_decode('${JSON.stringify(KEYS)}') as $k) $o[$k] = get_option($k, null); echo wp_json_encode($o);`));
  const S = U + '/wp-admin/admin.php?page=professional-notebook';
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' });
  const a = await ctx.newPage();
  a.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-admin\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
  await a.goto(U + '/wp-login.php'); await a.fill('#user_login', 'admin'); await a.fill('#user_pass', 'admin-pass-123'); await a.click('#wp-submit'); await a.waitForLoadState('networkidle');
  const tab = (name) => a.locator('.nav-tab', { hasText: name });
  const current = () => a.locator('.nav-tab[aria-current="page"]').innerText();
  const row = (id) => a.locator(`.pronb-health [data-check="${id}"]`);
  const status = (id) => row(id).getAttribute('data-status');
  const save = () => Promise.all([a.waitForNavigation(), a.locator('#pronb-settings-form [type="submit"]').click()]);

  try {
    php("delete_option('pronb_mail_failed');");
    await a.goto(S);
    check('Settings opens on Overview', await current() === 'Overview' && await a.getByRole('heading', { name: 'Health check' }).isVisible());
    check('one tab at a time: no settings or boxes from the others', !(await a.locator('#pronb-app-name').isVisible()) && !(await a.locator('#pronb-owner-name').isVisible()) && !(await a.locator('#pronb-settings-form [type="submit"]').isVisible()));
    check('page, owner and email are good', await status('pronb_page') === 'good' && await status('pronb_owner') === 'good' && await status('pronb_mail') === 'good', await a.locator('.pronb-health').innerText());
    check('scheduled jobs and two-factor are listed', await row('pronb_cron').count() === 1 && await row('pronb_two_factor').count() === 1);
    await a.waitForFunction(() => document.getElementById('pronb-worker-check').dataset.status !== 'checking');
    check('the browser could load the service worker', await status('pronb_worker') === 'good');
    if (SHOTS) await a.screenshot({ path: SHOTS + '/settings-overview.png', fullPage: true });
    await a.route('**/pronb-sw.js', r => r.fulfill({ status: 404, contentType: 'text/html', body: 'Not found' }));
    await a.goto(S); await a.waitForFunction(() => document.getElementById('pronb-worker-check').dataset.status !== 'checking');
    check('a web server that answers for the file itself is reported', await status('pronb_worker') === 'critical' && (await row('pronb_worker').innerText()).includes('Ask your host'));
    await a.unroute('**/pronb-sw.js');

    php("do_action('wp_mail_failed', new WP_Error('wp_mail_failed', 'SMTP refused'));");
    await a.goto(S);
    check('a failed email shows with its reason', await status('pronb_mail') === 'critical' && (await row('pronb_mail').innerText()).includes('SMTP refused'));
    await Promise.all([a.waitForNavigation(), row('pronb_mail').getByRole('button', { name: /Send a test email/ }).click()]);
    check('a test email that goes out clears it', (await a.locator('.pronb-tab-panel:not([hidden])').first().innerText()).includes('Test email sent to') && await status('pronb_mail') === 'good');

    await tab('App').click();
    check('a tab opens without a reload and is in the address', await current() === 'App' && a.url().includes('tab=app') && await a.locator('#pronb-app-name').isVisible() && !(await a.getByRole('heading', { name: 'Health check' }).isVisible()));
    if (SHOTS) await a.screenshot({ path: SHOTS + '/settings-app.png', fullPage: true });

    // Save on one tab: the other tabs' settings stay, and what was typed on another tab is saved too.
    php("update_option('pronb_disabled_blocks', ['board']); update_option('pronb_proxy_header', 'cloudflare'); update_option('pronb_media_quota_mb', 321); update_option('pronb_email_alerts', '0');");
    await a.goto(S + '&tab=app');
    await a.fill('#pronb-app-name', 'Tab Notebook');
    await tab('Advanced').click(); await a.locator('input[type=checkbox][name="pronb_delete_data"]').check();
    await tab('App').click(); await save();
    let v = values();
    check('saving comes back to the same tab and says so', await current() === 'App' && await a.getByText('Settings saved.').isVisible(), a.url());
    check('the setting is saved, also the one typed on another tab', v.pronb_brand.app_name === 'Tab Notebook' && v.pronb_delete_data === '1', v);
    check('settings on tabs not opened are unchanged', JSON.stringify(v.pronb_disabled_blocks) === '["board"]' && v.pronb_proxy_header === 'cloudflare' && Number(v.pronb_media_quota_mb) === 321 && v.pronb_email_alerts === '0', v);
    await tab('Notes and email').click();
    check('the "saved" message is not repeated on a reload after switching', !(a.url().includes('settings-updated')) && await a.locator('input[name="pronb_media_quota_mb"]').isVisible());

    await a.fill('input[name="pronb_media_file_mb"]', '999'); await tab('App').click(); await a.locator('#pronb-settings-form [type="submit"]').click(); await a.waitForTimeout(400);
    check('a field the browser refuses opens its tab', await current() === 'Notes and email' && await a.locator('input[name="pronb_media_file_mb"]').isVisible());

    await a.goto('about:blank'); await a.goto(S + '#pronb-owner-box');
    check('a link to a box opens its tab', await current() === 'Page and owner' && await a.locator('#pronb-owner-name').isVisible());
    await a.goto('about:blank'); await a.goto(S + '#pronb-license');
    check('also the older license link', await current() === 'License' && await a.locator('#pronb-license').isVisible());
    await tab('Backup').click();
    check('Backup has export and import, and no Save button', await a.locator('input[name="pronb_import_file"]').isVisible() && await a.locator('#pronb_export_all').isVisible() && !(await a.locator('#pronb-settings-form [type="submit"]').isVisible()));

    const nojs = await (await b.newContext({ javaScriptEnabled: false, storageState: await ctx.storageState(), viewport: { width: 390, height: 844 } })).newPage();
    await nojs.goto(S); await nojs.locator('.nav-tab', { hasText: 'Advanced' }).click();
    check('the tabs also work without JavaScript', await nojs.locator('#pronb-proxy-header').isVisible() && !(await nojs.locator('#pronb-app-name').isVisible()));
    await nojs.goto(S);
    check('nothing sticks out on a phone', await nojs.locator('.pronb-health').evaluate(e => e.getBoundingClientRect().right <= innerWidth));
    if (SHOTS) await nojs.screenshot({ path: SHOTS + '/settings-phone.png', fullPage: true });
  } finally {
    php(`foreach (unserialize(base64_decode('${saved}')) as $k => $v) { if (null === $v) delete_option($k); else update_option($k, $v); }`);
  }
  check('no page errors', errs.length === 0, errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
