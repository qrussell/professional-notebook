# Family Notebook and Professional Notebook on one site: neither sees the other's data.
# Needs the site from setup-site.sh built with FN_ZIP set.
import json, os, base64, urllib.request
C = json.load(open(os.environ.get('CREDS', '/tmp/pronb-site/creds.json'))); B = 'http://localhost:8099'
res = [0, 0]
def chk(name, cond):
    res[0 if cond else 1] += 1; print(('PASS ' if cond else 'FAIL ') + name)
def req(user, method, path, data=None):
    h = {'Authorization': 'Basic ' + base64.b64encode(f"{user}:{C[user]['app'].replace(' ', '')}".encode()).decode(), 'Content-Type': 'application/json'}
    r = urllib.request.Request(B + '/wp-json/' + path, data=json.dumps(data).encode() if data is not None else None, headers=h, method=method)
    try:
        with urllib.request.urlopen(r) as f: return f.status, json.loads(f.read() or 'null')
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or 'null')
s, idx = req('admin', 'GET', '')
chk('both REST namespaces registered', 'family-notebook/v1' in idx['namespaces'] and 'professional-notebook/v1' in idx['namespaces'])
s, _ = req('admin', 'POST', 'professional-notebook/v1/workspaces/create', {'name': 'Smith home search', 'color': '#2563eb'}); chk('create PN workspace', s in (200, 201))
s, _ = req('admin', 'POST', 'family-notebook/v1/workspaces/create', {'name': 'Our family', 'color': '#16a34a'}); chk('create FN workspace', s in (200, 201))
s, fw = req('admin', 'GET', 'family-notebook/v1/workspaces'); s, pw = req('admin', 'GET', 'professional-notebook/v1/workspaces')
fnames, pnames = [w['name'] for w in fw], [w['name'] for w in pw]
chk('PN workspace only in PN', 'Smith home search' in pnames and 'Smith home search' not in fnames)
chk('FN workspace only in FN', 'Our family' in fnames and 'Our family' not in pnames)
pid = [w['id'] for w in pw if w['name'] == 'Smith home search'][0]
s, note = req('admin', 'POST', 'professional-notebook/v1/notes/create', {'title': 'Properties', 'workspace_id': pid, 'parent_id': 0, 'template_id': ''}); chk('create PN folder', s in (200, 201))
s, fnotes = req('admin', 'GET', f'family-notebook/v1/notes?workspace_id={pid}')
chk('FN API does not return PN notes', s != 200 or not any(n.get('title') == 'Properties' for n in (fnotes or [])))
for path, root, other in [('/pro/', 'professional-notebook-root', 'family-notebook-root'), ('/family/', 'family-notebook-root', 'professional-notebook-root')]:
    html = urllib.request.urlopen(B + path).read().decode()
    chk(f'{path} has only its own app', other not in html)
print('passed', res[0], 'failed', res[1])
raise SystemExit(1 if res[1] else 0)
