"""Staff tools and retention (#51, #20): staff contact cards (saved, cleaned, shown to clients of
the workspaces they manage, a workspace's own contact still wins, the owner's workspaces keep the
business card), staff uploads for logos (their own images only), Hand over a shared workspace,
and the retention of archived shared workspaces (owner-only setting, warning email 30 days before,
moved to the trash when due, off by default). Run after setup-site.sh; puts settings back."""
import base64, json, os, subprocess, time, requests

ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(ROOT + '/creds.json'))
U = 'http://localhost:8099'
B = U + '/wp-json/professional-notebook/v1'
MAIL = ROOT + '/site/wp-content/mail.log'
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else str(info)[:300])
def php(code):
    path = '/tmp/pronb-staff-tools-test.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()
def s(u, pw=None):
    r = requests.Session(); r.auth = (u, pw or C[u]['app'].replace(' ', '')); return r
def make_user(login, role):
    out = php(f"""$u = get_user_by('login', '{login}'); $id = $u ? $u->ID : wp_insert_user(['user_login'=>'{login}','user_pass'=>'{login}-pass-123','user_email'=>'{login}@example.test','display_name'=>'{login.title()}','role'=>'{role}']);
list($pw) = WP_Application_Passwords::create_new_application_password($id, ['name'=>'staff-tools-' . wp_generate_password(6, false)]); echo $id . '|' . $pw;""")
    uid, pw = out.split('|'); sess = s(login, pw); sess.uid = int(uid); return sess
def upload(sess):
    r = sess.post(U + '/wp-json/wp/v2/media', data=PNG, headers={'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="pic.png"'})
    return r.json().get('id') if r.ok else None
def mails():
    try:
        return open(MAIL).read()
    except OSError:
        return ''
def contact(sess, ws):
    return (sess.get(f'{B}/workspaces/{ws}/card').json() or {}).get('contact') or {}

