"""Trash and note history (security and gaps review 2026-12-21, gap 1, issue #45): deleted notes,
folders and workspaces go to a trash for EMPTY_TRASH_DAYS (30) and can be restored; only the
workspace owner deletes for good; notes keep earlier versions that Editors can read and restore.
Run after setup-site.sh; puts its settings back."""
import json, os, subprocess, requests

SITE = 'http://localhost:8099'
B = SITE + '/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
MU = ROOT + '/site/wp-content/mu-plugins/pronb-test-trash.php'
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)

def php(code):
    path = '/tmp/pronb-trash.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()

def make_user(login, role):
    out = php(f"""$id = username_exists('{login}') ?: wp_insert_user(['user_login'=>'{login}','user_pass'=>'{login}-pass-123','user_email'=>'{login}@example.test','display_name'=>'{login}','role'=>'{role}']);
list($pw) = WP_Application_Passwords::create_new_application_password($id, ['name'=>'trash-'.wp_generate_password(6,false)]);
echo $id, ' ', $pw;""")
    uid, pw = out.split()[-2:]
    s = requests.Session(); s.auth = (login, pw); s.uid = int(uid)
    return s

def api(u):
    s = requests.Session(); s.auth = (u, C[u]['app'].replace(' ', '')); return s

def add_member(ws, uid, role):
    php(f"$wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{ws},'user_id'=>{uid},'app_role'=>'{role}']); pronb_forget_workspace_state({ws});")

def body(text, page='Main'):
    return {'tabs': [{'id': 't1', 'title': page, 'blocks': [{'id': 'b1', 'type': 'rich-text', 'content': f'<p>{text}</p>'}]}]}

def status(pid):
    return php(f"echo get_post_status({pid});")

def ids(sess, ws):
    r = sess.get(f'{B}/notes?workspace_id={ws}')
    return {int(n['id']) for n in r.json()} if r.ok else set()

# Test switches: revision gap and trash days, read from options by a throwaway mu-plugin.
open(MU, 'w').write("""<?php
add_filter('pronb_revision_gap', function ($g) { $v = get_option('pronb_test_revision_gap', ''); return '' === $v ? $g : (int) $v; });
add_filter('pronb_trash_days', function ($d) { $v = get_option('pronb_test_trash_days', ''); return '' === $v ? $d : (int) $v; });
""")

