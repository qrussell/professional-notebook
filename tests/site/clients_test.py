"""Clients in the portal (#23, #25, #26): duplicate a shared workspace (folders, notes, card, photos,
links between notes; with or without its people; fresh start), invitations from a long list with a
result per email, the workspace's portal page, and the paged Clients list with 500 people.
Run after setup-site.sh."""
import base64, json, os, subprocess, time, requests

ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(ROOT + '/creds.json'))
U = 'http://localhost:8099'
B = U + '/wp-json/professional-notebook/v1'
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else str(info)[:400])
def php(code):
    path = '/tmp/pronb-clients-test.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
OWN, STF, CL = s('owner'), s('staff'), s('client')
uid = lambda u: C[u]['id']
stamp = str(int(time.time()))
def reset_rate(): php("$wpdb->query(\"DELETE FROM {$wpdb->options} WHERE option_name LIKE '%transient%pronb_rl_%'\");")
reset_rate()

# --- A workspace to copy ---
WS = OWN.post(B + '/portal/workspaces', json={'name': 'Smith move', 'color': '#0f766e'}).json()['id']
OTHER = OWN.post(B + '/portal/workspaces', json={'name': 'Other place', 'color': '#334155'}).json()['id']
php(f"""foreach ([[{uid('client')},'contributor'],[{uid('staff')},'organizer']] as $m) $wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{WS},'user_id'=>$m[0],'app_role'=>$m[1]]);""")
mk = lambda ws, title, parent=0: OWN.post(B + '/notes/create', json={'workspace_id': ws, 'title': title, 'parent_id': parent}).json()['id']
put = lambda nid, blocks: OWN.put(f'{B}/notes/{nid}', json={'content': {'tabs': [{'id': 't1', 'title': 'Page 1', 'blocks': blocks}]}})
F1, F2 = mk(WS, 'Plans "A"'), mk(WS, 'Recipes')
OF = mk(OTHER, 'Elsewhere'); ON = mk(OTHER, 'Outside note', OF)
N1 = mk(WS, 'Checklist and more', F1); N2 = mk(WS, 'Soup', F2); GONE = mk(WS, 'Thrown away', F1)
OWN.delete(f'{B}/notes/{GONE}')
media = OWN.post(f'{B}/media', data={'workspace_id': WS, 'note_id': N1, 'kind': 'photo'}, files={'file': ('pic.png', PNG, 'image/png')}).json()
link = lambda n, f, w, t: f'<a class="pn-note-link" data-note="{n}" data-folder="{f}" data-ws="{w}" href="#/w/{w}/f/{f}/n/{n}">{t}</a>'
put(N1, [
    {'id': 'a', 'type': 'rich-text', 'content': f'<p>See {link(N2, F2, WS, "Soup")} and {link(ON, OF, OTHER, "Outside")}</p>'},
    {'id': 'b', 'type': 'checklist', 'items': [{'id': 'i1', 'text': 'Sign', 'category': '', 'completed': True, 'assignee': uid('client'), 'due': '2027-03-01'}]},
    {'id': 'c', 'type': 'photos', 'items': [{'id': 'p1', 'mediaId': media.get('id')}]},
    {'id': 'd', 'type': 'meal-plan', 'meals': ['dinner'], 'items': [{'id': 'm1', 'day': 1, 'meal': 'dinner', 'text': 'Soup', 'noteId': N2}]},
    {'id': 'e', 'type': 'board', 'columns': [{'id': 'k1', 'name': 'To do'}], 'items': [{'id': 'c1', 'col': 'k1', 'text': 'Call', 'assignee': uid('owner'), 'due': '2027-03-02'}]},
    {'id': 'f', 'type': 'documents', 'items': [{'id': 'd1', 'title': 'Passport', 'help': ''}]}])
OWN.put(f'{B}/workspaces/{WS}/card', json={'logo': '🏠', 'about': 'Your move', 'pinned': [N1]})
OWN.patch(f'{B}/portal/workspaces/{WS}', json={'contact': {'person_name': 'Cara Contact', 'phone': '555-1'}})
CL.post(f'{B}/notes/{N1}/documents', data={'item': 'd1'}, files={'file': ('passport.png', PNG, 'image/png')})
OWN.post(f'{B}/notes/{N1}/comments', json={'text': 'Hello'})

