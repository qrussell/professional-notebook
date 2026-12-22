"""Private Photos and Files (ported from Family Notebook !57): who may upload and see files,
type checks, storage limit, private folder, cleanup, delete with the workspace, Family
Notebook's folder untouched."""
import json, os, subprocess, struct, zlib, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
SITE = 'http://localhost:8099'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
UP = ROOT + '/site/wp-content/uploads'
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
M, V, X, CL2 = [s(u) for u in ['member', 'viewer', 'outsider', 'client2']]
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
def php(code):
    open('/tmp/pronb-md.php', 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', '/tmp/pronb-md.php'], capture_output=True, text=True).stdout.strip()
def png(w, h):
    raw = b''.join(b'\x00' + b'\x10\x80\xf0' * w for _ in range(h))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
# A browser session for ?pronb_media (cookie auth, as in the app)
def browser(u):
    b = requests.Session(); b.post(SITE + '/wp-login.php', data={'log': u, 'pwd': u + '-pass-123', 'wp-submit': 'Log In', 'testcookie': '1'}, cookies={'wordpress_test_cookie': 'WP Cookie check'}); return b
php("delete_option('pronb_media_quota_mb'); delete_option('pronb_media_file_mb');")
WS = M.post(B + '/workspaces/create', json={'name': 'Media own', 'color': '#336699'}).json()['id']
M.post(f'{B}/workspaces/{WS}/users', json={'email': 'viewer@example.test', 'role': 'viewer'})
f = M.post(B + '/notes/create', json={'workspace_id': WS, 'title': 'F', 'parent_id': 0}).json()['id']
N = M.post(B + '/notes/create', json={'workspace_id': WS, 'title': 'House', 'parent_id': f}).json()['id']
up = lambda sess, files, kind='photo', ws=WS: sess.post(B + '/media', data={'workspace_id': ws, 'note_id': N, 'kind': kind}, files=files)

r = up(M, {'file': ('front.png', png(300, 200), 'image/png'), 'thumb': ('t.png', png(60, 40), 'image/png')})
ph = r.json(); check('an Editor uploads a photo with a thumbnail', r.ok and ph.get('w') == 300 and ph.get('thumb') is True, r.text[:200])
r = up(V, {'file': ('v.png', png(10, 10), 'image/png')}); check('a Viewer cannot upload (403)', r.status_code == 403, r.status_code)
r = up(X, {'file': ('x.png', png(10, 10), 'image/png')}); check('a non-member cannot upload (403)', r.status_code == 403, r.status_code)
r = up(M, {'file': ('evil.php', b'<?php echo 1;', 'image/png')}); check('a PHP file is refused', r.status_code == 400, r.status_code)
r = up(M, {'file': ('fake.png', b'<html>not a png</html>', 'image/png')}); check('bytes that are not an image are refused', r.status_code == 400, r.status_code)
r = up(M, {'file': ('doc.pdf', b'%PDF-1.4\n%%EOF', 'application/pdf')}, kind='photo'); check('a PDF is refused as a photo', r.status_code == 400, r.status_code)
r = up(M, {'file': ('doc.pdf', b'%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF', 'application/pdf')}, kind='file'); fl = r.json()
check('a PDF is accepted in a Files block', r.ok and fl.get('mime') == 'application/pdf', r.text[:200])
r = up(M, {'file': ('page.svg', b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'image/svg+xml')}, kind='file'); check('SVG is refused', r.status_code == 400, r.status_code)
rel = php(f"echo get_post_meta({ph['id']},'_pronb_file',true);")
check('stored under uploads/professional-notebook/<workspace>/ with a random name', rel.startswith(f'professional-notebook/{WS}/') and 'front' not in rel, rel)
check('the folder has a deny-all .htaccess and index.php', os.path.exists(UP + '/professional-notebook/.htaccess') and os.path.exists(UP + f'/professional-notebook/{WS}/.htaccess') and 'Require all denied' in open(UP + '/professional-notebook/.htaccess').read())
check('not in the Media Library', php(f"echo get_post_type({ph['id']});") == 'pronb_media')
bm, bv, bx = browser('member'), browser('viewer'), browser('outsider')
r = bm.get(f"{SITE}/?pronb_media={ph['id']}&size=thumb"); check('a member gets the thumbnail', r.ok and r.headers.get('Content-Type') == 'image/png' and 'private' in r.headers.get('Cache-Control', ''), (r.status_code, r.headers.get('Content-Type')))
r = bv.get(f"{SITE}/?pronb_media={ph['id']}"); check('a Viewer can see it', r.ok and r.content[:4] == b'\x89PNG', r.status_code)
r = bx.get(f"{SITE}/?pronb_media={ph['id']}"); check('a non-member gets 404', r.status_code == 404, r.status_code)
r = requests.get(f"{SITE}/?pronb_media={ph['id']}"); check('signed-out visitors get 404', r.status_code == 404, r.status_code)
r = bm.get(f"{SITE}/?pronb_media={fl['id']}&dl=1"); check('a file downloads as an attachment with a locked-down CSP', r.ok and 'attachment' in r.headers.get('Content-Disposition', '') and 'sandbox' in r.headers.get('Content-Security-Policy', ''), r.headers)
other = X.post(B + '/workspaces/create', json={'name': 'Other', 'color': '#111111'}).json()['id']
xo = up(X, {'file': ('x.png', png(20, 20), 'image/png')}, ws=other).json()
r = bm.get(f"{SITE}/?pronb_media={xo['id']}"); check('another workspace\'s photo does not open for a member (404)', r.status_code == 404, r.status_code)
r = M.get(B + '/media/usage', params={'workspace_id': WS}).json(); check('usage shows bytes used and the 1000 MB default limit', r.get('used', 0) > 0 and r.get('quota') == 1000 * 1048576, r)
r = X.get(B + '/media/usage', params={'workspace_id': WS}); check('non-members cannot read usage (403)', r.status_code == 403, r.status_code)
php("update_option('pronb_media_file_mb', 1); update_option('pronb_media_quota_mb', 0);")
r = up(M, {'file': ('big.bin', b'\x89PNG' + b'0' * (1100 * 1024), 'image/png')}); check('a file over the largest-file limit is refused (413)', r.status_code == 413, r.status_code)
php("update_option('pronb_media_file_mb', 15); update_option('pronb_media_quota_mb', 0);")
# Quota: used + new over the limit
php(f"update_post_meta({ph['id']}, '_pronb_size', 2 * 1048576); update_option('pronb_media_quota_mb', 1);")
r = up(M, {'file': ('s.png', png(10, 10), 'image/png')}); check('over the workspace storage limit is refused (413)', r.status_code == 413, r.status_code)
php("delete_option('pronb_media_quota_mb');")
# Cleanup: used by a note keeps it; unused for 30 days deletes it
content = {'tabs': [{'id': 't1', 'title': 'P', 'blocks': [{'id': 'b1', 'type': 'photos', 'title': '', 'items': [{'id': 'i1', 'mediaId': ph['id'], 'caption': 'Front'}]}]}]}
r = M.put(f'{B}/notes/{N}', json={'title': 'House', 'content': content}); check('a note saves a Photos block', r.ok, r.text[:200])
# Storage switch (Settings): off refuses uploads, existing files stay viewable.
php("update_option('pronb_media_enabled', '0');")
r = up(M, {'file': ('off.png', png(10, 10), 'image/png')}); check('with storage off, uploads are refused (403 pronb_media_off)', r.status_code == 403 and r.json().get('code') == 'pronb_media_off', r.text[:200])
check('usage says storage is off', M.get(B + '/media/usage', params={'workspace_id': WS}).json().get('enabled') is False)
check('with storage off, an existing photo still opens', browser('viewer').get(f"{SITE}/?pronb_media={ph['id']}").status_code == 200)
php("delete_option('pronb_media_enabled');")
r = up(M, {'file': ('on.png', png(10, 10), 'image/png')}); check('storage is on by default again', r.ok, r.text[:200])
import time; now = int(time.time())
php(f"pronb_run_media_cleanup({now}); pronb_run_media_cleanup({now + 31*86400});")
check('a photo a note uses is kept', php(f"echo get_post_type({ph['id']});") == 'pronb_media')
check('a file no note uses is deleted after 30 days', php(f"echo get_post_type({fl['id']}) ?: 'gone';") == 'gone')
# Family Notebook's folder is not touched; deleting the workspace deletes files
os.makedirs(UP + '/family-notebook', exist_ok=True); open(UP + '/family-notebook/keep.txt', 'w').write('fn')
M.delete(f'{B}/workspaces/{WS}')
check('a workspace in the trash keeps its files', php(f"echo get_post_type({ph['id']}) ?: 'gone';") == 'pronb_media')
M.delete(f'{B}/trash/workspaces/{WS}')
check('deleting the workspace for good deletes its files and folder', php(f"echo get_post_type({ph['id']}) ?: 'gone';") == 'gone' and not os.path.exists(UP + f'/professional-notebook/{WS}'), '')
check('Family Notebook\'s uploads folder is untouched', os.path.exists(UP + '/family-notebook/keep.txt'))
check('the weekly cleanup is scheduled', php("echo wp_next_scheduled('pronb_media_cleanup') ? 'yes' : 'no';") == 'yes')
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