TA = make_user('trash_a', 'pronb_member')    # workspace owner
TE = make_user('trash_e', 'pronb_member')    # Editor
TV = make_user('trash_v', 'pronb_member')    # Viewer
TX = make_user('trash_x', 'pronb_member')    # outsider
try:
    ws = TA.post(B + '/workspaces/create', json={'name': 'Trash own'}).json()['id']
    add_member(ws, TE.uid, 'user'); add_member(ws, TV.uid, 'viewer')
    folder = TA.post(B + '/notes/create', json={'workspace_id': ws, 'title': 'Folder', 'parent_id': 0}).json()['id']
    n1 = TA.post(B + '/notes/create', json={'workspace_id': ws, 'title': 'Note one', 'parent_id': folder}).json()['id']
    n2 = TA.post(B + '/notes/create', json={'workspace_id': ws, 'title': 'Note two', 'parent_id': folder}).json()['id']

    # --- Notes ---
    r = TE.delete(f'{B}/notes/{n1}')
    check('an Editor deletes a note: it goes to the trash', r.ok and status(n1) == 'trash' and r.json().get('trash_days') == 30, (r.text, status(n1)))
    check('a note in the trash is gone from the list', n1 not in ids(TE, ws))
    check('and can\'t be opened or saved', TE.get(f'{B}/notes/{n1}').status_code in (403, 404) and TE.put(f'{B}/notes/{n1}', json={'title': 'x'}).status_code in (403, 404))
    check('nor commented on', TE.post(f'{B}/notes/{n1}/comments', json={'content': 'hi'}).status_code in (403, 404))
    check('a Viewer can\'t delete notes', TV.delete(f'{B}/notes/{n2}').status_code == 403 and status(n2) == 'publish')
    t = TE.get(f'{B}/workspaces/{ws}/trash').json()
    item = next((i for i in t['items'] if i['id'] == n1), None)
    check('the trash lists it with who deleted it and when it goes for good', item and item['deleted_by'] == 'trash_e' and item['purge_at'] and t['days'] == 30 and t['can_empty'] is False, t)
    check('a Viewer can\'t see the trash', TV.get(f'{B}/workspaces/{ws}/trash').status_code == 403)
    check('someone outside the workspace can\'t either', TX.get(f'{B}/workspaces/{ws}/trash').status_code == 403)
    check('nor restore from it', TX.post(f'{B}/notes/{n1}/restore').status_code == 404 and TV.post(f'{B}/notes/{n1}/restore').status_code == 404)
    r = TE.post(f'{B}/notes/{n1}/restore')
    check('an Editor restores it: published again, in its folder', r.ok and status(n1) == 'publish' and n1 in ids(TE, ws) and r.json().get('parent_id') == folder, (r.text, status(n1)))
    check('restoring something not in the trash answers 404', TE.post(f'{B}/notes/{n1}/restore').status_code == 404)

    # --- Folders ---
    TE.delete(f'{B}/notes/{n2}')
    r = TE.delete(f'{B}/notes/{folder}')
    check('deleting a folder puts its notes in the trash with it', r.ok and status(folder) == 'trash' and status(n1) == 'trash' and status(n2) == 'trash')
    t = TE.get(f'{B}/workspaces/{ws}/trash').json()
    tids = [i['id'] for i in t['items']]
    fitem = next((i for i in t['items'] if i['id'] == folder), {})
    check('the trash shows the folder once, with its notes counted (the note deleted before stays its own item)', folder in tids and n1 not in tids and n2 in tids and fitem.get('notes') == 1 and fitem.get('folder'), t)
    r = TE.post(f'{B}/notes/{n2}/restore')
    check('restoring a note whose folder is in the trash brings the folder back too', r.ok and status(folder) == 'publish' and status(n2) == 'publish', (status(folder), status(n2)))
    check('but not the folder\'s other notes, which stay in the trash with the folder gone', status(n1) == 'trash')
    TE.post(f'{B}/notes/{n1}/restore')
    TE.delete(f'{B}/notes/{folder}')
    TE.post(f'{B}/notes/{folder}/restore')
    check('restoring a folder brings back the notes deleted with it', status(folder) == 'publish' and status(n1) == 'publish' and status(n2) == 'publish')

    # --- For good ---
    TE.delete(f'{B}/notes/{n2}')
    check('an Editor can\'t delete for good', TE.delete(f'{B}/notes/{n2}/forever').status_code == 403 and status(n2) == 'trash')
    check('the workspace owner sees Empty trash', TA.get(f'{B}/workspaces/{ws}/trash').json().get('can_empty') is True)
    check('the workspace owner deletes it for good', TA.delete(f'{B}/notes/{n2}/forever').ok and status(n2) == '')
    TE.delete(f'{B}/notes/{n1}')
    check('an Editor can\'t empty the trash', TE.delete(f'{B}/workspaces/{ws}/trash').status_code == 403)
    r = TA.delete(f'{B}/workspaces/{ws}/trash')
    check('the owner empties it', r.ok and r.json().get('deleted') == 1 and status(n1) == '', r.text)
    check('a note that was never deleted can\'t be "deleted for good"', TA.delete(f'{B}/notes/{folder}/forever').status_code == 404 and status(folder) == 'publish')

    php("update_option('pronb_test_trash_days', 0);")
    tmp = TA.post(B + '/notes/create', json={'workspace_id': ws, 'title': 'Tmp', 'parent_id': folder}).json()['id']
    r = TE.delete(f'{B}/notes/{tmp}')
    check('with trash days set to 0 a delete is for good at once', r.ok and status(tmp) == '' and r.json().get('trash_days') == 0)
    php("delete_option('pronb_test_trash_days');")

    # --- History ---
    php("update_option('pronb_test_revision_gap', 0);")
    h = TA.post(B + '/notes/create', json={'workspace_id': ws, 'title': 'Hist', 'parent_id': folder}).json()['id']
    TA.put(f'{B}/notes/{h}', json={'title': 'Hist v1', 'content': body('first text')})
    TE.put(f'{B}/notes/{h}', json={'title': 'Hist v2', 'content': body('second text')})
    TE.put(f'{B}/notes/{h}', json={'title': 'Hist v3', 'content': body('third text')})
    hist = TE.get(f'{B}/notes/{h}/history').json()
    check('each save keeps a version, newest first, with who saved it', isinstance(hist, list) and len(hist) >= 3 and hist[0]['by'] == 'trash_e' and any(v['title'] == 'Hist v1' and v['by'] == 'trash_a' for v in hist), hist)
    check('a Viewer can\'t read the history', TV.get(f'{B}/notes/{h}/history').status_code == 403)
    check('someone outside can\'t either', TX.get(f'{B}/notes/{h}/history').status_code == 403)
    v1 = next(v for v in hist if v['title'] == 'Hist v1')
    one = TE.get(f'{B}/notes/{h}/history/{v1["id"]}').json()
    check('a version has its pages as text for the preview', one.get('pages') and 'first text' in one['pages'][0]['text'] and one['pages'][0]['title'] == 'Main', one)
    other = TA.post(B + '/notes/create', json={'workspace_id': ws, 'title': 'Other', 'parent_id': folder}).json()['id']
    check('a version can only be read through its own note', TE.get(f'{B}/notes/{other}/history/{v1["id"]}').status_code == 404)
    check('a Viewer can\'t restore a version', TV.post(f'{B}/notes/{h}/history/{v1["id"]}/restore').status_code == 403)
    r = TE.post(f'{B}/notes/{h}/history/{v1["id"]}/restore')
    now = TE.get(f'{B}/notes/{h}').json()
    check('an Editor restores a version: title and text come back', r.ok and now.get('title') == 'Hist v1' and 'first text' in json.dumps(now.get('content')), (r.text, now))
    check('the answer has the new version token for the editor', r.ok and r.json().get('last_modified') == now.get('last_modified'), (r.text, now.get('last_modified')))
    hist2 = TE.get(f'{B}/notes/{h}/history').json()
    check('the text before the restore is kept, so a restore can be undone', any(v['title'] == 'Hist v3' for v in hist2) and len(hist2) > len(hist), hist2)
    found = TE.get(f'{B}/search?workspace_id={ws}&q=first').json()
    check('search finds the restored text', any(int(x.get('id', 0)) == h for x in (found if isinstance(found, list) else found.get('results', []))), found)

    php("delete_option('pronb_test_revision_gap');")
    before = len(TE.get(f'{B}/notes/{h}/history').json())
    TE.put(f'{B}/notes/{h}', json={'content': body('typing 1')})
    TE.put(f'{B}/notes/{h}', json={'content': body('typing 2')})
    TE.put(f'{B}/notes/{h}', json={'content': body('typing 3')})
    after = len(TE.get(f'{B}/notes/{h}/history').json())
    check('while one person keeps typing, at most one version every 10 minutes', after - before <= 1, (before, after))
    TA.put(f'{B}/notes/{h}', json={'content': body('someone else')})
    check('a save by someone else makes a version', len(TE.get(f'{B}/notes/{h}/history').json()) == after + 1)
    keep = php("echo (int) apply_filters('wp_revisions_to_keep', -1, get_post(%d));" % h)
    check('at most 20 versions are kept per note', keep == '20', keep)

    # --- Workspaces ---
    check('only the workspace owner deletes the workspace', TE.delete(f'{B}/workspaces/{ws}').status_code == 403)
    r = TA.delete(f'{B}/workspaces/{ws}')
    check('deleting a workspace moves it to the trash', r.ok and r.json().get('trash_days') == 30 and php(f"echo $wpdb->get_var('SELECT kind FROM '.$wpdb->prefix.'pronb_workspaces WHERE id={ws}');") == 'trash')
    check('nobody sees it in their list any more', all(ws not in [int(w['id']) for w in s.get(B + '/workspaces').json()] for s in (TA, TE, TV)))
    check('nobody can open its notes', TE.get(f'{B}/notes/{folder}').status_code in (403, 404) and TE.get(f'{B}/notes?workspace_id={ws}').status_code in (403, 404) or ids(TE, ws) == set())
    tw = TA.get(B + '/trash/workspaces').json()
    check('its owner sees it under Recently deleted', any(w['id'] == ws and w['kind'] == 'personal' and w['purge_at'] for w in tw['items']), tw)
    check('its other members don\'t', all(w['id'] != ws for w in TE.get(B + '/trash/workspaces').json()['items']))
    check('they can\'t restore or delete it', TE.post(f'{B}/trash/workspaces/{ws}').status_code == 404 and TE.delete(f'{B}/trash/workspaces/{ws}').status_code == 404)
    pre = php("echo wp_json_encode(apply_filters('pronb_preload', ['me'=>null]));")
    check('the app page lists deleted workspaces up front (no REST call)', 'trashedWorkspaces' in pre, pre)
    r = TA.post(f'{B}/trash/workspaces/{ws}')
    check('the owner restores it, with its members and notes', r.ok and ws in [int(w['id']) for w in TE.get(B + '/workspaces').json()] and folder in ids(TV, ws), r.text)
    check('members keep their roles', TE.delete(f'{B}/workspaces/{ws}').status_code == 403 and TV.delete(f'{B}/notes/{folder}').status_code == 403)
    TA.delete(f'{B}/workspaces/{ws}')
    php(f"$l = get_option('pronb_trashed_workspaces'); $l[{ws}]['at'] -= 31 * DAY_IN_SECONDS; update_option('pronb_trashed_workspaces', $l, false); pronb_run_trash_purge();")
    gone = php(f"echo (int) $wpdb->get_var('SELECT COUNT(*) FROM '.$wpdb->prefix.'pronb_workspaces WHERE id={ws}'), ' ', count(get_posts(['post_type'=>'pronb_note_page','post_status'=>['any','trash'],'meta_key'=>'_pronb_workspace_id','meta_value'=>{ws},'posts_per_page'=>-1]));")
    check('after 30 days the daily job deletes it for good, notes too', gone == '0 0', gone)
    check('the daily job is scheduled', php("echo wp_next_scheduled('pronb_trash_purge') ? 'yes' : 'no';") == 'yes')

    ws2 = TA.post(B + '/workspaces/create', json={'name': 'Trash two'}).json()['id']
    TA.delete(f'{B}/workspaces/{ws2}')
    r = TA.delete(f'{B}/trash/workspaces/{ws2}')
    check('the owner can delete a workspace for good from Recently deleted', r.ok and php(f"echo (int) $wpdb->get_var('SELECT COUNT(*) FROM '.$wpdb->prefix.'pronb_workspaces WHERE id={ws2}');") == '0')

    # Shared workspaces: the notebook owner restores them, staff don't.
    OWN = api('owner'); STAFF = api('staff')
    sw = OWN.post(B + '/workspaces/create', json={'name': 'Trash shared', 'kind': 'shared'}).json()['id']
    OWN.delete(f'{B}/workspaces/{sw}')
    check('a deleted shared workspace is the notebook owner\'s to restore', any(w['id'] == sw for w in OWN.get(B + '/trash/workspaces').json()['items']))
    check('staff can\'t restore it', STAFF.post(f'{B}/trash/workspaces/{sw}').status_code == 404)
    r = OWN.post(f'{B}/trash/workspaces/{sw}')
    check('restored as a shared workspace', r.ok and php(f"echo $wpdb->get_var('SELECT kind FROM '.$wpdb->prefix.'pronb_workspaces WHERE id={sw}');") == 'shared')
    OWN.delete(f'{B}/workspaces/{sw}'); OWN.delete(f'{B}/trash/workspaces/{sw}')
finally:
    php("delete_option('pronb_test_revision_gap'); delete_option('pronb_test_trash_days');")
    if os.path.exists(MU):
        os.remove(MU)

print(f'{sum(results)}/{len(results)} passed')
raise SystemExit(0 if all(results) else 1)
