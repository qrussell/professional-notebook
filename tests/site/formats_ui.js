// Text templates in the browser (from Family Notebook !49), after the text-format checks:: "/" opens the insert menu, typing filters it, Enter inserts; the note keeps it after a reload.
// cp tests/site/formats_ui.js /tmp/f.js && node /tmp/f.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage();
  const errs = []; p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  await p.goto(U + '/wp-login.php'); await p.fill('#user_login', 'member'); await p.fill('#user_pass', 'member-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
  const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
  const api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  const ws = await api('/workspaces/create', { name: 'UI formats', color: '#0f766e' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'F', parent_id: 0 });
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Formats note', parent_id: f.id });
  await api(`/notes/${n.id}`, { title: 'Formats note', content: { tabs: [{ id: 't1', title: 'Page 1', blocks: [{ id: 'b1', type: 'rich-text', content: '<p>Start</p>' }] }] } }, 'PUT');
  await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await p.waitForTimeout(2500);
  const ed = p.locator('[contenteditable="true"]').first();
  await ed.click(); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await p.keyboard.type('/');
  await p.waitForTimeout(300);
  check('typing / opens the insert menu', await p.locator('.pn-slash').count() === 1);
  await p.keyboard.type('divi'); await p.waitForTimeout(200);
  check('typing filters the menu to Divider', (await p.locator('.pn-slash-item').count()) === 1 && (await p.locator('.pn-slash-item').first().innerText()).includes('Divider'));
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  check('Enter inserts a divider', await ed.locator('hr').count() === 1);
  await p.keyboard.type('/warning'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); await p.keyboard.type('Bring ID');
  check('a warning callout is inserted', await ed.locator('.pn-callout').count() === 1);
  await p.keyboard.press('Enter'); await p.keyboard.type('/client'); await p.waitForTimeout(800);
  check('a built-in text template is offered in the menu', (await p.locator('.pn-slash-item').allInnerTexts()).some(t => t.includes('Client meeting')));
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  const txt = await ed.innerText();
  check('the template is inserted with {{me}} and {{date}} filled in', txt.includes('Client meeting') && !txt.includes('{{') && /Notes by:\s*\S/.test(txt));
  await p.locator('body').click({ position: { x: 5, y: 5 } }); await p.waitForTimeout(2500); // blur saves
  await p.reload(); await p.waitForTimeout(2500);
  const c = (await api(`/notes/${n.id}`)).content.tabs[0].blocks[0].content;
  check('divider, callout and template are saved', c.includes('<hr') && c.includes('pn-callout') && c.includes('Bring ID') && c.includes('Client meeting'));
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
