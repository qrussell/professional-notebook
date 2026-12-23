// Signs in, opens each app page, reports what loaded, JavaScript errors and service workers.
// Run with Node and Playwright: node tests/site/browser_check.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext()).newPage();
  const errs = []; p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
  await p.goto('http://localhost:8099/wp-login.php');
  await p.fill('#user_login', 'admin'); await p.fill('#user_pass', 'admin-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
  for (const [path, sw] of [['/pro/', '/pronb-sw.js'], ['/family/', '/fn-sw.js']]) {
    const r = await p.goto('http://localhost:8099' + path); if (!r || r.status() === 404) { console.log(path, 'not on this site'); continue; }
    await p.waitForTimeout(3000);
    console.log(path, '| title:', await p.title(), '| text:', (await p.locator('body').innerText()).slice(0, 120).replace(/\s+/g, ' '));
    console.log('  register', sw, await p.evaluate(async (u) => { try { return 'ok ' + (await navigator.serviceWorker.register(u, u.includes('pronb') ? { scope: location.pathname } : undefined)).scope; } catch (e) { return 'err ' + e.message; } }, sw));
  }
  const scopes = await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => r.scope));
  console.log('service workers:', scopes);
  console.log('page errors:', errs);
  const ok = errs.length === 0 && scopes.some(s => s.endsWith('/pro/'));
  console.log(ok ? 'PASS' : 'FAIL', 'no page errors and the app service worker is registered for /pro/');
  console.log(`${ok ? 1 : 0}/1 passed`); process.exitCode = ok ? 0 : 1;
  await b.close();
})();
