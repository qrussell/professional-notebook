"""1.0.0-a checks: site roles (owner, staff, member), shared and personal workspaces,
Contributor, and email invitations (single use, 14 days, stored hashed, sign-up from the link).
Run after setup-site.sh (needs the owner/staff/client users and the mail log mu-plugin)."""
import hashlib, json, os, re, subprocess, sys, requests

SITE_URL = 'http://localhost:8099'
B = SITE_URL + '/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
MAIL = ROOT + '/site/wp-content/mail.log'

def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
A, OWN, STF, CL, CL2, V = [s(u) for u in ['admin', 'owner', 'staff', 'client', 'client2', 'viewer']]
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)

def php(code):
    """Runs PHP inside the test site (for checks REST can't do, like ageing an invitation)."""
    src = "<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code)
    open('/tmp/pronb-php-check.php', 'w').write(src)
    return subprocess.run(['php', '/tmp/pronb-php-check.php'], capture_output=True, text=True).stdout.strip()

def last_token(email):
    for line in reversed(open(MAIL).read().splitlines()):
        m = json.loads(line)
        if m['to'] == email or m['to'] == [email]:
            t = re.search(r'pronb_invite=([0-9a-f]{64})', m['message'])
            return t.group(1) if t else None
    return None

open(MAIL, 'a').close()

# --- Site roles ---
me = OWN.get(B + '/me').json(); check('owner: /me can manage notebook and shared workspaces', me['can'] == {'manage_notebook': True, 'manage_workspaces': True} and me['is_notebook_owner'], me)
me = STF.get(B + '/me').json(); check('staff: /me manages shared workspaces, not the notebook', me['can'] == {'manage_notebook': False, 'manage_workspaces': True} and not me['is_notebook_owner'], me)
me = CL.get(B + '/me').json(); check('client: /me is a member with no management rights', me['roles'] == ['pronb_member'] and not any(me['can'].values()), me)
me = A.get(B + '/me').json(); check('administrator can open the portal (manage notebook)', me['can']['manage_notebook'], me)
r = requests.get(B + '/me'); check('/me needs sign-in (401)', r.status_code == 401, r.status_code)

# --- Workspaces: shared and personal ---
r = CL.post(B + '/workspaces/create', json={'name': 'Hack', 'color': '#123456', 'kind': 'shared'}); check('client cannot create a shared workspace (403)', r.status_code == 403, r.status_code)
php("delete_option('pronb_invite_existing');")   # this suite checks the default: accept links
mine = CL.post(B + '/workspaces/create', json={'name': 'Client home', 'color': '#123456'}).json(); check('client creates a personal workspace as its owner', mine.get('kind') == 'personal' and mine.get('role') == 'owner', mine)
SH = OWN.post(B + '/workspaces/create', json={'name': 'Smith home search', 'color': '#0f766e', 'kind': 'shared'}).json(); check('owner creates a shared workspace as its owner', SH.get('kind') == 'shared' and SH.get('role') == 'owner', SH)
check('a new shared workspace starts empty (no starter kit)', OWN.get(B + '/notes', params={'workspace_id': SH['id']}).json() == [], '')
SS = STF.post(B + '/workspaces/create', json={'name': 'Staff client', 'color': '#334155', 'kind': 'shared'}).json(); check('staff creates a shared workspace and manages it', SS.get('kind') == 'shared' and SS.get('role') == 'organizer', SS)
users = OWN.get(f"{B}/workspaces/{SS['id']}/users").json(); check('the notebook owner owns the staff member\'s shared workspace', any(u['email'] == 'owner@example.test' and u['role'] == 'owner' for u in users), users)
lst = OWN.get(B + '/workspaces').json(); check('workspace list: shared first, no join codes', lst and lst[0]['kind'] == 'shared' and all('join_code' not in w for w in lst), lst)
check('owner does not see the client\'s personal workspace', mine['id'] not in [w['id'] for w in lst], lst)
r = OWN.get(B + '/notes', params={'workspace_id': mine['id']}); check('owner cannot open the client\'s personal workspace (403)', r.status_code == 403, r.status_code)
r = CL.post(f"{B}/workspaces/{mine['id']}/users", json={'email': 'owner@example.test', 'role': 'viewer'}); check('the notebook owner cannot be added to a personal workspace (403)', r.status_code == 403, r.status_code)

