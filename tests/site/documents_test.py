"""Requested documents (1.1.0, #21): Contributors send files for items on the list and nothing
else, each file opens only for its sender and the business side, one email to the owner and
Managers, storage rules, cleanup, privacy tools, account deletion, activity log."""
import json, os, subprocess, time, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
SITE = 'http://localhost:8099'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
LOG = ROOT + '/site/wp-content/mail.log'
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
OWN, STF, M, CL, CL2, X, V = [s(u) for u in ['owner', 'staff', 'member', 'client', 'client2', 'outsider', 'viewer']]
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
def php(code):
    open('/tmp/pronb-doc.php', 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', '/tmp/pronb-doc.php'], capture_output=True, text=True).stdout.strip()
def browser(u):
    b = requests.Session(); b.post(SITE + '/wp-login.php', data={'log': u, 'pwd': u + '-pass-123', 'wp-submit': 'Log In', 'testcookie': '1'}, cookies={'wordpress_test_cookie': 'WP Cookie check'}); return b
def mails():
    return [json.loads(l) for l in open(LOG) if l.strip()] if os.path.exists(LOG) else []
def to(u):
    return [m for m in mails() if (m['to'] if isinstance(m['to'], str) else m['to'][0]) == f'{u}@example.test']
RUN = """foreach ( (array) _get_cron_array() as $ts => $hooks ) { foreach ( $hooks as $hook => $evs ) { if ( 'pronb_send_document_alerts' !== $hook ) continue; foreach ( $evs as $ev ) { wp_unschedule_event( $ts, $hook, $ev['args'] ); do_action_ref_array( $hook, $ev['args'] ); echo 'ran '; } } }"""
PDF = b'%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF'

php("delete_option('pronb_email_alerts'); delete_option('pronb_media_enabled'); delete_option('pronb_activity_months'); delete_metadata('user', 0, 'pronb_email_prefs', '', true);" + RUN)
WS = OWN.post(B + '/workspaces/create', json={'name': 'Docs shared', 'color': '#0f766e', 'kind': 'shared'}).json()['id']
for u, role in [('client', 'contributor'), ('client2', 'contributor'), ('viewer', 'viewer'), ('staff', 'organizer'), ('member', 'user')]:
    OWN.post(f'{B}/workspaces/{WS}/users', json={'email': f'{u}@example.test', 'role': role})
F = OWN.post(B + '/notes/create', json={'workspace_id': WS, 'title': 'F', 'parent_id': 0}).json()['id']
N = OWN.post(B + '/notes/create', json={'workspace_id': WS, 'title': 'Paperwork', 'parent_id': F}).json()['id']
def content(items):
    return {'tabs': [{'id': 't1', 'title': 'P', 'blocks': [{'id': 'b1', 'type': 'documents', 'title': 'Please <b>send</b>', 'items': items}, {'id': 'b2', 'type': 'checklist', 'items': [{'id': 1, 'text': 'x', 'category': '', 'completed': False}]}]}]}
ITEMS = [{'id': 'doc_1', 'name': 'Photo ID', 'note': 'Both sides'}, {'id': 'doc_2', 'name': 'Pre-approval letter', 'note': ''}]
r = OWN.put(f'{B}/notes/{N}', json={'title': 'Paperwork', 'content': content(ITEMS)})
check('the owner saves a Requested documents block', r.ok and r.json()['content']['tabs'][0]['blocks'][0]['items'][0]['name'] == 'Photo ID', r.text[:300])
bad = content([{'id': 'doc_1', 'name': ['x'], 'note': {'a': 1}}])
r = OWN.put(f'{B}/notes/{N}', json={'title': 'Paperwork', 'content': bad}).json()
check('names and details are cleaned to plain text', r['content']['tabs'][0]['blocks'][0]['items'][0]['name'] == '' and r['content']['tabs'][0]['blocks'][0]['items'][0]['note'] == '', r)
OWN.put(f'{B}/notes/{N}', json={'title': 'Paperwork', 'content': content(ITEMS)})

send = lambda sess, item='doc_1', name='id.pdf', data=PDF, note=None: sess.post(f'{B}/notes/{note or N}/documents', data={'item': item}, files={'file': (name, data, 'application/pdf')})
docs = lambda sess: sess.get(f'{B}/notes/{N}/documents').json()
open(LOG, 'w').close()
r = send(CL); d1 = r.json()
check('a Contributor sends a file for an item', r.ok and d1['item'] == 'doc_1' and d1['mine'] is True, r.text[:300])
check('Contributors still cannot upload anywhere else', CL.post(B + '/media', data={'workspace_id': WS, 'note_id': N, 'kind': 'file'}, files={'file': ('a.pdf', PDF)}).status_code == 403)
check('an item that is not on the list is refused', send(CL, 'nope').status_code == 404)
check('a Viewer cannot send (403)', send(V).status_code == 403)
check('a non-member can neither send nor list (403)', send(X).status_code == 403 and X.get(f'{B}/notes/{N}/documents').status_code == 403)
check('signed-out visitors are refused', requests.get(f'{B}/notes/{N}/documents').status_code in (401, 403))
check('a PHP file and an SVG are refused', send(CL, 'doc_1', 'x.php', b'<?php echo 1;').status_code == 400 and send(CL, 'doc_1', 'x.svg', b'<svg xmlns="http://www.w3.org/2000/svg"></svg>').status_code == 400)
d2 = send(CL2, 'doc_1', 'other.pdf').json()
check('each client lists only their own files', [d['id'] for d in docs(CL)] == [d1['id']] and [d['id'] for d in docs(CL2)] == [d2['id']], (docs(CL), docs(CL2)))
check('a Viewer sees no files', docs(V) == [])
check('the owner, a Manager and an Editor see all, with who sent them', all(len(docs(p)) == 2 for p in [OWN, STF, M]) and docs(OWN)[0]['by'] != '' and docs(OWN)[0]['mine'] is False, docs(OWN))
raw = CL2.get(f'{B}/notes/{N}').text
check('the note itself says nothing about what was sent', 'id.pdf' not in raw and str(d1['id']) not in raw)
bo, bc, bc2, bv = [browser(u) for u in ['owner', 'client', 'client2', 'viewer']]
g = lambda b, i: b.get(f'{SITE}/?pronb_media={i}').status_code
check('a file opens for its sender and the owner', g(bc, d1['id']) == 200 and g(bo, d1['id']) == 200)
check('it does not open for another client or a Viewer of the workspace (404)', g(bc2, d1['id']) == 404 and g(bv, d1['id']) == 404)

check('no email before the two minutes are up', to('owner') == [])
send(CL, 'doc_2', 'letter<i>.pdf')
php(RUN)
mo = to('owner')
check('the owner gets one email per person, listing the files', len(mo) == 2 and any('2 documents' in m['subject'] and 'Photo ID' in m['message'] and 'Pre-approval letter' in m['message'] and f'/n/{N}' in m['message'] for m in mo), [m['subject'] for m in mo])
check('Managers get it too; Editors, Viewers and clients do not', len(to('staff')) == 2 and to('member') == [] and to('client') == [] and to('client2') == [] and to('viewer') == [], [m['to'] for m in mails()])
open(LOG, 'w').close()
OWN.put(B + '/me/email-prefs', json={'documents': False}); d3 = send(CL2, 'doc_2', 'mine.pdf').json(); php(RUN)
check('the choice in Email Alerts turns it off for one person; sent files are not announced twice', to('owner') == [] and len(to('staff')) == 1 and '1 document ' in to('staff')[0]['subject'], [(m['to'], m['subject']) for m in mails()])
OWN.put(B + '/me/email-prefs', json={'documents': True})
open(LOG, 'w').close(); send(OWN, 'doc_2', 'own.pdf'); php(RUN)
check('the sender gets no email about their own file', to('owner') == [] and len(to('staff')) == 1)

check('a client cannot delete another client\'s file (403)', CL.delete(f"{B}/documents/{d2['id']}").status_code == 403)
check('a client deletes their own file', CL2.delete(f"{B}/documents/{d3['id']}").ok and php(f"echo get_post_type({d3['id']}) ?: 'gone';") == 'gone')
ph = OWN.post(B + '/media', data={'workspace_id': WS, 'note_id': N, 'kind': 'file'}, files={'file': ('guide.pdf', PDF)}).json()
check('the documents route never deletes ordinary files', OWN.delete(f"{B}/documents/{ph['id']}").status_code == 403)
r = CL.put(f'{B}/notes/{N}', json={'title': 'Hacked', 'content': content(ITEMS + [{'id': 'doc_9', 'name': 'Mine', 'note': ''}])}).json()
check('a Contributor cannot change the list', len(r['content']['tabs'][0]['blocks'][0]['items']) == 2, r)
for i in range(9): send(CL, 'doc_1', f'p{i}.pdf')
check('ten files per person and item', send(CL, 'doc_1', 'eleven.pdf').status_code == 400)
php("update_option('pronb_media_enabled', '0');")
check('nothing can be sent while storage is off', send(CL2).status_code == 403)
php("delete_option('pronb_media_enabled');")

# Cleanup: sent files count as used; taken off the list they go after 30 days.
now = int(time.time())
php(f"pronb_run_media_cleanup({now}); pronb_run_media_cleanup({now + 40 * 86400});")
check('the weekly cleanup keeps sent files', php(f"echo get_post_type({d1['id']}) ?: 'gone';") == 'pronb_media')
OWN.put(f'{B}/notes/{N}', json={'title': 'Paperwork', 'content': content(ITEMS[1:])})
php(f"pronb_run_media_cleanup({now});")
OWN.put(f'{B}/notes/{N}', json={'title': 'Paperwork', 'content': content(ITEMS)})
php(f"pronb_run_media_cleanup({now + 40 * 86400});")
check('putting an item back keeps its files', php(f"echo get_post_type({d1['id']}) ?: 'gone';") == 'pronb_media')
OWN.put(f'{B}/notes/{N}', json={'title': 'Paperwork', 'content': content(ITEMS[1:])})
php(f"pronb_run_media_cleanup({now}); pronb_run_media_cleanup({now + 40 * 86400});")
check('files of an item taken off the list are deleted after 30 days', php(f"echo get_post_type({d1['id']}) ?: 'gone';") == 'gone' and len(docs(CL)) == 1, docs(CL))

acts = [(a.get('action'), a.get('title')) for a in OWN.get(B + '/portal/activity', params={'workspace_id': WS}).json().get('items', [])]
check('the activity log has the sent and deleted files', ('uploaded', 'id.pdf') in acts and ('deleted_forever', 'mine.pdf') in acts, acts[:12])

# Copying a note does not copy what was sent.
cp = OWN.post(f'{B}/notes/{N}/copy', json={'parent_id': F}).json()['id']
check('a copied note keeps the list and starts with no files', OWN.get(f'{B}/notes/{cp}/documents').json() == [] and send(CL2, 'doc_2', note=cp).ok)

# Backup and restore
exp = php(f"$x = pronb_backup_export_extras(['workspaces'=>[],'notes'=>[]], [{WS}], true, false); foreach ($x['media'] as $m) if (!empty($m['doc'])) echo $m['doc']['item'], ':', $m['doc']['email'], ' ';")
check('a full backup records who sent which document', 'doc_2:client@example.test' in exp, exp[:300])

back = php(f"$x = pronb_backup_export_extras(['workspaces'=>[],'notes'=>[]], [{WS}], true, false); foreach ($x['media'] as $m) if (!empty($m['doc']) && $m['doc']['email']==='client@example.test') {{ $id = pronb_backup_media_in($m, {WS}, {cp}); echo get_post_meta($id,'_pronb_doc_item',true), ':', get_post_meta($id,'_pronb_doc_by',true), ':', pronb_user_can_open_document($id, {WS}, {C['client2']['id']}) ? 'open' : 'closed'; break; }}")
check('restoring it keeps the file private to its sender', back == f"doc_2:{C['client']['id']}:closed", back)

# Privacy tools and account deletion
x = php("print_r(pronb_export_documents('client@example.test'));")
check('Export Personal Data lists the documents a person sent', 'Pre-approval letter' in x and 'Docs shared' in x, x[:300])
own = php("echo count(pronb_my_files(get_user_by('login','client')));")
check('Download my data includes the files they sent', int(own or 0) >= 1, own)
u = php("$id = wp_insert_user(['user_login'=>'docgone','user_pass'=>'docgone-pass-123','user_email'=>'docgone@example.test','display_name'=>'Doc Gone','role'=>'pronb_member']); $p = WP_Application_Passwords::create_new_application_password($id, ['name'=>'t']); echo $id, '|', $p[0];").split('|')
php(f"$wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{WS},'user_id'=>{u[0]},'app_role'=>'contributor']);")
G = requests.Session(); G.auth = ('docgone', u[1]); g1 = send(G, 'doc_2', 'gone.pdf').json()
php(f"pronb_delete_own_account(get_userdata({u[0]}));")
left = [d for d in docs(OWN) if d['id'] == g1['id']]
check('after someone deletes their account the business keeps the file, without the name', left and left[0]['by'] == 'Former member', left)
php("pronb_erase_documents('client@example.test');")
check('Erase Personal Data deletes the documents they sent', docs(CL) == [], docs(CL))
check('and leaves other people\'s', any(d['id'] == g1['id'] for d in docs(OWN)))

# Archived workspace: read only
OWN.patch(f'{B}/portal/workspaces/{WS}', json={'archived': True})
check('nothing can be sent to an archived workspace', send(CL2, 'doc_2').status_code == 403)
OWN.patch(f'{B}/portal/workspaces/{WS}', json={'archived': False})
t = OWN.get(B + '/templates').json()
check('the template gallery has "Documents we need"', 'Documents we need' in json.dumps(t))
r = OWN.post(B + '/workspaces/create', json={'name': 'Buyer', 'color': '#0f766e', 'kind': 'shared', 'pack': 'real-estate', 'template': 'buying-a-home'}).json()
check('the Buying a home template asks for documents', '"documents"' in php(f"foreach (get_posts(['post_type'=>'pronb_note_page','posts_per_page'=>-1,'meta_key'=>'_pronb_workspace_id','meta_value'=>{r['id']}]) as $p) echo $p->post_content;"))
php("delete_metadata('user', 0, 'pronb_email_prefs', '', true);")
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
