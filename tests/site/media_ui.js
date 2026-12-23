// Photos and Files blocks in the browser (from Family Notebook !57): add a Photos block, upload a
// picture (shrunk in the browser), see it, open the lightbox; add a PDF to a Files block; storage
// shown in Workspace Access.
// cp tests/site/media_ui.js /tmp/m.js && node /tmp/m.js
const { chromium } = require('playwright');
const fs = require('fs');
const zlib = require('zlib');
const U = 'http://localhost:8099';
const crc = (buf) => { let c, crcs = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcs[n] = c >>> 0; } let x = 0xffffffff; for (const b of buf) x = crcs[(x ^ b) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
const png = (w, h) => {
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = x % 256; raw[o + 1] = y % 256; raw[o + 2] = 128; }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};
(async () => {
  fs.writeFileSync('/tmp/pn-photo.png', png(3000, 2000));
  fs.writeFileSync('/tmp/pn-doc.pdf', '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
  const b = await chromium.launch();
  const ok = []; const check = (n, c) => { ok.push(!!c); console.log(c ? 'PASS' : 'FAIL', n); };
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1200, height: 900 }, serviceWorkers: 'block' })).newPage();
  p.on('pageerror', e => { if (!/\/wp-includes\/|\/wp-content\/themes\//.test(e.stack || '') && !/^Transition was (aborted|skipped)/.test(e.message)) errs.push(e.message); });
  await p.goto(U + '/wp-login.php'); await p.fill('#user_login', 'member'); await p.fill('#user_pass', 'member-pass-123'); await p.click('#wp-submit'); await p.waitForLoadState('networkidle');
  const nonce = await (await p.goto(U + '/wp-admin/admin-ajax.php?action=rest-nonce')).text();
  const api = (path, data, method) => p.evaluate(async ([path, data, method, nonce]) => (await fetch('/wp-json/professional-notebook/v1' + path, { method: method || (data ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce }, body: data ? JSON.stringify(data) : undefined })).json(), [path, data, method, nonce]);
  const ws = await api('/workspaces/create', { name: 'UI media', color: '#0f766e' });
  const f = await api('/notes/create', { workspace_id: ws.id, title: 'House', parent_id: 0 });
  const n = await api('/notes/create', { workspace_id: ws.id, title: 'Photos note', parent_id: f.id });
  await p.goto(`${U}/pro/#/w/${ws.id}/f/${f.id}/n/${n.id}`); await p.waitForTimeout(2500);
  await p.getByRole('button', { name: '+ Add Block' }).click();
  check('Add Block has a Photos and Files group', await p.locator('.pn-add-group h4', { hasText: 'Photos and Files' }).count() === 1);
  await p.locator('.pn-add-tile', { hasText: 'Photos' }).click();
  await p.locator('input[type="file"][accept="image/*"]').setInputFiles('/tmp/pn-photo.png');
  await p.locator('.pn-photo img').first().waitFor({ timeout: 30000 }).catch(() => {});
  check('the uploaded photo shows', await p.locator('.pn-photo img').count() === 1);
  const src = await p.locator('.pn-photo img').getAttribute('src');
  check('it is served through ?pronb_media (thumbnail)', /pronb_media=\d+/.test(src) && src.includes('size=thumb'));
  const id = Number(new URL(src, U).searchParams.get('pronb_media'));
  const w = await p.evaluate(async (u) => { const r = await fetch(u); const bl = await r.blob(); const bm = await createImageBitmap(bl); return bm.width; }, `${U}/?pronb_media=${id}&size=full`);
  check('the browser shrank the 3000 px picture to 2048 px', w === 2048);
  await p.locator('.pn-photo').click(); await p.waitForTimeout(500);
  check('the lightbox opens', await p.locator('.pn-lightbox-stage img').count() === 1);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.getByRole('button', { name: '+ Add Block' }).click(); await p.locator('.pn-add-tile', { hasText: 'Files' }).click();
  await p.locator('.pn-org-block input[type="file"]:not([accept="image/*"])').last().setInputFiles('/tmp/pn-doc.pdf'); await p.locator('.pn-file', { hasText: 'pn-doc.pdf' }).first().waitFor({ timeout: 20000 }).catch(() => {});
  check('the PDF shows in the Files block', (await p.locator('.pn-file').allInnerTexts()).some(t => t.includes('pn-doc.pdf')));
  await p.waitForTimeout(2500);
  const usage = await api(`/media/usage?workspace_id=${ws.id}`);
  check('storage usage counts both', usage.used > 1000);
  check('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`${ok.filter(Boolean).length}/${ok.length} passed`); process.exitCode = ok.every(Boolean) ? 0 : 1; await b.close();
})();
