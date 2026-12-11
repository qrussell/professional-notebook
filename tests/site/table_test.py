"""Table block (ported from Family Notebook !58): column kinds and options cleaned,
cells kept as plain text, numbers and booleans, rows searchable, who may save."""
import json, os, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
C = json.load(open(os.environ.get('CREDS', '/tmp/pronb-site/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
A, M, V = s('admin'), s('member'), s('viewer')
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
W = A.post(B + '/workspaces/create', json={'name': 'Tables', 'color': '#336699'}).json()['id']
for u, r in [('member', 'user'), ('viewer', 'viewer')]:
    A.post(f'{B}/workspaces/{W}/users', json={'email': f'{u}@example.test', 'role': r})
f = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'F', 'parent_id': 0}).json()
n = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'Price list', 'parent_id': f['id']}).json()
cols = [{'id': 'c1', 'name': '<b>Item</b>', 'kind': 'text', 'options': []},
        {'id': 'c2', 'name': 'Price', 'kind': 'number', 'options': []},
        {'id': 'c3', 'name': 'Done', 'kind': 'checkbox', 'options': []},
        {'id': 'c4', 'name': 'Stage', 'kind': 'choice', 'options': ['Quote', 'Booked', ['x']]},
        {'id': 'c5', 'name': 'Odd', 'kind': '<script>', 'options': []}]
rows = [{'id': 'r1', 'cells': {'c1': 'Roof inspection <script>alert(1)</script>', 'c2': 120.5, 'c3': True, 'c4': 'Booked'}},
        {'id': 'r 2!', 'cells': {'c1': 'Gutters', 'c2': '80', 'c3': False}}]
content = {'tabs': [{'id': 'p1', 'title': 'Main', 'blocks': [{'id': 'b1', 'type': 'table', 'title': 'Quotes', 'columns': cols, 'rows': rows}]}]}
r = M.put(f"{B}/notes/{n['id']}", json={'title': 'Price list', 'content': content}); check('editor saves a Table block', r.ok, r.text)
b = M.get(f"{B}/notes/{n['id']}").json()['content']['tabs'][0]['blocks'][0]
cb = {c['id']: c for c in b['columns']}
check('column names are stored as plain text (the app shows them escaped)', cb['c1']['name'] == '<b>Item</b>', cb['c1'])
check('an unknown column kind becomes text', cb['c5']['kind'] == 'text', cb['c5'])
check('choice options keep only text', cb['c4']['options'] == ['Quote', 'Booked'], cb['c4'])
cells = b['rows'][0]['cells']
check('numbers and booleans are kept as they are', cells['c2'] == 120.5 and cells['c3'] is True, cells)
check('cell text is stored as plain text (the app shows it escaped)', cells['c1'] == 'Roof inspection <script>alert(1)</script>', cells['c1'])
check('a numeric string stays a string', b['rows'][1]['cells']['c2'] == '80', b['rows'][1]['cells'])
check('a row id is cleaned', b['rows'][1]['id'] == 'r2', b['rows'][1]['id'])
r = M.get(B + '/search', params={'workspace_id': W, 'q': 'Gutters'}).json()
check('cell text is searchable', any(x.get('id') == n['id'] or x.get('note_id') == n['id'] for x in r) if isinstance(r, list) else False, r)
r = V.put(f"{B}/notes/{n['id']}", json={'title': 'Price list', 'content': content}); check('a Viewer cannot save the table', r.status_code in (401, 403), r.status_code)
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
