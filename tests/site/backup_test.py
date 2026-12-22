"""Full backup (security and gaps review 2026-12-21, gap 3, issue #46): Settings > Export Backup
keeps shared/personal, archived, contact, pictures, comments, private photos and files and the
notebook settings, and Import brings them back (files checked like uploads). Run after
setup-site.sh; puts its settings back."""
import base64, json, os, re, struct, subprocess, zlib, requests

SITE = 'http://localhost:8099'
B = SITE + '/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else str(info)[:400])

def php(code):
    path = '/tmp/pronb-backup.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()

def api(u):
    s = requests.Session(); s.auth = (u, C[u]['app'].replace(' ', '')); return s

def browser(u):
    b = requests.Session()
    b.post(SITE + '/wp-login.php', data={'log': u, 'pwd': u + '-pass-123', 'wp-submit': 'Log In', 'testcookie': '1'}, cookies={'wordpress_test_cookie': 'WP Cookie check'})
    return b

def png(w, h):
    raw = b''.join(b'\x00' + b'\x10\x80\xf0' * w for _ in range(h))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')

def nonces(adm):
    h = adm.get(SITE + '/wp-admin/admin.php?page=professional-notebook').text
    ex = re.search(r'name="action" value="pronb_export_app_data">\s*<input[^>]*name="_wpnonce" value="([0-9a-f]+)"', h)
    im = re.search(r'name="action" value="pronb_import_app_data">\s*<input[^>]*name="_wpnonce" value="([0-9a-f]+)"', h)
    return (ex.group(1) if ex else ''), (im.group(1) if im else '')

def export(adm, ws_ids, files=True, settings=True):
    ex, _ = nonces(adm)
    data = [('action', 'pronb_export_app_data'), ('_wpnonce', ex)] + [('pronb_export_workspaces[]', str(w)) for w in ws_ids]
    if files: data.append(('pronb_export_files', '1'))
    if settings: data.append(('pronb_export_settings', '1'))
    r = adm.post(SITE + '/wp-admin/admin-post.php', data=data)
    try:
        return r.json()
    except Exception:
        return {'_error': r.status_code, '_text': r.text[:300]}

def import_(adm, backup, settings=False):
    _, im = nonces(adm)
    data = {'action': 'pronb_import_app_data', '_wpnonce': im}
    if settings: data['pronb_import_settings'] = '1'
    r = adm.post(SITE + '/wp-admin/admin-post.php', data=data, files={'pronb_import_file': ('backup.json', json.dumps(backup), 'application/json')}, allow_redirects=False)
    return r

def ws_ids_named(name):
    return [int(x) for x in php(f"echo implode(',', $wpdb->get_col($wpdb->prepare('SELECT id FROM '.$wpdb->prefix.'pronb_workspaces WHERE workspace_name = %s ORDER BY id', '{name}')));").split(',') if x]

