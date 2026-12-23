// Accessibility checks (#52): axe-core (WCAG 2.1 A and AA rules) on the app's main screens: the
// sign-in card, the workspace list, a workspace, a note with its blocks, Edit Layout and Add Block,
// the Account sheet, every portal page the owner has, a staff member's portal, and the phone layout
// with its tab bar. Fails on any serious or critical issue; moderate and minor ones are listed.
// axe-core comes from AXE_PATH, else Node's search path (CI installs it globally), else the repo's
// node_modules. Only the app is checked (#professional-notebook-root and its sheets), not the theme around it.
// cp tests/site/a11y_ui.js /tmp/a11y.js && AXE_PATH=$PWD/node_modules/axe-core/axe.min.js node /tmp/a11y.js
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const U = 'http://localhost:8099';
const axePath = process.env.AXE_PATH || (() => { try { return require.resolve('axe-core/axe.min.js'); } catch (e) { return path.join(__dirname, '..', '..', 'node_modules', 'axe-core', 'axe.min.js'); } })();
const AXE = fs.readFileSync(axePath, 'utf8');
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c, info) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); if (!c && info) console.log(info); };
  const minor = [];
  const login = async (u, viewport) => { const p = await (await b.newContext({ viewport: viewport || { width: 1280, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' })).newPage(); await p.goto(U + '/wp-login.php'); await p.fill('#user_login', u); await p.fill('#user_pass', `${u}-pass-123`); await p.click('#wp-submit'); await p.waitForLoadState('networkidle'); return p; };
  const apiOf = async (p) => {
    const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
    return (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  };
  // Runs axe on the app (and any open sheet or dialog) and reports serious/critical issues.
  const scan = async (p, name) => {
    await p.waitForTimeout(600);
    if (!(await p.evaluate(() => !!window.axe))) await p.addScriptTag({ content: AXE });
    const res = await p.evaluate(async () => {
      const include = [...document.querySelectorAll('#professional-notebook-root, .pn-login, .pn-sheet, [role="dialog"], .pn-tabbar')].filter(e => !e.closest('#professional-notebook-root') || e.id === 'professional-notebook-root');
      const r = await window.axe.run(include.length ? { include } : document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, resultTypes: ['violations'] });
      return r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map(n => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\n').slice(1, 2).join('')), count: v.nodes.length }));
    });
    const bad = res.filter(v => v.impact === 'serious' || v.impact === 'critical');
    res.filter(v => !bad.includes(v)).forEach(v => minor.push(`${name}: ${v.id} (${v.impact}, ${v.count})`));
    check(`${name}: no serious or critical accessibility issues`, bad.length === 0, bad.map(v => `  ${v.id} [${v.impact}] ${v.help} (${v.count})\n    ` + v.nodes.join('\n    ')).join('\n'));
  };

  // Signed out: the sign-in card.
  const v = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await v.goto(U + '/pro/'); await v.locator('#user_login, input[name="log"]').first().waitFor({ timeout: 30000 });
  await scan(v, 'sign-in card');
  await v.goto(U + '/pro/?pronb_lost=1'); await v.locator('#pn-lost-form').waitFor({ timeout: 30000 });
  await scan(v, 'forgot password card');

  const o = await login('owner'); const oapi = await apiOf(o);
  const ws = await oapi('/portal/workspaces', { name: 'A11y shared', color: '#0f766e' });
  const f = await oapi('/notes/create', { workspace_id: ws.id, title: 'Plans', parent_id: 0 });
  const n = await oapi('/notes/create', { workspace_id: ws.id, title: 'Checklist note', parent_id: f.id });
  await oapi(`/notes/${n.id}`, { title: 'Checklist note', content: { tabs: [{ id: 't1', title: 'Page 1', blocks: [
    { id: 'b1', type: 'rich-text', content: '<p>Hello <strong>there</strong></p>' },
    { id: 'b2', type: 'checklist', title: 'To do', items: [{ id: 'i1', text: 'Boxes', checked: false, category: 'Packing' }, { id: 'i2', text: 'Tape', checked: true, category: 'Packing' }] },
    { id: 'b3', type: 'links', links: [{ id: 'l1', title: 'Example', url: 'https://example.com' }] },
    { id: 'b4', type: 'dates', items: [{ id: 'd1', title: 'Move', date: '2027-01-10' }] },
  ] }] } }, 'PUT');

  await o.goto(U + '/pro/'); await o.reload(); await o.getByText('A11y shared').first().waitFor({ timeout: 30000 });
  await scan(o, 'workspace list');
  await o.goto('about:blank'); await o.goto(`${U}/pro/#/w/${ws.id}`); await o.getByText('Plans').first().waitFor({ timeout: 30000 });
  await scan(o, 'workspace home');
  await o.goto('about:blank'); await o.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await o.getByText('Boxes').first().waitFor({ timeout: 30000 }).catch(() => o.locator('input[value="Boxes"]').first().waitFor({ timeout: 30000 }));
  await scan(o, 'note with text, checklist, links and dates');
  if (await o.getByRole('button', { name: /Edit Layout/ }).count()) {
    await o.getByRole('button', { name: /Edit Layout/ }).first().click(); await o.waitForTimeout(500);
    await scan(o, 'Edit Layout');
    await o.getByRole('button', { name: '+ Add Block' }).click(); await o.locator('.pn-add-tile').first().waitFor({ timeout: 15000 });
    await scan(o, 'Add Block sheet');
    await o.keyboard.press('Escape'); await o.waitForTimeout(300);
  }
  await o.goto(U + '/pro/'); await o.reload(); await o.getByRole('button', { name: 'Account' }).first().click().catch(() => {});
  await o.waitForTimeout(800);
  await scan(o, 'Account sheet');

  for (const page of ['home', 'workspaces', `workspaces/${ws.id}`, 'members', 'client-settings', 'activity', 'announcements', 'branding', 'business', 'email', 'blocks', 'stay-in-touch']) {
    await o.goto(`${U}/pro/#/portal/${page}`); await o.reload(); await o.locator('.pn-portal-side, .pn-portal-menu-btn').first().waitFor({ timeout: 30000 }); await o.waitForTimeout(1200);
    await scan(o, `portal: ${page}`);
  }
  await o.goto(`${U}/pro/#/portal/members`); await o.reload(); await o.locator('.pn-person-open').first().click(); await o.locator('.pn-person-sheet h4').first().waitFor({ timeout: 30000 });
  await scan(o, 'portal: a client in the side sheet');
  const st = await login('staff');
  await st.goto(`${U}/pro/#/portal/my-card`); await st.reload(); await st.locator('#pn-mc-name').waitFor({ timeout: 30000 });
  await scan(st, 'portal: my contact card (staff)');

  const ph = await login('owner', { width: 390, height: 844 });
  await ph.goto('about:blank'); await ph.goto(`${U}/pro/#/w/${ws.id}`); await ph.getByText('Plans').first().waitFor({ timeout: 60000 }).catch(async () => { await ph.reload(); await ph.getByText('Plans').first().waitFor({ timeout: 60000 }); });
  await scan(ph, 'phone: workspace with the tab bar');
  await ph.goto(`${U}/pro/#/portal/home`); await ph.reload(); await ph.locator('.pn-portal-menu-btn').waitFor({ timeout: 30000 });
  await ph.locator('.pn-portal-menu-btn').click(); await ph.waitForTimeout(500);
  await scan(ph, 'phone: portal menu');

  await oapi(`/workspaces/${ws.id}`, null, 'DELETE');
  if (minor.length) console.log('Moderate and minor issues (not failing):\n  ' + [...new Set(minor)].join('\n  '));
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