dup = lambda who, **k: who.post(f'{B}/portal/workspaces/{WS}/duplicate', json=k)
check('a client cannot duplicate a workspace', dup(CL, name='X').status_code == 403)
check('a name is needed', dup(OWN, name=' ').status_code == 400)
check('staff cannot copy a workspace they do not manage', STF.post(f'{B}/portal/workspaces/{OTHER}/duplicate', json={'name': 'X'}).status_code == 404)
r = dup(OWN, name='Jones move'); d = r.json(); NEW = d.get('id', 0)
check('the owner duplicates it: a new shared workspace', r.ok and NEW and NEW != WS and d['kind'] == 'shared' and d['name'] == 'Jones move', r.text)
notes = OWN.get(f'{B}/notes?workspace_id={NEW}').json(); old = OWN.get(f'{B}/notes?workspace_id={WS}').json()
by = {n['title']: n for n in notes}
check('folders and notes come over with their titles, in the same order; the trash stays', [n['title'] for n in notes] == [n['title'] for n in old] and len(notes) == 4, [n['title'] for n in notes])
check('notes sit in the copied folders', by['Checklist and more']['parent_id'] == by['Plans "A"']['id'] and by['Soup']['parent_id'] == by['Recipes']['id'], notes)
n = OWN.get(f"{B}/notes/{by['Checklist and more']['id']}").json(); bl = {x['type']: x for x in n['content']['tabs'][0]['blocks']}
html = bl['rich-text']['content']
check('links between the notes point at the copies', f"#/w/{NEW}/f/{by['Recipes']['id']}/n/{by['Soup']['id']}" in html and f'data-ws="{NEW}"' in html and f'data-note="{N2}"' not in html, html)
check('links to other workspaces are left alone', f'#/w/{OTHER}/f/{OF}/n/{ON}' in html, html)
check('meal plans open the copied recipe', bl['meal-plan']['items'][0]['noteId'] == by['Soup']['id'], bl['meal-plan'])
i = bl['checklist']['items'][0]
check('a fresh copy: unticked, no due date, nobody who is not in it', i['completed'] is False and not i.get('due') and not i.get('assignee'), i)
c = bl['board']['items'][0]
check('Board cards keep the owner and lose the date', c['assignee'] == uid('owner') and not c.get('due'), c)
pid = bl['photos']['items'][0].get('mediaId')
pic = lambda m: php(f"wp_set_current_user(1); echo get_post_meta({m}, '_pronb_workspace_id', true), '|', get_post_meta({m}, '_pronb_file', true), '|', is_file(wp_upload_dir()['basedir'].'/'.get_post_meta({m}, '_pronb_file', true)) ? 'yes' : 'no';").split('|')
check('photos are copied into the new workspace as their own file', pid and pid != media['id'] and pic(pid)[0] == str(NEW) and pic(pid)[2] == 'yes' and pic(pid)[1] != pic(media['id'])[1], [pid, media.get('id')])
check('documents clients sent and comments stay behind', OWN.get(f"{B}/notes/{n['id']}/documents").json() in ([], {'items': []}) or 'passport' not in OWN.get(f"{B}/notes/{n['id']}/documents").text and OWN.get(f"{B}/notes/{n['id']}/comments").text.find('Hello') < 0)
card = OWN.get(f'{B}/workspaces/{NEW}/card').json()
check('the card comes over: logo, about, pinned copy, contact', card['logo'] == '🏠' and card['about'] == 'Your move' and [p['id'] for p in card['pinned']] == [n['id']] and card['contact']['person_name'] == 'Cara Contact', card)
ppl = {p['email']: p['role'] for p in OWN.get(f'{B}/portal/workspaces/{NEW}').json()['people']}
check('without its people: only the owner is in it', list(ppl.values()) == ['owner'], ppl)
check('the client cannot open the copy', CL.get(f'{B}/notes?workspace_id={NEW}').status_code == 403)
r = dup(OWN, name='Smith again', members=True, fresh=False); W3 = r.json()['id']
ppl = {p['email']: p['role'] for p in OWN.get(f'{B}/portal/workspaces/{W3}').json()['people']}
check('with its people: everyone keeps their role', ppl == {'owner@example.test': 'owner', 'staff@example.test': 'organizer', 'client@example.test': 'contributor'}, ppl)
n3 = next(x for x in OWN.get(f'{B}/notes?workspace_id={W3}').json() if x['title'] == 'Checklist and more')
i = next(x for x in OWN.get(f"{B}/notes/{n3['id']}").json()['content']['tabs'][0]['blocks'] if x['type'] == 'checklist')['items'][0]
check('without a fresh start: ticks, dates and people stay', i['completed'] is True and i['due'] == '2027-03-01' and i['assignee'] == uid('client'), i)
r = dup(STF, name='Staff copy'); W4 = r.json().get('id')
ppl = {p['email']: p['role'] for p in OWN.get(f'{B}/portal/workspaces/{W4}').json()['people']}
check('staff copy one they manage: the owner owns it, they manage it', ppl == {'owner@example.test': 'owner', 'staff@example.test': 'organizer'}, ppl)
php("update_option('pronb_client_limits', ['site_storage_mb'=>1] + pronb_client_limits()); update_post_meta(%d, '_pronb_size', 2000000);" % media['id'])
check('a full site refuses a copy with photos', dup(OWN, name='No room').status_code == 413)
php("delete_option('pronb_client_limits'); update_post_meta(%d, '_pronb_size', 100);" % media['id'])
check('the original is unchanged', OWN.get(f'{B}/notes?workspace_id={WS}').json() == old)

