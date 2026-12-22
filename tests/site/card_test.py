"""Workspace card (ported from Family Notebook !55) with Professional Notebook's additions:
contact card and portal logo on shared workspaces, member list limited for clients."""
import json, os, subprocess, base64, struct, zlib, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
OWN, STF, M, V, X, CL, CL2 = [s(u) for u in ['owner', 'staff', 'member', 'viewer', 'outsider', 'client', 'client2']]
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
def php(code):
    open('/tmp/pronb-cd.php', 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', '/tmp/pronb-cd.php'], capture_output=True, text=True).stdout.strip()
def png(w, h):
    raw = b''.join(b'\x00' + b'\xff\x00\x00' * w for _ in range(h))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
def add(sess, ws, user, role):
    r = sess.post(f'{B}/workspaces/{ws}/users', json={'email': f'{user}@example.test', 'role': role})
    if not r.ok: php(f"$wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{ws},'user_id'=>{C[user]['id']},'app_role'=>'{role}']);")

# Personal workspace: Family Notebook behaviour
PE = M.post(B + '/workspaces/create', json={'name': 'Card own', 'color': '#336699'}).json()['id']
add(M, PE, 'viewer', 'viewer')
f = M.post(B + '/notes/create', json={'workspace_id': PE, 'title': 'F', 'parent_id': 0}).json()['id']
n1 = M.post(B + '/notes/create', json={'workspace_id': PE, 'title': 'Wifi', 'parent_id': f}).json()['id']
c = M.get(f'{B}/workspaces/{PE}/card').json()
check('a new card is empty, with members, no contact in own workspaces', c.get('logo') == '' and c.get('pinned') == [] and len(c.get('members', [])) == 2 and c.get('contact') is None, c)
r = M.put(f'{B}/workspaces/{PE}/card', json={'logo': '🏠', 'about': '<b>Our</b> place', 'pinned': [n1, f, 999999, n1]}).json()
check('owner saves emoji, about (plain) and pins (notes only, no duplicates)', r.get('logo') == '🏠' and r.get('about') == 'Our place' and [p['id'] for p in r.get('pinned', [])] == [n1], r)
r = V.put(f'{B}/workspaces/{PE}/card', json={'about': 'x'}); check('a Viewer cannot change the card (403)', r.status_code == 403, r.status_code)
r = X.get(f'{B}/workspaces/{PE}/card'); check('outsiders cannot read the card (403)', r.status_code == 403, r.status_code)
check('a Viewer of an own workspace sees all members', len(V.get(f'{B}/workspaces/{PE}/card').json()['members']) == 2)
good = 'data:image/png;base64,' + base64.b64encode(png(64, 64)).decode()
r = M.put(f'{B}/workspaces/{PE}/card', json={'logo': good}); check('a small PNG logo is kept', r.ok and r.json()['logo'].startswith('data:image/png;base64,'), r.text[:200])
check('the logo shows on the workspace list', next(w for w in M.get(B + '/workspaces').json() if w['id'] == PE).get('logo', '').startswith('data:image/png'))
r = M.put(f'{B}/workspaces/{PE}/card', json={'logo': 'data:image/svg+xml;base64,' + base64.b64encode(b'<svg onload=alert(1)>').decode()}); check('SVG logos are refused (400)', r.status_code == 400, r.status_code)
r = M.put(f'{B}/workspaces/{PE}/card', json={'logo': 'data:image/png;base64,' + base64.b64encode(b'<?php echo 1;').decode()}); check('bytes that are not a PNG are refused (400)', r.status_code == 400, r.status_code)
r = M.put(f'{B}/workspaces/{PE}/card', json={'logo': 'data:image/png;base64,' + base64.b64encode(png(800, 10)).decode()}); check('pictures over 512 px are refused (400)', r.status_code == 400, r.status_code)
# Pinned notes from another workspace are dropped
other = X.post(B + '/workspaces/create', json={'name': 'X', 'color': '#111111'}).json()['id']
xf = X.post(B + '/notes/create', json={'workspace_id': other, 'title': 'F', 'parent_id': 0}).json()['id']
xn = X.post(B + '/notes/create', json={'workspace_id': other, 'title': 'Secret', 'parent_id': xf}).json()['id']
r = M.put(f'{B}/workspaces/{PE}/card', json={'pinned': [xn, n1]}).json(); check('notes of another workspace cannot be pinned', [p['id'] for p in r['pinned']] == [n1], r['pinned'])

# Shared workspace: contact card, portal logo, limited member list
SH = OWN.post(B + '/workspaces/create', json={'name': 'Card shared', 'color': '#0f766e', 'kind': 'shared'}).json()['id']
add(OWN, SH, 'staff', 'organizer'); add(OWN, SH, 'client', 'viewer'); add(OWN, SH, 'client2', 'contributor')
php("$b=get_option('pronb_business',[]); $b['business_name']='Smith Realty'; $b['person_name']='Sam Smith'; $b['phone']='555-0100'; update_option('pronb_business',$b);")
c = CL.get(f'{B}/workspaces/{SH}/card').json()
check('a shared workspace shows the business profile as its contact', (c.get('contact') or {}).get('person_name') == 'Sam Smith' and (c.get('contact') or {}).get('phone') == '555-0100', c.get('contact'))
check('the contact card has no internal ids', 'photo_id' not in (c.get('contact') or {}), c.get('contact'))
names = [m['id'] for m in c['members']]
check('a client sees the business side only, not other clients', C['owner']['id'] in names and C['staff']['id'] in names and C['client2']['id'] not in names and C['client']['id'] not in names, names)
check('a Manager sees every member', len(STF.get(f'{B}/workspaces/{SH}/card').json()['members']) == 4)
r = OWN.patch(f'{B}/portal/workspaces/{SH}', json={'contact': {'person_name': 'Pat Lee', 'title': 'Agent', 'email': 'pat@example.test'}})
c = CL.get(f'{B}/workspaces/{SH}/card').json()
check('the workspace\'s own contact (from the portal) wins over the business profile', r.ok and (c.get('contact') or {}).get('person_name') == 'Pat Lee', (r.status_code, c.get('contact')))
att = php("$id=wp_insert_attachment(['post_mime_type'=>'image/png','post_title'=>'l','post_status'=>'inherit','post_author'=>%d], false); echo $id;" % C['owner']['id'])
php(f"$wpdb->update($wpdb->prefix.'pronb_workspaces',['logo_id'=>{att}],['id'=>{SH}]); update_post_meta({att},'_wp_attached_file','2026/12/l.png'); update_post_meta({att},'_wp_attachment_metadata',['width'=>64,'height'=>64,'file'=>'2026/12/l.png','sizes'=>[]]);")
c = CL.get(f'{B}/workspaces/{SH}/card').json()
check('a shared workspace without a card logo uses the portal logo', c.get('logo') == '' and c.get('brand_logo', '').endswith('l.png'), c.get('brand_logo'))
check('the portal logo shows on clients\' workspace tiles', next(w for w in CL.get(B + '/workspaces').json() if w['id'] == SH).get('logo', '').endswith('l.png'))
r = STF.put(f'{B}/workspaces/{SH}/card', json={'about': 'Your closing'}); check('a Manager (staff) edits the shared card', r.ok and r.json()['about'] == 'Your closing', r.text[:200])
r = CL2.put(f'{B}/workspaces/{SH}/card', json={'about': 'x'}); check('a Contributor cannot (403)', r.status_code == 403, r.status_code)

# Delete and uninstall housekeeping
M.delete(f'{B}/workspaces/{PE}')
check('a workspace in the trash keeps its card', php(f"echo get_option('pronb_ws_card_{PE}') === false ? 'gone' : 'kept';") == 'kept')
M.delete(f'{B}/trash/workspaces/{PE}')
check('deleting a workspace for good deletes its card', php(f"echo get_option('pronb_ws_card_{PE}') === false ? 'gone' : 'kept';") == 'gone')
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
