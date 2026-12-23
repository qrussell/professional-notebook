// Email invitations in the browser: the notebook owner's setting for existing accounts (portal Client settings:
// accept link by default, or add at once); a member invites people to their own workspace from Workspace
// Access (existing accounts added at once, then emailed a link after the owner switches back); for the owner's invitation to a
// shared workspace a signed-in invitee gets the Join card (never joins without a tap; Not now leaves them
// out); a used link says so; a signed-out invitee with an account signs in from the card; a new
// person signs up with the news box unticked; the inviter cancels an invitation and its link stops.
// cp tests/site/invite_ui.js /tmp/i.js && node /tmp/i.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const U = 'http://localhost:8099';
const ROOT = process.env.SITE_ROOT || '/tmp/pronb-site';
const MAIL = ROOT + '/site/wp-content/mail.log';
const php = (code) => { fs.writeFileSync('/tmp/pronb-iv.php', `<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '${ROOT}/site/wp-load.php'; ${code}`); // A busy runner can find the SQLite database locked by the web server; try again.
  for (let i = 0; ; i++) { try { return execFileSync('php', ['/tmp/pronb-iv.php'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(); } catch (e) { if (i >= 4) throw e; execFileSync('sleep', ['2']); } } };
const inviteLink = (to) => {
  const m = (fs.existsSync(MAIL) ? fs.readFileSync(MAIL, 'utf8').trim().split('\n') : []).filter(Boolean).map(l => JSON.parse(l)).filter(x => [].concat(x.to).includes(to)).pop();
  const l = m && (m.message.match(/https?:\/\/[^\s"'<>]*pronb_invite=[0-9a-f]{64}/) || [])[0];
  return l && l.replace(/&amp;/g, '&');
};
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c, info) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, c ? '' : (info === undefined ? '' : JSON.stringify(info))); };
  const errs = [];
  const page = async () => {
    const p = await (await b.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' })).newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); p.on('dialog', d => d.accept()); return p;
  };
  const login = async (user, pass, p) => {
    p = p || await page();
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', user); await p.fill('#user_pass', pass); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
    return p;
  };
  const t = Date.now();
  const users = JSON.parse(php(`$o = []; foreach (['host','known','later','other'] as $u) { $o[$u] = wp_insert_user(['user_login'=>"{$u}${t}",'user_pass'=>"$u-pass-123",'user_email'=>"{$u}${t}@example.test",'role'=>'pronb_member','display_name'=>ucfirst($u)]); } echo json_encode($o);`));
  const ws = 'Invite house ' + t;
  const memberOf = (uid) => php(`global $wpdb; echo (string) $wpdb->get_var($wpdb->prepare("SELECT m.app_role FROM {$wpdb->prefix}pronb_workspace_members m JOIN {$wpdb->prefix}pronb_workspaces w ON w.id=m.workspace_id WHERE w.workspace_name=%s AND m.user_id=%d", '${ws}', ${uid}));`);

  // The notebook owner's setting: accept link by default; switch to adding existing accounts at once.
  php(`delete_option('pronb_invite_existing');`);
  const o = await login('owner', 'owner-pass-123');
  const setMode = async (mode) => { await o.goto(U + '/pro/#/portal/client-settings'); await o.waitForTimeout(2500); const sel = o.locator('#pn-invite-existing'); const was = await sel.inputValue(); if (mode) { await sel.selectOption(mode); await o.waitForTimeout(1500); } return was; };
  check('the portal\'s Client settings page offers the setting, accept link by default', await setMode('add') === 'link');
  check('the owner switches to adding existing accounts at once', php(`echo get_option('pronb_invite_existing');`) === 'add');

  // The host makes a workspace (skipping the first-run wizard) and invites four people.
  const h = await login('host' + t, 'host-pass-123');
  await h.goto(U + '/pro/'); await h.waitForLoadState('networkidle'); await h.waitForTimeout(1500);
  if (await h.getByRole('button', { name: 'Skip setup' }).count()) { await h.getByRole('button', { name: 'Skip setup' }).click(); await h.waitForTimeout(500); }
  await h.getByRole('button', { name: /New Workspace/ }).click();
  await h.fill('#pn-new-ws-name', ws); await h.getByRole('button', { name: 'Create Workspace' }).click(); await h.waitForTimeout(3000);
  const wsId = php(`global $wpdb; echo $wpdb->get_var($wpdb->prepare("SELECT id FROM {$wpdb->prefix}pronb_workspaces WHERE workspace_name=%s", '${ws}'));`);
  await h.goto(`${U}/pro/#/w/${wsId}`); await h.waitForTimeout(2500);
  await h.getByRole('button', { name: /Manage Access/ }).dispatchEvent('click'); await h.waitForTimeout(1000);
  const invite = async (email, role) => {
    await h.fill('input[type="email"][placeholder="Email address"]', email);
    await h.getByLabel('Role', { exact: true }).selectOption(role);
    await h.getByRole('button', { name: 'Invite', exact: true }).click();
    // Done once the sheet lists the address (as a member or a waiting invitation).
    await h.waitForFunction((e) => document.body.innerText.includes(e), email, { timeout: 30000 }).catch(() => {});
    await h.waitForTimeout(300);
  };
  await invite(`known${t}@example.test`, 'contributor');
  await invite(`new${t}@example.test`, 'viewer');
  await invite(`gone${t}@example.test`, 'viewer');
  const sheet = await h.locator('body').innerText();
  check('Workspace Access lists the two invitations to new people as waiting', [`new${t}`, `gone${t}`].every(x => sheet.includes(x + '@example.test')) && sheet.includes('Waiting for a reply'));
  check('each new person got an email with a link', [`new${t}`, `gone${t}`].every(x => inviteLink(x + '@example.test')));
  check('with "Add them at once", someone who already has an account is added with the chosen role', memberOf(users.known) === 'contributor', memberOf(users.known));
  await setMode('link');
  let said = ''; h.removeAllListeners('dialog'); h.on('dialog', d => { said = d.message(); d.accept(); });
  await invite(`other${t}@example.test`, 'viewer');
  check('with the accept link (default), an existing account is not added but emailed a link, and the inviter is told "Invitation sent"', memberOf(users.other) === '' && !!inviteLink(`other${t}@example.test`) && /Invitation sent/.test(said), { role: memberOf(users.other), said });

  // The notebook owner invites existing accounts to a shared workspace: they must accept.
  const C = JSON.parse(fs.readFileSync(ROOT + '/creds.json', 'utf8'));
  const owner = (path, body) => fetch(`${U}/wp-json/professional-notebook/v1${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from('owner:' + C.owner.app.replace(/ /g, '')).toString('base64') }, body: JSON.stringify(body) }).then(r => r.json());
  const shared = 'Shared invite ' + t;
  const sw = await owner('/portal/workspaces', { name: shared, color: '#0f766e' });
  await owner('/portal/invites', { emails: `later${t}@example.test\nknown${t}@example.test`, workspace_ids: [sw.id], role: 'viewer' });
  const inShared = (uid) => php(`global $wpdb; echo (string) $wpdb->get_var($wpdb->prepare("SELECT app_role FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id=%d AND user_id=%d", ${sw.id}, ${uid}));`);
  check('the owner\'s invitations to existing accounts are emailed as links', inviteLink(`later${t}@example.test`) && inviteLink(`known${t}@example.test`));

  // Signed in: the Join card, Not now, then Join.
  const l = await login('later' + t, 'later-pass-123');
  await l.goto(inviteLink(`later${t}@example.test`)); await l.waitForTimeout(2500);
  check('a signed-in invitee sees the Join card naming the workspace', (await l.locator('body').innerText()).includes(`You are invited to ${shared}.`) && await l.getByRole('button', { name: 'Join', exact: true }).count() === 1);
  check('opening the link alone does not join', inShared(users.later) === '');
  await l.getByRole('button', { name: 'Not now' }).click(); await l.waitForTimeout(500);
  check('Not now closes the card and clears the link from the address', !l.url().includes('pronb_invite') && inShared(users.later) === '');
  await l.goto(inviteLink(`later${t}@example.test`)); await l.waitForTimeout(2500);
  await l.getByRole('button', { name: 'Join', exact: true }).click(); await l.waitForTimeout(2500);
  check('Join adds them as Viewer and opens the workspace', inShared(users.later) === 'viewer' && /#\/w\/\d+/.test(l.url()), [inShared(users.later), l.url()]);
  await l.goto(inviteLink(`later${t}@example.test`)); await l.waitForTimeout(2500);
  check('a used link says it has been used, with no Join button', (await l.locator('body').innerText()).includes('already been used') && await l.getByRole('button', { name: 'Join', exact: true }).count() === 0);

  // Signed out, with an account: sign in from the card.
  const k = await page();
  await k.goto(inviteLink(`known${t}@example.test`)); await k.waitForTimeout(1500);
  check('a signed-out invitee with an account gets "Sign in and accept" with their email filled in', await k.inputValue('#user_login') === `known${t}@example.test`);
  await k.fill('#user_pass', 'known-pass-123');
  await Promise.all([k.waitForNavigation(), k.locator('#user_pass').press('Enter')]); await k.waitForTimeout(2500);
  if (await k.getByRole('button', { name: 'Join', exact: true }).count()) { await k.getByRole('button', { name: 'Join', exact: true }).click(); await k.waitForTimeout(2500); }
  check('after signing in they are in the shared workspace', inShared(users.known) === 'viewer' && (await k.locator('body').innerText()).includes(shared), inShared(users.known));

  // A new person signs up.
  const n = await page();
  await n.goto(inviteLink(`new${t}@example.test`)); await n.waitForTimeout(1500);
  check('a new person gets the sign-up card', await n.locator('#pronb-invite-name').count() === 1);
  const box = n.locator('input[name="pronb_marketing_consent"]');
  check('the news-by-email box starts unticked', await box.count() === 1 && !(await box.isChecked()));
  await n.fill('#pronb-invite-name', 'Nia New'); await n.fill('#pronb-invite-pass', 'new-pass-123'); await box.check();
  await Promise.all([n.waitForNavigation(), n.locator('#pronb-invite-pass').press('Enter')]); await n.waitForTimeout(2500);
  const newId = php(`echo get_user_by('email', 'new${t}@example.test')->ID;`);
  check('sign-up creates the account, signs in and opens the workspace', memberOf(newId) === 'viewer' && (await n.locator('body').innerText()).includes(ws), memberOf(newId));
  check('the ticked box is stored as consent', JSON.parse(php(`echo json_encode(get_user_meta(${newId}, 'pronb_marketing_consent', true));`) || 'null')?.granted === true);

  // The host cancels the last invitation.
  await h.reload(); await h.waitForTimeout(2500);
  await h.getByRole('button', { name: /Manage Access/ }).dispatchEvent('click'); await h.waitForTimeout(1000);
  await h.locator('li', { hasText: `gone${t}@example.test` }).getByRole('button', { name: 'Cancel invitation' }).click();
  await h.locator('li', { hasText: `gone${t}@example.test` }).waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
  check('the cancelled invitation leaves the list', !(await h.locator('body').innerText()).includes(`gone${t}@example.test`));
  const g = await page();
  await g.goto(inviteLink(`gone${t}@example.test`)); await g.waitForTimeout(1500);
  check('a cancelled invitation link no longer offers sign-up', await g.locator('#pronb-invite-name').count() === 0);

  php(`global $wpdb; $wpdb->update($wpdb->prefix.'pronb_workspaces', ['archived'=>1], ['workspace_name'=>'Shared invite ${t}']); require_once ABSPATH.'wp-admin/includes/user.php'; foreach (['host','known','later','new'] as $u) { $x = get_user_by('email', "{$u}${t}@example.test"); if ($x) wp_delete_user($x->ID); }`);
  check('no page errors', errs.length === 0, errs);
  php(`update_option('pronb_invite_existing', 'add');`);   // as setup.php left it for the other suites
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
