"""Board block (ported from Family Notebook !59): field cleaning, due cards in Upcoming
(not in the last column), and the person picker's member list in shared workspaces."""
import json, os, datetime, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
C = json.load(open(os.environ.get('CREDS', '/tmp/pronb-site/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
A, M, V, O, CL, CL2 = s('admin'), s('member'), s('viewer'), s('owner'), s('client'), s('client2')
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
d = lambda n: (datetime.date.today() + datetime.timedelta(days=n)).isoformat()
W = A.post(B + '/workspaces/create', json={'name': 'Boards', 'color': '#336699'}).json()['id']
for u, r in [('member', 'user'), ('viewer', 'viewer')]:
    A.post(f'{B}/workspaces/{W}/users', json={'email': f'{u}@example.test', 'role': r})
f = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'F', 'parent_id': 0}).json()
n = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'Project', 'parent_id': f['id']}).json()
cols = [{'id': 'todo', 'name': 'To do'}, {'id': 'doing', 'name': 'Doing'}, {'id': 'done', 'name': 'Done'}]
items = [{'id': 'k1', 'col': 'todo', 'text': 'Order tiles', 'assignee': '7abc', 'due': d(2)},
         {'id': 'k2', 'col': 'done', 'text': 'Measure kitchen', 'due': d(1)},
         {'id': 'k3', 'col': 'doing', 'text': 'Bad due', 'due': '2027-02-31'},
         {'id': 'k4', 'col': 'doing', 'text': '<img src=x onerror=alert(1)>', 'note': 'Call first', 'assignee': -5}]
content = {'tabs': [{'id': 'p1', 'title': 'Main', 'blocks': [{'id': 'b1', 'type': 'board', 'title': 'Kitchen', 'columns': cols, 'items': items}]}]}
r = M.put(f"{B}/notes/{n['id']}", json={'title': 'Project', 'content': content}); check('editor saves a Board block', r.ok, r.text)
by = {i['id']: i for i in M.get(f"{B}/notes/{n['id']}").json()['content']['tabs'][0]['blocks'][0]['items']}
check('assignee is a whole number', by['k1']['assignee'] == 7 and by['k4']['assignee'] == 5, (by['k1'], by['k4']))
check('an impossible due date is emptied', by['k3'].get('due') == '', by['k3'])
check('card text is stored as plain text (the app shows it escaped)', by['k4']['text'] == '<img src=x onerror=alert(1)>', by['k4'])
up = V.get(B + '/upcoming', params={'workspace_id': W}).json()
titles = [u['title'] for u in up]
check('a due card shows in Upcoming', 'Order tiles' in titles and any(u.get('source') == 'board' for u in up), up)
check('a card in the last column (done) is left out', 'Measure kitchen' not in titles, titles)
check('a card without a valid due date is left out', 'Bad due' not in titles, titles)
r = M.get(B + '/search', params={'workspace_id': W, 'q': 'tiles'}).json(); check('card text is searchable', isinstance(r, list) and len(r) >= 1, r)
r = M.get(B + '/search', params={'workspace_id': W, 'q': 'todo'}).json(); check('column ids are not search text', r == [], r)
r = V.put(f"{B}/notes/{n['id']}", json={'title': 'Project', 'content': content}); check('a Viewer cannot change the board', r.status_code in (401, 403), r.status_code)
# Person picker list in a shared workspace: clients see only the business side.
S = O.post(B + '/portal/workspaces', json={'name': 'Shared board', 'color': '#225588'}).json()
sid = S.get('id') or S.get('workspace', {}).get('id')
for c in ('client', 'client2'):
    O.post(f'{B}/workspaces/{sid}/users', json={'email': f'{c}@example.test', 'role': 'viewer'})
mem = CL.get(f'{B}/workspaces/{sid}/card').json().get('members', [])
check('a client picking people sees no other clients', mem and all(m.get('name') != 'client2' and 'client2' not in json.dumps(m) for m in mem), mem)
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
