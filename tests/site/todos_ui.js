// Client to-dos in the browser (1.1.0, #22): the owner gives a checklist item a person and a due
// date in Edit Layout; the client sees them on the item and in Upcoming, and ticks it off.
// Copy outside the repo first: cp tests/site/todos_ui.js /tmp/t.js && node /tmp/t.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const seen = (loc) => loc.first().waitFor({ timeout: 15000 }).then(() => true, () => false);
  const signIn = async (user, viewport) => {
    const p = await (await b.newContext({ viewport, serviceWorkers: 'block' })).newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', user); await p.fill('#user_pass', user + '-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
    const nonce = await (await p.context().request.get(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
    p.api = async (path, data, method) => (await p.context().request.fetch(U + '/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'X-WP-Nonce': nonce }, data })).json();
    return p;
  };
  const o = await signIn('owner', { width: 1200, height: 900 });
  const ws = await o.api('/workspaces/create', { name: 'UI to-dos', color: '#0f766e', kind: 'shared' });
  await o.api(`/workspaces/${ws.id}/users`, { email: 'client@example.test', role: 'contributor' });
  const f = await o.api('/notes/create', { workspace_id: ws.id, title: 'Plan', parent_id: 0 });
  const n = await o.api('/notes/create', { workspace_id: ws.id, title: 'Next steps', parent_id: f.id });
  await o.api(`/notes/${n.id}`, { title: 'Next steps', content: { tabs: [{ id: 't1', title: 'Page 1', blocks: [{ id: 'b1', type: 'checklist', items: [{ id: 1, text: 'Sign the form', category: '', completed: false }, { id: 2, text: 'Read the guide', category: '', completed: false }] }] }] } }, 'PUT');
  const url = `${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`;
  await o.goto('about:blank'); await o.goto(url);
  await o.getByRole('button', { name: 'Edit Layout' }).click();
  const fields = o.locator('.pn-todo-fields').first();
  await fields.locator('option', { hasText: /client/i }).waitFor({ state: 'attached', timeout: 15000 });
  const who = await fields.locator('option', { hasText: /client/i }).getAttribute('value');
  await fields.locator('select').selectOption(who);
  const day = await o.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  await fields.locator('input[type="date"]').fill(day);
  await o.getByRole('button', { name: 'Save Changes' }).click();
  check('the item shows its person and due date', await seen(o.locator('.pn-todo-meta', { hasText: 'Due' })) && await o.locator('.pn-todo-meta').count() === 1 && /client/i.test(await o.locator('.pn-todo-meta').innerText()));
  const c = await signIn('client', { width: 390, height: 844 });
  await c.goto(url);
  check('the client sees it on a phone', await seen(c.locator('.pn-todo-meta', { hasText: 'Due' })));
  check('nothing sticks out sideways', await c.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (process.env.SHOTS) await c.screenshot({ path: `${process.env.SHOTS}/todos-client.png` });
  await c.getByRole('button', { name: /^Upcoming/ }).first().click();
  check('it is in Upcoming, marked For you', await seen(c.locator('.pn-upcoming-row', { hasText: 'Sign the form' }).getByText('For you')));
  await c.keyboard.press('Escape');
  await c.getByRole('checkbox', { name: 'Sign the form' }).check();
  let done = false;
  for (let i = 0; i < 20 && !done; i++) { done = (await c.api(`/notes/${n.id}`)).content.tabs[0].blocks[0].items[0].completed; if (!done) await c.waitForTimeout(300); }
  check('the client ticks it off and it is saved', done);
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
