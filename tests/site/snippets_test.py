"""Text templates (snippets, ported from Family Notebook !49): built-in business set,
save/list by kind, who may save, cleaning, and that snippets never become note templates."""
import json, os, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
C = json.load(open(os.environ.get('CREDS', '/tmp/pronb-site/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
A, M, V, X = s('admin'), s('member'), s('viewer'), s('outsider')
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
W = A.post(B + '/workspaces/create', json={'name': 'Snippets', 'color': '#336699'}).json()['id']
for u, r in [('member', 'user'), ('viewer', 'viewer')]:
    A.post(f'{B}/workspaces/{W}/users', json={'email': f'{u}@example.test', 'role': r})
sn = M.get(B + '/templates', params={'workspace_id': W, 'kind': 'snippet'}).json()
ids = [t['id'] for t in sn]
check('built-in text templates are the business set', {'builtin-client-meeting', 'builtin-phone-call', 'builtin-visit-notes', 'builtin-next-steps'} <= set(ids), ids)
check('no family snippets', not any(x in ids for x in ['builtin-babysitter-night', 'builtin-doctor-visit']), ids)
check('built-in snippets use placeholders', '{{date}}' in json.dumps(sn), '')
r = M.post(B + '/templates', json={'workspace_id': W, 'kind': 'snippet', 'title': 'Intake', 'content': {'html': '<p>Hi {{me}}<script>x</script><time class="pn-date" datetime="2027-01-02">2 Jan</time></p>'}})
check('editor saves a text template', r.ok, r.text)
mine = [t for t in M.get(B + '/templates', params={'workspace_id': W, 'kind': 'snippet'}).json() if t['title'] == 'Intake']
html = mine[0]['content']['html'] if mine else ''
check('saved text template is cleaned but keeps date chips', '<script' not in html and '{{me}}' in html and '<time' in html, html)
notes = M.get(B + '/templates', params={'workspace_id': W}).json()
check('text templates are not listed as note templates', all(t.get('kind', 'note') == 'note' for t in notes) and 'Intake' not in [t['title'] for t in notes], [t['title'] for t in notes])
r = V.post(B + '/templates', json={'workspace_id': W, 'kind': 'snippet', 'title': 'x', 'content': {'html': '<p>x</p>'}}); check('viewer cannot save a text template (403)', r.status_code == 403, r.status_code)
r = X.get(B + '/templates', params={'workspace_id': W, 'kind': 'snippet'}); check('outsider cannot list workspace text templates (403)', r.status_code == 403, r.status_code)
r = M.post(B + '/templates', json={'workspace_id': W, 'kind': 'snippet', 'title': '', 'content': {'html': '<p>x</p>'}}); check('a text template needs a name (400)', r.status_code == 400, r.status_code)
f = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'F', 'parent_id': 0}).json()
r = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'N', 'parent_id': f['id'], 'template_id': mine[0]['id'] if mine else 0}).json()
c = M.get(f"{B}/notes/{r['id']}").json()['content']
check('a text template cannot be used as a note template', 'Intake' not in json.dumps(c) and 'Hi ' not in json.dumps(c), c)
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
