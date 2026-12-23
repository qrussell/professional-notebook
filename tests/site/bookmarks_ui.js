// Bookmark import in the browser (from Family Notebook !61): import a browser bookmarks file into a
// Links block (folders become groups, javascript: links and duplicates skipped), then pasted addresses.
// cp tests/site/bookmarks_ui.js /tmp/bm.js && node /tmp/tb.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
const fs = require('fs');
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage();
  p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
  await p.goto(U + '/wp-login.php'); await p.fill('#user_login', 'member'); await p.fill('#user_pass', 'member-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
  const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
  const api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  const ws = await api('/workspaces/create', { name: 'UI bookmarks', color: '#0f766e' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'Work', parent_id: 0 });
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Links', parent_id: f.id });
  await api(`/notes/${n.id}`, { title: 'Links', content: { tabs: [{ id: 't1', title: 'Main', blocks: [{ id: 'l1', type: 'links', title: '', items: [{ id: 'x1', url: 'https://portal.example.com/', title: 'Portal' }] }] }] } }, 'PUT');
  fs.writeFileSync('/tmp/pn-bookmarks.html', `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<TITLE>Bookmarks</TITLE><H1>Bookmarks</H1>
<DL><p>
<DT><H3>Bookmarks bar</H3>
<DL><p>
<DT><H3>Suppliers</H3>
<DL><p>
<DT><A HREF="https://tiles.example.com/" ADD_DATE="1700000000">Tile shop</A>
<DT><A HREF="javascript:alert(1)">Bad</A>
<DT><A HREF="https://portal.example.com/">Portal again</A>
</DL><p>
<DT><A HREF="https://bank.example.org/login">Bank</A>
</DL><p>
</DL><p>`);
  await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await p.waitForTimeout(2500);
  await p.getByRole('button', { name: /Import Bookmarks/ }).click();
  await p.locator('#pn-bm-file').setInputFiles('/tmp/pn-bookmarks.html'); await p.waitForTimeout(500);
  const btn = p.locator('.pn-btn-primary', { hasText: /Import \d+ Link/ });
  const label = await btn.innerText();
  check('two new links found (javascript: and the duplicate skipped)', /Import 2 Links/.test(label));
  check('the Suppliers folder is offered', (await p.locator('.pn-bm-folders').innerText()).includes('Suppliers'));
  await btn.click(); await p.waitForTimeout(3500);
  let saved = await api(`/notes/${n.id}`);
  let items = saved.content.tabs[0].blocks[0].items;
  check('the links are saved', items.length === 3 && items.some(i => i.url.startsWith('https://tiles.example.com')));
  check('the folder became the group', items.some(i => i.title === 'Tile shop' && i.category === 'Suppliers'));
  check('no javascript: link', !JSON.stringify(items).includes('javascript:'));
  await p.getByRole('button', { name: /Import Bookmarks/ }).click();
  await p.fill('#pn-bm-paste', 'booking.example.com  Booking page\nnot a link\nhttps://tiles.example.com/');
  await p.getByRole('button', { name: 'Read Addresses' }).click(); await p.waitForTimeout(300);
  check('pasted addresses: one new link', /Import 1 Link\b/.test(await p.locator('.pn-btn-primary', { hasText: /Import \d+ Link/ }).innerText()));
  await p.locator('.pn-btn-primary', { hasText: /Import \d+ Link/ }).click(); await p.waitForTimeout(3500);
  saved = await api(`/notes/${n.id}`); items = saved.content.tabs[0].blocks[0].items;
  check('the pasted link is saved with its name', items.some(i => i.url === 'https://booking.example.com/' && i.title === 'Booking page'));
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
