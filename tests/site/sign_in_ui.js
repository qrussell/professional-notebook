// Sign-in comfort in the browser (#53): Forgot password? on the app's sign-in card, the link from
// the email, a new password, signed in to the app, and Account > Sign out on other devices.
// cp tests/site/sign_in_ui.js /tmp/siu.js && node /tmp/siu.js
const { chromium } = require('playwright');
const fs = require('fs');
const { execFileSync } = require('child_process');
const U = 'http://localhost:8099';
const ROOT = process.env.SITE_ROOT || '/tmp/pronb-site';
const MAIL = ROOT + '/site/wp-content/mail.log';
const php = (code) => { fs.writeFileSync('/tmp/pronb-siu.php', `<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '${ROOT}/site/wp-load.php'; ${code}`); return execFileSync('php', ['/tmp/pronb-siu.php']).toString().trim(); };
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const ctx = async () => { const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage(); p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); return p; };
  php("global $wpdb; $wpdb->query(\"DELETE FROM {$wpdb->options} WHERE option_name LIKE '%pronb_rl_%'\");");
  // Another browser signed in as client2 first (signing in clears a waiting reset key).
  const other = await ctx();
  await other.goto(U + '/wp-login.php'); await other.fill('#user_login', 'client2'); await other.fill('#user_pass', 'client2-pass-123'); await other.click('#wp-submit'); await other.waitForLoadState('networkidle');
  try {
    const p = await ctx();
    await p.goto(U + '/pro/'); await p.getByRole('link', { name: 'Forgot password?' }).click();
    await p.locator('#pn-lost-form').waitFor({ timeout: 15000 });
    check('Forgot password? opens a card on the app page', p.url().includes('/pro/') && p.url().includes('pronb_lost=1'));
    const before = fs.existsSync(MAIL) ? fs.readFileSync(MAIL, 'utf8').length : 0;
    await p.fill('#user_login', 'client2@example.test'); await p.getByRole('button', { name: 'Email me a link' }).click();
    await p.locator('.pn-login-sent').waitFor({ timeout: 15000 });
    check('it says a link is on its way', (await p.locator('.pn-login-sent').innerText()).includes('on its way'));
    const mail = fs.readFileSync(MAIL, 'utf8').slice(before).replace(/\\\//g, '/');
    const m = /(http:\/\/localhost:8099\/pro\/\?pronb_reset=[A-Za-z0-9]+)(?:&#038;|&amp;|&)login=([a-z0-9]+)/.exec(mail);
    check('the email links back to the app page', !!m);
    await p.goto(`${m[1]}&login=${m[2]}`);
    await p.locator('#pn-reset-form').waitFor({ timeout: 15000 });
    check('the link opens Choose a new password for the account', await p.getByText('client2@example.test').count() === 1);
    await p.fill('#pass1', 'brand-new-pass-1'); await p.fill('#pass2', 'brand-new-pass-1');
    await p.getByRole('button', { name: 'Save password and sign in' }).click();
    await p.getByRole('button', { name: 'Account' }).first().waitFor({ timeout: 30000 });
    check('saving signs in to the app', p.url().includes('/pro/'));
    await other.goto(U + '/pro/'); await other.waitForTimeout(1500);
    check('the other browser was signed out', await other.locator('#user_login').count() === 1);

    // Sign out on other devices from Account.
    const third = await ctx();
    await third.goto(U + '/wp-login.php'); await third.fill('#user_login', 'client2'); await third.fill('#user_pass', 'brand-new-pass-1'); await third.click('#wp-submit'); await third.waitForLoadState('networkidle');
    await p.reload(); await p.getByRole('button', { name: 'Account' }).first().click();
    await p.locator('.pn-other-devices').waitFor({ timeout: 15000 });
    check('Account shows the other device', (await p.locator('.pn-other-devices').innerText()).includes('1 other device'));
    await p.locator('.pn-end-sessions').click(); await p.getByText('Signed out on your other devices.').waitFor({ timeout: 15000 });
    await third.goto(U + '/pro/'); await third.waitForTimeout(1500);
    check('Sign out on other devices signs the other browser out', await third.locator('#user_login').count() === 1);
    await p.reload(); await p.getByRole('button', { name: 'Account' }).first().waitFor({ timeout: 30000 });
    check('this browser stays signed in', await p.locator('#user_login').count() === 0);
  } finally {
    php("wp_set_password('client2-pass-123', get_user_by('login', 'client2')->ID);");
  }
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
