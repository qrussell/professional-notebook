# Upgrade from 0.1.0 (data version 1) to the current plugin. Run through upgrade_test.sh, which
# builds a site with the old zip, runs `upgrade_test.py seed`, replaces the plugin files with the
# current zip the way a WordPress update does (no activation hook), then runs `upgrade_test.py check`.
import json, os, subprocess, sys, requests

ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
STATE = ROOT + '/upgrade-state.json'
U = 'http://localhost:8099'
B = U + '/wp-json/professional-notebook/v1'


def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r


def php(code):
    src = "<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; %s" % (ROOT, code)
    open('/tmp/pronb-upgrade.php', 'w').write(src)
    return subprocess.run(['php', '/tmp/pronb-upgrade.php'], capture_output=True, text=True).stdout.strip()


NOTE = {'tabs': [{'id': 't1', 'title': 'Main', 'blocks': [
    {'id': 'b1', 'type': 'rich-text', 'content': '<p>Keys are <b>under the mat</b></p>'},
    {'id': 'b2', 'type': 'checklist', 'items': [{'id': 1, 'text': 'Water plants', 'completed': True}, {'id': 2, 'text': 'Feed cat', 'completed': False}]},
]}, {'id': 't2', 'title': 'Second page', 'blocks': []}]}


def seed():
    A, O, M, V = s('admin'), s('owner'), s('member'), s('viewer')
    st = {}
    # The business account (the "owner" user) runs a workspace for a client; in 0.1.0 there was no
    # notebook owner yet, so the option is not set.
    php("delete_option('pronb_owner_user_id'); update_option('pronb_app_name', 'Acme Client Notes'); update_option('pronb_app_icon_id', 0);")
    ws = O.post(B + '/workspaces/create', json={'name': 'Smith house', 'color': '#225588'}).json(); st['biz'] = int(ws['id'])
    for u, role in [('client', 'user'), ('viewer', 'viewer')]:
        r = O.post(f"{B}/workspaces/{st['biz']}/users", json={'email': f'{u}@example.test', 'role': role}); assert r.ok, r.text
    folder = O.post(B + '/notes/create', json={'workspace_id': st['biz'], 'title': 'Move in', 'parent_id': 0}).json()
    note = O.post(B + '/notes/create', json={'workspace_id': st['biz'], 'title': 'House notes', 'parent_id': folder['id']}).json()
    cur = O.get(f"{B}/notes/{note['id']}").json()
    r = O.put(f"{B}/notes/{note['id']}", json={'content': NOTE, 'last_modified': cur.get('last_modified')}); assert r.ok, r.text
    st['folder'], st['note'] = folder['id'], note['id']
    # A member's own workspace.
    mw = M.post(B + '/workspaces/create', json={'name': 'Member home', 'color': '#663399'}).json(); st['mine'] = int(mw['id'])
    mn = M.post(B + '/notes/create', json={'workspace_id': st['mine'], 'title': 'Groceries', 'parent_id': 0}).json(); st['mine_note'] = mn['id']
    t = O.post(B + '/templates', json={'workspace_id': st['biz'], 'title': 'Visit report', 'content': NOTE}).json(); st['tpl'] = t.get('id')
    st['join_code'] = php("global $wpdb; echo $wpdb->get_var($wpdb->prepare(\"SELECT join_code FROM {$wpdb->prefix}pronb_workspaces WHERE id=%d\", " + str(st['biz']) + "));")
    st['version'] = php("echo get_option('pronb_data_version');")
    st['counts'] = json.loads(php("global $wpdb; echo json_encode(['posts'=>(int)$wpdb->get_var(\"SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type IN ('pronb_note_page','pronb_template')\"), 'members'=>(int)$wpdb->get_var(\"SELECT COUNT(*) FROM {$wpdb->prefix}pronb_workspace_members\"), 'workspaces'=>(int)$wpdb->get_var(\"SELECT COUNT(*) FROM {$wpdb->prefix}pronb_workspaces\")]);"))
    # Older versions could store the same person twice in a workspace: add a weaker duplicate row
    # for the client (data version 4 keeps one row per person, the strongest role).
    php("global $wpdb; $wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>" + str(st['biz']) + ", 'user_id'=>" + str(C['client']['id']) + ", 'app_role'=>'viewer']);")
    json.dump(st, open(STATE, 'w'))
    print('seeded 0.1.0 data:', st)