# --- Inviting from a list ---
inv = lambda emails, ws=WS, who=OWN: who.post(B + '/portal/invites', json={'emails': emails, 'workspace_ids': [ws], 'role': 'contributor'})
reset_rate()
r = inv(f'Ann Lee <ann{stamp}@example.test>, bob{stamp}@example.test; broken@, client@example.test').json()['results']
st = {x['email']: x['status'] for x in r}
check('a pasted list: names around an email are fine, each email has a result', st == {f'ann{stamp}@example.test': 'invited', f'bob{stamp}@example.test': 'invited', 'broken@': 'invalid', 'client@example.test': 'already_member'}, st)
check('a list with nothing usable says so', inv('no emails here').status_code == 400)
reset_rate()
r1 = inv([f'x{k}-{stamp}@example.test' for k in range(48)]).json()['results']
r2 = inv([f'y{k}-{stamp}@example.test' for k in range(5)]).json()['results']
check('the hourly limit still holds; the ones past it are reported', len([x for x in r1 if x['status'] == 'invited']) == 48 and [x['status'] for x in r2] == ['invited'] * 2 + ['rate_limited'] * 3, [x['status'] for x in r2])
check('when none can go out the answer is 429', inv([f'z{stamp}@example.test']).status_code == 429)
reset_rate()

# --- The workspace's portal page ---
g = OWN.get(f'{B}/portal/workspaces/{WS}'); w = g.json()
check('the workspace page has profile, people and open invitations', g.ok and w['name'] == 'Smith move' and w['contact']['person_name'] == 'Cara Contact' and len(w['people']) == 3 and len(w['invites']) == 52, (len(w['people']), len(w['invites'])))
check('no link or token in it', 'token' not in g.text and 'pronb_invite=' not in g.text)
check('staff who manage it may open it, not others; clients never', STF.get(f'{B}/portal/workspaces/{WS}').ok and STF.get(f'{B}/portal/workspaces/{OTHER}').status_code == 404 and CL.get(f'{B}/portal/workspaces/{WS}').status_code == 403)
row = next(x for x in OWN.get(B + '/portal/workspaces').json() if x['id'] == WS)
check('the list row counts clients and waiting invitations', row['clients'] == 1 and row['members'] == 3 and row['pending_invites'] == 52, row)