OWN, CL, MEM = api('owner'), api('client'), api('member')
ADM = browser('admin')
uid = {u: int(php(f"echo get_user_by('login','{u}')->ID;")) for u in ('owner', 'client', 'member', 'admin')}
brand_before = php("echo wp_json_encode(get_option('pronb_brand'));")
try:
    # A shared workspace with a contact, a logo, a client, a photo note and a comment.
    logo = OWN.post(SITE + '/wp-json/wp/v2/media', headers={'Content-Disposition': 'attachment; filename="bk-logo.png"', 'Content-Type': 'image/png'}, data=png(30, 30)).json()['id']
    sw = OWN.post(B + '/workspaces/create', json={'name': 'Backup shared', 'kind': 'shared'}).json()['id']
    r = OWN.patch(f'{B}/portal/workspaces/{sw}', json={'contact': {'person_name': 'Ana', 'phone': '555-0100'}, 'logo_id': logo})
    check('test setup: shared workspace with contact and logo', r.ok, r.text)
    php(f"$wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{sw},'user_id'=>{uid['client']},'app_role'=>'contributor']); pronb_forget_workspace_state({sw});")
    f = OWN.post(B + '/notes/create', json={'workspace_id': sw, 'title': 'Docs', 'parent_id': 0}).json()['id']
    n = OWN.post(B + '/notes/create', json={'workspace_id': sw, 'title': 'House photos', 'parent_id': f}).json()['id']
    ph = OWN.post(B + '/media', data={'workspace_id': sw, 'note_id': n, 'kind': 'photo'}, files={'file': ('front.png', png(40, 20), 'image/png')}).json()
    content = {'tabs': [{'id': 't1', 'title': 'P', 'blocks': [{'id': 'b1', 'type': 'photos', 'title': '', 'items': [{'id': 'i1', 'mediaId': ph['id'], 'caption': 'Front'}]}]}]}
    OWN.put(f'{B}/notes/{n}', json={'content': content})
    c1 = CL.post(f'{B}/notes/{n}/comments', json={'content': 'Lovely front door'}).json()
    OWN.post(f'{B}/notes/{n}/comments', json={'content': 'Thanks!', 'parent': c1.get('id', 0)})
    aw = OWN.post(B + '/workspaces/create', json={'name': 'Backup archived', 'kind': 'shared'}).json()['id']
    OWN.patch(f'{B}/portal/workspaces/{aw}', json={'archived': True})
    pw = MEM.post(B + '/workspaces/create', json={'name': 'Backup personal'}).json()['id']
    tw = MEM.post(B + '/workspaces/create', json={'name': 'Backup trashed'}).json()['id']
    MEM.delete(f'{B}/workspaces/{tw}')
    php(f"$b = get_option('pronb_brand', []); $b['app_name'] = 'Backup Brand'; $b['logo_id'] = {logo}; update_option('pronb_brand', $b);")

    # --- Export ---
    check('only administrators can export', 'Unauthorized' in browser('owner').post(SITE + '/wp-admin/admin-post.php', data={'action': 'pronb_export_app_data', 'pronb_export_workspaces[]': sw}).text)
    d = export(ADM, [sw, aw, pw, tw])
    ws = {w['workspace_name']: w for w in d.get('workspaces', [])}
    check('backup version 2', d.get('version') == '2', d)
    check('workspaces keep shared or personal', ws.get('Backup shared', {}).get('kind') == 'shared' and ws.get('Backup personal', {}).get('kind') == 'personal', ws)
    check('archived, contact and logo are in it', ws.get('Backup archived', {}).get('archived') == 1 and (ws['Backup shared'].get('contact') or {}).get('person_name') == 'Ana' and str(ws['Backup shared'].get('logo_id')) in d.get('images', {}), ws)
    check('a deleted workspace (in the trash) is left out', 'Backup trashed' not in ws)
    check('no join codes in the backup', all('join_code' not in w for w in d['workspaces']))
    check('comments are in it, with their authors\' emails', len([c for c in d.get('comments', []) if c['note_id'] == n]) == 2 and any(c['email'] == 'client@example.test' for c in d['comments']), d.get('comments'))
    check('private photos are in it', any(m['old_id'] == ph['id'] and m['file'] and m['file']['data'] for m in d.get('media', [])), [ {k: v for k, v in m.items() if k != 'file'} for m in d.get('media', [])])
    check('settings are in it (brand with its logo picture)', d.get('settings', {}).get('brand', {}).get('app_name') == 'Backup Brand' and str(d['settings']['brand'].get('logo_id')) in d['images'], d.get('settings'))
    check('never the license, owner or delete setting', not any(k in d.get('settings', {}) for k in ('license', 'owner_user_id', 'delete_data')))
    d2 = export(ADM, [sw], files=False, settings=False)
    check('photos and files and settings can be left out', d2.get('media') == [] and 'settings' not in d2, (d2.get('media'), list(d2)))

    # --- Import ---
    php("$b = get_option('pronb_brand', []); $b['app_name'] = 'Changed'; update_option('pronb_brand', $b);")
    keep = {k: d[k] for k in d}
    keep['workspaces'] = [w for w in d['workspaces'] if w['workspace_name'] != 'Backup archived']
    r = import_(ADM, keep)
    check('import without "Restore settings" leaves the settings alone', r.status_code in (302, 303) and 'Changed' in php("echo get_option('pronb_brand')['app_name'];"), (r.status_code, r.text[:200]))
    new_sw = ws_ids_named('Backup shared')[-1]
    new_pw = ws_ids_named('Backup personal')[-1]
    row = json.loads(php(f"echo wp_json_encode($wpdb->get_row('SELECT kind, archived, contact, logo_id FROM '.$wpdb->prefix.'pronb_workspaces WHERE id={new_sw}'));"))
    check('the imported shared workspace is shared again', new_sw != sw and row['kind'] == 'shared', row)
    check('with its contact and its logo (a new picture in the media library)', json.loads(row['contact'] or '{}').get('phone') == '555-0100' and int(row['logo_id']) not in (0, logo) and php(f"echo wp_attachment_is_image({row['logo_id']}) ? 'y' : 'n';") == 'y', row)
    roles = json.loads(php(f"echo wp_json_encode($wpdb->get_results('SELECT user_id, app_role FROM '.$wpdb->prefix.'pronb_workspace_members WHERE workspace_id={new_sw}', ARRAY_A));"))
    check('the notebook owner owns it and the client keeps their role', {(int(x['user_id']), x['app_role']) for x in roles} >= {(uid['owner'], 'owner'), (uid['client'], 'contributor')}, roles)
    proles = json.loads(php(f"echo wp_json_encode($wpdb->get_results('SELECT user_id, app_role FROM '.$wpdb->prefix.'pronb_workspace_members WHERE workspace_id={new_pw}', ARRAY_A));"))
    check('a personal workspace keeps its own owner', (uid['member'], 'owner') in {(int(x['user_id']), x['app_role']) for x in proles} and php(f"echo $wpdb->get_var('SELECT kind FROM '.$wpdb->prefix.'pronb_workspaces WHERE id={new_pw}');") == 'personal', proles)
    notes = {x['title']: x for x in CL.get(f'{B}/notes?workspace_id={new_sw}').json()}
    new_n = int(notes.get('House photos', {}).get('id', 0))
    check('the client sees the imported notes', new_n and new_n != n, list(notes))
    cm = CL.get(f'{B}/notes/{new_n}/comments').json()
    cms = cm if isinstance(cm, list) else cm.get('comments', [])
    check('comments come back with their authors', len(cms) == 2 and {int(x.get('author_id') or 0) for x in cms} == {uid['client'], uid['owner']}, cm)
    body = CL.get(f'{B}/notes/{new_n}').json()
    mid = body['content']['tabs'][0]['blocks'][0]['items'][0]['mediaId'] if body.get('content') else 0
    check('the photo block points at a new copy of the photo', mid and int(mid) != ph['id'] and php(f"echo get_post_meta({mid}, '_pronb_workspace_id', true);") == str(new_sw), (mid, body.get('content')))
    img = browser('client').get(f'{SITE}/?pronb_media={mid}')
    check('the client can open the restored photo', img.ok and img.content.startswith(b'\x89PNG'), img.status_code)
    path = php(f"echo get_post_meta({mid}, '_pronb_file', true);")
    check('stored in the private folder under a random name', re.match(rf'^professional-notebook/{new_sw}/[A-Za-z0-9]{{32}}\.png$', path), path)

    r = import_(ADM, {'version': '2', 'workspaces': [{'id': 1, 'workspace_name': 'Backup only settings', 'theme_color': '#123456'}], 'settings': d['settings'], 'images': d['images']}, settings=True)
    br = json.loads(php("echo wp_json_encode(get_option('pronb_brand'));"))
    check('with "Restore settings" the brand comes back, logo as a new picture', br.get('app_name') == 'Backup Brand' and int(br.get('logo_id', 0)) not in (0, logo) and php(f"echo wp_attachment_is_image({int(br.get('logo_id', 0))}) ? 'y' : 'n';") == 'y', br)

    # --- Hostile files ---
    evil = {'version': '2', 'workspaces': [{'id': 9, 'workspace_name': 'Backup evil', 'theme_color': '#000000', 'kind': 'personal', 'logo_id': 77}],
            'images': {'77': {'name': 'x.svg', 'mime': 'image/svg+xml', 'data': base64.b64encode(b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>').decode()}},
            'notes': [{'old_id': 5, 'title': 'E', 'content': '[]', 'parent_id': 0, 'workspace_id': 9}],
            'media': [{'old_id': 1, 'workspace_id': 9, 'note_id': 5, 'name': 'shell.php', 'file': {'name': 'shell.php', 'data': base64.b64encode(b'<?php echo 1;').decode()}},
                      {'old_id': 2, 'workspace_id': 9, 'note_id': 5, 'name': 'fake.png', 'file': {'name': 'fake.png', 'data': base64.b64encode(b'<?php system($_GET[1]);').decode()}},
                      {'old_id': 3, 'workspace_id': 9, 'note_id': 5, 'name': '../../x.png', 'file': {'name': '../../x.png', 'data': base64.b64encode(png(5, 5)).decode()}}]}
    r = import_(ADM, evil)
    ew = ws_ids_named('Backup evil')[-1]
    files = php(f"echo implode(',', array_map(function($p){{return get_post_meta($p,'_pronb_file',true);}}, get_posts(['post_type'=>'pronb_media','posts_per_page'=>-1,'fields'=>'ids','meta_key'=>'_pronb_workspace_id','meta_value'=>{ew}])));")
    check('PHP files and fake images are refused, a real image with a path in its name is kept under a random name', files.count(',') == 0 and re.match(rf'^professional-notebook/{ew}/[A-Za-z0-9]{{32}}\.png$', files or ''), files)
    up = ROOT + '/site/wp-content/uploads'
    check('nothing written outside the private folder', not os.path.exists(up + '/x.png') and not os.path.exists(ROOT + '/site/wp-content/x.png') and not any(f.endswith('.php') and f != 'index.php' for _, _, fs in os.walk(up + '/professional-notebook') for f in fs))
    check('an SVG logo is refused', php(f"echo (int) $wpdb->get_var('SELECT logo_id FROM '.$wpdb->prefix.'pronb_workspaces WHERE id={ew}');") == '0')

    v1 = {'version': '1.0.0', 'workspaces': [{'id': 3, 'workspace_name': 'Backup v1', 'theme_color': '#00aa00', 'join_code': 'X'}], 'members': [], 'notes': [{'old_id': 1, 'title': 'Old', 'content': '[]', 'parent_id': 0, 'workspace_id': 3}], 'templates': []}
    r = import_(ADM, v1)
    v1w = ws_ids_named('Backup v1')[-1] if ws_ids_named('Backup v1') else 0
    check('a version 1 backup still imports (personal, owned by whoever imports)', v1w and php(f"echo $wpdb->get_var('SELECT kind FROM '.$wpdb->prefix.'pronb_workspaces WHERE id={v1w}'), ' ', $wpdb->get_var('SELECT user_id FROM '.$wpdb->prefix.'pronb_workspace_members WHERE workspace_id={v1w} AND app_role=\"owner\"');") == f"personal {uid['admin']}")
finally:
    php(f"update_option('pronb_brand', json_decode('{brand_before}', true) ?: []);")
    for name in ('Backup shared', 'Backup archived', 'Backup personal', 'Backup only settings', 'Backup evil', 'Backup v1'):
        for w in ws_ids_named(name):
            php(f"pronb_delete_workspace_everything({w});")

print(f'{sum(results)}/{len(results)} passed')
raise SystemExit(0 if all(results) else 1)
