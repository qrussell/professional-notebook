"""Text formats (ported from Family Notebook !48): the markup the insert menu writes
survives a save by a member without unfiltered_html (kses), and nothing unsafe gets through."""
import json, os, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
C = json.load(open(os.environ.get('CREDS', '/tmp/pronb-site/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
A, M = s('admin'), s('member')
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
W = A.post(B + '/workspaces/create', json={'name': 'Formats', 'color': '#336699'}).json()['id']
A.post(f'{B}/workspaces/{W}/users', json={'email': 'member@example.test', 'role': 'user'})
f = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'F', 'parent_id': 0}).json()
n = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'Formats', 'parent_id': f['id']}).json()
html = ('<p>Intro</p><hr><div class="pn-callout" data-tone="warn"><p>Bring ID</p></div>'
        '<details class="pn-collapse" open><summary>More</summary><p>Hidden text</p></details>'
        '<pre class="pn-code"><code>wifi: abc123</code></pre>'
        f'<p><a class="pn-note-link" data-note="{n["id"]}" data-folder="{f["id"]}" data-ws="{W}" href="#/w/{W}/f/{f["id"]}/n/{n["id"]}">Formats</a> '
        '<time class="pn-date" datetime="2027-01-15">15 Jan</time></p>'
        '<p><a href="javascript:alert(1)">x</a><img src=x onerror=alert(1)><script>alert(1)</script></p>')
M.put(f"{B}/notes/{n['id']}", json={'title': 'Formats', 'content': {'tabs': [{'id': 't', 'title': 'P', 'blocks': [{'id': 'b', 'type': 'rich-text', 'content': html}]}]}})
out = M.get(f"{B}/notes/{n['id']}").json()['content']['tabs'][0]['blocks'][0]['content']
for name, frag in [('divider', '<hr'), ('callout with tone', 'data-tone="warn"'), ('callout class', 'class="pn-callout"'), ('collapsible section', '<details'), ('summary', '<summary>More</summary>'),
                   ('code block', '<pre class="pn-code"><code>wifi: abc123</code></pre>'), ('note link data', f'data-note="{n["id"]}"'), ('note link href', f'href="#/w/{W}/f/{f["id"]}/n/{n["id"]}"'), ('date chip', '<time class="pn-date" datetime="2027-01-15">')]:
    check(f'member save keeps the {name}', frag in out, out)
check('script, onerror and javascript: links are removed', '<script' not in out and 'onerror' not in out and 'javascript:' not in out, out)
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