# --- Portal invitations ---
r = CL.post(B + '/portal/invites', json={'emails': ['x@example.test'], 'workspace_ids': [mine['id']], 'role': 'viewer'}); check('client cannot use portal invites (403)', r.status_code == 403, r.status_code)
r = CL.get(B + '/portal/invites'); check('client cannot list portal invites (403)', r.status_code == 403, r.status_code)
r = STF.post(B + '/portal/invites', json={'emails': ['client@example.test'], 'workspace_ids': [SH['id']], 'role': 'viewer'}); check('staff cannot invite to a shared workspace they don\'t manage (403)', r.status_code == 403, r.status_code)
r = OWN.post(B + '/portal/invites', json={'emails': ['client@example.test'], 'workspace_ids': [mine['id']], 'role': 'viewer'}); check('portal invites only go to shared workspaces (403 for a personal one)', r.status_code == 403, r.status_code)
r = OWN.post(B + '/portal/invites', json={'emails': ['client@example.test'], 'workspace_ids': [SH['id']], 'role': 'organizer'}); check('clients can only be invited as Viewer or Contributor (400)', r.status_code == 400, r.status_code)
r = OWN.post(B + '/portal/invites', json={'emails': ['default-role@example.test'], 'workspace_ids': [SH['id']]})
drole = php("echo $wpdb->get_var(\"SELECT app_role FROM {$wpdb->prefix}pronb_invites WHERE email='default-role@example.test'\");")
check('a portal invitation with no role chosen gives Contributor (#5)', r.ok and drole == 'contributor', (r.status_code, drole))
php("$wpdb->delete($wpdb->prefix.'pronb_invites', ['email' => 'default-role@example.test']);")
check('the default for shared workspaces is Contributor, for personal ones Viewer', php(f"echo pronb_default_invite_role({SH['id']}) . ',' . pronb_default_invite_role({mine['id']});") == 'contributor,viewer')
r = OWN.post(B + '/portal/invites', json={'emails': 'client@example.test\nnot-an-email', 'workspace_ids': [SH['id']], 'role': 'viewer'}); res = r.json().get('results', [])
check('owner invites a client to the shared workspace', r.ok and len(res) == 1 and res[0]['status'] == 'invited', r.text)
tok = last_token('client@example.test'); check('the invitation email carries a 64-character token link', tok, '')
row = json.loads(php("echo wp_json_encode($wpdb->get_row(\"SELECT * FROM {$wpdb->prefix}pronb_invites WHERE email='client@example.test'\", ARRAY_A));"))
check('the token is stored only as its sha256', row['token_hash'] == hashlib.sha256(tok.encode()).hexdigest() and tok not in json.dumps(row), row)
days = int(php("echo round((strtotime($wpdb->get_var(\"SELECT expires_at FROM {$wpdb->prefix}pronb_invites WHERE email='client@example.test'\").' UTC') - time())/86400);"))
check('the invitation expires in 14 days', days == 14, days)
pv = requests.get(f'{B}/invites/{tok}'); body = pv.json()
check('anyone with the link sees the app and workspace name, nothing else', pv.ok and body.get('workspace_name') == 'Smith home search' and set(body) == {'status', 'app_name', 'app_icon', 'business_name', 'workspace_name'}, body)
r = requests.get(f'{B}/invites/{"0" * 64}'); check('an unknown token gives 404', r.status_code == 404, r.status_code)
r = requests.post(f'{B}/invites/{tok}/accept'); check('accepting needs sign-in (401)', r.status_code == 401, r.status_code)
r = CL.post(f'{B}/invites/{tok}/accept'); check('client accepts the invitation', r.ok and r.json().get('workspace_id') == SH['id'], r.text)
ws = {w['id']: w for w in CL.get(B + '/workspaces').json()}; check('client is a Viewer of the shared workspace', ws.get(SH['id'], {}).get('role') == 'viewer', ws)
r = CL.post(f'{B}/invites/{tok}/accept'); check('a used token cannot be used again (410)', r.status_code == 410, r.status_code)
r = CL2.post(f'{B}/invites/{tok}/accept'); check('nor by someone else (410)', r.status_code == 410, r.status_code)
r = CL.post(B + '/notes/create', json={'workspace_id': SH['id'], 'title': 'x', 'parent_id': 0}); check('a client Viewer cannot add notes (403)', r.status_code == 403, r.status_code)

