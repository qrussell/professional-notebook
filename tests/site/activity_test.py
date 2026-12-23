"""Activity log for shared workspaces (#49): what is recorded (and what is not: people's own
workspaces, the business opening its own workspaces, repeated opens and autosaves), the portal
list with filters, who may read it (owner all, staff their own shared workspaces, clients
nobody), the CSV (formula-safe), the keep setting and daily purge, privacy export and erase,
and removal with the workspace. Run after setup-site.sh; puts the setting back."""
import json, os, subprocess, requests, csv, io

ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(ROOT + '/creds.json'))
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else str(info)[:300])
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
def php(code):
    path = '/tmp/pronb-activity-test.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()
def uid(u):
    return int(php(f"echo get_user_by('login', '{u}')->ID;"))
def rows(ws):
    return json.loads(php(f"global $wpdb; echo wp_json_encode($wpdb->get_results($wpdb->prepare(\"SELECT * FROM {{$wpdb->prefix}}pronb_activity WHERE workspace_id = %d ORDER BY id\", {ws}), ARRAY_A));"))
def actions(ws):
    return [r['action'] for r in rows(ws)]

O, ST, CL, CL2 = s('owner'), s('staff'), s('client'), s('client2')
CLIENT, CLIENT2 = uid('client'), uid('client2')
CLIENT_NAME = php("echo get_user_by('login', 'client')->display_name;")
saved = php("echo get_option('pronb_activity_months', 'none');")
try:
    check('data version 5 and the activity table', php("global $wpdb; echo get_option('pronb_data_version') . '|' . (int) ($wpdb->get_var(\"SELECT COUNT(*) FROM {$wpdb->prefix}pronb_activity\") !== null);") == '5|1')

    S = O.post(B + '/portal/workspaces', json={'name': 'Activity shared', 'color': '#123456', 'pack': 'none', 'template': 'none'}).json()['id']
    T = ST.post(B + '/portal/workspaces', json={'name': 'Staff activity', 'color': '#123456'}).json()['id']
    r = O.post(f'{B}/workspaces/{S}/users', json={'email': 'client@example.test', 'role': 'contributor'})
    check('adding a client is logged with their name', r.ok and rows(S)[-1]['action'] == 'added_member' and rows(S)[-1]['title'] == CLIENT_NAME and int(rows(S)[-1]['target_id']) == CLIENT, rows(S))
    folder = O.post(B + '/notes/create', json={'workspace_id': S, 'title': 'Plans'}).json()['id']
    note = O.post(B + '/notes/create', json={'workspace_id': S, 'title': '=HYPERLINK("x")', 'parent_id': folder}).json()['id']
    made = [(r['action'], r['object_type'], int(r['object_id'])) for r in rows(S) if r['action'] == 'created']
    check('a new folder and note are logged with their ids', made == [('created', 'folder', folder), ('created', 'note', note)], made)

    before = len(rows(S))
    O.get(f'{B}/notes?workspace_id={S}'); O.get(f'{B}/notes/{note}')
    check('the business opening its own workspace is not logged', len(rows(S)) == before)
    for _ in range(3):
        CL.get(f'{B}/notes?workspace_id={S}'); CL.get(f'{B}/notes/{note}')
    opened = [r for r in rows(S) if r['action'] in ('opened', 'opened_workspace')]
    check('a client opening the workspace and a note: once each a day', sorted(r['action'] for r in opened) == ['opened', 'opened_workspace'] and all(int(r['user_id']) == CLIENT for r in opened), opened)

    for i in range(3):
        O.put(f'{B}/notes/{note}', json={'title': '=HYPERLINK("x")', 'content': {'tabs': [{'id': 't', 'title': 'P', 'blocks': [{'id': 'b', 'type': 'rich-text', 'content': f'<p>v{i}</p>'}]}]}})
    check('three quick saves make one "changed" entry', actions(S).count('changed') == 1, actions(S))
    r = CL.post(f'{B}/notes/{note}/comments', json={'content': 'Looks good', 'page_id': '', 'mentions': []})
    check('a comment is logged', r.ok and 'commented' in actions(S), r.text)
    r = CL.put(f'{B}/notes/{note}', json={'title': 'nope'})
    check('nothing is logged for a refused call', r.status_code == 403 or actions(S).count('changed') == 1)

    O.delete(f'{B}/notes/{note}')
    O.post(f'{B}/notes/{note}/restore')
    last = rows(S)[-2:]
    check('trash and restore are logged with the note title', [r['action'] for r in last] == ['deleted', 'restored'] and last[0]['title'] == '=HYPERLINK("x")', last)

    r = O.post(B + '/portal/invites', json={'emails': ['newperson@example.test'], 'workspace_ids': [S], 'role': 'contributor'})
    check('a portal invitation is logged with the email', r.ok and rows(S)[-1]['action'] == 'invited' and rows(S)[-1]['title'] == 'newperson@example.test', rows(S)[-1])
    O.patch(f'{B}/portal/workspaces/{S}', json={'archived': True})
    O.patch(f'{B}/portal/workspaces/{S}', json={'archived': False})
    check('archiving and back are logged', actions(S)[-2:] == ['archived', 'unarchived'], actions(S)[-2:])

    P = CL.post(B + '/workspaces/create', json={'name': 'My own'}).json()['id']
    pn = CL.post(B + '/notes/create', json={'workspace_id': P, 'title': 'Private'}).json()['id']
    CL.get(f'{B}/notes/{pn}'); CL.delete(f'{B}/notes/{pn}')
    check('people\'s own workspaces are never logged', rows(P) == [], rows(P))

    ST.post(B + '/notes/create', json={'workspace_id': T, 'title': 'Staff note'})
    # Portal list and who may read it.
    r = O.get(B + '/portal/activity'); d = r.json()
    check('the owner reads the log, newest first, with names and labels', r.ok and d['items'] and d['items'][0]['workspace_name'] == 'Staff activity' and d['items'][0]['user_name'] == php("echo get_user_by('login', 'staff')->display_name;") and d['items'][0]['label'] == 'added', d['items'][:1])
    check('it lists the shared workspaces and people for the filters', {S, T} <= {w['id'] for w in d['workspaces']} and CLIENT in {p['id'] for p in d['people']} and d['months'] == 12 and d['can_change'] is True, d.get('people'))
    d = O.get(f'{B}/portal/activity?workspace_id={S}&group=opened').json()
    check('filter by workspace and "Opened"', d['total'] == 2 and {e['action'] for e in d['items']} == {'opened', 'opened_workspace'}, d['items'])
    d = O.get(f'{B}/portal/activity?workspace_id={S}&user_id={CLIENT}').json()
    check('filter by person: what they did and what was done to them', {e['action'] for e in d['items']} >= {'added_member', 'opened', 'commented'}, [e['action'] for e in d['items']])
    d = ST.get(B + '/portal/activity').json()
    seen = {w['id'] for w in d['workspaces']}
    check('staff see only the shared workspaces they manage', T in seen and S not in seen and all(e['workspace_id'] in seen for e in d['items']) and T in {e['workspace_id'] for e in d['items']} and d['can_change'] is False, d['workspaces'])
    check('staff asking for another workspace get nothing', ST.get(f'{B}/portal/activity?workspace_id={S}').json()['total'] == 0)
    check('clients cannot read the log', CL.get(B + '/portal/activity').status_code in (401, 403) and CL.get(B + '/portal/activity.csv').status_code in (401, 403))

    r = O.get(f'{B}/portal/activity.csv?workspace_id={S}')
    lines = list(csv.reader(io.StringIO(r.text)))
    check('the CSV downloads with a header', r.ok and r.headers.get('Content-Type', '').startswith('text/csv') and lines[0] == ['Time (UTC)', 'Person', 'Did', 'Item', 'Kind', 'Workspace'], r.text[:200])
    check('and cells that look like formulas are made safe', any(l[3] == '\'=HYPERLINK("x")' for l in lines[1:]), lines[:4])

    # Keep setting and purge.
    check('staff cannot change how long the log is kept', ST.post(B + '/portal/activity/settings', json={'months': 3}).status_code in (401, 403))
    check('an unknown period is refused', O.post(B + '/portal/activity/settings', json={'months': 5}).status_code == 400)
    check('the owner keeps it 3 months', O.post(B + '/portal/activity/settings', json={'months': 3}).json().get('months') == 3)
    php(f"global $wpdb; $wpdb->insert($wpdb->prefix.'pronb_activity', ['workspace_id'=>{S},'user_id'=>{CLIENT},'action'=>'opened','title'=>'old','created_at'=>gmdate('Y-m-d H:i:s', strtotime('-4 months'))]);")
    php("do_action('pronb_trash_purge');")
    check('the daily job removes entries older than that', not [r for r in rows(S) if r['title'] == 'old'] and rows(S))
    O.post(B + '/portal/activity/settings', json={'months': 0})
    check('"Don\'t keep a log" empties it', php("global $wpdb; echo $wpdb->get_var(\"SELECT COUNT(*) FROM {$wpdb->prefix}pronb_activity\");") == '0')
    CL.post(f'{B}/notes/{note}/comments', json={'content': 'Again', 'page_id': '', 'mentions': []})
    check('and nothing is recorded while it is off', rows(S) == [])
    O.post(B + '/portal/activity/settings', json={'months': 12})

    # Privacy export and erase.
    CL.post(f'{B}/notes/{note}/comments', json={'content': 'Third', 'page_id': '', 'mentions': []})
    O.put(f'{B}/workspaces/{S}/users/{CLIENT}', json={'role': 'viewer'})
    exp = json.loads(php("$r = pronb_export_activity('client@example.test'); echo wp_json_encode($r);"))
    check('privacy export has the client\'s own entries', exp['done'] and any(any(f['value'] == 'commented on' for f in i['data']) for i in exp['data']), exp)
    php("pronb_erase_activity('client@example.test');")
    left = rows(S)
    check('privacy erase removes them and the name in entries about them', all(int(r['user_id']) != CLIENT for r in left) and all(r['title'] != CLIENT_NAME and int(r['target_id']) != CLIENT for r in left) and left, left)

    php(f"pronb_delete_workspace_everything({S});")
    check('a workspace deleted for good takes its log with it', rows(S) == [])
    check('the plugin\'s privacy tools list the activity log', php("echo (int) isset(apply_filters('wp_privacy_personal_data_exporters', [])['professional-notebook-activity']) . (int) isset(apply_filters('wp_privacy_personal_data_erasers', [])['professional-notebook-activity']);") == '11')
finally:
    php("update_option('pronb_activity_months', 12);" if saved in ('none', '') else f"update_option('pronb_activity_months', {int(saved)});")

print(f'{sum(results)}/{len(results)} passed')
raise SystemExit(0 if all(results) else 1)
