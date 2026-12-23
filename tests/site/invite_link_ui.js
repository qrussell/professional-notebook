// Invite link in the browser (from Family Notebook !54): turn it on in Workspace Access, QR code,
// then a signed-in person and a signed-out visitor open the link and join with a tap.
// cp tests/site/invite_link_ui.js /tmp/i.js && node /tmp/i.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const page = async () => { const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage(); p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); return p; };
  const login = async (user) => {
    const p = await page();
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', user); await p.fill('#user_pass', user + '-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
    const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
    p.api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
    return p;
  };
  const m = await login('member');
  const ws = await m.api('/workspaces/create', { name: 'UI link ' + Date.now(), color: '#0f766e' });
  await m.goto(`${U}/pro/#/w/${ws.id}`); await m.waitForTimeout(2500);
  await m.getByRole('button', { name: /Manage Access/ }).dispatchEvent('click'); await m.waitForTimeout(800);
  check('Workspace Access shows the link as off', await m.getByRole('button', { name: 'Turn on invite link' }).count() === 1);
  await m.getByRole('button', { name: 'Turn on invite link' }).click(); await m.waitForTimeout(1000);
  const link = await m.locator('.pn-invite-url').inputValue();
  check('turning it on shows the link', link.includes('pronb_join='));
  await m.getByRole('button', { name: 'QR Code' }).click(); await m.waitForSelector('svg.pn-qr path', { timeout: 10000 }).catch(() => {}); // the QR code library loads on demand
  check('the QR code is drawn in the page', await m.locator('svg.pn-qr path').count() === 1);
  const code = new URL(link).searchParams.get('pronb_join');

  const x = await login('outsider');
  await x.goto(link); await x.waitForTimeout(2500);
  check('a signed-in person sees the Join card with the code filled in', (await x.locator('#pn-join-code').inputValue()) === code);
  check('they are not a member before tapping Join', !(await x.api('/workspaces')).some(w => w.id === ws.id));
  await x.locator('form.pn-form button[type="submit"]').click(); await x.waitForTimeout(2500);
  check('Join opens the workspace', x.url().includes(`#/w/${ws.id}`) && !x.url().includes('pronb_join'));

  const v = await page();
  await v.goto(link); await v.waitForTimeout(1500);
  await v.fill('#user_login', 'client'); await v.fill('#user_pass', 'client-pass-123'); await v.click('#wp-submit');
  await v.waitForLoadState('networkidle'); await v.waitForTimeout(2500);
  check('a signed-out visitor signs in and sees the Join card', (await v.locator('#pn-join-code').count()) === 1 && (await v.locator('#pn-join-code').inputValue()) === code);
  await v.locator('form.pn-form button[type="submit"]').click(); await v.waitForTimeout(2500);
  check('and joins', v.url().includes(`#/w/${ws.id}`));

  await x.goto(`${U}/pro/`); await x.waitForTimeout(2000);
  await x.getByRole('button', { name: 'Have a code? Join a workspace' }).click(); await x.waitForTimeout(300);
  await x.fill('#pn-join-code', 'NOPENOPE12'); await x.locator('form.pn-form button[type="submit"]').click(); await x.locator('.pn-field-error').waitFor({ timeout: 15000 }).catch(() => {});
  check('a wrong code shows an error', (await x.locator('.pn-field-error').count()) === 1);
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
