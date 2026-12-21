"""Hardening (security review 2026-12-21, issue #44): the app page can't be framed by other
sites, private files are re-checked on every view (no 7-day cache), invitations whose email
could not be sent say so and give the link, and only the invited email can accept an invitation
to a shared workspace. Run after setup-site.sh; puts its settings back."""
import json, os, re, struct, subprocess, sys, zlib, requests

SITE = 'http://localhost:8099'
B = SITE + '/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
MAIL = ROOT + '/site/wp-content/mail.log'
FAILMU = ROOT + '/site/wp-content/mu-plugins/pronb-test-mail-fail.php'
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)

def php(code):
    path = '/tmp/pronb-hardening.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()

def make_user(login, role):
    out = php(f"""$id = username_exists('{login}') ?: wp_insert_user(['user_login'=>'{login}','user_pass'=>'{login}-pass-123','user_email'=>'{login}@example.test','display_name'=>'{login}','role'=>'{role}']);
list($pw) = WP_Application_Passwords::create_new_application_password($id, ['name'=>'hard-'.wp_generate_password(6,false)]);
echo $id, ' ', $pw;""")
    uid, pw = out.split()[-2:]
    s = requests.Session(); s.auth = (login, pw); s.uid = int(uid)
    return s

def api(u):
    s = requests.Session(); s.auth = (u, C[u]['app'].replace(' ', '')); return s

def png(w, h):
    raw = b''.join(b'\x00' + b'\x10\x80\xf0' * w for _ in range(h))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')

def browser(u):
    b = requests.Session()
    b.post(SITE + '/wp-login.php', data={'log': u, 'pwd': u + '-pass-123', 'wp-submit': 'Log In', 'testcookie': '1'}, cookies={'wordpress_test_cookie': 'WP Cookie check'})
    return b

def last_token():
    lines = [l for l in open(MAIL) if l.strip()]
    m = re.search(r'pronb_invite=([a-f0-9]{64})', json.loads(lines[-1])['message'])
    return m.group(1) if m else ''

OWN = api('owner')
HA = make_user('hard_a', 'pronb_member')
HB = make_user('hard_b', 'pronb_member')
php("update_option('pronb_invite_existing','link');")

# Framing
r = requests.get(SITE + '/pro/')
check('the app page refuses other sites\' frames (CSP frame-ancestors \'self\')', "frame-ancestors 'self'" in r.headers.get('Content-Security-Policy', ''), dict(r.headers))
check('and X-Frame-Options SAMEORIGIN for old browsers', r.headers.get('X-Frame-Options') == 'SAMEORIGIN', r.headers.get('X-Frame-Options'))
r = requests.get(SITE + '/')
check('other pages of the site are left alone', 'frame-ancestors' not in r.headers.get('Content-Security-Policy', '') and not r.headers.get('X-Frame-Options'), dict(r.headers))

# Private files: no 7-day cache, re-checked each time
ws = HA.post(B + '/workspaces/create', json={'name': 'Hardening own'}).json()['id']
HA.post(f'{B}/workspaces/{ws}/users', json={'email': 'hard_b@example.test', 'role': 'viewer'})
tok = last_token()
check('a personal invitation can be accepted', HB.post(f'{B}/invites/{tok}/accept').ok)
f = HA.post(B + '/notes/create', json={'workspace_id': ws, 'title': 'F', 'parent_id': 0}).json()['id']
n = HA.post(B + '/notes/create', json={'workspace_id': ws, 'title': 'Pics', 'parent_id': f}).json()['id']
mid = HA.post(B + '/media', data={'workspace_id': ws, 'note_id': n, 'kind': 'photo'}, files={'file': ('a.png', png(20, 20), 'image/png')}).json()['id']
bb = browser('hard_b')
r = bb.get(f'{SITE}/?pronb_media={mid}')
cc = r.headers.get('Cache-Control', '')
check('files are sent with Cache-Control private, no-cache (no 7 days)', r.ok and 'private' in cc and 'no-cache' in cc and 'max-age=604800' not in cc, cc)
etag = r.headers.get('ETag', '')
r2 = bb.get(f'{SITE}/?pronb_media={mid}', headers={'If-None-Match': etag})
check('an unchanged file answers 304 to a member', etag and r2.status_code == 304, r2.status_code)
uid_b = HB.uid
php(f"$wpdb->delete($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{ws},'user_id'=>{uid_b}]);")
r3 = bb.get(f'{SITE}/?pronb_media={mid}', headers={'If-None-Match': etag})
check('someone removed from the workspace gets nothing, even with the old ETag', r3.status_code in (403, 404) and not r3.content.startswith(b'\x89PNG'), r3.status_code)

