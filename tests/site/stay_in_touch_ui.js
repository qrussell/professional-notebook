// Stay in touch (1.1.0) in the browser: the owner posts announcements in the portal (audience,
// draft), a member sees and dismisses the card, sees the "Provided by" line, opts in to news by
// email and hides the line from the Account sheet; the owner sees the opt-in and downloads the CSV;
// a member creates a workspace from a household template.
// cp tests/site/stay_in_touch_ui.js /tmp/s.js && node /tmp/s.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const U = 'http://localhost:8099';
const ROOT = process.env.SITE_ROOT || '/tmp/pronb-site';
const php = (code) => { fs.writeFileSync('/tmp/pronb-st.php', `<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '${ROOT}/site/wp-load.php'; ${code}`); return execFileSync('php', ['/tmp/pronb-st.php']).toString().trim(); };
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c, info) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, c ? '' : (info === undefined ? '' : JSON.stringify(info))); };
  const errs = [];
  const login = async (user, pass) => {
    const ctx = await b.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
    const p = await ctx.newPage(); p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); }); p.on('dialog', d => d.accept());
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', user); await p.fill('#user_pass', pass); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
    return p;
  };
  const t = Date.now();
  const who = 'sit' + t;
  // A member of one shared workspace, and a second shared workspace they are not in.
  const ids = JSON.parse(php(`
    $b = get_option('pronb_business', array()); $b = is_array($b) ? $b : array(); $b['business_name'] = 'Harbor Realty'; $b['website'] = 'https://harbor.example'; update_option('pronb_business', $b);
    update_option('pronb_footer', array('hideable' => false)); delete_option('pronb_consent_text');
    $uid = wp_insert_user(['user_login'=>'${who}','user_pass'=>'sit-pass-123','user_email'=>'${who}@example.test','role'=>'pronb_member','display_name'=>'Sam Sit']);
    $owner = pronb_notebook_owner_id(); global $wpdb; $out = ['uid'=>$uid];
    foreach (['mine'=>'Sit shared ${t}', 'other'=>'Other shared ${t}'] as $k=>$name) {
      $wpdb->insert($wpdb->prefix.'pronb_workspaces', ['workspace_name'=>$name,'theme_color'=>'#0f766e','created_by'=>$owner,'kind'=>'shared','created_at'=>current_time('mysql')]);
      $out[$k] = (int) $wpdb->insert_id;
      $wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>$out[$k],'user_id'=>$owner,'app_role'=>'owner']);
    }
    $wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>$out['mine'],'user_id'=>$uid,'app_role'=>'viewer']);
    echo json_encode($out);`));

  // Owner: three announcements (for this member's workspace, for the other workspace, a draft).
  const o = await login('owner', 'owner-pass-123');
  await o.goto(U + '/pro/#/portal/announcements'); await o.waitForTimeout(2000);
  check('the owner portal has an Announcements page', await o.getByRole('heading', { name: 'Announcements' }).count() === 1);
  const post = async (title, opts) => {
    await o.getByRole('button', { name: 'New announcement' }).click();
    await o.fill('#pn-ann-title', title); await o.fill('#pn-ann-body', 'Body of ' + title);
    if (opts.link) await o.fill('#pn-ann-link', opts.link);
    if (opts.ws) await o.getByLabel('Members of ' + opts.ws).check();
    if (opts.draft) await o.getByLabel('Save as draft (not shown to anyone)').check();
    await o.locator('form.pn-form button[type="submit"]').click();
    // Saved once the list shows it (input values are not part of innerText).
    await o.waitForFunction((t) => (document.querySelector('.pn-portal-page')?.innerText || '').includes(t), title, { timeout: 30000 }).catch(() => {});
    await o.waitForTimeout(300);
  };
  await post('Office closed Friday ' + t, { ws: 'Sit shared ' + t, link: 'https://harbor.example/news' });
  await post('Other clients only ' + t, { ws: 'Other shared ' + t });
  await post('Draft news ' + t, { draft: true });
  const listed = await o.locator('.pn-portal-page').innerText();
  check('the three announcements are listed', ['Office closed Friday', 'Other clients only', 'Draft news'].every(x => listed.includes(x + ' ' + t)), listed);

  // Member: sees only theirs, dismisses it.
  const m = await login(who, 'sit-pass-123');
  await m.goto(U + '/pro/'); await m.waitForTimeout(2500);
  const cards = await m.locator('.pn-announcement-title').allInnerTexts();
  check('the member sees the announcement for their workspace', cards.includes('Office closed Friday ' + t), cards);
  check('they do not see the other workspace\'s or the draft', !cards.includes('Other clients only ' + t) && !cards.includes('Draft news ' + t), cards);
  check('the card links out with Find out more', await m.locator('.pn-announcement', { hasText: 'Office closed Friday' }).getByRole('link', { name: 'Find out more' }).getAttribute('href') === 'https://harbor.example/news');
  check('the "Provided by" line names the business', (await m.locator('.pn-provided-by').innerText()).includes('Provided by Harbor Realty'));
  await m.locator('.pn-announcement', { hasText: 'Office closed Friday' }).getByRole('button', { name: 'Dismiss' }).click(); await m.waitForTimeout(1000);
  await m.reload(); await m.waitForTimeout(2500);
  check('a dismissed announcement stays gone after a reload', !(await m.locator('.pn-announcement-title').allInnerTexts()).includes('Office closed Friday ' + t));

  // Owner: consent wording and footer switch.
  await o.getByRole('button', { name: /Stay in touch/ }).click(); await o.waitForTimeout(1500);
  await o.fill('#pn-consent-text', 'Send me news from Harbor Realty'); await o.getByRole('button', { name: 'Save wording' }).click(); await o.waitForTimeout(1000);
  await o.getByLabel('Let members hide it in their account settings').check(); await o.waitForTimeout(1000);
  check('the owner lets members hide the line', JSON.parse(php("echo json_encode(get_option('pronb_footer'));")).hideable === true);

  // Member: Account sheet.
  await m.reload(); await m.waitForTimeout(2500);
  await m.getByRole('button', { name: 'Account' }).click(); await m.waitForTimeout(1000);
  check('the Account sheet shows the owner\'s wording, unticked', (await m.locator('.pn-check-row', { hasText: 'News by email' }).innerText()).includes('Send me news from Harbor Realty') && !(await m.getByLabel(/News by email/).isChecked()));
  await m.getByLabel(/News by email/).click(); await m.waitForTimeout(1000);
  await m.getByLabel(/Show "Provided by" line/).click(); await m.waitForTimeout(1000);
  await m.getByRole('button', { name: 'Done' }).click(); await m.waitForTimeout(500);
  check('hiding the line removes it at once', await m.locator('.pn-provided-by').count() === 0);
  const consent = JSON.parse(php(`echo json_encode(get_user_meta(${ids.uid}, 'pronb_marketing_consent', true));`));
  check('opting in stores consent with the wording agreed to', consent && consent.granted && consent.text === 'Send me news from Harbor Realty', consent);
  await m.reload(); await m.waitForTimeout(2500);
  check('the hidden line stays hidden after a reload', await m.locator('.pn-provided-by').count() === 0);

  // Owner: the opt-in list and CSV.
  await o.reload(); await o.waitForTimeout(2500);
  check('the owner sees the member in the opted-in list', (await o.locator('.pn-portal-page').innerText()).includes(`${who}@example.test`));
  const [dl] = await Promise.all([o.waitForEvent('download'), o.getByRole('button', { name: 'Download CSV' }).click()]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  check('Download CSV gives a file with the member', dl.suggestedFilename().startsWith('marketing-consent-') && csv.includes(`${who}@example.test`), csv.slice(0, 200));

  // Member: a new workspace from a household template.
  await m.getByRole('button', { name: /New Workspace|Create|\+/ }).first().click(); await m.waitForTimeout(800);
  const opts = await m.locator('#pn-new-ws-template option').allInnerTexts();
  check('the new-workspace form offers starter notes, blank and household templates', opts[0] === 'Starter notes' && opts.includes('Blank') && opts.length > 2, opts);
  const value = await m.locator('#pn-new-ws-template option').nth(2).getAttribute('value');
  await m.fill('#pn-new-ws-name', 'From template ' + t); await m.selectOption('#pn-new-ws-template', value);
  await m.getByRole('button', { name: 'Create Workspace' }).click(); await m.waitForTimeout(3000);
  const n = php(`global $wpdb; $ws = $wpdb->get_var($wpdb->prepare("SELECT id FROM {$wpdb->prefix}pronb_workspaces WHERE workspace_name=%s", 'From template ${t}')); echo (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key='_pronb_workspace_id' AND meta_value=%s", $ws));`);
  check(`the workspace is created with the template's notes (${value})`, Number(n) > 0, n);

  php(`require_once ABSPATH.'wp-admin/includes/user.php'; wp_delete_user(${ids.uid}); foreach (get_posts(['post_type'=>'pronb_announcement','post_status'=>'any','numberposts'=>-1,'s'=>'${t}']) as $p) wp_delete_post($p->ID, true); update_option('pronb_footer', array('hideable' => false));`);
  check('no page errors', errs.length === 0, errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
