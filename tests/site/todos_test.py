"""Client to-dos with due dates (1.1.0, #22): checklist items take a person and a due date,
Contributors can't change them, open ones show in Upcoming and in reminder emails, which go to
the person named (everyone when nobody is)."""
import json, os, subprocess, datetime, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
LOG = ROOT + '/site/wp-content/mail.log'
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
OWN, CL, CL2 = [s(u) for u in ['owner', 'client', 'client2']]
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
def php(code):
    open('/tmp/pronb-td.php', 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', '/tmp/pronb-td.php'], capture_output=True, text=True).stdout.strip()
def mails():
    return [json.loads(l) for l in open(LOG) if l.strip()] if os.path.exists(LOG) else []
def to(u):
    return [m['message'] for m in mails() if (m['to'] if isinstance(m['to'], str) else m['to'][0]) == f'{u}@example.test']
RESET = "foreach(['pronb_email_prefs','pronb_reminders_sent','pronb_digest_sent'] as $k) delete_metadata('user',0,$k,'',true); delete_option('pronb_email_alerts');"
php(RESET)
today = datetime.date.fromisoformat(php("echo current_time('Y-m-d');"))
day = lambda n: (today + datetime.timedelta(days=n)).isoformat()
WS = OWN.post(B + '/workspaces/create', json={'name': 'Todo shared', 'color': '#0f766e', 'kind': 'shared'}).json()['id']
for u in ['client', 'client2']:
    OWN.post(f'{B}/workspaces/{WS}/users', json={'email': f'{u}@example.test', 'role': 'contributor'})
F = OWN.post(B + '/notes/create', json={'workspace_id': WS, 'title': 'F', 'parent_id': 0}).json()['id']
N = OWN.post(B + '/notes/create', json={'workspace_id': WS, 'title': 'Steps', 'parent_id': F}).json()['id']
cid, cid2 = C['client']['id'], C['client2']['id']
item = lambda i, text, **k: {'id': i, 'text': text, 'category': '', 'completed': False, **k}
body = lambda items: {'title': 'Steps', 'content': {'tabs': [{'id': 't1', 'title': 'P', 'blocks': [{'id': 'b1', 'type': 'checklist', 'items': items}]}]}}
got = lambda r: r.json()['content']['tabs'][0]['blocks'][0]['items']

g = got(OWN.put(f'{B}/notes/{N}', json=body([item(1, 'x', assignee='7abc', due='2026-02-31'), item(2, 'y', assignee=['a'], due='<b>'), item(3, 'z')])))
check('person and due date are cleaned', isinstance(g[0]['assignee'], int) and g[0]['due'] == '' and isinstance(g[1]['assignee'], int) and g[1]['due'] == '', g)
check('items without them stay as they were', 'due' not in g[2] and 'assignee' not in g[2], g[2])
ITEMS = [item(1, 'Sign the form', assignee=cid, due=day(1)), item(2, 'Book the survey', assignee=cid2, due=day(1)), item(3, 'Bring photos', due=day(1)),
         item(4, 'Already done', assignee=cid, due=day(1), completed=True), item(5, 'Next week', assignee=cid, due=day(6)), item(6, 'Late', due=day(-3))]
OWN.put(f'{B}/notes/{N}', json=body(ITEMS))
up = lambda sess: sess.get(B + '/upcoming', params={'workspace_id': WS, 'days': 60}).json()
u = {d['title']: d for d in up(CL)}
check('open to-dos with a due date show in Upcoming; done and past ones do not', set(u) == {'Sign the form', 'Book the survey', 'Bring photos', 'Next week'}, list(u))
check('a client sees which are for them, and no other client\'s name', u['Sign the form']['mine'] is True and u['Book the survey']['mine'] is False and u['Book the survey']['who'] == '' and 'assignee' not in u['Book the survey'], u)
o = {d['title']: d for d in up(OWN)}
check('the owner sees whose it is', o['Book the survey']['who'] != '' and o['Bring photos']['who'] == '', o)
check('due tomorrow counts as soon, next week does not', u['Sign the form']['soon'] is True and u['Next week']['soon'] is False)
r = CL.put(f'{B}/notes/{N}', json=body([dict(ITEMS[0], completed=True, due=day(30), assignee=0)] + ITEMS[1:]))
g = got(r); check('a Contributor ticks their to-do but can\'t change its date or person', g[0]['completed'] is True and g[0]['due'] == day(1) and g[0]['assignee'] == cid, g[0])
check('a ticked to-do leaves Upcoming', 'Sign the form' not in {d['title'] for d in up(CL)})
CL.put(f'{B}/notes/{N}', json=body(ITEMS))
open(LOG, 'w').close(); php(f"pronb_run_daily_emails('{day(0)}');")
a, b, c = ''.join(to('client')), ''.join(to('client2')), ''.join(to('owner'))
check('the reminder the day before goes to the person it is for', 'Sign the form' in a and 'Sign the form' not in b and 'Sign the form' not in c, [m['to'] for m in mails()])
check('a to-do for nobody in particular reminds everyone', all('Bring photos' in x for x in (a, b, c)))
check('not due yet and done ones are not in the email', 'Next week' not in a and 'Already done' not in a)
OWN.delete(f'{B}/workspaces/{WS}/users/{cid2}')
open(LOG, 'w').close(); php(RESET + f"pronb_run_daily_emails('{day(0)}');")
check('when that person left the workspace, everyone is reminded', 'Book the survey' in ''.join(to('owner')))
OWN.delete(f'{B}/workspaces/{WS}'); php(RESET)
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
