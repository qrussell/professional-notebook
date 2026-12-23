// Meal plan block in the browser (from Family Notebook !60): the week starts on the site's first
// day, plan a dinner linked to a recipe note, send its ingredients to a shopping list.
// cp tests/site/mealplan_ui.js /tmp/mp.js && node /tmp/tb.js
const { chromium } = require('playwright');
const U = 'http://localhost:8099';
(async () => {
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage();
  p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
  await p.goto(U + '/wp-login.php'); await p.fill('#user_login', 'member'); await p.fill('#user_pass', 'member-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
  const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
  const api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  const ws = await api('/workspaces/create', { name: 'UI meals', color: '#0f766e' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'Work', parent_id: 0 });
  const recipe = await api('/notes/create', { workspace_id: ws.id, title: 'Lentil soup', parent_id: f.id });
  await api(`/notes/${recipe.id}`, { title: 'Lentil soup', content: { tabs: [{ id: 't1', title: 'Recipe', blocks: [{ id: 'r1', type: 'recipe-prep', ingredients: [{ id: 'i1', qty: '2 cups', text: 'red lentils', completed: false }, { id: 'i2', text: 'salt', completed: true }], instructions: '' }] }] } }, 'PUT');
  const list = await api('/notes/create', { workspace_id: ws.id, title: 'Shopping', parent_id: f.id });
  await api(`/notes/${list.id}`, { title: 'Shopping', content: { tabs: [{ id: 't1', title: 'List', blocks: [{ id: 'c1', type: 'checklist', items: [] }] }] } }, 'PUT');
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Week', parent_id: f.id });
  await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await p.waitForTimeout(2500);
  const sowRaw = await p.evaluate(() => window.pronbAppConfig && window.pronbAppConfig.startOfWeek);
  const sow = Number(sowRaw); // wp_localize_script turns numbers into strings
  check('the app config has the first day of the week', sowRaw !== undefined && sow >= 0 && sow <= 6);
  await p.getByRole('button', { name: '+ Add Block' }).click();
  check('Add Block offers Meal Plan', await p.locator('.pn-add-tile', { hasText: 'Meal Plan' }).count() === 1);
  await p.locator('.pn-add-tile', { hasText: 'Meal Plan' }).click(); await p.waitForTimeout(800);
  check('the week has seven days', await p.locator('.pn-meal-day').count() === 7);
  const first = await p.locator('.pn-meal-dayname').first().innerText();
  const expect = new Date(2023, 0, 1 + sow).toLocaleDateString(undefined, { weekday: 'long' });
  check('it starts on the site\'s first day', first.startsWith(expect));
  await Promise.all([p.waitForResponse(r => r.request().method() !== 'GET' && r.url().includes(`/notes/${n.id}`)), p.getByRole('button', { name: 'Save Changes' }).click()]);
  await p.waitForTimeout(800);
  await p.locator('.pn-meal-slot.is-empty').nth(2).click();
  await p.fill('#pn-meal-text', 'Soup night');
  await p.waitForFunction(() => document.querySelector('#pn-meal-note') && !document.querySelector('#pn-meal-note').disabled);
  await p.selectOption('#pn-meal-note', String(recipe.id));
  await p.locator('.pn-form-actions button[type="submit"]').click(); await p.waitForTimeout(600);
  check('the dinner shows with a recipe link', (await p.locator('.pn-meal-day').nth(2).innerText()).includes('Soup night') && await p.locator('.pn-meal-recipe').count() === 1);
  await p.getByRole('button', { name: /Add ingredients to a list/ }).click();
  await p.waitForFunction(() => document.querySelectorAll('#pn-meal-target option').length > 1);
  await p.selectOption('#pn-meal-target', String(list.id));
  await p.getByRole('button', { name: 'Add Ingredients', exact: true }).click(); await p.waitForTimeout(2000);
  const saved = await api(`/notes/${list.id}`);
  const items = saved.content.tabs[0].blocks[0].items || [];
  check('unticked ingredients reach the shopping list', items.some(i => i.text.includes('red lentils')) && !items.some(i => i.text.includes('salt')));
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
