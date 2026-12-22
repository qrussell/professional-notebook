"""Invite links and join with a code (ported from Family Notebook !54), with Professional
Notebook's rules: off until a manager turns it on, new code each time, Viewer/Contributor/
Editor roles, archived workspaces and the owner-in-personal-workspace case refused."""
import json, os, subprocess, requests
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
    open('/tmp/pronb-il.php', 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', '/tmp/pronb-il.php'], capture_output=True, text=True).stdout.strip()
php("foreach(['client','client2','outsider','viewer','member','owner'] as $u){ $id=get_user_by('login',$u)->ID; delete_transient('pronb_rl_joinfail_'.$id); }")
role_in = lambda sess, ws: next((w.get('role') for w in sess.get(B + '/workspaces').json() if w['id'] == ws), None)

PE = M.post(B + '/workspaces/create', json={'name': 'Member book club', 'color': '#336699'}).json()['id']
old = php(f"echo $wpdb->get_var('SELECT join_code FROM '.$wpdb->prefix.'pronb_workspaces WHERE id={PE}');")
r = M.get(f'{B}/workspaces/{PE}/invite').json()
check('a new workspace\'s link is off', r.get('enabled') is False and r.get('code') == '', r)
r = X.post(B + '/join', json={'code': old}); check('the stored code does not work while the link is off (404)', r.status_code == 404, r.status_code)
r = V.get(f'{B}/workspaces/{PE}/invite'); check('a non-member cannot see the link (403)', r.status_code == 403, r.status_code)
r = M.put(f'{B}/workspaces/{PE}/invite', json={'enabled': True}).json()
code = r.get('code', '')
check('the workspace owner turns it on: a new code, Viewer by default', r.get('enabled') and code and code != old and r.get('role') == 'viewer', r)
check('the link opens the app page with the code', r.get('link', '').endswith('pronb_join=' + code) and '/pro/' in r.get('link', ''), r.get('link'))
r = X.post(B + '/join', json={'code': code.lower()[:4] + '-' + code.lower()[4:]}).json()
check('anyone signed in joins with the code (case and dashes ignored)', r.get('workspace_id') == PE and r.get('role') == 'viewer', r)
check('they join as Viewer', role_in(X, PE) == 'viewer', role_in(X, PE))
r = X.put(f'{B}/workspaces/{PE}/invite', json={'role': 'user'}); check('a Viewer cannot change the link (403)', r.status_code == 403, r.status_code)
r = X.post(f'{B}/workspaces/{PE}/invite/reset'); check('a Viewer cannot reset the link (403)', r.status_code == 403, r.status_code)
r = M.put(f'{B}/workspaces/{PE}/invite', json={'role': 'owner'}).json(); check('an unknown role falls back to Viewer', r.get('role') == 'viewer', r)
r = M.put(f'{B}/workspaces/{PE}/invite', json={'role': 'contributor'}).json(); check('the role can be Contributor', r.get('role') == 'contributor', r)
CL.post(B + '/join', json={'code': code}); check('a joiner gets the chosen role', role_in(CL, PE) == 'contributor', role_in(CL, PE))
X.post(B + '/join', json={'code': code}); check('joining again keeps the current role', role_in(X, PE) == 'viewer', role_in(X, PE))
r = M.post(f'{B}/workspaces/{PE}/invite/reset').json(); new = r.get('code')
check('Reset makes a new code', new and new != code, r)
r = CL2.post(B + '/join', json={'code': code}); check('the old code stops working (404)', r.status_code == 404, r.status_code)
r = OWN.post(B + '/join', json={'code': new}); check('the notebook owner cannot join a member\'s own workspace (403)', r.status_code == 403, r.status_code)
r = M.put(f'{B}/workspaces/{PE}/invite', json={'enabled': False}).json(); check('turning it off', r.get('enabled') is False, r)
r = CL2.post(B + '/join', json={'code': new}); check('a link that is off stops working (404)', r.status_code == 404, r.status_code)
check('people who joined stay', role_in(X, PE) == 'viewer' and role_in(CL, PE) == 'contributor', '')

# Shared workspace: staff manage their link; archived workspaces cannot be joined
SH = STF.post(B + '/workspaces/create', json={'name': 'Staff open house', 'color': '#0f766e', 'kind': 'shared'}).json()['id']
r = STF.put(f'{B}/workspaces/{SH}/invite', json={'enabled': True}).json(); check('staff turn on the link of their shared workspace', r.get('enabled'), r)
scode = r.get('code')
check('the link of a shared workspace gives Contributor by default (#5)', r.get('role') == 'contributor', r)
check('a client joins a shared workspace as Contributor', CL2.post(B + '/join', json={'code': scode}).ok and role_in(CL2, SH) == 'contributor', role_in(CL2, SH))
r = CL2.get(f'{B}/workspaces/{SH}/invite'); check('a shared-workspace Contributor cannot see the link (403)', r.status_code == 403, r.status_code)
OWN.patch(f'{B}/portal/workspaces/{SH}', json={'archived': True})
r = V.post(B + '/join', json={'code': scode}); check('an archived workspace cannot be joined (404)', r.status_code == 404, r.status_code)
OWN.patch(f'{B}/portal/workspaces/{SH}', json={'archived': False})

# Guessing
for i in range(10): V.post(B + '/join', json={'code': 'WRONGCODE%d' % i})
r = V.post(B + '/join', json={'code': scode}); check('after ten wrong codes an hour, joining is refused (429)', r.status_code == 429, r.status_code)
r = requests.post(B + '/join', json={'code': scode}); check('signed-out visitors cannot join (401)', r.status_code == 401, r.status_code)

# Signed-out visitor: the login card keeps the code for after signing in
html = requests.get('http://localhost:8099/pro/?pronb_join=' + scode + '%22%3E').text
check('the login card sends people back with the (cleaned) code', ('pronb_join=' + scode + '"') in html and '%22%3E' not in html.split('redirect_to')[1][:200], html[html.find('redirect_to'):html.find('redirect_to') + 160])
# Deleting a workspace forgets its link
M.delete(f'{B}/workspaces/{PE}')
check('deleting a workspace removes its link setting', php(f"echo isset(get_option('pronb_join_links',[])[{PE}]) ? 'yes' : 'no';") == 'no')
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
