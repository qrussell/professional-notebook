// Comments in the browser (from Family Notebook !52) and the owner's comment setting in the portal.
// cp tests/site/comments_ui.js /tmp/c.js && node /tmp/c.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const login = async (user) => {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', user); await p.fill('#user_pass', user + '-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
    const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
    p.api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
    return p;
  };
  const p = await login('member');
  const ws = await p.api('/workspaces/create', { name: 'UI comments', color: '#0f766e' });
  const f = await p.api('/notes/create', { workspace_id: ws.id, title: 'F', parent_id: 0 });
  const n = await p.api('/notes/create', { workspace_id: ws.id, title: 'Comment note', parent_id: f.id });
  await p.api(`/notes/${n.id}`, { title: 'Comment note', content: { tabs: [{ id: 't1', title: 'Page 1', blocks: [{ id: 'b1', type: 'rich-text', content: '<p>Plan</p>' }] }] } }, 'PUT');
  await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await p.waitForTimeout(2500);
  check('a note shows the Comments section', await p.locator('.pn-comments').count() === 1);
  await p.fill('.pn-comment-input', 'Looks good, thanks');
  await p.locator('.pn-comments button[type="submit"]').click(); await p.waitForTimeout(1200);
  check('a posted comment appears in the list', (await p.locator('.pn-comment').allInnerTexts()).some(t => t.includes('Looks good, thanks')));
  await p.reload(); await p.waitForTimeout(2500);
  check('the comment is still there after a reload', (await p.locator('.pn-comment').count()) === 1);
  check('the title counts it', (await p.locator('.pn-comments-title').innerText()).includes('1 comment'));

  const o = await login('owner');
  await o.goto(`${U}/pro/#/portal/client-settings`); await o.waitForTimeout(2500);
  check('the portal\'s Client settings page shows the comment setting', await o.locator('#pn-comments-who').count() === 1);
  const before = await o.api('/portal/comments');
  await o.selectOption('#pn-comments-who', 'everyone'); await o.waitForTimeout(1200);
  const after = await o.api('/portal/comments');
  check('changing it saves "everyone"', before.who === 'contributors' && after.who === 'everyone');
  await o.selectOption('#pn-comments-who', 'contributors'); await o.waitForTimeout(1200);
  check('and back to "contributors"', (await o.api('/portal/comments')).who === 'contributors');
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
