"""Access after changes (security review 2026-12-21, issue #38): owner change, staff who leave,
adding accounts from the portal, archived workspaces read-only, deleted accounts, data version 3
cleanup. Run after setup-site.sh. Uses its own accounts and puts the test owner back."""
import json, os, subprocess, sys, requests

SITE = 'http://localhost:8099'
B = SITE + '/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)

def php(code):
    path = '/tmp/pronb-access.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()

def make_user(login, role):
    out = php(f"""$id = username_exists('{login}') ?: wp_insert_user(['user_login'=>'{login}','user_pass'=>'{login}-pass-123','user_email'=>'{login}@example.test','display_name'=>'{login}','role'=>'{role}']);
$u = get_userdata($id); $u->set_role('{role}');
list($pw) = WP_Application_Passwords::create_new_application_password($id, ['name'=>'access-'.wp_generate_password(6,false)]);
echo $id, ' ', $pw;""")
    uid, pw = out.split()[-2:]
    s = requests.Session(); s.auth = (login, pw); s.uid = int(uid)
    return s

def api(u):
    s = requests.Session(); s.auth = (u, C[u]['app'].replace(' ', '')); return s

uid = lambda login: int(php(f"echo get_user_by('login','{login}')->ID;"))
role_of = lambda ws, u: php(f"echo (string) pronb_get_stored_workspace_role({ws}, {u});")

OWN, ADMIN = api('owner'), api('admin')
ST1 = make_user('acc_staff', 'pronb_staff')
ST2 = make_user('acc_staff2', 'pronb_staff')
CA = make_user('acc_client', 'pronb_member')
CB = make_user('acc_client2', 'pronb_member')
OUT = make_user('acc_outsider', 'subscriber')

# A shared workspace run by staff 1 with two clients.
ws = ST1.post(B + '/portal/workspaces', json={'name': 'Access test'}).json()['id']
for c in (CA, CB):
    php(f"$wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{ws},'user_id'=>{c.uid},'app_role'=>'contributor']);")
note = ST1.post(B + '/notes/create', json={'workspace_id': ws, 'title': 'Folder'}).json()['id']
doc = ST1.post(B + '/notes/create', json={'workspace_id': ws, 'title': 'Plan', 'parent_id': note}).json()['id']
ST1.put(B + f'/notes/{doc}', json={'content': {'tabs': [{'id': 't1', 'title': 'Main', 'blocks': [{'id': 'b1', 'type': 'checklist', 'items': [{'id': 'i1', 'text': 'Sign', 'completed': False}]}]}]}})

# S4: the portal adds only people the user already sees there
r = ST1.patch(B + f'/portal/members/{uid("admin")}', json={'workspaces': [{'id': ws, 'role': 'viewer'}]})
check('staff cannot add the site admin to a workspace from the portal (404)', r.status_code == 404 and not role_of(ws, uid('admin')), r.text)
r = ST1.patch(B + f'/portal/members/{OUT.uid}', json={'workspaces': [{'id': ws, 'role': 'viewer'}]})
check('staff cannot add an account that is not in their workspaces (404)', r.status_code == 404 and not role_of(ws, OUT.uid), r.text)
r = ST1.patch(B + f'/portal/members/{CA.uid}', json={'workspaces': [{'id': ws, 'role': 'viewer'}]})
check('staff can still change a client of their own workspace', r.ok and role_of(ws, CA.uid) == 'viewer', r.text)
ST1.patch(B + f'/portal/members/{CA.uid}', json={'workspaces': [{'id': ws, 'role': 'contributor'}]})
ws2 = OWN.post(B + '/portal/workspaces', json={'name': 'Access test 2'}).json()['id']
r = OWN.patch(B + f'/portal/members/{CB.uid}', json={'workspaces': [{'id': ws2, 'role': 'viewer'}]})
check('the owner can add a Notebook Member to another shared workspace', r.ok and role_of(ws2, CB.uid) == 'viewer', r.text)
r = OWN.patch(B + f'/portal/members/{OUT.uid}', json={'workspaces': [{'id': ws2, 'role': 'viewer'}]})
check('the owner cannot add an account that is not a Notebook Member (404)', r.status_code == 404, r.text)