# Expired, revoked and resent invitations
OWN.post(B + '/portal/invites', json={'emails': ['late@example.test'], 'workspace_ids': [SH['id']], 'role': 'viewer'}); late = last_token('late@example.test')
php("$wpdb->query(\"UPDATE {$wpdb->prefix}pronb_invites SET expires_at='2020-01-01 00:00:00' WHERE email='late@example.test'\");")
r = CL2.post(f'{B}/invites/{late}/accept'); check('an expired invitation cannot be accepted (410)', r.status_code == 410, r.status_code)
inv = [i for i in OWN.get(B + '/portal/invites').json() if i['email'] == 'late@example.test'][0]; check('the portal list shows it as expired', inv['status'] == 'expired', inv)
r = OWN.post(f"{B}/portal/invites/{inv['id']}/resend"); new = last_token('late@example.test')
check('resend issues a new, pending invitation', r.ok and r.json()['status'] == 'pending' and new != late, r.text)
r = requests.get(f'{B}/invites/{late}'); check('the old link stops working after a resend (404)', r.status_code == 404, r.status_code)
r = STF.delete(f"{B}/portal/invites/{inv['id']}"); check('staff cannot revoke an invitation to a workspace they don\'t manage (404)', r.status_code == 404, r.status_code)
r = OWN.delete(f"{B}/portal/invites/{inv['id']}"); check('owner revokes the invitation', r.ok, r.text)
r = requests.get(f'{B}/invites/{new}'); check('a revoked link no longer works (404)', r.status_code == 404, r.status_code)
r = STF.post(B + '/portal/invites', json={'emails': ['staffclient@example.test'], 'workspace_ids': [SS['id']], 'role': 'viewer'}); check('staff invites a client to their own shared workspace', r.ok, r.text)
emails = [i['email'] for i in STF.get(B + '/portal/invites').json()]; check('staff see only invitations to workspaces they manage', 'staffclient@example.test' in emails and 'client@example.test' not in emails, emails)
emails = [i['email'] for i in OWN.get(B + '/portal/invites').json()]; check('the owner sees invitations to every shared workspace', {'staffclient@example.test', 'client@example.test'} <= set(emails), emails)

# --- Contributor ---
OWN.post(B + '/portal/invites', json={'emails': ['client2@example.test'], 'workspace_ids': [SH['id']], 'role': 'contributor'})
r = CL2.post(f"{B}/invites/{last_token('client2@example.test')}/accept"); check('client2 joins as Contributor', r.ok, r.text)
folder = OWN.post(B + '/notes/create', json={'workspace_id': SH['id'], 'title': 'Closing', 'parent_id': 0}).json()
note = OWN.post(B + '/notes/create', json={'workspace_id': SH['id'], 'title': 'Checklist', 'parent_id': folder['id']}).json()
content = {'tabs': [{'id': 't1', 'title': 'Page 1', 'blocks': [
    {'id': 'b1', 'type': 'checklist', 'items': [{'id': 1, 'text': 'Book inspection', 'category': '', 'completed': False}]},
    {'id': 'b2', 'type': 'chore-chart', 'rows': [{'id': 'r1', 'text': 'Water plants', 'category': '', 'days': [False] * 7}]},
    {'id': 'b3', 'type': 'rich-text', 'content': '<p>Owner text</p>'}]}]}
