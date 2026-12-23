// Checklist and Chore Chart categories keep the order they were written in (they were sorted
// A to Z), and Edit Layout can move a category up or down.
// cp tests/site/checklist_order_ui.js /tmp/co.js && node /tmp/co.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c, info) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, c || info === undefined ? '' : JSON.stringify(info)); };
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage();
  p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
  await p.goto(U + '/wp-login.php'); await p.fill('#user_login', 'member'); await p.fill('#user_pass', 'member-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
  const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
  const api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  const ws = await api('/workspaces/create', { name: 'UI order', color: '#0f766e' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'Move', parent_id: 0 });
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Moving', parent_id: f.id });
  const item = (id, text, category) => ({ id, text, category, completed: false });
  const row = (id, text, category) => ({ id: 'r' + id, text, category, days: [false, false, false, false, false, false, false] });
  const content = { schemaVersion: 1, tabs: [{ id: 't1', title: 'Moving', blocks: [
    { id: 'b1', type: 'checklist', items: [item(1, 'Book movers', 'Four weeks before'), item(2, 'Forward mail', 'One week before'), item(3, 'Loose end', ''), item(4, 'Meter readings', 'Moving day'), item(5, 'Pack books', 'Four weeks before')] },
    { id: 'b2', type: 'chore-chart', rows: [row(1, 'Dishes', 'Weekdays'), row(2, 'Laundry', 'Anytime'), row(3, 'Lawn', 'Weekend')] },
  ] }] };
  await api(`/notes/${n.id}`, { content }, 'PUT');
  await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await p.waitForTimeout(2500);
  const heads = async (sel) => p.locator(sel).allInnerTexts();
  const cl = await p.locator('h4', { hasText: /checklist/i }).locator('xpath=..').innerText();
  const pos = (s, t) => s.indexOf(t);
  check('checklist categories show in the order written, uncategorised last',
    pos(cl, 'Four weeks before') < pos(cl, 'One week before') && pos(cl, 'One week before') < pos(cl, 'Moving day') && pos(cl, 'Moving day') < pos(cl, 'Loose end'), cl);
  check('items of a category stay together', pos(cl, 'Book movers') < pos(cl, 'Pack books') && pos(cl, 'Pack books') < pos(cl, 'One week before'), cl);
  const cc = await p.locator('h4', { hasText: /chore chart/i }).locator('xpath=..').innerText();
  check('chore chart categories show in the order written', pos(cc, 'Weekdays') < pos(cc, 'Anytime') && pos(cc, 'Anytime') < pos(cc, 'Weekend'), cc);
  await p.getByRole('button', { name: /Edit Layout/ }).click(); await p.waitForTimeout(500);
  check('Edit Layout shows the category order list', await p.locator('.pn-cat-order').count() === 2);
  await p.getByRole('button', { name: 'Move up: Moving day' }).click(); await p.waitForTimeout(200);
  await p.getByRole('button', { name: 'Move down: Weekdays' }).click(); await p.waitForTimeout(200);
  check('the first category cannot move up', await p.getByRole('button', { name: 'Move up: Four weeks before' }).isDisabled());
  await Promise.all([p.waitForResponse(r => r.request().method() !== 'GET' && r.url().includes(`/notes/${n.id}`)), p.getByRole('button', { name: 'Save Changes' }).click()]);
  await p.waitForTimeout(1200);
  const saved = await api(`/notes/${n.id}`);
  const blocks = saved.content.tabs[0].blocks;
  const cats = (list) => [...new Set(list.map(x => x.category))];
  check('moving a category up is saved', JSON.stringify(cats(blocks[0].items)) === JSON.stringify(['Four weeks before', 'Moving day', 'One week before', '']), cats(blocks[0].items));
  check('moving a chore chart category down is saved', JSON.stringify(cats(blocks[1].rows)) === JSON.stringify(['Anytime', 'Weekdays', 'Weekend']), cats(blocks[1].rows));
  check('every item is kept', blocks[0].items.length === 5 && blocks[1].rows.length === 3);
  check('no page errors', errs.length === 0, errs);
  await api(`/workspaces/${ws.id}`, null, 'DELETE');
  await b.close();
  const failed = ok.filter(x => !x).length;
  console.log(`${ok.length - failed}/${ok.length} passed`);
  process.exit(failed ? 1 : 0);
})();