# S5: archived = read only for clients
OWN.patch(B + f'/portal/workspaces/{ws}', json={'archived': True})
lst = {w['id']: w for w in CA.get(B + '/workspaces').json()}
check('an archived workspace stays in the client\'s list as archived, read only', ws in lst and lst[ws]['archived'] and lst[ws]['role'] == 'viewer', lst.get(ws))
check('the client can still read its notes', CA.get(B + f'/notes?workspace_id={ws}').ok and CA.get(B + f'/notes/{doc}').ok)
cur = CA.get(B + f'/notes/{doc}').json()
r = CA.put(B + f'/notes/{doc}', json={'content': {'tabs': [{'id': 't1', 'title': 'Main', 'blocks': [{'id': 'b1', 'type': 'checklist', 'items': [{'id': 'i1', 'text': 'Sign', 'completed': True}]}]}]}, 'last_modified': cur['last_modified']})
check('a Contributor cannot tick in an archived workspace (403)', r.status_code == 403, r.status_code)
php("update_option('pronb_comments','everyone');")
r = CA.post(B + f'/notes/{doc}/comments', json={'content': 'hello'})
check('nobody can comment there, even with "everyone may comment" (403)', r.status_code == 403, r.status_code)
php("update_option('pronb_comments','contributors');")
r = ST1.put(B + f'/notes/{doc}', json={'title': 'Plan (closed)'})
check('the staff Manager can still change it', r.ok, r.status_code)
lst = {w['id']: w for w in ST1.get(B + '/workspaces').json()}
check('the Manager keeps their role in an archived workspace', lst.get(ws, {}).get('role') == 'organizer', lst.get(ws))
OWN.patch(B + f'/portal/workspaces/{ws}', json={'archived': False})
r = CA.put(B + f'/notes/{doc}', json={'content': {'tabs': [{'id': 't1', 'title': 'Main', 'blocks': [{'id': 'b1', 'type': 'checklist', 'items': [{'id': 'i1', 'text': 'Sign', 'completed': True}]}]}]}})
check('after unarchiving the Contributor can tick again', r.ok, r.status_code)

# S3 (#39): member list and mentions in shared workspaces
lst = CA.get(B + f'/workspaces/{ws}/users').json()
ids = {u['id'] for u in lst}
check('a client sees the business side and themselves, not other clients', CB.uid not in ids and CA.uid in ids and ST1.uid in ids, lst)
check('a client sees no email but their own', all(u['email'] == '' for u in lst if u['id'] != CA.uid) and any(u['email'] == 'acc_client@example.test' for u in lst), lst)
lst = ST1.get(B + f'/workspaces/{ws}/users').json()
check('the Manager sees every member with emails', {CA.uid, CB.uid} <= {u['id'] for u in lst} and all(u['email'] for u in lst), lst)
c = CA.post(B + f'/notes/{doc}/comments', json={'content': 'hi @acc_client2 and @acc_staff', 'mentions': [CB.uid, ST1.uid]}).json()
check('a client cannot mention another client, only the business side', c.get('mentions') == [ST1.uid], c)

# S2: staff who leave
php(f"get_userdata({ST1.uid})->set_role('subscriber');")
check('a staff member set to Subscriber in wp-admin leaves the workspaces they managed', role_of(ws, ST1.uid) == '', role_of(ws, ST1.uid))
check('they no longer see it or read its notes', all(w['id'] != ws for w in ST1.get(B + '/workspaces').json()) and ST1.get(B + f'/notes?workspace_id={ws}').status_code == 403)
r = ST1.post(B + f'/workspaces/{ws}/users', json={'email': 'x@example.test', 'role': 'viewer'})
check('and cannot invite to it (403)', r.status_code == 403, r.status_code)
php(f"get_userdata({ST1.uid})->set_role('pronb_staff'); $wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{ws},'user_id'=>{ST1.uid},'app_role'=>'organizer']);")
# A row left behind by an older version gives no access either.
php(f"remove_all_actions('set_user_role'); remove_all_actions('remove_user_role'); get_userdata({ST1.uid})->set_role('subscriber');")
check('a Manager row left behind gives no access once the account isn\'t staff', role_of(ws, ST1.uid) == 'organizer' and ST1.get(B + f'/notes?workspace_id={ws}').status_code == 403)
php(f"get_userdata({ST1.uid})->set_role('pronb_staff');")
php(f"if (!pronb_get_stored_workspace_role({ws}, {ST1.uid})) $wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{ws},'user_id'=>{ST1.uid},'app_role'=>'organizer']);")

# Portal: remove a staff member and hand their workspaces over
r = ST2.delete(B + f'/portal/staff/{ST1.uid}'); check('staff cannot remove other staff (403)', r.status_code == 403, r.status_code)
r = OWN.delete(B + f'/portal/staff/{CA.uid}'); check('the remove-staff route refuses clients (404)', r.status_code == 404, r.status_code)
names = [p['name'] for p in OWN.get(B + '/portal/members').json()]
check('staff members show on the owner\'s Members page', 'acc_staff2' in names, names)
r = OWN.delete(B + f'/portal/staff/{ST1.uid}', json={'handover_to': ST2.uid})
roles = json.loads(php(f"echo json_encode(get_userdata({ST1.uid})->roles);"))
check('the owner removes a staff member: role gone, out of the workspace', r.ok and 'pronb_staff' not in roles and role_of(ws, ST1.uid) == '', (r.text, roles))
check('the chosen staff member now manages their workspace', role_of(ws, ST2.uid) == 'organizer' and ST2.get(B + f'/workspaces/{ws}/users').ok)
check('the owner still owns it', role_of(ws, uid('owner')) == 'owner')