OWN.put(f"{B}/notes/{note['id']}", json={'content': content})
got = CL2.get(f"{B}/notes/{note['id']}").json()
evil = json.loads(json.dumps(got['content']))
evil['tabs'][0]['blocks'][0]['items'][0].update(completed=True, text='HACKED')
evil['tabs'][0]['blocks'][1]['rows'][0]['days'][2] = True
evil['tabs'][0]['blocks'][2]['content'] = '<p>HACKED</p>'
evil['tabs'][0]['blocks'].append({'id': 'b9', 'type': 'rich-text', 'content': 'new block'})
r = CL2.put(f"{B}/notes/{note['id']}", json={'title': 'HACKED', 'content': evil, 'last_modified': got['last_modified']})
check('contributor saves a tick', r.ok, r.text)
after = OWN.get(f"{B}/notes/{note['id']}").json(); bl = after['content']['tabs'][0]['blocks']
check('the checklist tick and chore-chart day are saved', bl[0]['items'][0]['completed'] is True and bl[1]['rows'][0]['days'][2] is True, bl)
check('the contributor\'s text, title and new block are ignored', bl[0]['items'][0]['text'] == 'Book inspection' and bl[2]['content'] == '<p>Owner text</p>' and len(bl) == 3 and after['title'] == 'Checklist', after)
r = CL2.post(B + '/notes/create', json={'workspace_id': SH['id'], 'title': 'x', 'parent_id': 0}); check('contributor cannot add notes (403)', r.status_code == 403, r.status_code)
r = CL2.delete(f"{B}/notes/{note['id']}"); check('contributor cannot delete notes (403)', r.status_code == 403, r.status_code)
r = CL.put(f"{B}/notes/{note['id']}", json={'content': evil}); check('a Viewer still cannot save ticks (403)', r.status_code == 403, r.status_code)

# --- Personal workspace invitations (Manage Access) ---
r = CL.post(f"{B}/workspaces/{mine['id']}/users", json={'email': 'friend@example.test', 'role': 'viewer'}); check('client invites a new person to their own workspace', r.ok and r.json().get('status') == 'invite_sent_to_new_user', r.text)
inv = CL.get(f"{B}/workspaces/{mine['id']}/invites").json(); check('the workspace lists the pending invitation', [i['email'] for i in inv] == ['friend@example.test'], inv)
r = CL2.get(f"{B}/workspaces/{mine['id']}/invites"); check('someone outside the workspace cannot list its invitations (403)', r.status_code == 403, r.status_code)
r = CL2.delete(f"{B}/workspaces/{mine['id']}/invites/{inv[0]['id']}"); check('nor revoke them (403)', r.status_code == 403, r.status_code)
r = CL.post(f"{B}/workspaces/{mine['id']}/users", json={'email': 'friend2@example.test', 'role': 'owner'}); check('an owner invite by email is sent as Manager', r.ok and php(f"echo $wpdb->get_var(\"SELECT app_role FROM {{$wpdb->prefix}}pronb_invites WHERE email='friend2@example.test'\");") == 'organizer', r.text)

