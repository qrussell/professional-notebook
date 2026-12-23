// Organize in the browser: Add Block sheet, a Links block, a Contacts block, Search opening the matching page.
// Copy outside the repo and run with Node (preinstalled Playwright): cp tests/site/organize_ui.js /tmp/o.js && node /tmp/o.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  await p.goto(U + '/wp-login.php'); await p.fill('#user_login', 'admin'); await p.fill('#user_pass', 'admin-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
  // A note to work in, made over REST with the signed-in cookie.
  const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
  const api = (path, data) => p.evaluate(async ([path, data, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, nonce]);
  const ws = await api('/workspaces/create', { name: 'UI organize', color: '#0f766e' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'Info', parent_id: 0 });
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Contacts note', parent_id: f.id });
  await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await p.waitForTimeout(2500);
  // An empty note opens in Edit Layout.
  await p.getByRole('button', { name: '+ Add Block' }).click();
  for (const g of ['Write', 'Lists', 'Organize']) check(`Add Block sheet has the ${g} group`, await p.locator('.pn-add-group h4', { hasText: g }).count());
  check('Dates is offered in Add Block', await p.locator('.pn-add-tile', { hasText: 'Dates' }).count() === 1);
  await p.locator('.pn-add-tile', { hasText: 'Contacts' }).click();
  check('a Contacts block was added', await p.locator('.pn-org-block').count() === 1);
  await p.getByRole('button', { name: '+ Add Block' }).click(); await p.locator('.pn-add-tile', { hasText: 'Links' }).click();
  check('a Links block was added', await p.locator('.pn-org-block').count() === 2);
  // Template gallery (from Family Notebook !50): Add Block → Page from template → Clients → Meeting notes page.
  await p.getByRole('button', { name: '+ Add Block' }).click(); await p.locator('.pn-add-tile', { hasText: 'Page from template' }).click(); await p.waitForTimeout(1500);
  check('the page template gallery opens with a Clients filter', await p.locator('.pn-tpl-filters button', { hasText: 'Clients' }).count() === 1);
  await p.locator('.pn-tpl-filters button', { hasText: 'Clients' }).click();
  await p.locator('.pn-tpl-card', { hasText: 'Meeting notes page' }).click();
  check('the preview lists the page', (await p.locator('.pn-tpl-pages').innerText()).includes('Meeting'));
  await p.getByRole('button', { name: 'Use This Template' }).click(); await p.waitForTimeout(500);
  check('a Meeting page was added to the note', (await p.locator('body').innerText()).includes('Meeting'));
  await p.screenshot({ path: '/tmp/pn-organize-edit.png' }); // not fullPage: its viewport change can make the next click see the old layout
  await p.waitForTimeout(300); // a click within a few ms of adding a block can still see the old layout; people are slower
  // Save and leave edit mode (service workers blocked so every request is seen here).
  await Promise.all([p.waitForResponse(r => r.request().method() !== 'GET' && r.url().includes(`/notes/${n.id}`) /* apiFetch sends PUT as POST + X-HTTP-Method-Override */), p.getByRole('button', { name: 'Save Changes' }).click()]);
  await p.waitForTimeout(1500);
  await p.waitForTimeout(500);
  // Fill contents over REST, then search for them in the UI.
  const note = await api(`/notes/${n.id}`);
  check('the two new blocks and the template page were saved', note.content && note.content.tabs && note.content.tabs[0].blocks.map(x => x.type).join() === 'contacts,links' && note.content.tabs.length === 2 && note.content.tabs[1].title === 'Meeting');
  const tabs = note.content.tabs; tabs[0].blocks[0].items = [{ id: 'c1', name: 'Avery Quill', role: 'Account manager', phone: '555-0100', email: 'avery@example.test' }];
  tabs[0].blocks[1].items = [{ id: 'l1', url: 'https://example.com/', title: 'Client portal', category: 'Account' }];
  const tmr = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  tabs.push({ id: 'tab_two', title: 'Second page', blocks: [{ id: 'b2', type: 'rich-text', content: `<p>Zebracorn appointment <time class="pn-date" datetime="${tmr}">x</time></p>` }] });
  await p.evaluate(async ([id, tabs, lm, nonce]) => fetch('/wp-json/professional-notebook/v1/notes/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: JSON.stringify({ title: 'Contacts note', content: { tabs }, last_modified: lm }) }), [n.id, tabs, note.last_modified, nonce]);
  await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}`); await p.waitForTimeout(2500);
  // Upcoming (from Family Notebook !51): the date chip saved above shows, with a badge.
  check('the Upcoming button has a badge', await p.locator('.pn-upcoming-btn .pn-badge').count() === 1);
  await p.locator('.pn-upcoming-btn').click(); await p.waitForTimeout(1500);
  check('Upcoming lists the walkthrough date', (await p.locator('.pn-upcoming-list').innerText()).includes('Contacts note'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /Search/ }).first().click();
  await p.locator('.pn-search-form input').fill('zebracorn'); await p.waitForTimeout(1500);
  check('search shows one result', await p.locator('.pn-search-hit').count() === 1);
  check('the match is highlighted', await p.locator('.pn-search-snippet mark').count() > 0);
  await p.screenshot({ path: '/tmp/pn-organize-search.png' });
  await p.locator('.pn-search-hit').first().click(); await p.waitForTimeout(2500);
  check('the note opens on the matching page', (await p.locator('body').innerText()).includes('Zebracorn appointment'));
  // Search left the note on its second page; reload to open it on the first.
  // Search again for a word on page 1 while the note is open on page 2: it switches pages.
  await p.getByRole('button', { name: /Search/ }).first().click();
  await p.locator('.pn-search-form input').fill('Avery'); await p.waitForTimeout(1500);
  await p.locator('.pn-search-hit').first().click(); await p.waitForTimeout(1000);
  check('a hit in the open note switches to its page', (await p.locator('body').innerText()).includes('Avery Quill'));
  await p.goto('about:blank'); await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await p.waitForTimeout(2500);
  const body = await p.locator('body').innerText();
  check('the contact shows with Call and Email buttons', body.includes('Avery Quill') && await p.locator('a.pn-chip-btn[href^="tel:"]').count() && await p.locator('a.pn-chip-btn[href^="mailto:"]').count());
  check('the link shows', await p.locator('a.pn-org-name[href="https://example.com/"]').count() === 1);
  await p.screenshot({ path: '/tmp/pn-organize-view.png', fullPage: true });
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1;
  await b.close();
})();
