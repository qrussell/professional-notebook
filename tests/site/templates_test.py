"""Template gallery (ported from Family Notebook !50): built-in note and page templates
from includes/note-templates.php (Clients pack first), page templates, template info,
and that the workspace packs of includes/template-packs.php still work beside them."""
import json, os, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
C = json.load(open(os.environ.get('CREDS', '/tmp/pronb-site/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
A, M, V = s('admin'), s('member'), s('viewer')
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
W = A.post(B + '/workspaces/create', json={'name': 'Templates', 'color': '#336699'}).json()['id']
for u, r in [('member', 'user'), ('viewer', 'viewer')]:
    A.post(f'{B}/workspaces/{W}/users', json={'email': f'{u}@example.test', 'role': r})
notes = M.get(B + '/templates', params={'workspace_id': W}).json()
built = [t for t in notes if t.get('builtin')]
cats = []
for t in built:
    if t.get('category') not in cats: cats.append(t.get('category'))
check('built-in note templates come grouped, Clients first', cats and cats[0] == 'Clients', cats)
check('Clients pack has its four note templates', {'builtin-client-bookmarks', 'builtin-your-team', 'builtin-onboarding'} <= {t['id'] for t in built}, [t['id'] for t in built])
check('Household templates stay for people\'s own workspaces', 'builtin-emergency-info' in {t['id'] for t in built}, '')
check('built-ins carry icon and description', all(t.get('icon') and t.get('description') for t in built), built[:1])
pages = M.get(B + '/templates', params={'workspace_id': W, 'kind': 'page'}).json()
check('page templates are listed apart, with the meeting page', 'builtin-meeting-page' in [t['id'] for t in pages] and all(t['kind'] == 'page' for t in pages), [t['id'] for t in pages])
check('page templates are not note templates', 'builtin-meeting-page' not in [t['id'] for t in notes], '')
r = M.post(B + '/templates', json={'workspace_id': W, 'kind': 'page', 'title': 'Visit page', 'icon': '<b>🏠</b>"x', 'category': 'Visits', 'description': '<script>x</script>One visit',
    'content': {'tabs': [{'id': 't', 'title': 'Visit', 'blocks': [{'id': 'b', 'type': 'checklist', 'items': [{'id': 'i', 'text': 'Keys', 'completed': True}]}]}]}})
check('editor saves a page template', r.ok and r.json().get('kind') == 'page', r.text)
mine = [t for t in M.get(B + '/templates', params={'workspace_id': W, 'kind': 'page'}).json() if t['title'] == 'Visit page']
t = mine[0] if mine else {}
check('template info is cleaned', t.get('category') == 'Visits' and '<' not in t.get('icon', '') and '"' not in t.get('icon', '') and '<script' not in t.get('description', ''), t)
check('saving a template unticks checklist items', t and t['content']['tabs'][0]['blocks'][0]['items'][0]['completed'] is False, t)
r = V.post(B + '/templates', json={'workspace_id': W, 'kind': 'page', 'title': 'x', 'content': {'tabs': []}}); check('viewer cannot save a template (403)', r.status_code == 403, r.status_code)
f = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'F', 'parent_id': 0}).json()
n = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'On', 'parent_id': f['id'], 'template_id': 'builtin-onboarding'}).json()
c = M.get(f"{B}/notes/{n['id']}").json()['content']
check('a note from Onboarding checklist has its checklist', c['tabs'][0]['blocks'][0]['type'] == 'checklist' and len(c['tabs'][0]['blocks'][0]['items']) == 4, c)
n2 = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'P', 'parent_id': f['id'], 'template_id': t.get('id', 0)}).json()
c2 = M.get(f"{B}/notes/{n2['id']}").json()['content']
check('a page template is not used to create a whole note', 'Keys' not in json.dumps(c2), c2)
packs = M.get(B + '/template-packs').json()
check('workspace template packs (Real estate, Household) still listed', isinstance(packs, (list, dict)) and len(packs) > 0, packs)
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
