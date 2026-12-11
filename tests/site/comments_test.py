"""Comments with @mentions (ported from Family Notebook !52) and Professional Notebook's
rule: Contributors always comment; Viewers comment in shared workspaces only when the
owner allows it (portal setting pronb_comments); in own workspaces every member comments."""
import json, os, subprocess, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
A, OWN, STF, M, V, X, CL2 = [s(u) for u in ['admin', 'owner', 'staff', 'member', 'viewer', 'outsider', 'client2']]
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
def php(code):
    open('/tmp/pronb-cm.php', 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', '/tmp/pronb-cm.php'], capture_output=True, text=True).stdout.strip()

# Shared workspace (owner) with a Viewer and a Contributor; personal workspace (member) with a Viewer.
SH = OWN.post(B + '/workspaces/create', json={'name': 'Client shared', 'color': '#0f766e', 'kind': 'shared'}).json()['id']
for u, r in [('viewer', 'viewer'), ('client2', 'contributor'), ('member', 'user')]:
    rr = OWN.post(f'{B}/workspaces/{SH}/users', json={'email': f'{u}@example.test', 'role': r})
    if not rr.ok: php(f"$wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{SH},'user_id'=>{C[u]['id']},'app_role'=>'{r}']);")
PE = M.post(B + '/workspaces/create', json={'name': 'Member own', 'color': '#336699'}).json()['id']
M.post(f'{B}/workspaces/{PE}/users', json={'email': 'viewer@example.test', 'role': 'viewer'})
def note(sess, ws):
    f = sess.post(B + '/notes/create', json={'workspace_id': ws, 'title': 'F', 'parent_id': 0}).json()
    return sess.post(B + '/notes/create', json={'workspace_id': ws, 'title': 'Talk', 'parent_id': f['id']}).json()['id']
NS, NP = note(OWN, SH), note(M, PE)
post = lambda sess, n, text, mentions=(): sess.post(f'{B}/notes/{n}/comments', json={'content': text, 'page_id': '', 'mentions': list(mentions)})

php("delete_option('pronb_comments');")
check('shared: owner comments', post(OWN, NS, 'Welcome').ok)
r = post(V, NS, 'Hi'); check('shared, default setting: Viewer cannot comment (403)', r.status_code == 403, r.status_code)
check('shared, default: Viewer is told it cannot comment', V.get(f'{B}/notes/{NS}/comments').json().get('can_comment') is False, '')
check('shared, default: Viewer still reads comments', [c['content'] for c in V.get(f'{B}/notes/{NS}/comments').json()['comments']] == ['Welcome'], '')
check('shared: Contributor comments', post(CL2, NS, 'Thanks').ok)
r = OWN.get(B + '/portal/comments'); check('portal: setting starts at contributors', r.ok and r.json()['who'] == 'contributors', r.text)
r = STF.post(B + '/portal/comments', json={'who': 'everyone'}); check('staff cannot change the setting (403)', r.status_code == 403, r.status_code)
r = V.post(B + '/portal/comments', json={'who': 'everyone'}); check('a Viewer cannot change the setting (403)', r.status_code == 403, r.status_code)
r = OWN.post(B + '/portal/comments', json={'who': 'everyone'}); check('owner allows everyone', r.ok and r.json()['who'] == 'everyone', r.text)
check('shared, everyone: Viewer comments', post(V, NS, 'Question').ok)
OWN.post(B + '/portal/comments', json={'who': 'nonsense'})
check('an unknown value falls back to contributors', OWN.get(B + '/portal/comments').json()['who'] == 'contributors', '')
check('own workspace: Viewer comments whatever the setting', post(V, NP, 'Looks good').ok)
r = post(X, NS, 'x'); check('outsider cannot comment (403)', r.status_code == 403, r.status_code)
r = X.get(f'{B}/notes/{NS}/comments'); check('outsider cannot read comments (403)', r.status_code == 403, r.status_code)

# Mentions, editing, deleting
r = post(OWN, NS, f"@{'client2'} please check", [C['client2']['id'], C['outsider']['id']])
names = {u['id']: u['name'] for u in OWN.get(f'{B}/workspaces/{SH}/users').json()}
r = post(OWN, NS, f"@{names[C['client2']['id']]} please check", [C['client2']['id'], C['outsider']['id']]).json()
check('mentions keep members named in the text, drop outsiders', r.get('mentions') == [C['client2']['id']], r)
cid = r.get('id')
r = CL2.put(f'{B}/comments/{cid}', json={'content': 'hacked'}); check('someone else cannot edit a comment (403)', r.status_code == 403, r.status_code)
r = CL2.delete(f'{B}/comments/{cid}'); check('a Contributor cannot delete someone else\'s comment', r.status_code == 403, r.status_code)
mine = post(CL2, NS, 'mine').json()['id']
check('authors delete their own comment', CL2.delete(f'{B}/comments/{mine}').ok)
check('the workspace owner deletes any comment', OWN.delete(f'{B}/comments/{cid}').ok)
r = post(OWN, NS, '<script>x</script>Plain').json(); check('comment text is plain', '<script' not in r.get('content', ''), r)
check('note list shows a comment count', any(i.get('comments', 0) > 0 for i in OWN.get(B + '/notes', params={'workspace_id': SH}).json()), '')
out = php("echo count(get_comments(['post_id'=>%d]));" % NS)
check('notebook comments stay out of normal comment queries', out == '0', out)
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
