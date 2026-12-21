"""Phone-first server parts (1.0.0): extra fields on the workspace list (who it's from,
clients, invitations waiting, last change), the shared workspace's cover on its card, the
first data written into the app page (no REST call needed for the first screen) and the
list of on-demand app files."""
import json, os, re, subprocess, requests
SITE = 'http://localhost:8099'
B = SITE + '/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
OWN, STF, M, V, X, CL, CL2 = [s(u) for u in ['owner', 'staff', 'member', 'viewer', 'outsider', 'client', 'client2']]
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
def php(code):
    open('/tmp/pronb-phone.php', 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', '/tmp/pronb-phone.php'], capture_output=True, text=True).stdout.strip()
def add(ws, user, role):
    php(f"$wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{ws},'user_id'=>{C[user]['id']},'app_role'=>'{role}']);")
def row(sess, ws):
    return next((w for w in sess.get(B + '/workspaces').json() if int(w['id']) == ws), None)

# A shared workspace with two clients and one invitation waiting
SH = OWN.post(B + '/workspaces/create', json={'name': 'Phone shared </script><b>x</b>', 'color': '#0f766e', 'kind': 'shared'}).json()['id']
add(SH, 'staff', 'organizer'); add(SH, 'client', 'viewer'); add(SH, 'client2', 'contributor')
r = OWN.post(B + '/portal/invites', json={'emails': ['waiting-phone@example.test'], 'workspace_ids': [SH], 'role': 'viewer'})
check('an invitation can be sent for the test', r.ok, r.text[:200])
f = OWN.post(B + '/notes/create', json={'workspace_id': SH, 'title': 'F', 'parent_id': 0}).json()['id']

o = row(OWN, SH)
check('owner: shared tile counts clients and waiting invitations', o and o.get('clients') == 2 and o.get('invites') == 1, o)
check('owner: last change is an ISO time', o and re.match(r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d', o.get('changed', '')), o and o.get('changed'))
st = row(STF, SH)
check('a Manager also sees clients and invitations', st and st.get('clients') == 2 and st.get('invites') == 1, st)
c = row(CL, SH)
check('a client sees when it changed', c and c.get('changed') == o.get('changed'), c)
check('a client gets no member, client or invitation counts', c and not any(k in c for k in ('people', 'clients', 'invites')), c)
c2 = row(CL2, SH)
check('a Contributor client gets no counts either', c2 and not any(k in c2 for k in ('people', 'clients', 'invites')), c2)

# Personal workspaces
PE = M.post(B + '/workspaces/create', json={'name': 'Phone own', 'color': '#336699'}).json()['id']
add(PE, 'viewer', 'viewer')
m = row(M, PE)
check('own workspace: people count, no clients, invites 0', m and m.get('people') == 2 and 'clients' not in m and m.get('invites') == 0 and 'owner_name' not in m, m)
v = row(V, PE)
check("someone else's workspace says whose it is", v and v.get('owner_name') == php("echo get_userdata(%d)->display_name;" % C['member']['id']), v)
check('a Viewer of a personal workspace sees no invitation count', v and 'invites' not in v, v)
check('outsiders do not get the workspace at all', row(X, SH) is None and row(X, PE) is None)

# Cover picture on the shared workspace card
# A small PNG written here (no GD needed on the test machine), added as the owner's upload.
import struct, zlib
def png(w, h):
    raw = b''.join(b'\x00' + b'\x22\x88\x66' * w for _ in range(h))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
updir = php("echo wp_upload_dir()['path'];")
os.makedirs(updir, exist_ok=True)
open(updir + '/phone-cover.png', 'wb').write(png(40, 20))
att = php("""$f = wp_upload_dir()['path'].'/phone-cover.png';
$id = wp_insert_attachment(['post_mime_type'=>'image/png','post_title'=>'cover','post_status'=>'inherit','post_author'=>%d], $f);
wp_update_attachment_metadata($id, ['width'=>40,'height'=>20,'file'=>_wp_relative_upload_path($f),'sizes'=>[]]); echo $id;""" % C['owner']['id'])
r = OWN.patch(f'{B}/portal/workspaces/{SH}', json={'cover_id': int(att or 0)})
card = CL.get(f'{B}/workspaces/{SH}/card').json()
check('the shared card carries its cover picture', r.ok and str(card.get('cover', '')).startswith('http') and 'phone-cover' in card.get('cover', ''), (r.status_code, r.text[:150], card.get('cover')))
pc = M.get(f'{B}/workspaces/{PE}/card').json()
check('personal workspaces have no cover', pc.get('cover') == '', pc.get('cover'))

# First data in the page
def page_html(user, password):
    sess = requests.Session()
    sess.post(SITE + '/wp-login.php', data={'log': user, 'pwd': password, 'wp-submit': 'Log In', 'testcookie': '1'}, cookies={'wordpress_test_cookie': 'WP Cookie check'}, allow_redirects=False)
    return sess.get(SITE + '/pro/').text
html = page_html('client', 'client-pass-123')
mm = re.search(r'window\.pronbPreload = (\{.*?\});\s*\n', html)
check('the app page carries the first data for signed-in people', mm is not None, html[:300])
pre = json.loads(mm.group(1)) if mm else {}
check('preloaded /me is the signed-in person', (pre.get('me') or {}).get('id') == C['client']['id'], pre.get('me'))
ids = sorted(int(w['id']) for w in (pre.get('workspaces') or []))
check('preloaded /workspaces matches the REST answer', ids == sorted(int(w['id']) for w in CL.get(B + '/workspaces').json()), ids)
check('preloaded /home is there', isinstance(pre.get('home'), dict), pre.get('home'))
seg = html.split('window.pronbPreload = ', 1)[1].split('</script>', 1)[0] if mm else ''
check('preloaded data has no raw < or > (cannot end the inline script)', seg and '<' not in seg and '>' not in seg, seg[:200])
anon = requests.get(SITE + '/pro/').text
check('signed-out visitors get no preload', 'pronbPreload' not in anon)

# On-demand app files
cfg = re.search(r'var pronbAppConfig = (\{.*?\});', html)
conf = json.loads(cfg.group(1)) if cfg else {}
chunks = conf.get('chunks') or []
check('the app config names the build folder', str(conf.get('buildUrl', '')).endswith('/professional-notebook/build/'), conf.get('buildUrl'))
check('the app config lists the on-demand files', any('portal.' in c for c in chunks) and any('note-editor.' in c for c in chunks) and not any(c.endswith('/index.js') for c in chunks), chunks)
check('every listed file is served', chunks and all(requests.get(c).status_code == 200 for c in chunks), chunks)

print(f'{sum(results)}/{len(results)} passed')
raise SystemExit(0 if all(results) else 1)
