// Clients in the portal, in the browser (#23, #25, #26): a workspace row opens its page, Invite from a
// pasted list and a file with a result per email, Duplicate, roles, profile, Archive at the bottom;
// the Clients page's search, filters, paging and side sheet; Client settings on their own page.
// cp tests/site/clients_ui.js /tmp/clu.js && node /tmp/clu.js
const { chromium } = require('playwright');
const fs = require('fs');
const U = 'http://localhost:8099';
const SHOTS = process.env.SHOTS || '';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c, i) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, c || i === undefined ? '' : JSON.stringify(i).slice(0, 300)); };
  const errs = [];
  const login = async (u, viewport = { width: 1200, height: 900 }) => {
    const p = await (await b.newContext({ viewport, serviceWorkers: 'block' })).newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); p.on('dialog', d => d.accept());
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', u); await p.fill('#user_pass', `${u}-pass-123`); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
    const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
    p.api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
    return p;
  };
  const T = Date.now().toString(36);
  const o = await login('owner');
  const NAME = `Rowan move ${T}`;
  const ws = await o.api('/portal/workspaces', { name: NAME, color: '#0f766e' });
  const f = await o.api('/notes/create', { workspace_id: ws.id, title: 'Plans', parent_id: 0 });
  await o.api('/notes/create', { workspace_id: ws.id, title: 'First steps', parent_id: f.id });
  const c = await login('client');
  const inv = await o.api('/workspaces/' + ws.id + '/users', { email: 'client@example.test', role: 'contributor' });
  await o.goto(U + '/pro/#/portal/workspaces'); await o.reload();
  const row = o.locator('.pn-ws-row', { hasText: NAME }); await row.waitFor({ timeout: 30000 });
  check('a row has the name, the client count and one Invite button', (await row.innerText()).includes('1 client') && await row.getByRole('button', { name: /^Invite/ }).count() === 1 && await row.locator('button').count() === 2, [await row.innerText(), inv]);
  if (SHOTS) await o.screenshot({ path: SHOTS + '/ws-list.png' });

  // Invite from a list.
  await row.getByRole('button', { name: /^Invite/ }).click();
  await o.fill('#pn-pi-emails', `Ann Lee <ann-${T}@example.test>, client@example.test; oops@`);
  fs.writeFileSync('/tmp/pn-clients.csv', `Name,Email\nBob,bob-${T}@example.test\n"Ann, Lee",ann-${T}@example.test\n`);
  await o.locator('#pn-pi-file').setInputFiles('/tmp/pn-clients.csv');
  await o.getByText('2 emails found in pn-clients.csv.').waitFor({ timeout: 10000 });
  check('a file adds its emails, no duplicates', await o.getByRole('button', { name: 'Send 4 invitations' }).count() === 1, await o.inputValue('#pn-pi-emails'));
  await o.getByRole('button', { name: 'Send 4 invitations' }).click();
  await o.locator('.pn-invite-results').waitFor({ timeout: 30000 });
  const res = await o.locator('.pn-invite-results li').allInnerTexts();
  check('each email shows what happened, problems first', res.length === 4 && /oops@: Not a valid/.test(res.join('|')) && /client@example.test: already a member/.test(res.join('|')) && res.filter(t => /: invited/.test(t)).length === 2 && !/invited/.test(res[0]), res);
  check('and a total', (await o.locator('.pn-sheet').innerText()).includes('2 of 4 invitations sent.'));
  if (SHOTS) await o.screenshot({ path: SHOTS + '/invite-results.png' });
  await o.getByRole('button', { name: 'Done' }).click();
  await o.waitForFunction((n) => [...document.querySelectorAll('.pn-ws-row')].some(r => r.innerText.includes(n) && r.innerText.includes('2 invitations waiting')), NAME, { timeout: 15000 }).catch(() => {});
  check('the row then says 2 invitations waiting', (await row.innerText()).includes('2 invitations waiting'), await row.innerText());

  // The workspace's page.
  await row.locator('.pn-person-open').click(); await o.locator('#pn-wp-name').waitFor({ timeout: 15000 });
  check('clicking the row opens its page, with its own address', o.url().endsWith(`#/portal/workspaces/${ws.id}`));
  const heads = await o.locator('.pn-ws-page h4').allInnerTexts();
  check('People, Invitations, Profile, and Archive at the bottom', heads.join('|') === 'People|Invitations|Profile|Archive', heads);
  if (SHOTS) await o.screenshot({ path: SHOTS + '/ws-page.png', fullPage: true });
  await o.locator(".pn-person", { hasText: "client@example.test" }).locator("select").selectOption('viewer'); await o.waitForTimeout(1200);
  check('a role changes there', (await o.api(`/portal/workspaces/${ws.id}`)).people.find(p => p.email === 'client@example.test').role === 'viewer');
  await o.locator('.pn-invitation', { hasText: `bob-${T}` }).getByRole('button', { name: 'Cancel' }).click();
  await o.waitForFunction(() => document.querySelectorAll('.pn-invitation').length === 1, null, { timeout: 15000 }).catch(() => {});
  check('an invitation can be cancelled there', await o.locator('.pn-invitation').count() === 1);
  await o.getByLabel('Show a different contact card in this workspace').check(); await o.fill('#pn-wp-cname', 'Rae Rowan');
  await o.getByRole('button', { name: 'Save', exact: true }).click(); await o.getByText('Saved', { exact: true }).waitFor({ timeout: 15000 });
  check('the profile saves with its own contact card', (await o.api(`/portal/workspaces/${ws.id}`)).contact.person_name === 'Rae Rowan');

  // Duplicate for the next client.
  await o.getByRole('button', { name: 'Duplicate', exact: true }).click(); await o.fill('#pn-dup-name', `Next client ${T}`);
  await o.locator('.pn-sheet').getByRole('button', { name: 'Duplicate', exact: true }).click();
  await o.waitForFunction((id) => /workspaces\/\d+$/.test(location.hash) && !location.hash.endsWith('/' + id), ws.id, { timeout: 30000 });
  await o.locator('.pn-ws-page h3', { hasText: `Next client ${T}` }).waitFor({ timeout: 15000 });
  const copy = Number(o.url().split('/').pop());
  check('Duplicate opens the copy: same notes, no clients', (await o.api(`/notes?workspace_id=${copy}`)).map(n => n.title).sort().join() === 'First steps,Plans' && await o.locator('.pn-ws-page .pn-people .pn-person').count() === 1);
  await o.goBack(); await o.locator('.pn-ws-page h3', { hasText: NAME }).waitFor({ timeout: 15000 });
  check("the browser's Back button returns to the first one", true);
  await o.getByRole('button', { name: 'Archive', exact: true }).click(); await o.getByRole('button', { name: 'Unarchive' }).waitFor({ timeout: 15000 });
  check('Archive asks, then offers Unarchive', (await o.api('/portal/workspaces')).find(w => w.id === ws.id).archived === true);
  await o.getByRole('button', { name: 'Unarchive' }).click(); await o.getByRole('button', { name: 'Archive', exact: true }).waitFor({ timeout: 15000 });

  // Clients page.
  await o.locator('.pn-portal-side').getByRole('button', { name: 'Clients', exact: true }).click(); await o.locator('.pn-person-open').first().waitFor({ timeout: 15000 });
  check('Clients has no settings on it any more', await o.locator('#pn-comments-who, #pn-invite-existing').count() === 0);
  await o.selectOption('#pn-cl-ws', String(ws.id)); await o.waitForFunction(() => document.querySelectorAll('.pn-person-open').length === 2, null, { timeout: 15000 }).catch(() => {});
  check('filter by workspace', await o.locator('.pn-person-open').count() === 2);
  await o.selectOption('#pn-cl-ws', ''); await o.getByLabel('Search by name or email').fill('client@example');
  await o.waitForFunction(() => document.querySelectorAll('.pn-person-open').length === 1, null, { timeout: 15000 }).catch(() => {});
  check('search finds one person', await o.locator('.pn-person-open').count() === 1);
  if (SHOTS) await o.screenshot({ path: SHOTS + '/clients.png' });
  await o.locator('.pn-person-open').click(); await o.getByLabel(`Role in ${NAME}`).waitFor({ timeout: 15000 });
  const last = await o.locator('.pn-person-sheet button').last().innerText();
  check('the side sheet has their workspaces, and Remove from notebook at the bottom', last === 'Remove from notebook', last);
  if (SHOTS) await o.screenshot({ path: SHOTS + '/client-sheet.png' });
  await o.getByLabel('Add to workspace').selectOption(String(copy)); await o.getByRole('button', { name: 'Add', exact: true }).click();
  await o.getByLabel(`Role in Next client ${T}`).waitFor({ timeout: 15000 }).catch(() => {});
  check('adding them to another workspace', await o.getByLabel(`Role in Next client ${T}`).count() === 1);
  await o.keyboard.press('Escape'); await o.getByLabel('Search by name or email').fill(`ann-${T}`);
  await o.getByRole('button', { name: /^Invited/ }).click(); await o.locator('.pn-invitation').first().waitFor({ timeout: 15000 });
  check('Invited shows the waiting invitation, searchable too', await o.locator('.pn-invitation').count() === 1);
  await o.locator('.pn-portal-side').getByRole('button', { name: /Client settings/ }).click(); for (const id of ['#pn-invite-existing', '#pn-comments-who', '#pn-client-limits']) await o.locator(id).waitFor({ timeout: 15000 }).catch(() => {});
  check('Client settings holds comments, existing accounts and limits', await o.locator('#pn-comments-who').count() === 1 && await o.locator('#pn-client-limits').count() === 1);

  // Phone.
  const ph = await login('owner', { width: 390, height: 844 });
  for (const h of [`workspaces/${ws.id}`, 'workspaces', 'members']) {
    await ph.goto(`${U}/pro/#/portal/${h}`); await ph.reload(); await ph.locator('.pn-person').first().waitFor({ timeout: 30000 });
    const side = await ph.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check(`no sideways scrolling on a phone: ${h.replace(/\d+/, 'one')}`, !side);
    if (SHOTS) await ph.screenshot({ path: `${SHOTS}/phone-${h.replace('/', '-').replace(/\d+/, 'one')}.png` });
  }
  await c.goto(U + '/pro/'); await c.reload(); await c.waitForTimeout(1500);
  check('the client added in the portal sees the copy', (await c.locator('body').innerText()).includes(`Next client ${T}`));

  for (const id of [ws.id, copy]) { await o.api(`/workspaces/${id}`, null, 'DELETE'); await o.api(`/trash/workspaces/${id}`, null, 'DELETE'); }
  check('no page errors', errs.length === 0, errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
