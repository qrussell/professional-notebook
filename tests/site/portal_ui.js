// Owner handoff and owner portal in the browser: the admin names a notebook owner in wp-admin, the
// owner opens the setup link, chooses a password, goes through the six-step setup wizard, then uses
// each portal page (Branding, Business profile, Email, Shared workspaces, Clients). Staff see only
// their pages; clients get no portal. Puts the test owner back at the end.
// cp tests/site/portal_ui.js /tmp/p.js && node /tmp/p.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const U = 'http://localhost:8099';
const ROOT = process.env.SITE_ROOT || '/tmp/pronb-site';
const MAIL = ROOT + '/site/wp-content/mail.log';
const php = (code) => { fs.writeFileSync('/tmp/pronb-pt.php', `<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '${ROOT}/site/wp-load.php'; ${code}`); return execFileSync('php', ['/tmp/pronb-pt.php']).toString().trim(); };
const mails = (to) => fs.existsSync(MAIL) ? fs.readFileSync(MAIL, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(m => [].concat(m.to).includes(to)) : [];
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c, info) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, c ? '' : (info === undefined ? '' : JSON.stringify(info))); };
  const errs = [];
  const page = async () => {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); p.on('dialog', d => d.accept());
    return p;
  };
  const login = async (user, pass) => {
    const p = await page();
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', user); await p.fill('#user_pass', pass); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
    return p;
  };
  const stamp = Date.now();
  const bossEmail = `boss${stamp}@example.test`;
  // Start from a notebook that was never set up; put the test owner back however the run ends.
  php("file_put_contents('/tmp/pronb-pt-saved.json', json_encode([get_option('pronb_brand'), get_option('pronb_business')]));");
  php("delete_option('pronb_setup'); delete_option('pronb_brand'); delete_option('pronb_business');");
  let restored = false;
  const restore = () => {
    if (restored) return; restored = true;
    php(`wp_set_current_user(1); pronb_set_notebook_owner('Owner', 'owner@example.test'); $s = json_decode(file_get_contents('/tmp/pronb-pt-saved.json'), true); foreach (['pronb_brand', 'pronb_business'] as $i => $k) { if ($s[$i]) update_option($k, $s[$i]); else delete_option($k); } require_once ABSPATH.'wp-admin/includes/user.php'; foreach (['${bossEmail}', 'jones${stamp}@example.test'] as $e) { $u = get_user_by('email', $e); if ($u) wp_delete_user($u->ID); }`);
  };
  process.on('exit', restore);

  // 1. The site admin names the notebook owner in wp-admin.
  const a = await login('admin', 'admin-pass-123');
  await a.goto(U + '/wp-admin/admin.php?page=professional-notebook&tab=page');
  check('wp-admin settings show the Notebook owner box', await a.locator('#pronb-owner-name').count() === 1);
  await a.fill('#pronb-owner-name', 'Bea Boss'); await a.fill('#pronb-owner-email', bossEmail);
  await Promise.all([a.waitForNavigation(), a.locator('#pronb-owner-email').press('Enter')]);
  const setupMail = mails(bossEmail).pop();
  const link = setupMail && (setupMail.message.match(/https?:\/\/[^\s"'<>]*pronb_setup=[0-9a-f]{64}/) || [])[0];
  check('saving the owner sends a setup email with a link', !!link, setupMail && setupMail.subject);

  // 2. The owner opens the link signed out and chooses a password.
  const o = await page();
  await o.goto(link.replace(/&amp;/g, '&'));
  check('the setup link shows the choose-password card', await o.locator('#pronb-setup-pass').count() === 1 && (await o.locator('body').innerText()).includes('Bea Boss'));
  await o.fill('#pronb-setup-pass', 'boss-pass-123');
  await Promise.all([o.waitForNavigation(), o.locator('#pronb-setup-pass').press('Enter')]);
  await o.waitForTimeout(2500);
  check('after the password the owner is signed in and the setup wizard opens', o.url().includes('#/portal/setup') && await o.locator('.pn-wizard-steps').count() === 1, o.url());
  // 3. Setup wizard: the password was just chosen, so it starts at step 2 with step 1 ticked.
  await o.locator('#pn-wiz-bname').first().waitFor({ timeout: 30000 }).catch(() => {});
  check('the password step is already done', (await o.locator('.pn-wizard-steps li').first().innerText()).includes('✓'));
  check('step 2 asks for the business', await o.locator('#pn-wiz-bname').count() === 1);
  await o.fill('#pn-wiz-bname', '');
  await o.getByRole('button', { name: 'Save and continue' }).click(); await o.waitForTimeout(500);
  check('the business name is required', await o.locator('#pn-wiz-bname').evaluate(e => e.validity.valueMissing) && await o.locator('#pn-wiz-bname').count() === 1);
  await o.fill('#pn-wiz-bname', 'Harbor Realty');
  check('the app name follows the business name', await o.inputValue('#pn-wiz-app') === 'Harbor Realty Notebook');
  check('the phone preview shows the app name', (await o.locator('.pn-wizard-preview').innerText()).includes('Harbor Realty Notebook'));
  await o.getByRole('button', { name: 'Save and continue' }).click(); await o.locator('#pn-wiz-title').first().waitFor({ timeout: 30000 }).catch(() => {}); await o.waitForTimeout(300);
  check('step 3 is the contact card, name filled in', await o.inputValue('#pn-wiz-name') === 'Bea Boss');
  await o.fill('#pn-wiz-title', 'Broker'); await o.fill('#pn-wiz-phone', '555-0100');
  await o.getByRole('button', { name: 'Save and continue' }).click(); await o.locator('input[name="pn-wiz-tpl"]').first().waitFor({ timeout: 30000 }).catch(() => {}); await o.waitForTimeout(300);
  check('step 4 offers a blank workspace and the template packs', await o.locator('input[name="pn-wiz-tpl"]').count() > 1);
  await o.locator('label', { hasText: /Real estate|Buyer|Home/i }).first().locator('input').check();
  await o.fill('#pn-wiz-ws', 'Jones home search');
  await o.getByRole('button', { name: 'Create workspace' }).click(); await o.locator('#pn-wiz-emails').first().waitFor({ timeout: 30000 }).catch(() => {}); await o.waitForTimeout(500);
  check('step 5 picks the new workspace for invitations', (await o.locator('#pn-wiz-inv-ws option:checked').innerText()) === 'Jones home search');
  const client = `jones${stamp}@example.test`;
  await o.fill('#pn-wiz-emails', client + '\nnot-an-email');
  await o.getByRole('button', { name: 'Send invitations' }).click(); await o.waitForFunction((c) => (document.querySelector('.pn-wizard')?.innerText || '').includes(c + ':'), client, { timeout: 30000 }).catch(() => {});
  const res = await o.locator('.pn-wizard').innerText();
  check('the invitation result lists the client as invited', res.includes(client + ': invited'), res);
  check('the client got an invitation email', mails(client).length === 1);
  await o.getByRole('button', { name: 'Continue' }).click(); await o.waitForTimeout(500);
  check('the last step says the notebook is ready', (await o.locator('.pn-wizard').innerText()).includes('Your notebook is ready'));
  await o.getByRole('button', { name: 'Go to portal home' }).click(); await o.waitForTimeout(2000);
  check('portal home opens with no setup left', o.url().includes('#/portal/home') && await o.getByText('Finish setting up').count() === 0);
  check('portal home shows counts', await o.locator('.pn-portal-wrap').getByText(/members|workspaces/i).count() > 0);
  const brand = JSON.parse(php("echo json_encode(get_option('pronb_brand'));"));
  const biz = JSON.parse(php("echo json_encode(get_option('pronb_business'));"));
  check('the wizard saved the brand and the contact card', brand.app_name === 'Harbor Realty Notebook' && biz.business_name === 'Harbor Realty' && biz.phone === '555-0100' && biz.title === 'Broker', { brand, biz });
  await o.reload(); await o.waitForTimeout(2000);
  check('the wizard does not open again', !o.url().includes('setup'), o.url());

  // 4. Branding.
  await o.getByRole('button', { name: /Branding/ }).click(); await o.waitForTimeout(1000);
  await o.fill('#pn-br-name', 'Harbor Client Hub'); await o.fill('#pn-br-welcome', 'Welcome to Harbor');
  await o.locator('.pn-portal-wrap button[type="submit"]').click(); await o.waitForTimeout(1500);
  check('Branding saves', await o.getByRole('status').filter({ hasText: 'Saved' }).count() === 1);
  await o.reload(); await o.waitForTimeout(2000);
  check('the new app name is in the app header after a reload', (await o.locator('body').innerText()).includes('Harbor Client Hub'));

  // 5. Business profile.
  await o.getByRole('button', { name: /Business profile/ }).click(); await o.waitForTimeout(1000);
  await o.fill('#pn-bz-addr', '1 Harbor Way'); await o.fill('#pn-bz-web', 'javascript:alert(1)');
  await o.locator('.pn-portal-wrap button[type="submit"]').click(); await o.waitForTimeout(1500);
  const biz2 = JSON.parse(php("echo json_encode(get_option('pronb_business'));"));
  check('Business profile saves the address and never stores a javascript: website', biz2.address === '1 Harbor Way' && !/^javascript:/i.test(String(biz2.website || '')), biz2);
  check('the contact card preview shows the business', (await o.locator('.pn-wizard-preview').innerText()).includes('Harbor Realty'));

  // 6. Email.
  await o.getByRole('button', { name: /Email/ }).click(); await o.waitForTimeout(1000);
  await o.fill('#pn-em-from', 'Bea at Harbor'); await o.fill('#pn-em-subj', 'Your {business} notebook');
  const before = mails(bossEmail).length;
  await o.getByRole('button', { name: 'Save and send me a test' }).click(); await o.waitForTimeout(2500);
  check('Email saves and sends a test invitation to the owner', (await o.locator('[role="status"]').allInnerTexts()).some(t => t.includes('Test invitation sent')) && mails(bossEmail).length === before + 1);
  check('the test email uses the new subject', (mails(bossEmail).pop() || {}).subject === 'Your Harbor Realty notebook', mails(bossEmail).pop());

  // 7. Shared workspaces: create from a pack, edit, archive.
  await o.getByRole('button', { name: /Shared workspaces/ }).click(); await o.waitForTimeout(1500);
  check('Shared workspaces lists the wizard workspace', (await o.locator('.pn-portal-wrap').innerText()).includes('Jones home search'));
  await o.getByRole('button', { name: /New shared workspace/ }).click();
  await o.fill('#pn-pw-name', 'Lee rental'); await o.getByRole('button', { name: 'Create', exact: true }).click(); await o.waitForTimeout(2000);
  check('a new shared workspace is created', (await o.locator('.pn-portal-wrap').innerText()).includes('Lee rental'));
  await o.locator('.pn-ws-row .pn-person-open', { hasText: 'Lee rental' }).click(); await o.locator('#pn-wp-name').waitFor({ timeout: 15000 });
  await o.fill('#pn-wp-name', 'Lee rental 2027'); await o.getByRole('button', { name: 'Save', exact: true }).click(); await o.waitForTimeout(1500);
  check('it can be renamed on its own page', (await o.locator('.pn-ws-page h3').innerText()).includes('Lee rental 2027'));
  await o.getByRole('button', { name: 'Archive', exact: true }).click(); await o.getByRole('button', { name: 'Unarchive' }).waitFor({ timeout: 15000 });
  await o.locator('.pn-ws-back').click(); await o.locator('.pn-ws-row').first().waitFor({ timeout: 15000 });
  await o.waitForFunction(() => !document.querySelector('.pn-portal-wrap').innerText.includes('Lee rental 2027'), null, { timeout: 15000 }).catch(() => {});
  check('archiving hides it from the list', !(await o.locator('.pn-portal-wrap').innerText()).includes('Lee rental 2027'));
  await o.getByLabel('Show archived').check(); await o.waitForTimeout(500);
  check('Show archived brings it back, marked archived', (await o.locator('.pn-ws-row', { hasText: 'Lee rental 2027' }).innerText()).includes('(archived)'));

  // 8. Clients: pending invitation, then the client joins and the owner changes the role.
  await o.locator('.pn-portal-side').getByRole('button', { name: 'Clients', exact: true }).click(); await o.locator('.pn-client-filters').waitFor({ timeout: 15000 });
  await o.getByRole('button', { name: /^Invited/ }).click(); await o.locator('.pn-invitation').first().waitFor({ timeout: 15000 });
  check('Clients lists the pending invitation under Invited', (await o.locator('.pn-portal-wrap').innerText()).includes(client));
  const invite = (mails(client).pop().message.match(/https?:\/\/[^\s"'<>]*pronb_invite=[0-9a-f]+/) || [])[0];
  const c = await page();
  await c.goto(invite.replace(/&amp;/g, '&'));
  await c.fill('#pronb-invite-name', 'Jo Jones'); await c.fill('#pronb-invite-pass', 'jones-pass-123');
  await Promise.all([c.waitForNavigation(), c.locator('#pronb-invite-pass').press('Enter')]); await c.waitForTimeout(2500);
  check('the client signs up from the invitation and sees the workspace', (await c.locator('body').innerText()).includes('Jones home search'));
  check('a client gets no Portal button', await c.getByRole('button', { name: /Portal/ }).count() === 0);
  await c.goto(U + '/pro/#/portal/home'); await c.waitForTimeout(2000);
  check('a client who types the portal address is told it is for the owner and staff', (await c.locator('body').innerText()).includes('The portal is for the notebook owner and staff'));
  await o.reload(); await o.locator('.pn-person-open').first().waitFor({ timeout: 15000 });
  await o.getByLabel('Search by name or email').fill('Jo Jones'); await o.waitForFunction(() => document.querySelectorAll('.pn-person-open').length === 1, null, { timeout: 15000 }).catch(() => {});
  await o.locator('.pn-person-open').click(); await o.getByLabel('Role in Jones home search').waitFor({ timeout: 15000 }).catch(() => {});
  const roleSel = o.getByLabel('Role in Jones home search');
  check('the client is listed with a role in the workspace', await roleSel.count() === 1);
  await roleSel.selectOption('contributor'); await o.waitForTimeout(1500);
  const role = php(`global $wpdb; echo $wpdb->get_var($wpdb->prepare("SELECT m.app_role FROM {$wpdb->prefix}pronb_workspace_members m JOIN {$wpdb->prefix}pronb_workspaces w ON w.id=m.workspace_id JOIN {$wpdb->users} u ON u.ID=m.user_id WHERE w.workspace_name=%s AND u.user_email=%s", 'Jones home search', '${client}'));`);
  check('changing the role in the side sheet saves it', role === 'contributor', role);

  // 9. Staff see only the pages they may use.
  const s = await login('staff', 'staff-pass-123');
  await s.goto(U + '/pro/#/portal/home'); await s.waitForTimeout(2500);
  const nav = await s.locator('.pn-portal-side').innerText();
  check('staff see Home, Shared workspaces and Clients only', nav.includes('Shared workspaces') && /\bClients\b/.test(nav) && !nav.includes('Client settings') && !nav.includes('Branding') && !nav.includes('Email') && !nav.includes('Announcements'), nav);
  await s.goto(U + '/pro/#/portal/branding'); await s.waitForTimeout(1500);
  check('staff opening the Branding address get the Home page instead', await s.locator('#pn-br-name').count() === 0);

  restore();
  check('no page errors', errs.length === 0, errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
