// Client privacy in the browser (#50): a client opens Account, downloads their data (a zip),
// asks to delete the account, follows the emailed link, confirms, and the account is gone.
// The notebook owner is told who can delete their account instead.
// cp tests/site/privacy_ui.js /tmp/pu.js && node /tmp/pu.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const U = 'http://localhost:8099';
const ROOT = process.env.SITE_ROOT || '/tmp/pronb-site';
const php = (code) => { fs.writeFileSync('/tmp/pronb-privacy-ui.php', `<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '${ROOT}/site/wp-load.php'; ${code}`); return execFileSync('php', ['/tmp/pronb-privacy-ui.php']).toString().trim(); };
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const login = async (u, pw) => { const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block', acceptDownloads: true })).newPage(); p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); await p.goto(U + '/wp-login.php'); await p.fill('#user_login', u); await p.fill('#user_pass', pw || `${u}-pass-123`); await p.click('#wp-submit'); await p.waitForLoadState('networkidle'); return p; };
  const login_name = 'pui' + String(Date.now()).slice(-6);
  const uid = php(`echo wp_insert_user(['user_login'=>'${login_name}','user_pass'=>'pui-pass-12345','user_email'=>'${login_name}@example.test','display_name'=>'Privacy Person','role'=>'pronb_member']);`);
  const c = await login(login_name, 'pui-pass-12345');
  const account = async (p) => { await p.goto(U + '/pro/'); await p.reload(); await p.waitForTimeout(2000); await p.getByRole('button', { name: 'Account' }).first().click(); await p.getByText('Your data').waitFor({ timeout: 20000 }); };
  await account(c);
  check('Account shows Your data with both buttons', await c.getByRole('button', { name: 'Download my data' }).count() === 1 && await c.getByRole('button', { name: 'Delete my account' }).count() === 1);
  const [dl] = await Promise.all([c.waitForEvent('download', { timeout: 20000 }), c.getByRole('button', { name: 'Download my data' }).click()]);
  const head = fs.readFileSync(await dl.path()).subarray(0, 2).toString();
  // Where PHP has no zip extension (CI's images) the download is data.json alone.
  check('Download my data saves a zip (or data.json without ZipArchive)', (/^my-notebook-data-.*\.zip$/.test(dl.suggestedFilename()) && head === 'PK') || (/^my-notebook-data-.*\.json$/.test(dl.suggestedFilename()) && head.startsWith('{')));
  await c.getByRole('button', { name: 'Delete my account' }).click();
  check('Delete my account explains the email step first', await c.getByText('Your account is deleted only after you open it and confirm', { exact: false }).count() === 1);
  await c.getByRole('button', { name: 'Email me the link' }).click();
  await c.locator('.pn-delete-sent').waitFor({ timeout: 15000 });
  check('it says the link was sent to their email', (await c.locator('.pn-delete-sent').innerText()).includes(`${login_name}@example.test`));
  const mail = fs.readFileSync(`${ROOT}/site/wp-content/mail.log`, 'utf8');
  const tokens = [...mail.matchAll(/pronb_delete=([0-9a-f]{64})/g)].map(m => m[1]);
  const token = tokens[tokens.length - 1];
  await c.goto(`${U}/pro/?pronb_delete=${token}`);
  check('the link shows the delete card', await c.getByRole('heading', { name: 'Delete your account' }).count() === 1 && await c.getByRole('button', { name: 'Delete my account' }).count() === 1);
  await c.getByRole('link', { name: 'Keep my account' }).click(); await c.waitForLoadState('networkidle');
  check('"Keep my account" leaves it alone', php(`echo get_userdata(${uid}) ? 'yes' : 'no';`) === 'yes');
  await c.goto(`${U}/pro/?pronb_delete=${token}`);
  await c.getByRole('button', { name: 'Delete my account' }).click(); await c.waitForLoadState('networkidle');
  check('confirming deletes the account and says so', await c.getByRole('heading', { name: 'Your account was deleted' }).count() === 1 && php(`echo get_userdata(${uid}) ? 'yes' : 'no';`) === 'no');
  const o = await login('owner');
  await account(o);
  check('the notebook owner can download but not delete here', await o.getByRole('button', { name: 'Download my data' }).count() === 1 && await o.getByRole('button', { name: 'Delete my account' }).count() === 0 && await o.getByText('You run this notebook', { exact: false }).count() === 1);
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
