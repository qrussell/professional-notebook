"""Block type settings (ported from Family Notebook !62): the option is cleaned, templates
that use an off type leave GET /templates, existing blocks keep working, text templates unaffected."""
import json, os, subprocess, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
A, M = s('admin'), s('member')
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
def php(code):
    open('/tmp/pronb-bs.php', 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; %s" % (ROOT, code))
    return subprocess.run(['php', '/tmp/pronb-bs.php'], capture_output=True, text=True).stdout.strip()
W = M.post(B + '/workspaces/create', json={'name': 'Blocks', 'color': '#336699'}).json()['id']
uses = lambda t, typ: typ in json.dumps(t.get('content'))
before = M.get(B + '/templates', params={'workspace_id': W}).json()
check('some built-in templates use Dates and Checklist', any(uses(t, '"dates"') for t in before) and any(uses(t, '"checklist"') for t in before))
check('the form value keeps only unticked known types', json.loads(php("echo wp_json_encode( pronb_sanitize_disabled_blocks( array( 'form' => '1', 'on' => array( 'checklist', 'links', 'bogus' ) ) ) );")) and 'rich-text' not in php("echo wp_json_encode( pronb_sanitize_disabled_blocks( array( 'form' => '1', 'on' => array() ) ) );"), '')
check('a plain list keeps only known types', json.loads(php("echo wp_json_encode( pronb_sanitize_disabled_blocks( array( 'dates', 'nope', array( 'x' ) ) ) );")) == ['dates'])
php("update_option( 'pronb_disabled_blocks', array( 'dates' ) );")
after = M.get(B + '/templates', params={'workspace_id': W}).json()
check('note templates that use Dates are hidden', not any(uses(t, '"dates"') for t in after) and len(after) < len(before), len(after))
pages = M.get(B + '/templates', params={'workspace_id': W, 'kind': 'page'}).json()
check('page templates are filtered too', not any(uses(t, '"dates"') for t in pages))
snip = M.get(B + '/templates', params={'workspace_id': W, 'kind': 'snippet'}).json()
check('text templates are unaffected', len(snip) > 0)
f = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'F', 'parent_id': 0}).json()
n = M.post(B + '/notes/create', json={'workspace_id': W, 'title': 'Old', 'parent_id': f['id']}).json()
r = M.put(f"{B}/notes/{n['id']}", json={'title': 'Old', 'content': {'tabs': [{'id': 'p', 'title': 'P', 'blocks': [{'id': 'd', 'type': 'dates', 'title': '', 'items': [{'id': 'i', 'title': 'Visit', 'date': '2030-01-02'}]}]}]}})
check('a note with an off block type still saves and keeps it', r.ok and M.get(f"{B}/notes/{n['id']}").json()['content']['tabs'][0]['blocks'][0]['type'] == 'dates', r.text[:200])
php("delete_option( 'pronb_disabled_blocks' );")
check('everything is back when the option is cleared', len(M.get(B + '/templates', params={'workspace_id': W}).json()) == len(before))
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