def check():
    st = json.load(open(STATE))
    results = []

    def chk(name, cond, info=''):
        results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)

    chk('the old site was on data version 1', st['version'] == '1', st['version'])
    # First request after the files change: WordPress runs no activation hook on an update.
    r = requests.get(U + '/'); chk('the site loads after the update', r.ok, r.status_code)
    chk('data version is now the current one', php("echo get_option('pronb_data_version') . '/' . PRONB_DATA_VERSION;") in ('6/6',), php("echo get_option('pronb_data_version');"))
    dup = php("global $wpdb; echo json_encode($wpdb->get_col($wpdb->prepare(\"SELECT app_role FROM {$wpdb->prefix}pronb_workspace_members WHERE workspace_id=%d AND user_id=%d\", " + str(st['biz']) + ", " + str(C['client']['id']) + ")));")
    chk('the duplicate members row is gone and the stronger role kept', dup == '["user"]', dup)
    idx = php("global $wpdb; echo implode(',', $wpdb->get_col(\"SELECT name FROM pragma_index_list('{$wpdb->prefix}pronb_workspace_members')\"));")
    chk('the members table has the workspace + person and person indexes', 'workspace_user' in idx and 'user_id' in idx, idx)
    r = php("global $wpdb; $wpdb->suppress_errors(true); echo $wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>" + str(st['biz']) + ", 'user_id'=>" + str(C['client']['id']) + ", 'app_role'=>'viewer']) ? 'added' : 'refused';")
    chk('a second row for the same person is refused', r == 'refused', r)
    acols = php("global $wpdb; echo implode(',', $wpdb->get_col(\"SELECT name FROM pragma_table_info('{$wpdb->prefix}pronb_activity')\"));").split(',')
    chk('data version 5 adds the activity log table', {'workspace_id', 'user_id', 'action', 'object_id', 'title', 'target_id', 'created_at'} <= set(acols), acols)
    cols = php("global $wpdb; echo implode(',', $wpdb->get_col(\"SELECT name FROM pragma_table_info('{$wpdb->prefix}pronb_workspaces')\"));").split(',')
    chk('workspaces table gained kind, logo, cover, contact and archived columns', all(c in cols for c in ['kind', 'logo_id', 'cover_id', 'contact', 'archived']), cols)
    chk('invitations table created', php("global $wpdb; echo $wpdb->get_var(\"SELECT name FROM sqlite_master WHERE name='{$wpdb->prefix}pronb_invites'\");").endswith('pronb_invites'))
    counts = json.loads(php("global $wpdb; echo json_encode(['posts'=>(int)$wpdb->get_var(\"SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_type IN ('pronb_note_page','pronb_template')\"), 'members'=>(int)$wpdb->get_var(\"SELECT COUNT(*) FROM {$wpdb->prefix}pronb_workspace_members\"), 'workspaces'=>(int)$wpdb->get_var(\"SELECT COUNT(*) FROM {$wpdb->prefix}pronb_workspaces\")]);"))
    chk('no workspaces, members, notes or templates lost', counts == st['counts'], (counts, st['counts']))
    brand = json.loads(php("echo json_encode(get_option('pronb_brand'));") or 'null') or {}
    chk('the old app name moved into the brand settings', brand.get('app_name') == 'Acme Client Notes', brand)
    chk('the old app name and icon options are gone', php("echo json_encode([get_option('pronb_app_name', null), get_option('pronb_app_icon_id', null)]);") == '[null,null]')
    chk('the notebook roles exist', php("echo (get_role('pronb_owner') && get_role('pronb_staff') && get_role('pronb_member')) ? 'y' : 'n';") == 'y')
    chk('administrators got the notebook capabilities', php("echo get_role('administrator')->has_cap('pronb_manage_notebook') ? 'y' : 'n';") == 'y')
    kinds = json.loads(php("global $wpdb; echo json_encode($wpdb->get_col(\"SELECT DISTINCT kind FROM {$wpdb->prefix}pronb_workspaces\"));"))
    chk('with no notebook owner set, every old workspace is personal', kinds == ['personal'], kinds)

    O, M, V, CL, X = s('owner'), s('member'), s('viewer'), s('client'), s('outsider')
    ws = {int(w['id']): w for w in O.get(B + '/workspaces').json()}
    chk('the workspace owner still sees the workspace with its name and colour', st['biz'] in ws and ws[st['biz']]['name' if 'name' in ws[st['biz']] else 'workspace_name'] == 'Smith house', ws.get(st['biz']))
    got = CL.get(f"{B}/notes/{st['note']}")
    chk('a member still reads the note', got.ok, got.status_code)
    content = got.json().get('content', {}) if got.ok else {}
    blocks = content.get('tabs', [{}])[0].get('blocks', [])
    chk('note content, pages and ticks are unchanged', len(content.get('tabs', [])) == 2 and '<b>under the mat</b>' in blocks[0].get('content', '') and blocks[1]['items'][0]['completed'] is True, content)
    users = {u['user_id'] if 'user_id' in u else u['id']: u for u in O.get(f"{B}/workspaces/{st['biz']}/users").json()}
    roles = {str(k): v.get('role') for k, v in users.items()}
    chk('member roles are kept', roles.get(str(C['client']['id'])) == 'user' and roles.get(str(C['viewer']['id'])) == 'viewer', roles)
    r = V.put(f"{B}/notes/{st['note']}", json={'title': 'hacked'}); chk('a Viewer still cannot edit', r.status_code == 403, r.status_code)
    r = X.get(f"{B}/notes/{st['note']}"); chk('an outsider still cannot read', r.status_code == 403, r.status_code)
    cur = M.get(f"{B}/notes/{st['mine_note']}").json()
    r = M.put(f"{B}/notes/{st['mine_note']}", json={'title': 'Groceries and more', 'last_modified': cur.get('last_modified')}); chk("a member still edits notes in their own workspace", r.ok, r.text[:200])
    r = CL.get(B + '/search', params={'workspace_id': st['biz'], 'q': 'mat'})
    chk('search finds text in notes saved before the update', r.ok and any(h['id'] == st['note'] for h in r.json()), r.text[:200])
    r = O.get(B + '/templates', params={'workspace_id': st['biz']})
    chk('the old template is still listed', r.ok and any(t.get('id') == st['tpl'] for t in r.json()), r.text[:200])
    if st.get('join_code'):
        r = X.post(B + '/join', json={'code': st['join_code']})
        chk("0.1.0's join code no longer lets anyone in", r.status_code >= 400 and st['biz'] not in {int(w['id']) for w in X.get(B + '/workspaces').json()}, (r.status_code, r.text[:200]))
    # The admin now names the business account as notebook owner: its workspaces become shared.
    out = php("wp_set_current_user(1); $r = pronb_set_notebook_owner('Owner', 'owner@example.test'); echo is_wp_error($r) ? $r->get_error_message() : 'ok';")
    chk('the admin can name the notebook owner after the update', out == 'ok', out)
    kind = php("global $wpdb; echo $wpdb->get_var($wpdb->prepare(\"SELECT kind FROM {$wpdb->prefix}pronb_workspaces WHERE id=%d\", " + str(st['biz']) + "));")
    chk("the owner's old workspace becomes a shared workspace", kind == 'shared', kind)
    kind = php("global $wpdb; echo $wpdb->get_var($wpdb->prepare(\"SELECT kind FROM {$wpdb->prefix}pronb_workspaces WHERE id=%d\", " + str(st['mine']) + "));")
    chk("a member's own workspace stays personal", kind == 'personal', kind)
    r = O.get(B + '/portal/summary'); chk('the owner portal works on upgraded data', r.ok, r.text[:200])
    r = requests.get(U + '/pro/'); chk('the signed-out app page shows the sign-in card with the old app name', r.ok and 'Acme Client Notes' in r.text, r.status_code)
    print(f"\n{sum(results)}/{len(results)} passed")
    raise SystemExit(0 if all(results) else 1)


if __name__ == '__main__':
    {'seed': seed, 'check': check}[sys.argv[1]]()
