"""Dates block and Upcoming (ported from Family Notebook !51): field cleaning, repeats,
date chips in text, who may read /upcoming, and the Clients Key dates template."""
import json, os, datetime, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
C = json.load(open(os.environ.get('CREDS', '/tmp/pronb-site/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
A, M, V, X = s('admin'), s('member'), s('viewer'), s('outsider')
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
W = A.post(B + '/workspaces/create', json={'name': 'Dates', 'color': '#336699'}).json()['id']
W2 = A.post(B + '/workspaces/create', json={'name': 'Other', 'color': '#336699'}).json()['id']
for u, r in [('member', 'user'), ('viewer', 'viewer')]:
    A.post(f'{B}/workspaces/{W}/users', json={'email': f'{u}@example.test', 'role': r})
today = datetime.date.today()
d = lambda n: (today + datetime.timedelta(days=n)).isoformat()
f = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'F', 'parent_id': 0}).json()
n = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'Closing', 'parent_id': f['id']}).json()
content = {'tabs': [{'id': 'p1', 'title': 'Timeline', 'blocks': [{'id': 'b1', 'type': 'dates', 'title': 'Key dates', 'items': [
    {'id': 'i1', 'title': 'Inspection', 'date': d(3), 'time': '10:30', 'repeat': 'none', 'remindDays': 7},
    {'id': 'i2', 'title': 'Closing', 'date': d(20), 'repeat': 'bogus', 'remindDays': 2},
    {'id': 'i3', 'title': 'Old', 'date': d(-10), 'repeat': 'none'},
    {'id': 'i4', 'title': 'Bad date', 'date': '2027-13-45', 'time': '25:99'},
    {'id': 'i5', 'title': 'Anniversary', 'date': (today.replace(year=today.year - 3) + datetime.timedelta(days=5)).isoformat() if not (today.month == 2 and today.day > 22) else d(5), 'repeat': 'yearly', 'remindDays': 7}]}]},
    {'id': 'p2', 'title': 'Notes', 'blocks': [{'id': 'b2', 'type': 'rich-text', 'content': f'<p>Walkthrough <time class="pn-date" datetime="{d(1)}">x</time></p>'}]}]}
r = M.put(f"{B}/notes/{n['id']}", json={'title': 'Closing', 'content': content}); check('editor saves a Dates block', r.ok, r.text)
items = M.get(f"{B}/notes/{n['id']}").json()['content']['tabs'][0]['blocks'][0]['items']
by = {i['id']: i for i in items}
check('an unknown repeat becomes none', by['i2']['repeat'] == 'none', by['i2'])
check('an impossible date and time are emptied', not by['i4'].get('date') and not by['i4'].get('time'), by['i4'])
check('a good time is kept', by['i1'].get('time') == '10:30', by['i1'])
up = V.get(B + '/upcoming', params={'workspace_id': W}).json()
titles = [u['title'] for u in up]
check('viewer sees Upcoming', isinstance(up, list) and 'Inspection' in titles, up)
check('past and invalid dates are left out', 'Old' not in titles and 'Bad date' not in titles, titles)
check('a yearly date shows its next time', any(u['title'] == 'Anniversary' and u['date'] == d(5) for u in up), [u for u in up if u['title'] == 'Anniversary'])
check('a date chip in text is listed with its page', any(u['date'] == d(1) and u['page_id'] == 'p2' for u in up), up)
check('soon follows the reminder window', [u['soon'] for u in up if u['title'] == 'Inspection'] == [True] and [u['soon'] for u in up if u['title'] == 'Closing'] == [False], up)
check('sorted by date', [u['date'] for u in up] == sorted(u['date'] for u in up), [u['date'] for u in up])
r = X.get(B + '/upcoming', params={'workspace_id': W}); check('outsider cannot read Upcoming (403)', r.status_code == 403, r.status_code)
r = requests.get(B + '/upcoming', params={'workspace_id': W}); check('Upcoming needs sign-in', r.status_code == 401, r.status_code)
check('another workspace has none of these dates', A.get(B + '/upcoming', params={'workspace_id': W2}).json() == [], '')
r = M.get(B + '/search', params={'workspace_id': W, 'q': 'yearly'}).json(); check('repeat values are not search text', r == [], r)
tpl = [t for t in M.get(B + '/templates', params={'workspace_id': W}).json() if t['id'] == 'builtin-key-dates']
check('Clients pack has Key dates with a Dates block', tpl and tpl[0]['content']['tabs'][0]['blocks'][0]['type'] == 'dates', tpl)
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
