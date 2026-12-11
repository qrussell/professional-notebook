// The app under the Divi theme (Divi 4 or Divi 5, installed by run-all.sh divi): the sign-in card
// and the app render on the app page, inside a Divi Builder layout too, Divi's styles don't break
// the app's buttons or layout, phones get no sideways scrolling, and the app adds no script errors
// that a plain Divi page doesn't have (including with the Divi visual builder open).
// cp tests/site/divi_ui.js /tmp/d.js && node /tmp/d.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const U = 'http://localhost:8099';
const ROOT = process.env.SITE_ROOT || '/tmp/pronb-site';
const php = (code) => { fs.writeFileSync('/tmp/pronb-dv.php', `<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '${ROOT}/site/wp-load.php'; ${code}`); return execFileSync('php', ['/tmp/pronb-dv.php']).toString().trim(); };
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c, info) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, c ? '' : (info === undefined ? '' : JSON.stringify(info))); };
  const theme = php("$t = wp_get_theme(); echo $t->get_template() . ' ' . $t->get('Version');");
  console.log('Theme:', theme);
  check('Divi is the active theme', /^Divi \d/.test(theme), theme);
  const divi5 = /^Divi 5/.test(theme);
  // A Divi Builder page with the app in a Text module (Divi 4 layout; Divi 5 renders these too).
  const builderId = php(`$id = wp_insert_post(['post_title'=>'Divi app','post_name'=>'divi-app','post_status'=>'publish','post_type'=>'page','post_content'=>'[et_pb_section][et_pb_row][et_pb_column type="4_4"][et_pb_text]<p>Above the app</p>[professional_notebook_app][/et_pb_text][/et_pb_column][/et_pb_row][/et_pb_section]']); update_post_meta($id, '_et_pb_use_builder', 'on'); update_post_meta($id, '_et_pb_page_layout', 'et_full_width_page'); echo $id;`);

  const open = async (ctxOpts, user) => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', ...ctxOpts });
    const p = await ctx.newPage();
    p.errs = []; p.on('pageerror', e => p.errs.push({ msg: e.message, ours: /plugins\/professional-notebook\//.test(e.stack || '') }));
    if (user) { await p.goto(U + '/wp-login.php'); await p.fill('#user_login', user); await p.fill('#user_pass', user + '-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle'); }
    return p;
  };
  const visit = async (p, path, wait = 3000) => { p.errs.length = 0; await p.goto(U + path, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(wait); return p.errs.slice(); };
  const newOnes = (errs, base) => errs.filter(e => e.ours || !base.some(x => x.msg === e.msg));

  // Signed out: the sign-in card.
  const anon = await open({});
  const anonBase = await visit(anon, '/sample-page/');
  const anonErrs = await visit(anon, '/pro/');
  check('signed out, the app page shows the sign-in card inside the Divi page', await anon.locator('#et-main-area, #page-container, .et-l').count() > 0 && await anon.locator('input[name="log"], #user_login').first().isVisible());
  check('signed out, no new script errors on the app page', newOnes(anonErrs, anonBase).length === 0, newOnes(anonErrs, anonBase));

  // Signed in: the app itself.
  const m = await open({}, 'member');
  const base = await visit(m, '/sample-page/');
  const errs = await visit(m, '/pro/');
  check('signed in, the app mounts in the Divi page', await m.locator('#professional-notebook-root .pn-app, #professional-notebook-root [class^="pn-"]').count() > 0, await m.locator('#professional-notebook-root').innerHTML().catch(() => ''));
  check('the app adds no script errors under Divi', newOnes(errs, base).length === 0, newOnes(errs, base));
  const btn = m.locator('#professional-notebook-root .pn-btn-primary, #professional-notebook-root .pn-ws-new').first();
  const style = await btn.evaluate(el => { const s = getComputedStyle(el); const acc = getComputedStyle(document.querySelector('#professional-notebook-root')).getPropertyValue('--pn-accent').trim(); return { bg: s.backgroundColor, border: s.borderStyle, font: parseFloat(s.fontSize), vis: s.visibility, acc, h: el.getBoundingClientRect().height }; }).catch(e => ({ err: e.message }));
  check("Divi's styles leave the app's buttons readable (size, visibility)", style.font >= 12 && style.vis === 'visible' && style.h >= 28, style);
  const hit = await m.evaluate(() => { const r = document.querySelector('#professional-notebook-root'); const box = r.getBoundingClientRect(); const x = box.left + Math.min(40, box.width / 2), y = Math.max(box.top, 0) + 20; window.scrollTo(0, Math.max(0, box.top - 200)); const b2 = r.getBoundingClientRect(); const el = document.elementFromPoint(b2.left + Math.min(40, b2.width / 2), Math.max(b2.top, 0) + 20); return { inside: !!(el && r.contains(el)), width: Math.round(b2.width) }; });
  check('the app is not covered by Divi parts and has room (at least 600 px wide on a laptop)', hit.inside && hit.width >= 600, hit);

  // Open a workspace and a note: the editor works under Divi.
  const nonce = await (await m.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
  const api = (path, data) => m.evaluate(async ([path, data, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, nonce]);
  const ws = await api('/workspaces/create', { name: 'Divi check', color: '#0f766e', template: 'blank' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'F', parent_id: 0 });
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Divi note', parent_id: f.id });
  await m.evaluate(async ([id, nonce]) => fetch('/wp-json/professional-notebook/v1/notes/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: JSON.stringify({ title: 'Divi note', content: { tabs: [{ id: 't1', title: 'Page 1', blocks: [{ id: 'b1', type: 'rich-text', content: '<p>Start</p>' }] }] } }) }), [n.id, nonce]);
  const noteErrs = await visit(m, `/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`);
  const ed = m.locator('[contenteditable="true"]').first();
  await ed.click(); await m.keyboard.press('End'); await m.keyboard.type(' typed under Divi');
  await m.locator('body').click({ position: { x: 5, y: 5 } }); await m.waitForTimeout(2500);
  const saved = await api(`/notes/${n.id}`);
  check('a note can be edited and saved under Divi', JSON.stringify(saved.content || {}).includes('typed under Divi'), saved.content);
  check('no new script errors in the note editor', newOnes(noteErrs.concat(m.errs), base).length === 0, newOnes(noteErrs.concat(m.errs), base));

  // Inside a Divi Builder layout.
  const lerrs = await visit(m, '/divi-app/');
  const inModule = await m.evaluate(() => { const r = document.querySelector('#professional-notebook-root'); return !!(r && r.closest('.et_pb_text, .et_pb_module, .et-l')) && r.querySelectorAll('[class*="pn-"]').length > 0; });
  check(`the app works inside a Divi Builder text module (${divi5 ? 'Divi 5 rendering a Divi 4 layout' : 'Divi 4 layout'})`, inModule && (await m.locator('body').innerText()).includes('Above the app'));
  check('no new script errors in the Divi Builder layout', newOnes(lerrs, base).length === 0, newOnes(lerrs, base));

  // Phones.
  const ph = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, 'member');
  const pbase = await visit(ph, '/sample-page/');
  const perrs = await visit(ph, '/pro/');
  const over = await ph.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth, app: Math.round(document.querySelector('#professional-notebook-root').getBoundingClientRect().width) }));
  check('on a phone the app fits the screen (no sideways scrolling)', over.sw <= over.w + 1 && over.app >= 300, over);
  check('no new script errors on a phone', newOnes(perrs, pbase).length === 0, newOnes(perrs, pbase));

  // The Divi visual builder opened by an administrator on the Builder page that holds the app.
  const a = await open({}, 'admin');
  const fbErrs = await visit(a, `/divi-app/?et_fb=1&PageSpeed=off`, 15000);
  const fbOurs = fbErrs.filter(e => e.ours);
  check('the Divi visual builder opens on a page with the app', await a.locator('#et-fb-app, #et-vb-app, .et-vb-app, #et_pb_root, [id^="et-fb"], [class*="et-vb"]').count() > 0, (await a.title()));
  check('the app causes no script errors in the visual builder', fbOurs.length === 0, fbOurs);

  php(`wp_delete_post(${builderId}, true);`);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
