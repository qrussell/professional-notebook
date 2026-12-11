"""Organize checks (ported from Family Notebook 1.3.0): per-type sanitizer, Links and
Contacts blocks, built-in Bookmarks template, workspace search, and how Professional
Notebook's roles treat them. Run after setup-site.sh (and roles_test.py is not needed).
Set FN=1 when Family Notebook is installed too, to check search never crosses plugins."""
import json, os, subprocess, requests

B = 'http://localhost:8099/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
A, O, M, V, X, CL2 = [s(u) for u in ['admin', 'organizer', 'member', 'viewer', 'outsider', 'client2']]
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
def php(code):
    src = "<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code)
    open('/tmp/pronb-org-check.php', 'w').write(src)
    return subprocess.run(['php', '/tmp/pronb-org-check.php'], capture_output=True, text=True).stdout.strip()

W = A.post(B + '/workspaces/create', json={'name': 'Organize test', 'color': '#336699'}).json()['id']
for u, role in [('organizer', 'organizer'), ('member', 'user'), ('viewer', 'viewer'), ('client2', 'contributor')]:
    A.post(f'{B}/workspaces/{W}/users', json={'email': f'{u}@example.test', 'role': role})
W2 = A.post(B + '/workspaces/create', json={'name': 'Other workspace', 'color': '#663399'}).json()['id']
folder = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'Client info', 'parent_id': 0}).json()
note = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'Useful links', 'parent_id': folder['id']}).json()
N = note['id']

content = {'tabs': [
    {'id': 'tab_a', 'title': 'Start', 'blocks': [
        {'id': 'blk_l', 'type': 'links', 'title': 'Portals <b>x</b>', 'items': [
            {'id': 'l1', 'url': 'https://example.com/portal', 'title': 'Client portal', 'category': 'Account', 'pinned': True, 'addedBy': 3},
            {'id': 'l2', 'url': 'javascript:alert(1)', 'title': 'Bad link'},
            {'id': 'l3', 'url': 'ftp://example.com/x', 'title': 'FTP link'}]},
        {'id': 'blk_t', 'type': 'rich-text', 'content': '<p>Hello<script>alert(1)</script></p>'}]},
    {'id': 'tab_b', 'title': 'People', 'blocks': [
        {'id': 'blk_c', 'type': 'contacts', 'title': 'Team', 'items': [
            {'id': 'c1', 'name': 'Avery Quill', 'role': 'Account manager', 'phone': '555-0100', 'email': 'not an email', 'note': '<img src=x onerror=alert(1)>Mornings'}]},
        {'id': 'blk_u', 'type': 'future-block', 'data': {'label': '<script>x</script>Kept', 'n': 3}}]}]}
r = M.put(f'{B}/notes/{N}', json={'title': 'Useful links', 'content': content})
check('editor saves a note with Links, Contacts and an unknown block', r.ok, r.text)
got = M.get(f'{B}/notes/{N}').json()['content']
links = got['tabs'][0]['blocks'][0]; contacts = got['tabs'][1]['blocks'][0]; unknown = got['tabs'][1]['blocks'][1]
check('content carries schemaVersion 1', got.get('schemaVersion') == 1, got.get('schemaVersion'))
check('a good https link is kept, pinned', links['items'][0]['url'] == 'https://example.com/portal' and links['items'][0]['pinned'] is True, links['items'][0])
check('javascript: and ftp: links are emptied', not links['items'][1].get('url') and not links['items'][2].get('url'), links['items'][1:])
check('Links block title is kept as plain text (React escapes it)', links.get('title') == 'Portals <b>x</b>', links.get('title'))
check('script is removed from a text block', '<script' not in got['tabs'][0]['blocks'][1]['content'] and 'Hello' in got['tabs'][0]['blocks'][1]['content'], got['tabs'][0]['blocks'][1])
check('contact email that is not an email is dropped', not contacts['items'][0].get('email'), contacts['items'][0])
check('contact name and role kept', contacts['items'][0]['name'] == 'Avery Quill' and contacts['items'][0]['role'] == 'Account manager', contacts['items'][0])
check('unknown block type is kept with its data, tags stripped', unknown['type'] == 'future-block' and unknown['data']['n'] == 3 and '<script' not in unknown['data']['label'] and 'Kept' in unknown['data']['label'], unknown)

r = M.put(f'{B}/notes/{N}', json={'content': {'tabs': [{'id': 'z', 'title': 'Z', 'blocks': [{'id': 'r', 'type': 'recipe-prep', 'baseServings': '1e999', 'ingredients': []}]}]}})
z = M.get(f'{B}/notes/{N}').json()['content']
check('an out-of-range number is dropped, not the whole note', z.get('tabs') and z['tabs'][0]['blocks'][0]['type'] == 'recipe-prep' and 'baseServings' not in z['tabs'][0]['blocks'][0], z)
u2 = {'tabs': [{'id': 'u', 'title': 'U', 'blocks': [{'id': 'f', 'type': 'future-block', 'url': 'https://x.example/a%20b', 'text': '  two  spaces '}]}]}
M.put(f'{B}/notes/{N}', json={'content': u2}); fb = M.get(f'{B}/notes/{N}').json()['content']['tabs'][0]['blocks'][0]
check('unknown block text keeps %20 and inner spaces', fb.get('url') == 'https://x.example/a%20b' and 'two  spaces' in fb.get('text', ''), fb)
M.put(f'{B}/notes/{N}', json={'content': got})
# Roles
bad = json.loads(json.dumps(got)); bad['tabs'][0]['blocks'][0]['items'][0]['url'] = 'https://evil.example/'
r = V.put(f'{B}/notes/{N}', json={'content': bad}); check('viewer cannot change links (403)', r.status_code == 403, r.status_code)
r = CL2.put(f'{B}/notes/{N}', json={'content': bad, 'last_modified': M.get(f'{B}/notes/{N}').json()['last_modified']})
after = M.get(f'{B}/notes/{N}').json()['content']
check('contributor save keeps the stored links unchanged', after['tabs'][0]['blocks'][0]['items'][0]['url'] == 'https://example.com/portal', (r.status_code, after['tabs'][0]['blocks'][0]['items'][0]))

