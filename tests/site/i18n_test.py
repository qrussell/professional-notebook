"""Translations and Multisite (security and gaps review 2026-12-21, gaps 9 and 10, issue #47):
the .pot is shipped and up to date, translations in the plugin's languages folder load, the
plugin refuses network activation and its uninstall runs per site. Run after setup-site.sh."""
import os, re, subprocess

ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
PLUGIN = ROOT + '/site/wp-content/plugins/professional-notebook'
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else str(info)[:300])

def php(code):
    path = '/tmp/pronb-i18n.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()

pot = open(REPO + '/languages/professional-notebook.pot').read()
check('the .pot is in the repo', 'msgid "Professional Notebook"' in pot or 'msgid "Trash"' in pot)
check('it has the PHP texts', 'msgid "That item is not in the trash."' in pot and '#: includes/trash.php' in pot)
check('and the app\'s texts from the built scripts', re.search(r'#: build/[^\n]*\.js', pot) and 'msgid "Restore this version"' in pot)
check('the .pot ships in the plugin', os.path.exists(PLUGIN + '/languages/professional-notebook.pot'))
r = subprocess.run([REPO + '/bin/make-pot.sh', '--check'], capture_output=True, text=True)
check('the .pot matches the code (bin/make-pot.sh --check)', r.returncode == 0, r.stdout + r.stderr)
check('Domain Path header', php("echo get_plugin_data(WP_PLUGIN_DIR.'/professional-notebook/professional-notebook.php', false, false)['DomainPath'] ?? '';") if php("echo function_exists('get_plugin_data') ? 1 : 0;") == '1' else php("require_once ABSPATH.'wp-admin/includes/plugin.php'; echo get_plugin_data(WP_PLUGIN_DIR.'/professional-notebook/professional-notebook.php', false, false)['DomainPath'];") == '/languages')

mo = PLUGIN + '/languages/professional-notebook-fr_FR.l10n.php'
open(mo, 'w').write("<?php return ['messages' => ['Trash' => 'Corbeille'], 'domain' => 'professional-notebook', 'language' => 'fr_FR'];")
# WordPress before 6.5 reads only .mo files: write the same translation as a tiny .mo too.
mo2 = PLUGIN + '/languages/professional-notebook-fr_FR.mo'
def write_mo(path, pairs):
    import struct
    keys = sorted(pairs)
    ids = b''.join(k.encode() + b'\0' for k in keys)
    strs = b''.join(pairs[k].encode() + b'\0' for k in keys)
    n = len(keys); ko = 28; vo = ko + n * 8; data = vo + n * 8
    kt, vt, off = [], [], 0
    for k in keys:
        kt.append((len(k.encode()), data + off)); off += len(k.encode()) + 1
    for k in keys:
        vt.append((len(pairs[k].encode()), data + off)); off += len(pairs[k].encode()) + 1
    out = struct.pack('<7I', 0x950412de, 0, n, ko, vo, 0, data)  # empty hash table right after the tables (WordPress checks its address)
    out += b''.join(struct.pack('<2I', *t) for t in kt) + b''.join(struct.pack('<2I', *t) for t in vt) + ids + strs
    open(path, 'wb').write(out)
write_mo(mo2, {'Trash': 'Corbeille'})
try:
    out = php("unload_textdomain('professional-notebook'); add_filter('locale', function(){ return 'fr_FR'; }); pronb_load_textdomain(); echo __('Trash', 'professional-notebook');")
    check('a translation in the plugin\'s languages folder is used', out == 'Corbeille', out)
finally:
    os.remove(mo)
    os.remove(mo2)

src = open(REPO + '/professional-notebook.php').read()
check('network activation is refused on Multisite', "is_multisite() && $network_wide" in src and 'wp_die' in src[src.index('function pronb_plugin_activation'):src.index('function pronb_plugin_activation') + 900])
check('activating on one site still works (not Multisite)', php("pronb_plugin_activation( true ); echo 'ok';") == 'ok')
un = open(REPO + '/uninstall.php').read()
check('uninstall runs for every site of a network', 'switch_to_blog' in un and 'restore_current_blog' in un and 'get_sites' in un)

print(f'{sum(results)}/{len(results)} passed')
raise SystemExit(0 if all(results) else 1)
