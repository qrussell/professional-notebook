"""Meal plan block (ported from Family Notebook !60): field cleaning, meal text searchable,
and who may save."""
import json, os, re, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
C = json.load(open(os.environ.get('CREDS', '/tmp/pronb-site/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
A, M, V = s('admin'), s('member'), s('viewer')
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
W = A.post(B + '/workspaces/create', json={'name': 'Meals', 'color': '#336699'}).json()['id']
for u, r in [('member', 'user'), ('viewer', 'viewer')]:
    A.post(f'{B}/workspaces/{W}/users', json={'email': f'{u}@example.test', 'role': r})
f = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'F', 'parent_id': 0}).json()
n = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'Week', 'parent_id': f['id']}).json()
items = [{'id': 'm1', 'day': 1, 'meal': 'dinner', 'text': 'Lentil soup', 'noteId': '12'},
         {'id': 'm2', 'day': '3x', 'meal': 'brunch', 'text': 'Pancakes <b>!</b>', 'noteId': -4}]
content = {'tabs': [{'id': 'p1', 'title': 'Main', 'blocks': [{'id': 'b1', 'type': 'meal-plan', 'title': 'This week', 'meals': ['dinner', 'lunch', ['x'], ''], 'items': items}]}]}
r = M.put(f"{B}/notes/{n['id']}", json={'title': 'Week', 'content': content}); check('editor saves a Meal plan block', r.ok, r.text)
b = M.get(f"{B}/notes/{n['id']}").json()['content']['tabs'][0]['blocks'][0]
by = {i['id']: i for i in b['items']}
check('meals keep only text values', b['meals'] == ['dinner', 'lunch'], b['meals'])
check('day and noteId are whole numbers', by['m1']['day'] == 1 and by['m1']['noteId'] == 12 and by['m2']['noteId'] == 4 and isinstance(by['m2']['day'], int), by)
check('an unknown meal becomes dinner', by['m2']['meal'] == 'dinner', by['m2'])
r = M.get(B + '/search', params={'workspace_id': W, 'q': 'lentil'}).json(); check('meal text is searchable', isinstance(r, list) and len(r) == 1, r)
r = M.get(B + '/search', params={'workspace_id': W, 'q': 'dinner'}).json(); check('meal kinds are not search text', not any(x['id'] == n['id'] for x in r), r)
r = V.put(f"{B}/notes/{n['id']}", json={'title': 'Week', 'content': content}); check('a Viewer cannot change the plan', r.status_code in (401, 403), r.status_code)
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
