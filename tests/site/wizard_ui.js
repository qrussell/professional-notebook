// First-run wizard (from Family Notebook !56): a new member with no workspaces gets it, creates a
// workspace, adds ready-made notes (pinned to the card), sees the invite step; Skip is remembered;
// the notebook owner and staff never see it.
// cp tests/site/wizard_ui.js /tmp/w.js && node /tmp/w.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const U = 'http://localhost:8099';
const ROOT = process.env.SITE_ROOT || '/tmp/pronb-site';
const php = (code) => { fs.writeFileSync('/tmp/pronb-wz.php', `<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '${ROOT}/site/wp-load.php'; ${code}`); return execFileSync('php', ['/tmp/pronb-wz.php']).toString().trim(); };
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const login = async (user, pass) => {
    const p = await (await b.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' })).newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', user); await p.fill('#user_pass', pass); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
    return p;
  };
  const fresh = 'wiz' + Date.now();
  php(`wp_insert_user(['user_login'=>'${fresh}','user_pass'=>'wiz-pass-123','user_email'=>'${fresh}@example.test','role'=>'pronb_member','display_name'=>'Wiz']);`);
  const p = await login(fresh, 'wiz-pass-123');
  await p.goto(U + '/pro/'); await p.waitForTimeout(2500);
  check('a new member with no workspaces sees the welcome screen', await p.locator('.pn-wiz').count() === 1);
  await p.getByRole('button', { name: 'Skip setup' }).click(); await p.waitForTimeout(300);
  check('Skip setup shows the workspace list', await p.locator('.pn-wiz').count() === 0 && await p.getByRole('button', { name: 'Use guided setup' }).count() === 1);
  await p.reload(); await p.waitForTimeout(2500);
  check('Skip is remembered on reload', await p.locator('.pn-wiz').count() === 0);
  await p.getByRole('button', { name: 'Use guided setup' }).click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: 'Start a workspace' }).click();
  await p.fill('#pn-wiz-name', 'Our house'); await p.locator('form.pn-form button[type="submit"]').click();
  // Wait for step 2 to load its templates (a slow CI runner can take several seconds).
  await p.locator('.pn-wiz-tpl.is-on').nth(2).waitFor({ timeout: 30000 }).catch(() => {});
  const tpls = await p.locator('.pn-wiz-tpl').allInnerTexts();
  check('step 2 offers ready-made notes without the business Clients templates', tpls.length > 3 && !tpls.some(t => t.includes('Client bookmarks') || t.includes('Onboarding checklist')));
  check('three notes are ticked to start', await p.locator('.pn-wiz-tpl.is-on').count() === 3);
  await p.getByRole('button', { name: /Add 3 notes/ }).click();
  await p.getByRole('button', { name: 'Turn on invite link' }).waitFor({ timeout: 30000 }).catch(() => {});
  check('step 3 shows the invite link panel', await p.getByRole('button', { name: 'Turn on invite link' }).count() === 1);
  await p.getByRole('button', { name: 'Open my workspace' }).click();
  await p.locator('.pn-pin').nth(2).waitFor({ timeout: 30000 }).catch(() => {});
  check('the new workspace opens', /#\/w\/\d+/.test(p.url()));
  check('its card has the emoji logo and three pinned notes', (await p.locator('.pn-ws-card .pn-logo-emoji').count()) === 1 && (await p.locator('.pn-pin').count()) === 3);

  const o = await login('owner', 'owner-pass-123');
  await o.goto(U + '/pro/#/'); await o.waitForTimeout(2500);
  check('the notebook owner never gets the first-run wizard', await o.locator('.pn-wiz').count() === 0);
  php(`require_once ABSPATH.'wp-admin/includes/user.php'; wp_delete_user(get_user_by('login','${fresh}')->ID);`);
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