# S1: owner change
own_id = uid('owner')
php(f"wp_set_current_user(1); pronb_set_notebook_owner('Acc Owner', 'acc_newowner@example.test');")
check('after an owner change the previous owner leaves every shared workspace', role_of(ws, own_id) == '' and role_of(ws2, own_id) == '')
check('the previous owner can no longer read or delete them', OWN.get(B + f'/notes?workspace_id={ws}').status_code == 403 and OWN.delete(B + f'/workspaces/{ws}').status_code == 403)
check('the new owner owns them', role_of(ws, uid('acc_newowner')) == 'owner')
php(f"wp_set_current_user(1); pronb_set_notebook_owner('Owner', 'owner@example.test', true);")
check('"keep the previous owner as staff": they become staff and Manager', role_of(ws, uid('acc_newowner')) == 'organizer' and 'pronb_staff' in php(f"echo implode(',', get_userdata({uid('acc_newowner')})->roles);"))
check('the test owner is back as owner', role_of(ws, own_id) == 'owner' and php("echo pronb_notebook_owner_id();") == str(own_id))
php(f"get_userdata({uid('acc_newowner')})->set_role('subscriber');")
check('...and taking the staff role away takes them out again', role_of(ws, uid('acc_newowner')) == '')

# S9: deleted accounts
pws = CA.post(B + '/workspaces/create', json={'name': 'Mine'}).json()['id']
php(f"$wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{pws},'user_id'=>{CB.uid},'app_role'=>'user']);")
lone = CB.post(B + '/workspaces/create', json={'name': 'Alone'}).json()['id']
lnote = CB.post(B + '/notes/create', json={'workspace_id': lone, 'title': 'Solo'}).json()['id']
php(f"require_once ABSPATH.'wp-admin/includes/user.php'; wp_delete_user({CA.uid});")
check('a deleted account leaves no members rows', php(f"echo $wpdb->get_var($wpdb->prepare(\"SELECT COUNT(*) FROM {{$wpdb->prefix}}pronb_workspace_members WHERE user_id=%d\", {CA.uid}));") == '0')
check('their personal workspace goes to its Editor', role_of(pws, CB.uid) == 'owner')
php(f"require_once ABSPATH.'wp-admin/includes/user.php'; wp_delete_user({CB.uid});")
check('a personal workspace with nobody left is deleted with its notes', php(f"echo (int) (bool) pronb_get_workspace_row({lone});") == '0' and php(f"echo (int) (bool) get_post({lnote});") == '0')
check('shared workspaces are never deleted that way', php(f"echo (int) (bool) pronb_get_workspace_row({ws});") == '1')

# Data version 3 cleanup of rows left by older versions
php(f"""$m=$wpdb->prefix.'pronb_workspace_members';
$wpdb->insert($m, ['workspace_id'=>{ws},'user_id'=>{OUT.uid},'app_role'=>'owner']);
$wpdb->insert($m, ['workspace_id'=>{ws},'user_id'=>999999,'app_role'=>'viewer']);""")
php("pronb_cleanup_access_rows();")
check('the upgrade step removes owner rows of non-staff and rows of deleted accounts', role_of(ws, OUT.uid) == '' and role_of(ws, 999999) == '')
check('and keeps the real owner and Manager', role_of(ws, own_id) == 'owner' and role_of(ws, ST2.uid) == 'organizer')
# Roles are cached for the request; any write to the members table clears the cache.
out = php(f"""$m=$wpdb->prefix.'pronb_workspace_members';
$a = pronb_get_workspace_role({ws}, {ST2.uid});
$wpdb->update($m, ['app_role'=>'viewer'], ['workspace_id'=>{ws},'user_id'=>{ST2.uid}]);
$b = pronb_get_stored_workspace_role({ws}, {ST2.uid});
$wpdb->update($m, ['app_role'=>'organizer'], ['workspace_id'=>{ws},'user_id'=>{ST2.uid}]);
$c = pronb_get_stored_workspace_role({ws}, {ST2.uid});
echo "$a,$b,$c";""")
check('a role change is seen at once in the same request (role cache cleared)', out == 'organizer,viewer,organizer', out)
check('data version is current', php("echo get_option('pronb_data_version') == PRONB_DATA_VERSION ? 'y' : 'n';") == 'y')

# Clean up
php(f"""require_once ABSPATH.'wp-admin/includes/user.php';
foreach (['acc_staff','acc_staff2','acc_outsider','acc_newowner'] as $l) {{ $u = get_user_by('login', $l); if ($u) wp_delete_user($u->ID); }}
pronb_delete_workspace_everything({ws}); pronb_delete_workspace_everything({ws2});""")

passed = sum(1 for _, ok in results if ok)
print(f'{passed}/{len(results)} passed')
sys.exit(0 if passed == len(results) else 1)