# Invitation emails that could not be sent
open(FAILMU, 'w').write("<?php add_filter( 'pre_wp_mail', function () { return false; }, 99 );\n")
try:
    r = HA.post(f'{B}/workspaces/{ws}/users', json={'email': 'hard-unsent@example.test', 'role': 'viewer'})
    j = r.json()
    check('Workspace Access: a failed email says invite_not_sent and gives the link', r.ok and j.get('status') == 'invite_not_sent' and 'pronb_invite=' in j.get('link', ''), r.text)
    lst = HA.get(f'{B}/workspaces/{ws}/invites').json()
    row = [i for i in lst if i['email'] == 'hard-unsent@example.test']
    check('the invitation shows as not sent', row and row[0]['sent'] is False, row)
    check('the link is never part of the invitation list', 'pronb_invite=' not in json.dumps(lst))
    sw = OWN.post(B + '/portal/workspaces', json={'name': 'Hardening shared'}).json()['id']
    r = OWN.post(B + '/portal/invites', json={'emails': ['hard-portal@example.test'], 'workspace_ids': [sw], 'role': 'viewer'})
    res = r.json()['results'][0]
    check('portal invitations say sent: false with the link', res['status'] == 'invited' and res['sent'] is False and 'pronb_invite=' in res.get('link', ''), res)
finally:
    os.remove(FAILMU)
r = OWN.post(f'{B}/portal/invites/{res["id"]}/resend')
check('Resend with email working: sent again, no link', r.ok and r.json()['sent'] is True and 'link' not in r.json(), r.text)
r = HA.post(f'{B}/workspaces/{ws}/users', json={'email': 'hard-ok@example.test', 'role': 'viewer'})
check('a normal invitation still says invite_sent_to_new_user, no link', r.ok and r.json().get('status') == 'invite_sent_to_new_user' and 'link' not in r.json(), r.text)

# Only the invited email can accept an invitation to a shared workspace
OWN.post(B + '/portal/invites', json={'emails': ['hard_a@example.test'], 'workspace_ids': [sw], 'role': 'viewer'})
tok = last_token()
r = HB.post(f'{B}/invites/{tok}/accept')
check('someone else signed in cannot use a forwarded shared invitation (403)', r.status_code == 403 and not php(f"echo (string) pronb_get_stored_workspace_role({sw}, {HB.uid});"), r.text)
r = HA.post(f'{B}/invites/{tok}/accept')
check('the invited email can', r.ok and php(f"echo pronb_get_stored_workspace_role({sw}, {HA.uid});") == 'viewer', r.text)
ws2 = HA.post(B + '/workspaces/create', json={'name': 'Hardening own 2'}).json()['id']
HA.post(f'{B}/workspaces/{ws2}/users', json={'email': 'grandma@example.test', 'role': 'viewer'})
tok = last_token()
r = HB.post(f'{B}/invites/{tok}/accept')
check('a forwarded invitation to someone\'s own workspace still works', r.ok, r.text)
php("update_option('pronb_invite_existing','add');")

failed = results.count(False)
print(f'\n{len(results) - failed}/{len(results)} passed')
sys.exit(1 if failed else 0)
