"""Portal Blocks and storage page (#6): GET|POST /portal/settings. Only the notebook owner
(and administrators) may read or change it; staff and clients are refused; unknown block types
are dropped; a developer's filter still wins. Run after setup-site.sh; puts the settings back."""
import json, os, subprocess, requests

ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(ROOT + '/creds.json'))
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else str(info)[:300])
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
def php(code):
    path = '/tmp/pronb-portal-settings.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()

O, A, ST, CL = s('owner'), s('admin'), s('staff'), s('client')
saved = php("echo wp_json_encode([get_option('pronb_disabled_blocks', []), get_option('pronb_media_enabled', '1')]);")
try:
    r = O.get(B + '/portal/settings'); d = r.json() if r.ok else {}
    types = {b['type']: b for b in d.get('blocks', [])}
    check('the owner reads every block type with its state', r.ok and {'checklist', 'meal-plan', 'board', 'photos', 'files'} <= set(types) and all(b['on'] for b in types.values()), r.text[:300])
    check('and the storage switch and the developer\'s limits', d.get('media') is True and d.get('quota_mb', 0) > 0 and d.get('file_mb', 0) > 0, d)
    check('an administrator may use it too', A.get(B + '/portal/settings').ok)
    for who, sess in (('staff', ST), ('a client', CL)):
        check(f'{who} cannot read it', sess.get(B + '/portal/settings').status_code in (401, 403))
        check(f'{who} cannot change it', sess.post(B + '/portal/settings', json={'on': [], 'media': False}).status_code in (401, 403))
    check('staff were refused: nothing changed', php("echo wp_json_encode(get_option('pronb_disabled_blocks', []));") in ('[]', '""', ''))

    on = [t for t in types if t not in ('meal-plan', 'board')] + ['<script>', 'not-a-block']
    r = O.post(B + '/portal/settings', json={'on': on}); d = r.json()
    off = sorted(b['type'] for b in d['blocks'] if not b['on'])
    check('the owner turns Meal Plan and Board off', r.ok and off == ['board', 'meal-plan'], off)
    stored = json.loads(php("echo wp_json_encode(get_option('pronb_disabled_blocks'));"))
    check('only known types are stored', sorted(stored) == ['board', 'meal-plan'], stored)
    check('the app hides them (pronb_disabled_blocks)', sorted(json.loads(php("echo wp_json_encode(pronb_disabled_blocks());"))) == ['board', 'meal-plan'])
    check('leaving "on" out keeps the block list', sorted(b['type'] for b in O.post(B + '/portal/settings', json={'media': True}).json()['blocks'] if not b['on']) == ['board', 'meal-plan'])

    r = O.post(B + '/portal/settings', json={'media': False})
    check('the owner turns uploads off', r.ok and r.json()['media'] is False and php("echo get_option('pronb_media_enabled');") == '0')
    check('uploads are refused while it is off', php("echo pronb_media_enabled() ? 'on' : 'off';") == 'off')
    r = O.post(B + '/portal/settings', json={'media': True})
    check('and back on', r.ok and r.json()['media'] is True and php("echo get_option('pronb_media_enabled');") == '1')

    # A developer's filter (in code) still wins: the box shows it as fixed.
    d = json.loads(php("add_filter('pronb_disabled_blocks', function($o){ $o[] = 'table'; return $o; }); add_filter('pronb_media_enabled', '__return_false'); echo wp_json_encode(pronb_portal_settings_data());"))
    t = {b['type']: b for b in d['blocks']}
    check('a type turned off in code shows as off and fixed', t['table']['on'] is False and t['table']['fixed'] is True and t['checklist']['fixed'] is False, t['table'])
    check('storage turned off in code shows as fixed', d['media'] is False and d['media_fixed'] is True, d)
finally:
    php("$s = json_decode('%s', true); update_option('pronb_disabled_blocks', $s[0] ?: []); update_option('pronb_media_enabled', $s[1]);" % saved.replace("'", "\\'"))

print(f'{sum(results)}/{len(results)} passed')
raise SystemExit(0 if all(results) else 1)