# --- Sign-up from the link (new person, site registration closed) ---
ftok = last_token('friend@example.test')
web = requests.Session()
page = web.get(f'{SITE_URL}/pro/?pronb_invite={ftok}').text
check('the app page shows the sign-up card for the invitation', 'Create account and join' in page and 'friend@example.test' in page, page[:300])
nonce = re.search(r'name="pronb_invite_nonce" value="([^"]+)"', page).group(1)
r = web.post(f'{SITE_URL}/wp-admin/admin-post.php', data={'action': 'pronb_invite_signup', 'pronb_invite': ftok, 'pronb_invite_nonce': nonce, 'name': 'Friend', 'password': 'short'}, allow_redirects=False)
check('a short password is refused', 'pronb_invite_error=password' in r.headers.get('Location', ''), r.headers)
r = web.post(f'{SITE_URL}/wp-admin/admin-post.php', data={'action': 'pronb_invite_signup', 'pronb_invite': ftok, 'pronb_invite_nonce': nonce, 'name': 'Friend', 'password': 'friend-pass-123'}, allow_redirects=False)
check('sign-up creates the account and opens the workspace', r.status_code == 302 and r.headers.get('Location', '').endswith(f"#/w/{mine['id']}"), (r.status_code, r.headers.get('Location')))
info = json.loads(php("$u=get_user_by('email','friend@example.test'); echo wp_json_encode(['roles'=>$u->roles,'ws'=>$wpdb->get_var($wpdb->prepare(\"SELECT app_role FROM {$wpdb->prefix}pronb_workspace_members WHERE user_id=%d AND workspace_id=%d\", $u->ID, " + str(mine['id']) + "))]);"))
check('the new person is a Notebook Member and a Viewer of the workspace', info == {'roles': ['pronb_member'], 'ws': 'viewer'}, info)
r = web.get(f'{SITE_URL}/wp-admin/', allow_redirects=False); check('a member is sent from wp-admin to the app page', r.status_code == 302 and '/pro/' in r.headers.get('Location', ''), (r.status_code, r.headers.get('Location')))
r = web.get(f'{SITE_URL}/wp-admin/admin-ajax.php', allow_redirects=False); check('admin-ajax.php still answers members', r.status_code != 302, r.status_code)
page = requests.get(f'{SITE_URL}/pro/?pronb_invite={ftok}').text; check('a used link says so on the app page', 'already been used' in page, '')

# Inviting an email that already has an account (setting pronb_invite_existing, portal Members page).
r = OWN.get(B + '/portal/invite-existing'); check('by default an existing account gets an accept link', r.ok and r.json().get('mode') == 'link', r.text)
for who, sess in (('staff', STF), ('client', CL)):
    r = sess.post(B + '/portal/invite-existing', json={'mode': 'add'}); check(f'{who} cannot change the invite setting', r.status_code in (401, 403), r.status_code)
ex = CL.post(B + '/workspaces/create', json={'name': 'Existing test', 'color': '#123456'}).json()
c2email = php("echo get_user_by('login','client2')->user_email;")
r1 = CL.post(f"{B}/workspaces/{ex['id']}/users", json={'email': c2email, 'role': 'contributor'}).json()
r2 = CL.post(f"{B}/workspaces/{ex['id']}/users", json={'email': 'nobody-here@example.test', 'role': 'contributor'}).json()
check('with links, an existing account gets the same answer as a new email', r1.get('status') == r2.get('status') == 'invite_sent_to_new_user', (r1, r2))
roles_now = {u['email']: u['role'] for u in CL.get(f"{B}/workspaces/{ex['id']}/users").json()}
check('with links, the existing account is not added before accepting', c2email not in roles_now, roles_now)
tok = last_token(c2email); check('the existing account is emailed an accept link', bool(tok), '')
r = CL2.post(f'{B}/invites/{tok}/accept'); check('the existing account joins after accepting', r.ok and {u['email']: u['role'] for u in CL.get(f"{B}/workspaces/{ex['id']}/users").json()}.get(c2email) == 'contributor', r.text)
r = CL.post(f"{B}/workspaces/{ex['id']}/users", json={'email': c2email, 'role': 'viewer'}).json(); check('inviting a member again says they are already a member', r.get('status') == 'already_member', r)
r = OWN.post(B + '/portal/invite-existing', json={'mode': 'add'}); check('the notebook owner switches to adding existing accounts at once', r.ok and r.json().get('mode') == 'add', r.text)
ex2 = CL.post(B + '/workspaces/create', json={'name': 'Existing test 2', 'color': '#123456'}).json()
r = CL.post(f"{B}/workspaces/{ex2['id']}/users", json={'email': c2email, 'role': 'viewer'}).json()
check('with add at once, the existing account is added straight away', r.get('status') == 'added_existing_user' and {u['email']: u['role'] for u in CL.get(f"{B}/workspaces/{ex2['id']}/users").json()}.get(c2email) == 'viewer', r)
php("update_option('pronb_invite_existing', 'add');")   # as setup.php left it for the other suites

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed}/{len(results)} passed')
sys.exit(0 if passed == len(results) else 1)
