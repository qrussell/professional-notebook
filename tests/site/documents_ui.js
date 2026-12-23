// Requested Documents block in the browser (1.1.0, #21): the owner lists documents, a client sends
// a file (Waiting to Received) on a phone, another client sees nothing of it, the owner sees who
// sent what. Copy outside the repo first: cp tests/site/documents_ui.js /tmp/d.js && node /tmp/d.js
const { chromium } = require('playwright');
const fs = require('fs');
const U = 'http://localhost:8099';
(async () => {
  fs.writeFileSync('/tmp/pn-id.pdf', '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const seen = (loc) => loc.first().waitFor({ timeout: 15000 }).then(() => true, () => false);
  const signIn = async (user, viewport) => {
    const p = await (await b.newContext({ viewport, serviceWorkers: 'block' })).newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
    p.on('dialog', d => d.accept());
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', user); await p.fill('#user_pass', user + '-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
    const nonce = await (await p.context().request.get(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
    p.api = async (path, data, method) => (await p.context().request.fetch(U + '/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'X-WP-Nonce': nonce }, data })).json();
    return p;
  };
  const o = await signIn('owner', { width: 1200, height: 900 });
  const ws = await o.api('/workspaces/create', { name: 'UI documents', color: '#0f766e', kind: 'shared' });
  for (const u of ['client', 'client2']) await o.api(`/workspaces/${ws.id}/users`, { email: `${u}@example.test`, role: 'contributor' });
  const f = await o.api('/notes/create', { workspace_id: ws.id, title: 'Paperwork', parent_id: 0 });
  const n = await o.api('/notes/create', { workspace_id: ws.id, title: 'Send us', parent_id: f.id });
  const url = `${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`;
  await o.goto('about:blank'); await o.goto(url); // signing in already opened the app, before the workspace existed
  await o.getByRole('button', { name: '+ Add Block' }).click();
  await o.locator('.pn-add-tile', { hasText: 'Requested Documents' }).click();
  for (const [name, note] of [['Photo ID', 'Both sides'], ['Pre-approval letter', '']]) {
    await o.getByRole('button', { name: '+ Add Document' }).click();
    await o.fill('#pn-doc-name', name); await o.fill('#pn-doc-note', note);
    await o.getByRole('button', { name: 'Add', exact: true }).click();
  }
  await o.getByRole('button', { name: 'Save Changes' }).click();
  check('the owner lists two documents', await seen(o.locator('.pn-docs-block', { hasText: '0 of 2 received' })) && await o.locator('.pn-doc').count() === 2);

  const c = await signIn('client', { width: 390, height: 844 });
  await c.goto(url);
  check('the client sees both as Waiting with a Send file button', await seen(c.locator('.pn-doc-status', { hasText: 'Waiting' })) && await c.locator('.pn-doc-status', { hasText: 'Waiting' }).count() === 2 && await c.locator('.pn-doc-send').count() === 2);
  check('and can\'t change the list', await c.getByRole('button', { name: '+ Add Document' }).count() === 0);
  const [chooser] = await Promise.all([c.waitForEvent('filechooser'), c.getByRole('button', { name: 'Send a file for Photo ID' }).click()]);
  await chooser.setFiles('/tmp/pn-id.pdf');
  check('after sending, that one shows Received and the file', await seen(c.locator('.pn-doc', { hasText: 'Photo ID' }).locator('.is-in')) && await c.locator('.pn-file', { hasText: 'pn-id.pdf' }).count() === 1 && await c.locator('.pn-doc-status', { hasText: 'Waiting' }).count() === 1);
  check('nothing sticks out sideways on a phone', await c.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.SHOTS) await c.screenshot({ path: `${process.env.SHOTS}/documents-client.png` });
  await c.reload();
  check('it is still there after a reload', await seen(c.locator('.pn-file', { hasText: 'pn-id.pdf' })));

  const c2 = await signIn('client2', { width: 390, height: 844 });
  await c2.goto(url);
  check('another client of the workspace still sees both as Waiting and no file', await seen(c2.locator('.pn-doc-status')) && await c2.locator('.pn-doc-status', { hasText: 'Waiting' }).count() === 2 && await c2.locator('.pn-file').count() === 0);

  await o.reload();
  check('the owner sees it as received, with the sender\'s name', await seen(o.locator('.pn-docs-block', { hasText: '1 of 2 received' })) && /client/i.test(await o.locator('.pn-file .pn-org-meta').first().innerText()));
  if (process.env.SHOTS) await o.screenshot({ path: `${process.env.SHOTS}/documents-owner.png` });

  await c.locator('.pn-file').getByRole('button', { name: 'File actions' }).click();
  await c.getByText('Delete File').click();
  check('the client deletes a wrong file and it is Waiting again', await c.locator('.pn-file').first().waitFor({ state: 'detached', timeout: 15000 }).then(() => true, () => false) && await c.locator('.pn-doc-status', { hasText: 'Waiting' }).count() === 2);
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
