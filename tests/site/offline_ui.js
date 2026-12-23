// Offline copy in the browser (PF3, #24): one request per workspace; the owner's device keeps the
// workspaces opened last (10), one opened later is added, one the person lost access to goes, a
// server error keeps the old copy; a client's device keeps all of theirs; notes open and edits sync.
// Puts the offline setting back and removes its workspaces.
// cp tests/site/offline_ui.js /tmp/off.js && node /tmp/off.js
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const U = 'http://localhost:8099';
const ROOT = process.env.SITE_ROOT || '/tmp/pronb-site';
const php = (code) => execFileSync('php', ['-r', `$_SERVER["HTTP_HOST"]="localhost:8099"; $_SERVER["REQUEST_URI"]="/"; require "${ROOT}/site/wp-load.php"; ${code}`], { encoding: 'utf8' }).trim();
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c, i) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n, c || i === undefined ? '' : JSON.stringify(i).slice(0, 400)); };
  const errs = [];
  const before = php('echo get_option("pronb_offline_mode", "0");');
  php('update_option("pronb_offline_mode", "1");');
  const login = async (u) => {
    const p = await (await b.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
    p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
    p.calls = []; p.on('request', r => { const m = r.url().match(/professional-notebook\/v1(\/[^#]*)/); if (m && r.method() === 'GET') p.calls.push(m[1].replace(/[?&]_locale=user/, '')); });
    await p.goto(U + '/wp-login.php'); await p.fill('#user_login', u); await p.fill('#user_pass', `${u}-pass-123`); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
    p.api = (path, data, method) => p.evaluate(async ([path, data, method]) => { const nonce = await (await fetch('/wp-admin/admin-ajax.php?action=rest-nonce')).text(); return (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(); }, [path, data, method]);
    return p;
  };
  const cached = (p) => p.evaluate(async () => {
    const name = 'pronb-offline-' + window.pronbAppConfig.offline.scope;
    const db = await new Promise((res, rej) => { const r = indexedDB.open(name); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const keys = await new Promise((res) => { const r = db.transaction('cache').objectStore('cache').getAllKeys(); r.onsuccess = () => res(r.result); });
    db.close(); return keys;
  });
  const lists = (keys) => keys.map(k => (k.match(/notes\?workspace_id=(\d+)/) || [])[1]).filter(Boolean).map(Number);
  const poll = async (fn, ms = 20000) => { const end = Date.now() + ms; let v; do { v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 250)); } while (Date.now() < end); return v; };
  const turnOn = async (p) => {
    await p.locator('.pronb-offline-btn, .pronb-offline-primary').first().click();
    const text = await p.locator('.pn-modal-content').innerText();
    p.calls.length = 0;
    await p.getByText('Store data on this device').click();
    await p.locator('.pn-modal-content').waitFor({ state: 'detached', timeout: 60000 });
    return text;
  };
  // A new round without the 10 minute wait.
  const again = (p) => p.evaluate(() => { localStorage.removeItem('pronb-offline-prefetched-' + window.pronbAppConfig.offline.scope); window.dispatchEvent(new Event('online')); });

  const open = async (p, hash = '') => { await p.goto('about:blank'); await p.goto(U + '/pro/' + hash); };

  // 13 shared workspaces, each with two notes; the client is in the first two.
  const o = await login('owner');
  const T = Date.now().toString(36); const ids = [];
  for (let i = 0; i < 13; i++) {
    const w = await o.api('/portal/workspaces', { name: `Off ${T} ${i}`, color: '#0f766e' });
    const f = await o.api('/notes/create', { workspace_id: w.id, title: `Folder ${i}`, parent_id: 0 });
    const n = await o.api('/notes/create', { workspace_id: w.id, title: `Note ${i}`, parent_id: f.id });
    await o.api('/notes/' + n.id, { title: `Note ${i}`, content: { tabs: [{ id: 't', title: 'Main', blocks: [{ id: 'c', type: 'checklist', title: 'List', categories: ['Do'], items: [{ id: 'i1', text: `Task of ${i}`, category: 'Do', completed: false }] }] }] } }, 'PUT');
    ids.push({ ws: Number(w.id), f: f.id, n: n.id });
  }
  for (const w of ids.slice(0, 2)) await o.api(`/workspaces/${w.ws}/users`, { email: 'client@example.test', role: 'user' });

  // The owner opens the oldest workspace, then turns offline use on.
  const old = ids[0], older = ids[1];
  await open(o, `#/w/${old.ws}`); await o.getByText('Folder 0').first().waitFor({ timeout: 30000 });
  await open(o); await o.locator('.pronb-offline-btn, .pronb-offline-primary').first().waitFor({ timeout: 30000 });
  const text = await turnOn(o);
  check('the owner is told the device keeps the 10 opened last', text.includes('keeps the 10 workspaces'), text);
  const bundles = o.calls.filter(c => /\/bundle$/.test(c));
  check('one request per workspace, 10 at most', bundles.length === 10 && new Set(bundles).size === 10, bundles);
  check('no request per note', o.calls.length > 10 && !o.calls.some(c => /\/notes\/\d+$|\/notes\?|\/templates\?/.test(c)), o.calls);
  let keys = await cached(o);
  check('the workspace opened before is kept, though it changed longest ago', lists(keys).includes(old.ws) && keys.includes('/professional-notebook/v1/notes/' + old.n), lists(keys));
  check('the rest are the latest changed', lists(keys).length === 10 && !lists(keys).includes(older.ws) && ids.slice(-9).every(w => lists(keys).includes(w.ws)), lists(keys));

  // Opening another one brings all of it along, and the next round drops the one out of the 10.
  await open(o, `#/w/${older.ws}`); await o.getByText('Folder 1').first().waitFor({ timeout: 30000 });
  check('a workspace opened later is fetched whole at once', await poll(async () => (await cached(o)).includes('/professional-notebook/v1/notes/' + older.n)));
  await again(o);
  check('and the next round keeps 10 again, both opened ones among them', await poll(async () => { const l = lists(await cached(o)); return l.length === 10 && l.includes(older.ws) && l.includes(old.ws); }), lists(await cached(o)));

  // A server error keeps the old copy; losing access drops it.
  await o.route('**/workspaces/' + old.ws + '/bundle**', r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"code":"x","message":"x"}' }));
  o.calls.length = 0; await again(o); await poll(async () => o.calls.filter(c => /\/bundle$/.test(c)).length >= 10); await o.waitForTimeout(800);
  check('a server error keeps the copy there was', (await cached(o)).includes('/professional-notebook/v1/notes/' + old.n));
  await o.unroute('**/workspaces/' + old.ws + '/bundle**');

  // A client keeps all of theirs, opens a note offline and edits it.
  const c = await login('client');
  await open(c); await c.locator('.pronb-offline-btn, .pronb-offline-primary').first().waitFor({ timeout: 30000 });
  const ctext = await turnOn(c);
  const mine = await c.api('/workspaces');
  keys = await cached(c);
  check('a client\'s device keeps every workspace of theirs', !ctext.includes('opened last') && mine.length === lists(keys).length && mine.every(w => lists(keys).includes(Number(w.id))), [mine.length, lists(keys)]);
  await c.reload(); await c.waitForTimeout(2500); // the service worker takes the page over
  await c.context().setOffline(true);
  await c.goto(`${U}/pro/#/w/${old.ws}/f/${old.f}/n/${old.n}`).catch(() => {}); await c.reload().catch(() => {});
  const box = c.locator('input[type="checkbox"]').first(); await box.waitFor({ timeout: 30000 }).catch(() => {});
  check('a note never opened before opens without a connection', await c.getByText('Task of 0').count() + await c.locator('input[value="Task of 0"], textarea').count() > 0 && await box.count() > 0);
  await box.click(); await c.getByText('will sync').first().waitFor({ timeout: 15000 }).catch(() => {});
  check('an edit waits to sync', await c.getByText('will sync').count() > 0);
  await c.context().setOffline(false);
  check('and reaches the server when back online', await poll(async () => php(`echo strpos(get_post(${old.n})->post_content, '"completed":true') !== false ? 'y' : 'n';`) === 'y', 30000));
  await o.api(`/workspaces/${older.ws}/users/${php('echo get_user_by("login", "client")->ID;')}`, null, 'DELETE');
  await again(c);
  check('a workspace the client no longer sees is forgotten', await poll(async () => { const k = await cached(c); return !lists(k).includes(older.ws) && !k.includes('/professional-notebook/v1/notes/' + older.n) && lists(k).includes(old.ws); }), lists(await cached(c)));

  for (const w of ids) await o.api('/workspaces/' + w.ws, null, 'DELETE');
  php(`update_option("pronb_offline_mode", "${before}");`);
  check('no script errors', errs.length === 0, errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
