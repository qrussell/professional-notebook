"""Limits for clients' own workspaces and the visitor address behind a proxy (security review
2026-12-21, issue #42): owner-only setting, workspaces per client, invitations a day, invitations
off (also invite links), fixed subject line, storage per client and per site, staff and the owner
never limited, pronb_client_ip with Cloudflare / X-Forwarded-For. Run after setup-site.sh; puts
the settings back."""
import json, os, struct, subprocess, sys, zlib, requests

SITE = 'http://localhost:8099'
B = SITE + '/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
MAIL = ROOT + '/site/wp-content/mail.log'
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)

def php(code):
    path = '/tmp/pronb-limits.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()

def make_user(login, role):
    out = php(f"""$id = username_exists('{login}') ?: wp_insert_user(['user_login'=>'{login}','user_pass'=>'{login}-pass-123','user_email'=>'{login}@example.test','display_name'=>'{login}','role'=>'{role}']);
list($pw) = WP_Application_Passwords::create_new_application_password($id, ['name'=>'limits-'.wp_generate_password(6,false)]);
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

def mails():
    try:
        return [json.loads(l) for l in open(MAIL) if l.strip()]
    except FileNotFoundError:
        return []

OWN, STAFF = api('owner'), api('staff')
CL = make_user('lim_client', 'pronb_member')
CL2 = make_user('lim_client2', 'pronb_member')
SAVED = php("echo base64_encode(serialize(get_option('pronb_client_limits', null)));")
php("delete_option('pronb_client_limits'); delete_option('pronb_proxy_header'); delete_option('pronb_media_quota_mb');")

# Owner-only setting with defaults
r = OWN.get(B + '/portal/client-limits')
check('the owner reads the defaults (invite on, 10 workspaces, 50 a day, 1000 MB, no site limit)',
      r.ok and r.json() == {'invite': True, 'workspaces': 10, 'invites_day': 50, 'storage_mb': 1000, 'site_storage_mb': 0}, r.text)
check('staff cannot read or change them (403)', STAFF.get(B + '/portal/client-limits').status_code == 403
      and STAFF.post(B + '/portal/client-limits', json={'workspaces': 0}).status_code == 403)
check('a client cannot change them (403)', CL.post(B + '/portal/client-limits', json={'invite': False}).status_code == 403)
r = OWN.post(B + '/portal/client-limits', json={'workspaces': 2, 'invites_day': 3, 'storage_mb': 'lots', 'evil': '<b>'})
check('the owner saves them; bad values cleaned, unknown keys dropped',
      r.ok and r.json() == {'invite': True, 'workspaces': 2, 'invites_day': 3, 'storage_mb': 0, 'site_storage_mb': 0}, r.text)

# Workspaces per client
made = [CL.post(B + '/workspaces/create', json={'name': f'Own {i}'}) for i in range(3)]
check('a client creates up to the limit of own workspaces', made[0].ok and made[1].ok, [m.status_code for m in made])
check('one more is refused (403 pronb_limit_workspaces)', made[2].status_code == 403 and made[2].json().get('code') == 'pronb_limit_workspaces', made[2].text)
staff_ws = [STAFF.post(B + '/workspaces/create', json={'name': f'Staff own {i}'}) for i in range(3)]
check('staff are not limited', all(m.ok for m in staff_ws), [m.status_code for m in staff_ws])
sh = OWN.post(B + '/workspaces/create', json={'name': 'Owner shared', 'kind': 'shared'})
check('the owner is not limited either', sh.ok, sh.status_code)
WS = made[0].json()['id']

# Invitations a day + fixed subject line
open(MAIL, 'a').close(); before = len(mails())
sent = [CL.post(f'{B}/workspaces/{WS}/users', json={'email': f'lim-new{i}@example.test', 'role': 'viewer'}) for i in range(4)]
check('a client sends invitations up to the daily limit', all(s.ok for s in sent[:3]), [s.status_code for s in sent])
check('the next one is refused (429)', sent[3].status_code == 429, sent[3].text)
new = mails()[before:]
app = php("echo pronb_app_name();")
check('the subject names only the app, not the client\'s workspace name',
      len(new) == 3 and all(m['subject'] == f'You are invited to {app}' for m in new) and not any('Own 0' in m['subject'] for m in new),
      [m['subject'] for m in new])
SW = sh.json()['id']
before = len(mails())
r = OWN.post(f'{B}/workspaces/{SW}/users', json={'email': 'lim-biz@example.test', 'role': 'viewer'})
m = mails()[before:]
check('invitations to shared workspaces keep the workspace in the subject', r.ok and m and 'Owner shared' in m[-1]['subject'], (r.status_code, m))
php(f"delete_transient('pronb_rl_' . md5('invite-day-{CL.uid}'));")

# Invitations off
php("update_option('pronb_join_links', []);")
r = CL.put(f'{B}/workspaces/{WS}/invite', json={'enabled': True})
check('with invitations on, the client turns on the invite link', r.ok and r.json().get('enabled'), r.text)
code = r.json().get('code') or php(f"echo $wpdb->get_var('SELECT join_code FROM '.$wpdb->prefix.'pronb_workspaces WHERE id={WS}');")
OWN.post(B + '/portal/client-limits', json={'invite': False})
r = CL.post(f'{B}/workspaces/{WS}/users', json={'email': 'lim-off@example.test', 'role': 'viewer'})
check('invitations off: a client cannot invite to own workspaces (403 pronb_invites_off)', r.status_code == 403 and r.json().get('code') == 'pronb_invites_off', r.text)
r = CL.put(f'{B}/workspaces/{made[1].json()["id"]}/invite', json={'enabled': True})
check('nor turn on an invite link (403)', r.status_code == 403, r.text)
r = CL2.post(B + '/join', json={'code': code})
check('a link turned on before no longer lets people join', not r.ok and not php(f"echo (string) pronb_get_stored_workspace_role({WS}, {CL2.uid});"), r.text)
r = STAFF.post(f'{B}/workspaces/{staff_ws[0].json()["id"]}/users', json={'email': 'lim-staffinv@example.test', 'role': 'viewer'})
check('staff can still invite to their own workspaces', r.ok, r.text)
r = OWN.post(f'{B}/workspaces/{SW}/users', json={'email': 'lim-biz2@example.test', 'role': 'viewer'})
check('the business still invites to shared workspaces', r.ok, r.text)
OWN.post(B + '/portal/client-limits', json={'invite': True})
r = CL2.post(B + '/join', json={'code': code})
check('invitations on again: the link works', r.ok, r.text)

# Storage per client (all own workspaces together) and for the site
fid = CL.post(B + '/notes/create', json={'workspace_id': WS, 'title': 'F', 'parent_id': 0}).json()['id']
N = CL.post(B + '/notes/create', json={'workspace_id': WS, 'title': 'Pics', 'parent_id': fid}).json()['id']
up = lambda s, ws, note: s.post(B + '/media', data={'workspace_id': ws, 'note_id': note, 'kind': 'photo'}, files={'file': ('a.png', png(40, 40), 'image/png')})
OWN.post(B + '/portal/client-limits', json={'storage_mb': 1})
r = up(CL, WS, N)
check('a client uploads while under their storage', r.ok, r.text)
WS2 = made[1].json()['id']
php(f"$p = wp_insert_post(['post_type'=>'pronb_media','post_status'=>'private','post_title'=>'big']); update_post_meta($p,'_pronb_workspace_id','{WS2}'); update_post_meta($p,'_pronb_size', 2*MB_IN_BYTES);")
r = up(CL, WS, N)
check('files in the client\'s other workspace count too: upload refused (413)', r.status_code == 413 and r.json().get('code') == 'pronb_quota', r.text)
sf = OWN.post(B + '/notes/create', json={'workspace_id': SW, 'title': 'F', 'parent_id': 0}).json()['id']
SN = OWN.post(B + '/notes/create', json={'workspace_id': SW, 'title': 'Pics', 'parent_id': sf}).json()['id']
r = up(OWN, SW, SN)
check('shared workspaces are not held to the client limit', r.ok, r.text)
OWN.post(B + '/portal/client-limits', json={'storage_mb': 0, 'site_storage_mb': 1})
r = up(OWN, SW, SN)
check('the whole-site limit stops every upload, the business\'s too (413)', r.status_code == 413, r.text)
php(f"foreach (get_posts(['post_type'=>'pronb_media','post_status'=>'any','title'=>'big','numberposts'=>-1]) as $p) wp_delete_post($p->ID, true);")
OWN.post(B + '/portal/client-limits', json={'storage_mb': 1000, 'site_storage_mb': 0})

# Visitor address behind a proxy (S8)
ip = lambda mode, extra: php(f"update_option('pronb_proxy_header','{mode}'); $_SERVER['REMOTE_ADDR']='10.0.0.5'; {extra} echo pronb_client_ip();")
check('by default forwarded headers are ignored', ip('', "$_SERVER['HTTP_CF_CONNECTING_IP']='203.0.113.9'; $_SERVER['HTTP_X_FORWARDED_FOR']='198.51.100.1';") == '10.0.0.5')
check('behind Cloudflare: CF-Connecting-IP', ip('cloudflare', "$_SERVER['HTTP_CF_CONNECTING_IP']='203.0.113.9';") == '203.0.113.9')
check('behind another proxy: the last X-Forwarded-For entry', ip('forwarded', "$_SERVER['HTTP_X_FORWARDED_FOR']='1.2.3.4, 198.51.100.1';") == '198.51.100.1')
check('a header that is not an address falls back to REMOTE_ADDR', ip('cloudflare', "$_SERVER['HTTP_CF_CONNECTING_IP']='<script>';") == '10.0.0.5')
check('the setting only takes the three values', php("echo pronb_sanitize_proxy_header('evil') . '|' . pronb_sanitize_proxy_header('cloudflare');") == '|cloudflare')
# Put back the test site's own limits (setup.php turns them off for the other suites).
php(f"delete_option('pronb_proxy_header'); $v = unserialize(base64_decode('{SAVED}')); if (null === $v) delete_option('pronb_client_limits'); else update_option('pronb_client_limits', $v);")

failed = results.count(False)
print(f'\n{len(results) - failed}/{len(results)} passed')
sys.exit(1 if failed else 0)
