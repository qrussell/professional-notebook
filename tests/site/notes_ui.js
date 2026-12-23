// Core note editing in the browser (inherited from Family Notebook, not covered elsewhere): create a
// folder and a note, add Text and Checklist blocks in Edit Layout, type, tick, add a page, autosave
// and reload; a Viewer sees the note read-only, a Contributor can only tick; two people editing
// different blocks at once both keep their changes (3-way merge); deleting a note.
// cp tests/site/notes_ui.js /tmp/n.js && node /tmp/n.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const U = 'http://localhost:8099';
const ROOT = process.env.SITE_ROOT || '/tmp/pronb-site';
const php = (code) => { fs.writeFileSync('/tmp/pronb-nt.php', `<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '${ROOT}/site/wp-load.php'; ${code}`); return execFileSync('php', ['/tmp/pronb-nt.php']).toString().trim(); };
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c, info) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, c ? '' : (info === undefined ? '' : JSON.stringify(info))); };
  const errs = [];
  const t = Date.now();
  php(`foreach (['ed','vw','ct'] as $u) wp_insert_user(['user_login'=>"{$u}${t}",'user_pass'=>"{$u}-pass-123",'user_email'=>"{$u}${t}@example.test",'role'=>'pronb_member','display_name'=>strtoupper($u)]);`);
  const login = async (u) => {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); p.on('dialog', d => d.accept());
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', u + t); await p.fill('#user_pass', u + '-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
    const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
    p.api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
    return p;
  };
  const p = await login('ed');
  const ws = await p.api('/workspaces/create', { name: 'Notes UI ' + t, color: '#0f766e', template: 'blank' });
  await p.api(`/workspaces/${ws.id}/users`, { email: `vw${t}@example.test`, role: 'viewer' });
  await p.api(`/workspaces/${ws.id}/users`, { email: `ct${t}@example.test`, role: 'contributor' });
  await p.goto(`${U}/pro/#/w/${ws.id}`); await p.waitForTimeout(2500);

  // Folder and note from the UI.
  await p.locator('.pn-sidebar-head button[title="New Folder"]').waitFor({ timeout: 30000 });
  await p.locator('.pn-sidebar-head button[title="New Folder"]').click();
  await p.fill('input[placeholder="Folder name..."]', 'Moving'); await p.locator('.pn-sidebar form button[type="submit"]').click();
  await p.locator('.pn-folder-link', { hasText: 'Moving' }).first().waitFor({ timeout: 30000 }).catch(() => {});
  check('a folder is created from the sidebar', await p.locator('.pn-folder-link', { hasText: 'Moving' }).count() === 1);
  await p.locator('.pn-folder-link', { hasText: 'Moving' }).click(); await p.waitForTimeout(800);
  await p.getByRole('button', { name: 'New Note' }).first().click();
  await p.fill('#pn-new-note-title', 'Packing list'); await p.getByRole('button', { name: 'Create Note' }).click();
  await p.waitForURL(/\/n\/\d+/, { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(1000);
  const nid = Number((p.url().match(/\/n\/(\d+)/) || [])[1]);
  const noteUrl = p.url();
  check('a note is created in the folder and opens', nid > 0, p.url());

  // Edit Layout: a Text block and a Checklist with two items.
  if (!(await p.getByRole('button', { name: '+ Add Block' }).count())) await p.getByRole('button', { name: /Edit Layout/ }).click();
  await p.getByRole('button', { name: '+ Add Block' }).click(); await p.locator('.pn-add-tile', { hasText: /^.*Text$/ }).first().click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: '+ Add Block' }).click(); await p.locator('.pn-add-tile', { hasText: 'Checklist' }).click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: '+ Add Item' }).click(); await p.locator('input[placeholder="Task description..."]').last().fill('Boxes');
  await p.getByRole('button', { name: '+ Add Item' }).click(); await p.locator('input[placeholder="Task description..."]').last().fill('Tape');
  await p.waitForTimeout(300);
  await Promise.all([p.waitForResponse(r => r.request().method() !== 'GET' && r.url().includes(`/notes/${nid}`)), p.getByRole('button', { name: 'Save Changes' }).click()]);
  await p.waitForTimeout(1500);
  let note = await p.api(`/notes/${nid}`);
  check('Save Changes stores a Text and a Checklist block', note.content.tabs[0].blocks.map(x => x.type).join() === 'rich-text,checklist' && note.content.tabs[0].blocks[1].items.map(i => i.text).join() === 'Boxes,Tape', note.content);

  // Type in the text block and tick an item: autosave.
  const ed = p.locator('[contenteditable="true"]').first();
  await ed.click(); await p.keyboard.type('Movers come at 9');
  await p.locator('body').click({ position: { x: 5, y: 5 } }); await p.waitForTimeout(2500);
  await p.locator('label, div', { hasText: /^Boxes$/ }).locator('input[type="checkbox"]').first().check().catch(async () => { await p.locator('input[type="checkbox"]').first().check(); });
  await p.waitForTimeout(2500);
  await p.reload(); await p.waitForTimeout(2500);
  note = await p.api(`/notes/${nid}`);
  const blocks = note.content.tabs[0].blocks;
  check('typed text is saved without pressing anything', blocks[0].content.includes('Movers come at 9'), blocks[0].content);
  check('the tick is saved', blocks[1].items.find(i => i.text === 'Boxes').completed === true, blocks[1].items);
  check('after a reload the note shows both', (await p.locator('body').innerText()).includes('Movers come at 9') && await p.locator('input[type="checkbox"]:checked').count() === 1);

  // A second page.
  await p.getByRole('button', { name: /Edit Layout/ }).click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /Add Page/ }).first().click(); await p.waitForTimeout(300);
  await Promise.all([p.waitForResponse(r => r.request().method() !== 'GET' && r.url().includes(`/notes/${nid}`)), p.getByRole('button', { name: 'Save Changes' }).click()]);
  await p.waitForTimeout(1000);
  note = await p.api(`/notes/${nid}`);
  check('Add Page adds a second page after the first', note.content.tabs.map(x => x.title).join() === 'Page 1,Page 2', note.content.tabs.map(x => x.title));

  // Viewer and Contributor.
  const v = await login('vw');
  await v.goto(noteUrl); await v.waitForTimeout(2500);
  check('a Viewer sees the note', (await v.locator('body').innerText()).includes('Movers come at 9'));
  check('a Viewer has no Edit Layout and no editable text', await v.getByRole('button', { name: /Edit Layout/ }).count() === 0 && await v.locator('[contenteditable="true"]').count() === 0);
  check('a Viewer cannot tick', await v.locator('input[type="checkbox"]:not([disabled])').count() === 0);
  const c = await login('ct');
  await c.goto(noteUrl); await c.waitForTimeout(2500);
  check('a Contributor has no Edit Layout and no editable text', await c.getByRole('button', { name: /Edit Layout/ }).count() === 0 && await c.locator('[contenteditable="true"]').count() === 0);
  await c.locator('input[type="checkbox"]:not(:checked)').first().check(); await c.waitForTimeout(2500);
  note = await p.api(`/notes/${nid}`);
  check('a Contributor can tick an item', note.content.tabs[0].blocks[1].items.every(i => i.completed), note.content.tabs[0].blocks[1].items);

  // Two editors at once: the editor types while someone else changed the checklist on the server.
  await p.reload(); await p.waitForTimeout(2500);
  const cur = await c.api(`/notes/${nid}`);
  const other = JSON.parse(JSON.stringify(cur.content)); other.tabs[0].blocks[1].items.push({ id: 99, text: 'Labels', completed: false });
  const p2 = await login('ed');
  const put = await p2.api(`/notes/${nid}`, { title: cur.title, content: other, last_modified: cur.last_modified }, 'PUT');
  check('a second editor saves a new checklist item', put && !put.code, put);
  await p.locator('[contenteditable="true"]').first().click(); await p.keyboard.press('End'); await p.keyboard.type(' sharp');
  await p.locator('body').click({ position: { x: 5, y: 5 } }); await p.waitForTimeout(3500);
  note = await p.api(`/notes/${nid}`);
  const bl = note.content.tabs[0].blocks;
  check('the pages keep their order after the merge', note.content.tabs.map(x => x.title).join() === 'Page 1,Page 2', note.content.tabs.map(x => x.title));
  check('both changes are kept (3-way merge)', bl[0].content.includes('9 sharp') && bl[1].items.some(i => i.text === 'Labels'), bl);
  check('no conflict screen is shown', await p.getByText('Edit Conflict Detected').count() === 0);

  // Delete the note.
  await p.goto(noteUrl.replace(/\/n\/\d+$/, '')); await p.waitForTimeout(2500);
  await p.locator('.pn-note-row, li, .pn-row', { hasText: 'Packing list' }).getByRole('button', { name: 'Note actions' }).first().click(); await p.waitForTimeout(300);
  await p.locator('.pn-menu-item', { hasText: 'Delete Note' }).click(); await p.waitForTimeout(1500);
  const gone = await p.api(`/notes/${nid}`);
  check('Delete Note removes it', !(await p.locator('.pn-section-head').locator('..').innerText()).includes('Packing list') && gone.code, gone.code);

  php(`require_once ABSPATH.'wp-admin/includes/user.php'; foreach (['ed','vw','ct'] as $u) { $x = get_user_by('login', "{$u}${t}"); if ($x) wp_delete_user($x->ID); }`);
  check('no page errors', errs.length === 0, errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
