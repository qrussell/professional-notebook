// Staff tools in the browser (#51, #20): a staff member fills in My contact card and sees the
// preview; the owner has no such page; the owner hands a shared workspace over to staff and
// sets how long archived workspaces are kept.
// cp tests/site/staff_tools_ui.js /tmp/stu.js && node /tmp/stu.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const login = async (u) => { const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage(); p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); await p.goto(U + '/wp-login.php'); await p.fill('#user_login', u); await p.fill('#user_pass', `${u}-pass-123`); await p.click('#wp-submit'); await p.waitForLoadState('networkidle'); return p; };
  const apiOf = async (p) => {
    const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
    return (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  };

  const st = await login('staff'); const sapi = await apiOf(st);
  await st.goto(U + '/pro/#/portal/my-card'); await st.reload();
  await st.locator('#pn-mc-name').waitFor({ timeout: 30000 });
  check('staff have My contact card in the portal menu', await st.getByText('My contact card').count() >= 1);
  await st.fill('#pn-mc-name', 'Sam Staffer'); await st.fill('#pn-mc-title', 'Lettings agent');
  check('the preview shows the card as clients see it', await st.getByText('Sam Staffer').count() >= 1 && await st.getByText('Lettings agent', { exact: false }).count() >= 1);
  await st.getByRole('button', { name: 'Save', exact: true }).click(); await st.getByText('Saved', { exact: true }).waitFor({ timeout: 15000 });
  const card = await sapi('/portal/my-card');
  check('the card is saved', card.person_name === 'Sam Staffer' && card.title === 'Lettings agent');

  const o = await login('owner'); const oapi = await apiOf(o);
  const ws = await oapi('/portal/workspaces', { name: 'Handover UI', color: '#0f766e' });
  await o.goto(U + '/pro/#/portal/workspaces'); await o.reload();
  await o.getByText('Handover UI').first().waitFor({ timeout: 30000 });
  check('the owner has no My contact card page', await o.getByText('My contact card').count() === 0);
  await o.locator('.pn-ws-row .pn-person-open', { hasText: 'Handover UI' }).click();
  await o.locator('.pn-handover').click();
  const staffId = (await oapi('/portal/staff')).find(p => p.name === 'Staff' || p.name.toLowerCase().startsWith('staff')).id;
  await o.selectOption('#pn-ho-to', String(staffId));
  await o.locator('form').getByRole('button', { name: 'Hand over', exact: true }).click();
  await o.getByText('is now managed by', { exact: false }).waitFor({ timeout: 15000 });
  const mine = await sapi('/portal/workspaces');
  check('Hand over gives the workspace to the staff member', mine.some(w => w.id === ws.id));
  const c = await sapi(`/workspaces/${ws.id}/card`);
  check("clients would see the staff member's card", c.contact && c.contact.person_name === 'Sam Staffer');

  await o.goto(U + '/pro/#/portal/workspaces'); await o.locator('#pn-retention').waitFor({ timeout: 30000 });
  await o.selectOption('#pn-retention', '24'); await o.getByText('Saved.').waitFor({ timeout: 15000 });
  await o.reload(); await o.locator('#pn-retention').waitFor({ timeout: 30000 });
  check('the keep setting for archived workspaces is saved', await o.locator('#pn-retention').inputValue() === '24');
  await oapi(`/portal/workspaces/${ws.id}`, { archived: true }, 'PATCH');
  await o.reload(); await o.getByLabel('Show archived').check();
  check('archived workspaces show when they move to the trash', await o.locator('li', { hasText: 'Handover UI' }).getByText('moves to the trash on', { exact: false }).count() === 1);
  await o.selectOption('#pn-retention', '0'); await o.getByText('Saved.').waitFor({ timeout: 15000 });
  check('staff see no keep setting', await (async () => { await st.goto(U + '/pro/#/portal/workspaces'); await st.reload(); await st.getByText('Handover UI').first().waitFor({ timeout: 30000 }).catch(() => {}); return await st.locator('#pn-retention').count() === 0; })());
  await sapi('/portal/my-card', { person_name: '', title: '', phone: '', email: '', photo_id: 0 });
  await oapi(`/workspaces/${ws.id}`, null, 'DELETE');
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