# --- 500 clients ---
php(f"""$wpdb->query('START TRANSACTION'); for ($i = 0; $i < 500; $i++) {{ $n = sprintf('%03d', $i);
$wpdb->insert($wpdb->users, ['user_login'=>"many$n",'user_email'=>"many$n@many.test",'display_name'=>"Many $n",'user_nicename'=>"many$n",'user_registered'=>'2027-01-01 00:00:00']); $id = $wpdb->insert_id;
$wpdb->insert($wpdb->usermeta, ['user_id'=>$id,'meta_key'=>$wpdb->prefix.'capabilities','meta_value'=>serialize(['pronb_member'=>true])]);
if ($i % 5) $wpdb->insert($wpdb->usermeta, ['user_id'=>$id,'meta_key'=>'pronb_last_seen','meta_value'=> $i % 2 ? gmdate('Y-m-d') : '2025-01-01']);
$wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{OTHER},'user_id'=>$id,'app_role'=>'viewer']); }} $wpdb->query('COMMIT');""")
get = lambda who=OWN, **k: who.get(B + '/portal/members', params={'page': 1, **k})
t = time.time(); r = get(); took = time.time() - t; p = r.json()
check('page 1 of the Clients list: 25 people and the total', len(p['items']) == 25 and p['total'] >= 503 and p['pages'] == -(-p['total'] // 25), (p['total'], p['pages']))
check('one page is a small answer (under 15 KB)', len(r.content) < 15000, len(r.content))
print('      page 1 took %.2f s, %d bytes' % (took, len(r.content)))
seen = [x['id'] for k in range(1, p['pages'] + 1) for x in get(page=k).json()['items']]
check('the pages hold everyone once', len(seen) == p['total'] == len(set(seen)), (len(seen), len(set(seen))))
check('search by part of a name or email', get(search='many 12').json()['total'] == 10 and [x['email'] for x in get(search='many042@').json()['items']] == ['many042@many.test'])
check('by workspace', get(workspace_id=OTHER).json()['total'] == 501 and get(workspace_id=WS).json()['total'] == 3)
a, b_, tot = get(filter='active', workspace_id=OTHER, search='many ').json()['total'], get(filter='away', workspace_id=OTHER, search='many ').json()['total'], get(workspace_id=OTHER, search='many ').json()['total']
check('active and not seen in 30 days split everyone', a == 200 and b_ == 300 and tot == 500, (a, b_, tot))
check('staff filter', {x['kind'] for x in get(filter='staff').json()['items']} == {'staff'})
x = get(search='client@example.test').json()['items'][0]
check('a row carries the workspaces', any(q['id'] == WS and q['role'] == 'contributor' for q in x['workspaces']), x)
sp = get(STF).json()
check('staff only page through people of workspaces they manage', not any('many' in q['email'] for q in sp['items']) and STF.get(f'{B}/portal/members', params={'page': 1, 'workspace_id': OTHER}).json()['total'] == 0, sp)
check('clients get nothing', get(CL).status_code == 403)
many = get(search='many001').json()['items'][0]['id']
check('one person for the side sheet; staff only those they see', OWN.get(f'{B}/portal/members/{many}').json()['workspaces'][0]['id'] == OTHER and STF.get(f'{B}/portal/members/{many}').status_code == 404 and CL.get(f'{B}/portal/members/{many}').status_code == 403)
t = time.time(); big = OWN.get(f'{B}/portal/workspaces/{OTHER}').json(); print('      a workspace page with 501 people took %.2f s' % (time.time() - t))
check('the workspace page works with 500 people', len(big['people']) == 501)

php("$ids = $wpdb->get_col(\"SELECT ID FROM {$wpdb->users} WHERE user_email LIKE '%@many.test'\"); $in = implode(',', $ids); $wpdb->query(\"DELETE FROM {$wpdb->users} WHERE ID IN ($in)\"); $wpdb->query(\"DELETE FROM {$wpdb->usermeta} WHERE user_id IN ($in)\"); $wpdb->query(\"DELETE FROM {$wpdb->prefix}pronb_workspace_members WHERE user_id IN ($in)\");")
for w in (WS, OTHER, NEW, W3, W4):
    OWN.delete(f'{B}/workspaces/{w}'); OWN.delete(f'{B}/trash/workspaces/{w}')
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
