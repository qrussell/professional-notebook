// Email alerts in the browser (from Family Notebook !53): workspace menu > Email Alerts sheet,
// and the owner's switch on the portal Email page.
// cp tests/site/alerts_ui.js /tmp/a.js && node /tmp/a.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const login = async (user) => {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', user); await p.fill('#user_pass', user + '-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
    const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
    p.api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
    return p;
  };
  const p = await login('member');
  await p.api('/me/email-prefs', { digest: false }, 'PUT');
  const ws = await p.api('/workspaces/create', { name: 'UI alerts', color: '#0f766e' });
  await p.goto(`${U}/pro/#/w/${ws.id}`); await p.waitForTimeout(2500);
  await p.getByRole('button', { name: 'Workspace actions' }).dispatchEvent('click'); await p.waitForTimeout(300);
  const item = p.getByRole('menuitem', { name: /Email Alerts/ });
  check('the workspace menu has Email Alerts', await item.count() === 1);
  await item.click(); await p.waitForTimeout(1200);
  check('the sheet lists five choices', await p.locator('.pn-pref-list .pn-pref').count() === 5);
  await p.locator('.pn-pref-list .pn-pref').nth(4).click(); await p.waitForTimeout(1200);
  check('ticking Weekly summary saves it', (await p.api('/me/email-prefs')).prefs.digest === true);

  const o = await login('owner');
  await o.goto(`${U}/pro/#/portal/email`); await o.waitForTimeout(2500);
  check('the portal Email page has the alerts switch, on', await o.locator('#pn-em-alerts').isChecked());
  await o.locator('#pn-em-alerts').uncheck(); await o.locator('form.pn-form button[type="submit"]').first().click(); await o.waitForTimeout(1500);
  check('saving it off turns alerts off for members', (await p.api('/me/email-prefs')).enabled === false);
  await o.locator('#pn-em-alerts').check(); await o.locator('form.pn-form button[type="submit"]').first().click(); await o.waitForTimeout(1500);
  check('and back on', (await p.api('/me/email-prefs')).enabled === true);
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
