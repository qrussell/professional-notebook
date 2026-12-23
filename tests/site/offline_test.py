"""Offline copy of a workspace in one request (PF3, #24): GET /workspaces/<id>/bundle answers the
same as the single requests, for members only and without counting as opened in the activity log;
the owner's and staff's devices keep only recent workspaces, clients' all of theirs."""
import json, os, re, subprocess, requests
SITE = 'http://localhost:8099'
B = SITE + '/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
OWN, STF, X, CL = [s(u) for u in ['owner', 'staff', 'outsider', 'client']]
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else str(info)[:300])
def php(code):
    open('/tmp/pronb-offline.php', 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', '/tmp/pronb-offline.php'], capture_output=True, text=True).stdout.strip()

WS = OWN.post(B + '/portal/workspaces', json={'name': 'Offline bundle', 'color': '#0f766e'}).json()['id']
OTHER = OWN.post(B + '/portal/workspaces', json={'name': 'Offline other', 'color': '#0f766e'}).json()['id']
OWN.post(f'{B}/workspaces/{WS}/users', json={'email': 'client@example.test', 'role': 'viewer'})
f = OWN.post(B + '/notes/create', json={'workspace_id': WS, 'title': 'Folder', 'parent_id': 0}).json()['id']
n = OWN.post(B + '/notes/create', json={'workspace_id': WS, 'title': 'Note "one" </script>', 'parent_id': f}).json()['id']
OWN.put(f'{B}/notes/{n}', json={'title': 'Note "one" </script>', 'content': {'tabs': [{'id': 't', 'title': 'Main', 'blocks': [{'id': 'b', 'type': 'rich-text', 'content': '<p>Größe <strong>42</strong></p>'}]}]}})
gone = OWN.post(B + '/notes/create', json={'workspace_id': WS, 'title': 'Trashed', 'parent_id': f}).json()['id']
OWN.delete(f'{B}/notes/{gone}')
away = OWN.post(B + '/notes/create', json={'workspace_id': OTHER, 'title': 'Elsewhere', 'parent_id': 0}).json()['id']
OWN.post(B + '/templates', json={'workspace_id': WS, 'title': 'Own template', 'content': {'tabs': [{'id': 't', 'title': 'Main', 'blocks': []}]}})

php(f"$wpdb->delete($wpdb->prefix.'pronb_activity', ['workspace_id' => {WS}]);")
r = CL.get(f'{B}/workspaces/{WS}/bundle'); b = r.json()
check('a client gets the bundle of their workspace', r.ok and set(b) == {'notes', 'contents', 'templates'}, r.text)
check('it is not logged as opened', php(f"echo $wpdb->get_var(\"SELECT COUNT(*) FROM {{$wpdb->prefix}}pronb_activity WHERE workspace_id = {WS}\");") == '0')
key = lambda l: sorted(l, key=lambda x: str(x['id']))
check('its list is what /notes answers', key(b['notes']) == key(CL.get(f'{B}/notes?workspace_id={WS}').json()), b['notes'])
check('every note is what /notes/<id> answers', key(b['contents']) == key([CL.get(f'{B}/notes/{i}').json() for i in (f, n)]), b['contents'])
check('its templates are what /templates answers', b['templates'] == CL.get(f'{B}/templates?workspace_id={WS}').json() and any(t['title'] == 'Own template' for t in b['templates']))
check('no trashed notes and nothing from other workspaces', not {gone, away} & {x['id'] for x in b['notes'] + b['contents']})
check('someone outside the workspace is refused', X.get(f'{B}/workspaces/{WS}/bundle').status_code == 403)
check('a client is refused for another workspace', CL.get(f'{B}/workspaces/{OTHER}/bundle').status_code == 403)
check('a signed-out visitor is refused', requests.get(f'{B}/workspaces/{WS}/bundle').status_code == 401)
OWN.delete(f'{B}/workspaces/{OTHER}')
check('a workspace in the trash is refused', OWN.get(f'{B}/workspaces/{OTHER}/bundle').status_code == 403)
limit = lambda u: php(f"wp_set_current_user({C[u]['id']}); echo pronb_offline_recent_limit();")
check('the owner and staff keep 10 workspaces per device', limit('owner') == '10' and limit('staff') == '10', limit('owner'))
check('clients and members keep all of theirs', limit('client') == '0' and limit('member') == '0')
OWN.delete(f'{B}/workspaces/{WS}')
print(f'{sum(results)}/{len(results)} passed')
raise SystemExit(0 if all(results) else 1)
