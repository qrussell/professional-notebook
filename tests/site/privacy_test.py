"""Client privacy self-service (#50): Download my data (zip with data.json and the person's own
files, only their data), Delete my account (owner, staff and administrators refused; link by
email, single use, expires; own workspaces deleted or handed over; notes made in workspaces that
live on are kept and handed to the workspace owner; comments lose the name; erasers run), and
the suggested privacy policy text. Run after setup-site.sh; makes its own throwaway accounts."""
import json, os, re, subprocess, requests, zipfile, io, time

ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(ROOT + '/creds.json'))
U = 'http://localhost:8099'
B = U + '/wp-json/professional-notebook/v1'
MAIL = ROOT + '/site/wp-content/mail.log'
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else str(info)[:300])
def php(code):
    path = '/tmp/pronb-privacy-test.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()
def php_admin(code):
    path = '/tmp/pronb-privacy-admin.php'
    open(path, 'w').write("<?php define('WP_ADMIN', true); $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/wp-admin/'; require '%s/site/wp-load.php'; require_once ABSPATH . 'wp-admin/includes/admin.php'; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()
def s(u, pw=None):
    r = requests.Session(); r.auth = (u, pw or C[u]['app'].replace(' ', '')); return r
def make_user(login):
    out = php(f"""$id = wp_insert_user(['user_login'=>'{login}','user_pass'=>'{login}-pass-123','user_email'=>'{login}@example.test','display_name'=>'{login.title()}','role'=>'pronb_member']);
list($pw) = WP_Application_Passwords::create_new_application_password($id, ['name'=>'privacy']); echo $id . '|' . $pw;""")
    uid, pw = out.split('|'); sess = s(login, pw); sess.uid = int(uid); return sess
def last_mail_link(to):
    text = open(MAIL).read() if os.path.exists(MAIL) else ''
    links = re.findall(r'pronb_delete=([0-9a-f]{64})', text)
    return links[-1] if links else ''

stamp = str(int(time.time()))[-6:]
O, ST, A = s('owner'), s('staff'), s('admin')
X = make_user('px' + stamp)        # the person who deletes their account
Y = make_user('py' + stamp)        # a member of X's workspace
Z = make_user('pz' + stamp)        # someone else, whose data must not leak

# Data to export and delete.
lone = X.post(B + '/workspaces/create', json={'name': 'Lone ' + stamp}).json()['id']
lnote = X.post(B + '/notes/create', json={'workspace_id': lone, 'title': 'My diary'}).json()['id']
shared_home = X.post(B + '/workspaces/create', json={'name': 'Family ' + stamp}).json()['id']
X.post(f'{B}/workspaces/{shared_home}/users', json={'email': Y.auth[0] + '@example.test', 'role': 'user'})
kept_note = X.post(B + '/notes/create', json={'workspace_id': shared_home, 'title': 'Shopping'}).json()['id']
S = O.post(B + '/portal/workspaces', json={'name': 'Biz ' + stamp, 'color': '#123456', 'pack': 'none', 'template': 'none'}).json()['id']
O.post(f'{B}/workspaces/{S}/users', json={'email': X.auth[0] + '@example.test', 'role': 'contributor'})
O.post(f'{B}/workspaces/{S}/users', json={'email': Z.auth[0] + '@example.test', 'role': 'contributor'})
biz_folder = O.post(B + '/notes/create', json={'workspace_id': S, 'title': 'Start'}).json()['id']
biz_note = O.post(B + '/notes/create', json={'workspace_id': S, 'title': 'Welcome', 'parent_id': biz_folder}).json()['id']
cid = X.post(f'{B}/notes/{biz_note}/comments', json={'content': 'Hello from X', 'page_id': '', 'mentions': []}).json().get('id')
Z.post(f'{B}/notes/{biz_note}/comments', json={'content': 'Z private words', 'page_id': '', 'mentions': []})
photo = X.post(B + '/media', data={'workspace_id': lone, 'note_id': lnote, 'kind': 'file'}, files={'file': ('receipt.pdf', b'%PDF-1.4\n%test\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'application/pdf')})

# Download my data.
r = X.get(B + '/me/export')
has_zip = php("echo (int) class_exists('ZipArchive');") == '1'   # PHP without the zip extension gets data.json alone
ctype = r.headers.get('Content-Type', '')
ok_zip = r.ok and ctype.startswith('application/zip')
ok_json = r.ok and ctype.startswith('application/json') and not has_zip
check('Download my data gives a zip (or data.json alone without ZipArchive)', (ok_zip or ok_json) and 'my-notebook-data-' in r.headers.get('Content-Disposition', ''), (r.status_code, ctype, r.headers.get('Content-Disposition'), r.text[:200]))
z = zipfile.ZipFile(io.BytesIO(r.content)) if ok_zip else None
data = json.loads(z.read('data.json')) if z else (r.json() if ok_json else {})
check('data.json has the profile and memberships', data.get('profile', {}).get('email') == X.auth[0] + '@example.test' and {m['workspace'] for m in data.get('memberships', [])} >= {'Lone ' + stamp, 'Biz ' + stamp}, data.get('memberships'))
check('it has the notes of their own workspaces', any(n['title'] == 'My diary' for w in data.get('workspaces', []) for n in w['notes']), data.get('workspaces'))
check('and their comments, but not the business\'s notes or anyone else\'s comments', [c['text'] for c in data.get('comments', [])] == ['Hello from X'] and 'Z private words' not in json.dumps(data) and not any(n['title'] == 'Welcome' for w in data.get('workspaces', []) for n in w['notes']), data.get('comments'))
check('the plugin\'s other exporters are included (news consent, activity)', any('activity' in k.lower() for k in data.get('details', {})) or any('consent' in k.lower() or 'news' in k.lower() for k in data.get('details', {})), list(data.get('details', {})))
if has_zip:
    check('their uploaded file is in the zip', photo.ok and z is not None and any(n.startswith('files/') and n.endswith('receipt.pdf') for n in z.namelist()), (photo.status_code, photo.text[:200], z.namelist() if z else None))
else:
    print('SKIP their uploaded file is in the zip (this PHP has no ZipArchive)')
for _ in range(5):
    r = X.get(B + '/me/export')
check('downloads are limited to 5 an hour', r.status_code == 429, r.status_code)
check('signed-out visitors get nothing', requests.get(B + '/me/export').status_code == 401)

# Who may delete themselves.
info = X.get(B + '/me/privacy').json()
check('a client may delete their account, and sees what would go', info['can_delete'] is True and info['workspaces']['deleted'] == ['Lone ' + stamp] and info['workspaces']['handed_over'] == ['Family ' + stamp], info)
for who, sess in (('the notebook owner', O), ('staff', ST), ('an administrator', A)):
    p = sess.get(B + '/me/privacy').json()
    check(f'{who} cannot delete themselves here', p['can_delete'] is False and p['refusal'] and sess.post(B + '/me/delete').status_code == 403, p)

# Delete my account: email, link, card, confirm.
open(MAIL, 'a').close()
r = X.post(B + '/me/delete')
token = last_mail_link(X.auth[0])
check('asking sends a confirmation link by email', r.ok and r.json().get('sent') is True and len(token) == 64, r.text)
check('the token is stored only as a hash', php(f"$t = get_user_meta({X.uid}, 'pronb_delete_token', true); echo $t['hash'] === hash('sha256', '{token}') ? 'hash' : 'raw';") == 'hash')
check('nothing is deleted yet', php(f"echo get_userdata({X.uid}) ? 'yes' : 'no';") == 'yes')
anon = requests.Session()
page = anon.get(U + '/pro/?pronb_delete=' + token).text
check('the link shows what will happen and a Delete button', 'Delete your account' in page and 'Lone ' + stamp in page and 'Family ' + stamp in page and 'name="pronb_delete_nonce"' in page, page[:300])
check('a wrong link shows "expired or used"', 'expired or was already used' in anon.get(U + '/pro/?pronb_delete=' + 'a' * 64).text)
# Expired link.
php(f"$t = get_user_meta({X.uid}, 'pronb_delete_token', true); $t['expires'] = time() - 5; update_user_meta({X.uid}, 'pronb_delete_token', $t);")
check('an expired link deletes nothing', 'expired or was already used' in anon.get(U + '/pro/?pronb_delete=' + token).text)
X.post(B + '/me/delete'); token = last_mail_link(X.auth[0])
page = anon.get(U + '/pro/?pronb_delete=' + token).text
nonce = re.search(r'name="pronb_delete_nonce" value="([^"]+)"', page).group(1)
r = anon.post(U + '/wp-admin/admin-post.php', data={'action': 'pronb_delete_account', 'pronb_delete': token, 'pronb_delete_nonce': 'bad'}, allow_redirects=False)
check('a bad form nonce deletes nothing', php(f"echo get_userdata({X.uid}) ? 'yes' : 'no';") == 'yes')
r = anon.post(U + '/wp-admin/admin-post.php', data={'action': 'pronb_delete_account', 'pronb_delete': token, 'pronb_delete_nonce': nonce}, allow_redirects=False)
check('confirming deletes the account and goes to "deleted"', r.status_code in (302, 303) and 'pronb_deleted=1' in r.headers.get('Location', '') and php(f"echo get_userdata({X.uid}) ? 'yes' : 'no';") == 'no', (r.status_code, r.headers.get('Location')))
check('the "deleted" page says so', 'Your account was deleted' in anon.get(U + '/pro/?pronb_deleted=1').text)
check('their lone workspace is gone with its notes', php(f"echo (int)(bool) pronb_get_workspace_row({lone}) . (int)(bool) get_post({lnote});") == '00')
check('their workspace with another member went to that member, with its notes', php(f"echo pronb_get_stored_workspace_role({shared_home}, {Y.uid}) . '|' . (int)(bool) get_post({kept_note});") == 'owner|1')
check('notes they made there now belong to the new owner', php(f"echo get_post({kept_note})->post_author;") == str(Y.uid))
check('they left the business\'s workspace', php(f"echo (int)(bool) pronb_get_stored_workspace_role({S}, {X.uid});") == '0')
cm = json.loads(php(f"$c = get_comment({int(cid or 0)}); echo wp_json_encode($c ? [$c->user_id, $c->comment_author, $c->comment_author_email, $c->comment_content] : null);"))
check('their comment stays, without their name or email', cm and cm[0] == '0' and cm[2] == '' and 'px' not in cm[1].lower() and cm[3] == 'Hello from X', cm)
check('their activity entries are gone', php(f"global $wpdb; echo $wpdb->get_var($wpdb->prepare(\"SELECT COUNT(*) FROM {{$wpdb->prefix}}pronb_activity WHERE user_id = %d\", {X.uid}));") == '0')
check('the link can\'t be used twice', 'expired or was already used' in anon.get(U + '/pro/?pronb_delete=' + token).text)
check('Z and the business note are untouched', php(f"echo (int)(bool) get_userdata({Z.uid}) . (int)(bool) get_post({biz_note});") == '11')

# Privacy policy text.
txt = php_admin("do_action('admin_init'); $all = WP_Privacy_Policy_Content::get_suggested_policy_text(); foreach ($all as $p) if ($p['plugin_name'] === 'Professional Notebook') echo $p['policy_text'];")
check('a suggested privacy policy text lists what is stored', 'activity log' in txt.lower() and 'download your data' in txt.lower() and 'no analytics' in txt.lower(), txt[:200])

php(f"require_once ABSPATH . 'wp-admin/includes/user.php'; wp_delete_user({Y.uid}); wp_delete_user({Z.uid});")
print(f'{sum(results)}/{len(results)} passed')
raise SystemExit(0 if all(results) else 1)