# Search
r = M.get(B + '/search', params={'workspace_id': W, 'q': 'Avery'}).json()
check('search finds a contact name and opens on its page', len(r) == 1 and r[0]['id'] == N and r[0]['page_id'] == 'tab_b' and 'Avery' in r[0]['snippet'], r)
r = V.get(B + '/search', params={'workspace_id': W, 'q': 'client portal'}).json()
check('viewer can search; every word must match', len(r) == 1 and r[0]['page_id'] == 'tab_a', r)
r = CL2.get(B + '/search', params={'workspace_id': W, 'q': 'portal'}); check('contributor can search', r.ok and len(r.json()) == 1, r.text)
r = X.get(B + '/search', params={'workspace_id': W, 'q': 'Avery'}); check('outsider cannot search the workspace (403)', r.status_code == 403, r.status_code)
r = requests.get(B + '/search', params={'workspace_id': W, 'q': 'Avery'}); check('search needs sign-in', r.status_code == 401, r.status_code)
r = A.get(B + '/search', params={'workspace_id': W2, 'q': 'Avery'}).json(); check('another workspace does not return these notes', r == [], r)
r = M.get(B + '/search', params={'workspace_id': W, 'q': 'a'}).json(); check('one-letter search returns nothing', r == [], r)
r = M.get(B + '/search', params={'workspace_id': W, 'q': 'Organize test'}).json(); check('folders are not search results', all(h['id'] != folder['id'] for h in r), r)
r = M.get(B + '/search', params={'workspace_id': W, 'q': '%'}).json(); check('a % is matched literally, not as a wildcard', r == [], r)
meta = php(f"echo json_encode([get_post_meta({N}, '_pronb_search_text', true) !== '', get_post_meta({N}, '_famnb_search_text', true)]);")
check('search text is stored as _pronb_search_text only', meta == '[true,""]', meta)
php(f"delete_post_meta({N}, '_pronb_search_text');")
r = M.get(B + '/search', params={'workspace_id': W, 'q': 'Avery'}).json(); check('a note saved before search existed is indexed on first search', len(r) == 1, r)

# Built-in template
tpls = M.get(B + '/templates', params={'workspace_id': W}).json()
bm = [t for t in tpls if t['id'] == 'builtin-client-bookmarks']
check('Client bookmarks is offered as a built-in template', len(bm) == 1 and bm[0].get('builtin'), [t['id'] for t in tpls])
check('Client bookmarks pages are for clients', [t['title'] for t in bm[0]['content']['tabs']] == ['Your account', 'Resources', 'Booking', 'Support'], bm and bm[0]['content'])
n2 = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'Bookmarks', 'parent_id': folder['id'], 'template_id': 'builtin-client-bookmarks'}).json()
c2 = M.get(f"{B}/notes/{n2['id']}").json()['content']
check('a note from Client bookmarks has four Links pages', len(c2['tabs']) == 4 and all(t['blocks'][0]['type'] == 'links' for t in c2['tabs']), c2)
r = V.post(B + '/notes/create', json={'workspace_id': W, 'title': 'x', 'parent_id': folder['id'], 'template_id': 'builtin-client-bookmarks'}); check('viewer cannot create from a built-in template (403)', r.status_code == 403, r.status_code)

# Saving a template resets ticks on checklists only
tc = {'tabs': [{'id': 't', 'title': 'P', 'blocks': [
    {'id': 'k', 'type': 'checklist', 'items': [{'id': 'i', 'text': 'Sign', 'completed': True}]},
    {'id': 'l', 'type': 'links', 'items': [{'id': 'j', 'url': 'https://example.com/', 'title': 'Site', 'pinned': True, 'completed': True}]}]}]}
r = O.post(B + '/templates', json={'title': 'Org tpl', 'content': tc, 'workspace_id': W})
check('organizer saves a workspace template', r.ok, r.text)
t = [x for x in O.get(B + '/templates', params={'workspace_id': W}).json() if x['title'] == 'Org tpl']
blocks = t[0]['content']['tabs'][0]['blocks'] if t else []
check('template save unticks checklist items, keeps links as they are', blocks and blocks[0]['items'][0]['completed'] is False and blocks[1]['items'][0]['pinned'] is True, blocks)

if os.environ.get('FN'):
    php("$p = wp_insert_post(['post_type'=>'famnb_note_page','post_status'=>'publish','post_title'=>'Zebracorn FN note','post_parent'=>1,'post_content'=>'{}']); update_post_meta($p,'_famnb_workspace_id',%d); echo $p;" % W)
    r = A.get(B + '/search', params={'workspace_id': W, 'q': 'Zebracorn'}).json()
    check('a Family Notebook note with the same workspace id is never a result', r == [], r)

print(f"\n{sum(ok for _, ok in results)}/{len(results)} passed")
raise SystemExit(0 if all(ok for _, ok in results) else 1)