O, ST, CL = s('owner'), s('staff'), s('client')
ST2 = make_user('staff_two', 'pronb_staff')
STAFF = int(php("echo get_user_by('login', 'staff')->ID;"))
CLIENT = int(php("echo get_user_by('login', 'client')->ID;"))
saved_business = php("echo wp_json_encode(get_option('pronb_business', null));")
saved_ret = php("echo wp_json_encode(get_option('pronb_archive_retention', null));")
php("update_option('pronb_business', array_merge(pronb_business_defaults(), ['business_name'=>'Acme Homes','person_name'=>'Olive Owner','phone'=>'555-0100','email'=>'office@example.test']));")
try:
    check('staff may upload images, members may not', php("echo (int) get_role('pronb_staff')->has_cap('upload_files') . (int) get_role('pronb_member')->has_cap('upload_files');") == '10')
    T = ST.post(B + '/portal/workspaces', json={'name': 'Staff tools ws', 'color': '#123456'}).json()['id']
    S = O.post(B + '/portal/workspaces', json={'name': 'Owner tools ws', 'color': '#123456'}).json()['id']
    for ws in (T, S):
        O.post(f'{B}/workspaces/{ws}/users', json={'email': 'client@example.test', 'role': 'contributor'})
    mine = upload(ST)
    check('staff upload an image to the media library', bool(mine))
    r = ST.patch(f'{B}/portal/workspaces/{T}', json={'logo_id': mine})
    check('and use it as their workspace logo', r.ok, r.text)
    owners = upload(O)
    r = ST.patch(f'{B}/portal/workspaces/{T}', json={'logo_id': owners})
    check("someone else's image is refused as a logo", r.status_code in (400, 403), r.status_code)

    # Staff contact cards.
    r = ST.get(B + '/portal/my-card')
    check('a new staff card is empty', r.ok and r.json()['person_name'] == '' and r.json()['photo_id'] == 0, r.text)
    check('clients see the business card while staff have none', contact(CL, T).get('person_name') == 'Olive Owner')
    r = ST.post(B + '/portal/my-card', json={'person_name': 'Sam <b>Staff</b>', 'title': 'Agent', 'phone': '', 'email': 'not an email', 'photo_id': owners})
    check("a photo someone else uploaded is refused", r.status_code == 400, r.status_code)
    r = ST.post(B + '/portal/my-card', json={'person_name': 'Sam <b>Staff</b>', 'title': 'Agent<script>x</script>', 'phone': '', 'email': 'not an email', 'photo_id': mine, 'website': 'https://evil.test'})
    d = r.json()
    check('the card is saved and cleaned', r.ok and d['person_name'] == 'Sam Staff' and '<' not in d['title'] and d['email'] == '' and d['photo_id'] == mine and d['photo'] and 'website' not in d, d)
    c = contact(CL, T)
    check("clients of the staff member's workspace see their card", c.get('person_name') == 'Sam Staff' and c.get('title').startswith('Agent') and c.get('business_name') == 'Acme Homes' and c.get('photo'), c)
    check('empty phone and email fall back to the business ones', c.get('phone') == '555-0100' and c.get('email') == 'office@example.test', c)
    check("the owner's own workspaces keep the business card", contact(CL, S).get('person_name') == 'Olive Owner', contact(CL, S))
    ST.patch(f'{B}/portal/workspaces/{T}', json={'contact': {'person_name': 'Desk', 'phone': '555-0199'}})
    check("a workspace's own contact still wins", contact(CL, T).get('person_name') == 'Desk', contact(CL, T))
    ST.patch(f'{B}/portal/workspaces/{T}', json={'contact': None})
    check('clients may not use the card routes', CL.get(B + '/portal/my-card').status_code == 403 and CL.post(B + '/portal/my-card', json={'person_name': 'x'}).status_code == 403)
    exp = php("echo wp_json_encode(pronb_export_staff_card('staff@example.test'));")
    check('the card is in the privacy export', 'Sam Staff' in exp, exp)

    # Hand over.
    r = ST.get(B + '/portal/staff'); ids = {p['id'] for p in r.json()} if r.ok else set()
    check('the hand-over list has staff, not the owner', r.ok and {STAFF, ST2.uid} <= ids and int(php("echo pronb_notebook_owner_id();")) not in ids, r.text)
    check('clients may not list staff or hand over', CL.get(B + '/portal/staff').status_code == 403 and CL.post(f'{B}/portal/workspaces/{T}/handover', json={'to': ST2.uid}).status_code == 403)
    check("staff can't hand over a workspace they don't manage", ST.post(f'{B}/portal/workspaces/{S}/handover', json={'to': ST2.uid}).status_code == 404)
    check('only to a staff member', ST.post(f'{B}/portal/workspaces/{T}/handover', json={'to': CLIENT}).status_code == 400
          and ST.post(f'{B}/portal/workspaces/{T}/handover', json={'to': int(php("echo pronb_notebook_owner_id();"))}).status_code == 400)
    r = ST.post(f'{B}/portal/workspaces/{T}/handover', json={'to': ST2.uid})
    roles = json.loads(php(f"echo wp_json_encode([pronb_get_stored_workspace_role({T}, {STAFF}), pronb_get_stored_workspace_role({T}, {ST2.uid}), pronb_get_stored_workspace_role({T}, {CLIENT})]);"))
    check('hand over: the new staff member manages it, the old one leaves, clients stay', r.ok and roles == [None, 'organizer', 'contributor'], [r.text, roles])
    check('the old staff member no longer sees it in the portal', T not in {w['id'] for w in ST.get(B + '/portal/workspaces').json()} and T in {w['id'] for w in ST2.get(B + '/portal/workspaces').json()})
    check("clients now see the business card (the new Manager has none)", contact(CL, T).get('person_name') == 'Olive Owner', contact(CL, T))
    ST2.post(B + '/portal/my-card', json={'person_name': 'Tess Two'})
    check("and the new Manager's card once they fill it in", contact(CL, T).get('person_name') == 'Tess Two')
    check('the owner can hand over too', O.post(f'{B}/portal/workspaces/{T}/handover', json={'to': STAFF}).ok)
    ST.post(B + '/portal/my-card', json={'person_name': '', 'title': '', 'phone': '', 'email': '', 'photo_id': 0})
    check('an emptied card is removed', php(f"echo wp_json_encode(get_user_meta({STAFF}, 'pronb_staff_card', true));") == '""')

    # Retention.
    r = ST.get(B + '/portal/retention')
    check('retention is off by default and staff may read it', r.ok and r.json()['months'] == 0 and r.json()['can_change'] is False, r.text)
    check('staff may not change it, odd values are refused', ST.post(B + '/portal/retention', json={'months': 12}).status_code == 403 and O.post(B + '/portal/retention', json={'months': 7}).status_code == 400)
    A = O.post(B + '/portal/workspaces', json={'name': 'Old client', 'color': '#123456'}).json()['id']
    O.patch(f'{B}/portal/workspaces/{A}', json={'archived': True})
    at = json.loads(php("echo wp_json_encode(get_option('pronb_archived_at'));"))
    check('archiving records the date', str(A) in at and abs(at[str(A)]['at'] - time.time()) < 120, at)
    php(f"pronb_run_archive_retention(time() + 400 * DAY_IN_SECONDS);")
    check('with retention off nothing is deleted', php(f"echo pronb_get_workspace_row({A})->kind;") == 'shared')
    r = O.post(B + '/portal/retention', json={'months': 12})
    check('the owner sets 12 months; the due date is listed', r.ok and r.json()['months'] == 12 and str(A) in r.json()['due'], r.text)
    before = len(mails())
    php(f"pronb_run_archive_retention(time() + 340 * DAY_IN_SECONDS);")
    new = mails()[before:]
    check('30 days before, the owner gets one email naming the workspace', 'Archived workspaces will be deleted soon' in new and 'Old client' in new and 'owner@example.test' in new, new[:300])
    before = len(mails())
    php(f"pronb_run_archive_retention(time() + 341 * DAY_IN_SECONDS);")
    check('only once', 'deleted soon' not in mails()[before:])
    check('still there before the day', php(f"echo pronb_get_workspace_row({A})->kind;") == 'shared')
    php(f"pronb_run_archive_retention(time() + 370 * DAY_IN_SECONDS);")
    check('when due it moves to the trash, where it can be restored', php(f"echo pronb_get_workspace_row({A})->kind . '|' . (int) isset(pronb_trashed_workspaces()[{A}]) . '|' . (int) isset(get_option('pronb_archived_at')[{A}]);") == 'trash|1|0')
    Bw = O.post(B + '/portal/workspaces', json={'name': 'Back again', 'color': '#123456'}).json()['id']
    O.patch(f'{B}/portal/workspaces/{Bw}', json={'archived': True})
    O.patch(f'{B}/portal/workspaces/{Bw}', json={'archived': False})
    php(f"pronb_run_archive_retention(time() + 900 * DAY_IN_SECONDS);")
    check('unarchived workspaces are never deleted', php(f"echo pronb_get_workspace_row({Bw})->kind . '|' . (int) isset(get_option('pronb_archived_at')[{Bw}]);") == 'shared|0')
    check('the retention options are on the uninstall list', "'archive_retention', 'archived_at'" in open(os.path.join(os.path.dirname(__file__), '..', '..', 'uninstall.php')).read() and "'pronb_staff_card'" in open(os.path.join(os.path.dirname(__file__), '..', '..', 'uninstall.php')).read())
finally:
    php(f"$b = json_decode('{saved_business}', true); if (null === $b) delete_option('pronb_business'); else update_option('pronb_business', $b);")
    php(f"$r = json_decode('{saved_ret}', true); if (null === $r) delete_option('pronb_archive_retention'); else update_option('pronb_archive_retention', $r);")
    php("$u = get_user_by('login', 'staff_two'); if ($u) { require_once ABSPATH . 'wp-admin/includes/user.php'; wp_delete_user($u->ID); }")
    php(f"delete_user_meta({STAFF}, 'pronb_staff_card');")

print(f"{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
