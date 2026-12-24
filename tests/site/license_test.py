"""License for updates (GitHub build): the License box, activation by email + key, one site at a
time, moving to another domain, update downloads only with an active license, what is sent,
signed answers only, the fallback address, the zip's checksum, plan and includes.
Uses the pretend Cielo License Server in license-mock.php (wp-content/license-mock.json)."""
import html, json, os, re, subprocess, sys, requests
from urllib.parse import unquote_plus

SITE = 'http://localhost:8099'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
MOCK = ROOT + '/site/wp-content/license-mock.json'
SETTINGS = SITE + '/wp-admin/admin.php?page=professional-notebook'
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)

def php(code):
    open('/tmp/pronb-lic.php', 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; %s" % (ROOT, code))
    return subprocess.run(['php', '/tmp/pronb-lic.php'], capture_output=True, text=True).stdout.strip()

def mock(): return json.load(open(MOCK))
def set_mock(m): json.dump(m, open(MOCK, 'w'))
def switch(**kw):
    m = mock()
    for k, v in kw.items():
        if v is None: m.pop(k, None)
        else: m[k] = v
    set_mock(m)

def login(user, pw):
    s = requests.Session()
    s.post(SITE + '/wp-login.php', data={'log': user, 'pwd': pw, 'wp-submit': 'Log In', 'testcookie': '1'}, cookies={'wordpress_test_cookie': 'WP Cookie check'})
    return s

def license_post(s, do, **extra):
    page = s.get(SETTINGS).text
    m = re.search(r'name="pronb_license_nonce" value="([^"]+)"', page)
    data = {'action': 'pronb_license', 'pronb_license_nonce': m.group(1) if m else '', 'do': do}
    data.update(extra)
    r = s.post(SITE + '/wp-admin/admin-post.php', data=data, allow_redirects=False)
    return r, unquote_plus(unquote_plus(r.headers.get('Location', '')))

def check_updates(s):
    page = s.get(SITE + '/wp-admin/plugins.php').text
    m = re.search(r'href="([^"]*action=pronb_license_updates[^"]*)"', page)
    r = s.get(html.unescape(m.group(1)), allow_redirects=False)
    return unquote_plus(r.headers.get('Location', ''))

def fresh_check():
    php("delete_transient('cls_client_' . md5('pronb_license')); global $wpdb; $wpdb->query(\"DELETE FROM {$wpdb->options} WHERE option_name LIKE '%cls_client_%'\");")

def package():
    return php("$u = get_site_transient('update_plugins'); $b = plugin_basename(PRONB_PLUGIN_FILE); echo isset($u->response[$b]) ? 'UPD:' . $u->response[$b]->package : 'NONE';")

KEY = 'PN-FREE-1234-ABCD'
PKG = 'https://licenses.cielocloud.org/download/test.zip'
set_mock({'github_version': '99.0.0', 'log': [], 'licenses': {
    KEY: {'email': 'Pat@Example.test', 'site': '', 'expires': '2027-12-31', 'plan': 'free', 'includes': 'updates,templates'},
    'PN-PAID-5678-EFGH': {'email': 'pat@example.test', 'site': 'other.example', 'expires': 'lifetime', 'plan': 'lifetime', 'includes': 'updates'},
    'PN-OLD-0000-ZZZZ': {'email': 'pat@example.test', 'site': '', 'expires': '2020-01-01'}}})
php("delete_option('pronb_license'); delete_site_transient('update_plugins'); delete_transient('cls_client_' . md5('pronb_license')); global $wpdb; $wpdb->query(\"DELETE FROM {$wpdb->options} WHERE option_name LIKE '%cls_client_%'\");")

admin = login('admin', 'admin-pass-123')
def plugins_row():
    """This plugin's row on the Plugins screen: Family Notebook, when installed next to it, has a "Check for updates" link of its own."""
    m = re.search(r'<tr[^>]*data-plugin="professional-notebook/professional-notebook\.php".*?</tr>', admin.get(SITE + '/wp-admin/plugins.php').text, re.S)
    return m.group(0) if m else ''
page = admin.get(SETTINGS).text
check('the settings page has the License box', 'id="pronb-license"' in page and 'License key' in page, '')
check('it links to the key page and to GitHub issues', 'pro-notebook.cielocloud.org/#license' in page and 'github.com/qrussell/professional-notebook/issues' in page, '')
check('it says which site address is sent', 'localhost:8099' in page, '')
check('it shows the license terms (sole discretion, a year\'s notice)', 'sole discretion' in page and 'one year' in page.replace('&#039;', "'"), '')
check('the Plugins row offers "Add license for updates"', 'Add license for updates' in admin.get(SITE + '/wp-admin/plugins.php').text, '')
check('the Plugins row has "Check for updates" before a license is added', plugins_row().count('>Check for updates<') == 1 and 'action=pronb_license_updates' in plugins_row(), '')
check('the plugin header names its own update address', 'Update URI:        https://pro-notebook.cielocloud.org/' in open(ROOT + '/site/wp-content/plugins/professional-notebook/professional-notebook.php').read(), '')
# Without a license: only a keyless update call, and the store decides what such sites get.
# The system report the readme lists: versions, server, theme and active plugins; nothing about people or notes.
REPORT = lambda r: set(r) == {'level', 'wp', 'php', 'active', 'licensed', 'env'} and set(r['env']) == {'server', 'db', 'multisite', 'locale', 'php_memory', 'wp_memory', 'theme', 'parent_theme', 'plugins'}
KEYLESS = lambda e: e['_action'] == 'update' and e['license_key'] == '' and e['email'] == '' and set(e) - {'_action', '_type', '_host', 'fresh'} == {'license_key', 'email', 'domain', 'plugin', 'version', 'report', 'sdk'} and REPORT(e['report'])
# WordPress's own update check may run while wp-admin pages load (when api.wordpress.org answers).
check('opening wp-admin sends at most the keyless update call', all(KEYLESS(e) for e in mock()['log']), mock()['log'])
loc = check_updates(admin)
check('without a license Check for updates finds nothing while the store gives such sites nothing', 'pronb_license:none' in loc, loc)
check('and no update is offered when the store gives such sites nothing', package() == 'NONE', package())
check('only a keyless update call was sent (domain, plugin, version, system report; no key or email)', len(mock()['log']) >= 1 and all(KEYLESS(e) for e in mock()['log']), mock()['log'])
check('nothing is saved for a site without a license', php("echo get_option('pronb_license') === false ? 'none' : 'saved';") == 'none', '')
check('GitHub is not asked for new versions by the plugin itself', not php("echo has_filter('pre_set_site_transient_update_plugins', 'pronb_check_for_github_updates') ? 'yes' : '';"), '')
switch(anon='version')
loc = check_updates(admin)
check('when the store shows new versions to sites without a license, the update shows without a download', 'pronb_license:locked' in loc and package() == 'UPD:', (loc, package()))
switch(anon='download')
loc = check_updates(admin)
check('when the store lets them update, the download is offered', 'pronb_license:new' in loc and package() == 'UPD:' + PKG, (loc, package()))
switch(anon=None)
check_updates(admin)
n0 = len(mock()['log'])

# Get license: one click, an email link to confirm, then the key turns on by itself.
page = admin.get(SETTINGS).text
check('the box offers Get license, with typing a key tucked under "Already have a key?"', 'value="get_free"' in page and 'Already have a key?' in page and 'value="buy"' not in page, '')
switch(free_closed=True)
r, loc = license_post(admin, 'get_free', claim_email='owner@example.test')
check('Get license says so when free licenses are not offered', 'not offered' in loc and mock()['log'][-1]['_action'] == 'claim', loc)
switch(free_closed=None)
r, loc = license_post(admin, 'get_free', claim_email='owner@example.test')
sent = mock()['log'][-1]
check('Get license asks the server for a free license for this site', 'Check your email' in loc and sent['_action'] == 'claim' and sent['plan'] == 'free' and sent['domain'] == 'localhost:8099', (loc, sent))
check('it sends only the email, domain, plugin, version, plan and the page to come back to', set(sent) - {'_action', '_type', '_host'} == {'email', 'domain', 'plugin', 'version', 'plan', 'return_url'} and sent['email'] == 'owner@example.test', sent)
page = admin.get(SETTINGS).text
check('the box says the email was sent and waits', 'We emailed a link to owner@example.test' in page, '')
nonce = re.search(r"'nonce', \"([^\"]+)\"", page)
def poll():
    r = admin.post(SITE + '/wp-admin/admin-ajax.php', data={'action': 'pronb_license_poll', 'nonce': nonce.group(1) if nonce else ''})
    try: return r.json()['data']['status']
    except Exception: return r.text[:200]
check('while unconfirmed the box keeps waiting', poll() == 'pending', '')
check('and no license is active yet', php("echo pronb_license_is_active() ? 'yes' : 'no';") == 'no', '')
staff_s = login('staff', 'staff-pass-123')
r = staff_s.post(SITE + '/wp-admin/admin-ajax.php', data={'action': 'pronb_license_poll', 'nonce': nonce.group(1) if nonce else ''})
check('non-administrators cannot use the waiting check', r.status_code in (400, 403) or '"success":false' in r.text, r.status_code)
switch(confirm=True)
check('once the email link is confirmed the license turns on by itself', poll() == 'active' and php("echo pronb_license_is_active() ? 'yes' : 'no';") == 'yes', '')
acts = [e['_action'] for e in mock()['log'][-3:]]
check('the handed-over key is used only through the signed activate call', acts[-2:] == ['claim/status', 'activate'] and mock()['licenses']['PN-CLAIM-c0']['site'] == 'localhost:8099', acts)
license_post(admin, 'deactivate')
switch(confirm=None)
r, loc = license_post(admin, 'get_free', claim_email='owner@example.test')
r, loc = license_post(admin, 'cancel_claim')
check('a waiting request can be cancelled', 'Request cancelled' in loc and 'We emailed a link' not in admin.get(SETTINGS).text, loc)
php("delete_option('pronb_license');")

r, loc = license_post(admin, 'activate', license_email='pat@example.test', license_key='WRONG-KEY')
check('an unknown key is refused', 'not found' in loc, loc)
r, loc = license_post(admin, 'activate', license_email='someone@else.test', license_key=KEY)
check('a key with another email is refused', 'different email' in loc, loc)
r, loc = license_post(admin, 'activate', license_email='not-an-email', license_key=KEY)
check('an invalid email is refused before asking the server', 'Enter the email' in loc and mock()['log'][-1]['email'] == 'someone@else.test', loc)

# Signatures: an answer signed with another key, or changed after signing, is not trusted.
switch(bad_sig=True, fallback=True)
r, loc = license_post(admin, 'activate', license_email='pat@example.test', license_key=KEY)
check('an answer signed with an unknown key is refused', 'did not answer' in loc and php("echo pronb_license_is_active() ? 'yes' : 'no';") == 'no', loc)
check('and a second address, when there is one, was tried too', [e['_host'] for e in mock()['log'][-2:]] == ['licenses.cielocloud.org', 'cielocloud.org'], mock()['log'][-2:])
switch(bad_sig=None, tamper=True)
r, loc = license_post(admin, 'activate', license_email='pat@example.test', license_key=KEY)
check('an answer changed after signing is refused', 'did not answer' in loc and php("echo pronb_license_is_active() ? 'yes' : 'no';") == 'no', loc)
switch(tamper=None)
m = mock(); m['licenses'][KEY]['site'] = ''; set_mock(m)

switch(down_primary=True)
r, loc = license_post(admin, 'activate', license_email='pat@example.test', license_key=KEY)
check('when the first address is down the next one answers', 'License activated' in loc and mock()['log'][-1]['_host'] == 'cielocloud.org', (loc, mock()['log'][-1]))
switch(down_primary=None, fallback=None)
sent = mock()['log'][-1]
check('only key, email, domain, product and version are sent, as JSON', set(sent) - {'_action', '_type', '_host'} == {'license_key', 'email', 'domain', 'plugin', 'version'} and sent['_type'] == 'application/json' and sent['_action'] == 'activate', sent)
check('without extra addresses only cielocloud.org is asked', php("echo implode(',', pronb_license_client()->server_list());") == 'https://cielocloud.org/wp-json/cielo-licenses/v1/', '')
check('the site is sent as its domain', sent['domain'] == 'localhost:8099', sent['domain'])
check('the server locks the license to this site', mock()['licenses'][KEY]['site'] == 'localhost:8099', '')
page = admin.get(SETTINGS).text
check('the box shows Active, the plan and the end date', 'Active on this site' in page and 'Plan: free (updates, templates)' in page and 'Through 2027-12-31' in page, '')
check('the key is not shown in the page', KEY not in page, '')
check('the license includes updates and templates', php("echo pronb_license_client()->includes('updates') && pronb_license_client()->includes('templates') ? 'yes' : 'no';") == 'yes', '')
check('the Plugins row no longer asks for a license', 'Add license for updates' not in admin.get(SITE + '/wp-admin/plugins.php').text, '')
check('and still has "Check for updates" with a license', plugins_row().count('>Check for updates<') == 1 and 'action=pronb_license_updates' in plugins_row(), '')

loc = check_updates(admin)
check('with a license the update can be installed', 'pronb_license:new' in loc and package() == 'UPD:' + PKG, (loc, package()))
check('the new version comes from the license server', mock()['log'][-1]['_action'] == 'update', mock()['log'][-1])
dl = "$r = pronb_license_client()->download_package(false, '', null, array('plugin' => plugin_basename(PRONB_PLUGIN_FILE))); echo is_wp_error($r) ? 'ERR:' . $r->get_error_code() : (file_exists($r) ? 'FILE' : 'NO');"
check('the update zip is downloaded when its SHA-256 matches', php(dl) == 'FILE', php(dl))
switch(sha='0' * 64)
check('a zip that does not match the announced SHA-256 is refused', php(dl) == 'ERR:license_package_mismatch', php(dl))
switch(sha=None)

# A plan without updates: the update is shown without a download.
m = mock(); m['licenses'][KEY]['includes'] = 'templates'; set_mock(m)
loc = check_updates(admin)
check('a plan without updates gets no download', 'pronb_license:locked' in loc and package() == 'UPD:', (loc, package()))
check('and the notice says the plan lacks updates', 'does not include updates' in html.unescape(admin.get(SITE + '/wp-admin/plugins.php').text), '')
m = mock(); m['licenses'][KEY]['includes'] = 'updates,templates'; set_mock(m)
check_updates(admin)

# The store can point at GitHub or another host instead of giving a link.
def clear_sources():
    php("global $wpdb; $wpdb->query(\"DELETE FROM {$wpdb->options} WHERE option_name LIKE '%cls_client_%'\");")
switch(pointer='github:qrussell/professional-notebook')
clear_sources()
loc = check_updates(admin)
GH = 'https://github.com/qrussell/professional-notebook/releases/download/'
check('a github: pointer is followed to the newest full release (not the beta or the draft)', 'pronb_license:new' in loc and package() == 'UPD:' + GH + 'v99.0.0/professional-notebook.zip', (loc, package()))
check('the zip is downloaded from GitHub when it matches GitHub\'s digest', php(dl) == 'FILE' and mock()['downloads'][-1].startswith(GH), mock().get('downloads', [])[-1:])
switch(gh_digest='1' * 64)
clear_sources()
check('a GitHub zip that does not match its digest is refused', php(dl) == 'ERR:license_package_mismatch', php(dl))
switch(gh_digest=None, pointer='github:qrussell/professional-notebook#betas')
clear_sources()
check_updates(admin)
check('with #betas the newest beta is offered', package() == 'UPD:' + GH + 'v99.1.0-beta.1/professional-notebook.zip', package())
switch(pointer='url:https://updates.example.com/latest.json')
clear_sources()
check_updates(admin)
check('a url: pointer is followed to the other host\'s latest.json', package() == 'UPD:https://updates.example.com/pn.zip' and php(dl) == 'FILE', package())
switch(gh_digest='2' * 64)
clear_sources()
check('a zip that does not match latest.json\'s sha256 is refused', php(dl) == 'ERR:license_package_mismatch', php(dl))
switch(gh_digest=None, pointer=None)
clear_sources()
check_updates(admin)

# No answer from the server must not stop an update the store has already allowed. On the store's
# own site that is every update: WordPress is in maintenance mode while it updates an active plugin.
UPGRADE = ("require_once ABSPATH.'wp-admin/includes/admin.php'; require_once ABSPATH.'wp-admin/includes/class-wp-upgrader.php'; wp_set_current_user(1); "
           "$s = new Automatic_Upgrader_Skin(); $u = new Plugin_Upgrader($s); ob_start(); $u->bulk_upgrade(array(plugin_basename(PRONB_PLUGIN_FILE))); ob_end_clean(); "
           "echo is_wp_error($s->result) ? $s->result->get_error_code() : 'installed'; echo '|', implode(' ', $s->get_upgrade_messages());")
ERR = 'ERR:license_package'
def clear_answer(): # The 12-hour answer and GitHub's release list, not the last signed answer.
    php("global $wpdb; $wpdb->query(\"DELETE FROM {$wpdb->options} WHERE option_name LIKE '%cls_client_%' AND option_name NOT LIKE '%\\\\_last'\");")
def signed_answer():
    clear_sources(); check_updates(admin)
switch(pointer='github:qrussell/professional-notebook', same_site=True)
signed_answer()
n = len(mock().get('downloads', []))
out = php(UPGRADE)
check('a WordPress update on the license server\'s own site gets its zip in maintenance mode', 'did not answer' not in out and len(mock()['downloads']) == n + 1, out)
check('and maintenance mode is off again', not os.path.exists(ROOT + '/site/.maintenance'), '')
switch(same_site=None)
signed_answer()
switch(down=True)
check('with the server down the update still downloads from GitHub', php(dl) == 'FILE', php(dl))
loc = check_updates(admin)
check('and stays offered, while Check for updates says the server did not answer', 'pronb_license:fail' in loc and package() == 'UPD:' + GH + 'v99.0.0/professional-notebook.zip', (loc, package()))
switch(gh_digest='3' * 64); clear_answer()
check('its checksum is still checked', php(dl) == 'ERR:license_package_mismatch', php(dl))
switch(gh_digest='')
clear_answer()
check('and a zip without a published checksum is refused', php(dl) == 'ERR:license_package_unchecked', php(dl))
switch(gh_digest=None, down=None, bad_sig=True); clear_answer()
check('a badly signed answer counts as no answer: the last good one is used', php(dl) == 'FILE', php(dl))
switch(bad_sig=None, down=True); clear_answer()
php("$l = get_option('pronb_license'); $l['expires'] = '2020-01-01'; update_option('pronb_license', $l, false);")
check('a license past its last day gets no update from an old answer', php(dl).startswith(ERR), php(dl))
switch(down=None); signed_answer()
php("$l = get_option('pronb_license'); $l['site'] = 'old.example'; update_option('pronb_license', $l, false);")
switch(down=True); clear_answer()
check('nor does a site without its own license', php(dl).startswith(ERR), php(dl))
php("$l = get_option('pronb_license'); $l['site'] = 'localhost:8099'; update_option('pronb_license', $l, false);")
switch(down=None); signed_answer()
m = mock(); m['licenses'][KEY]['revoked'] = True; set_mock(m); clear_answer()
check('a signed refusal stops the update', php(dl).startswith(ERR), php(dl))
switch(down=True); clear_answer()
check('and still does when the server goes down afterwards', php(dl).startswith(ERR), php(dl))
m = mock(); del m['licenses'][KEY]['revoked']; set_mock(m)
switch(pointer=None, down=None); signed_answer()

# A copy of the database on another domain (staging, a move) is not licensed there.
php("$l = get_option('pronb_license'); $l['site'] = 'old.example'; update_option('pronb_license', $l, false);")
n = len(mock()['log'])
loc = check_updates(admin)
check('a copied site on another domain gets no update', 'pronb_license:none' in loc and package() == 'NONE', (loc, package()))
check('and asks only as a site without a license (no key or email)', len(mock()['log']) > n and all(KEYLESS(e) for e in mock()['log'][n:]), mock()['log'][n:])
check('its box says to activate here', 'Not active on this site' in admin.get(SETTINGS).text, '')
php("$l = get_option('pronb_license'); $l['site'] = 'localhost:8099'; update_option('pronb_license', $l, false);")

# An announced end of support (at least a year ahead) is shown in the License box.
switch(notice='Cielo Cloud will stop support and updates for Professional Notebook after January 31, 2029.')
license_post(admin, 'check')
check('an announced end of support is shown in the License box', 'will stop support and updates' in admin.get(SETTINGS).text, '')
switch(notice=None)
license_post(admin, 'check')
check('and goes away when the server no longer announces it', 'will stop support and updates' not in admin.get(SETTINGS).text, '')

# Server down: keep the last answer, say so; after 30 days without an answer, a notice.
switch(down=True)
r, loc = license_post(admin, 'check')
check('Check now says when the server cannot be reached', 'did not answer' in loc, loc)
check('and the license stays active', php("echo pronb_license_is_active() ? 'yes' : 'no';") == 'yes', '')
php("$l = get_option('pronb_license'); $l['ok'] = time() - 31 * DAY_IN_SECONDS; update_option('pronb_license', $l, false);")
check('after 30 days without an answer the box says so', 'more than 30 days' in admin.get(SETTINGS).text, '')
switch(down=None)
license_post(admin, 'check')
check('and the notice goes once the server answers', 'more than 30 days' not in admin.get(SETTINGS).text, '')

# Moving to another domain: activating the same key elsewhere is refused until freed here.
m = mock(); m['licenses']['PN-PAID-5678-EFGH']['site'] = 'other.example'; set_mock(m)
php("delete_option('pronb_license');")
r, loc = license_post(admin, 'activate', license_email='pat@example.test', license_key='PN-PAID-5678-EFGH')
check('a license active on another domain is refused, naming it', 'already active on other.example' in loc, loc)
m = mock(); m['licenses']['PN-PAID-5678-EFGH']['site'] = ''; set_mock(m)   # deactivated on other.example
r, loc = license_post(admin, 'activate', license_email='pat@example.test', license_key='PN-PAID-5678-EFGH')
check('once freed there it activates here', 'License activated' in loc, loc)
check('a lifetime license says Lifetime', 'Lifetime' in admin.get(SETTINGS).text, '')
check('the earlier free key was not touched', mock()['licenses'][KEY]['site'] == 'localhost:8099', '')

r, loc = license_post(admin, 'deactivate')
check('Deactivate frees the license on the server', 'License deactivated' in loc and mock()['licenses']['PN-PAID-5678-EFGH']['site'] == '', loc)
check('and forgets it here', php("echo get_option('pronb_license') === false ? 'gone' : 'kept';") == 'gone', '')

r, loc = license_post(admin, 'activate', license_email='pat@example.test', license_key='PN-OLD-0000-ZZZZ')
check('an expired license is refused with a clear message', 'has ended' in loc, loc)
check('the plugin keeps working without a license', admin.get(SITE + '/pro/').status_code == 200, '')

# Switching keys frees the old one first.
m = mock(); m['licenses'][KEY]['site'] = ''; set_mock(m)
license_post(admin, 'activate', license_email='pat@example.test', license_key=KEY)
license_post(admin, 'activate', license_email='pat@example.test', license_key='PN-PAID-5678-EFGH')
check('activating another key frees the first', mock()['licenses'][KEY]['site'] == '' and mock()['licenses']['PN-PAID-5678-EFGH']['site'] == 'localhost:8099', mock()['licenses'])
# An expiry noticed by a later check stops downloads.
m = mock(); m['licenses']['PN-PAID-5678-EFGH']['expires'] = '2020-01-01'; set_mock(m)
r, loc = license_post(admin, 'check')
check('a license that ended since is shown as ended', 'has ended' in admin.get(SETTINGS).text, '')
loc = check_updates(admin)
check('and gets no download', 'pronb_license:locked' in loc and package() == 'UPD:', (loc, package()))

staff = login('staff', 'staff-pass-123')
r = staff.post(SITE + '/wp-admin/admin-post.php', data={'action': 'pronb_license', 'do': 'deactivate', 'pronb_license_nonce': 'x'}, allow_redirects=False)
check('people who are not administrators cannot change the license', r.status_code in (302, 403) and php("echo get_option('pronb_license') ? 'kept' : 'gone';") == 'kept', r.status_code)

# "View details" (#7): the popup describes the version offered, a beta too, and works while only betas exist.
def details(offered):
    code = "delete_site_transient('update_plugins');"
    if offered:
        code = "remove_all_filters('pre_set_site_transient_update_plugins'); $u = new stdClass(); $u->response = [plugin_basename(PRONB_PLUGIN_FILE) => (object) ['new_version' => '%s', 'package' => '']]; set_site_transient('update_plugins', $u);" % offered
    return json.loads(php(code + " require_once ABSPATH.'wp-admin/includes/plugin-install.php'; $r = apply_filters('plugins_api', false, 'plugin_information', (object) ['slug' => 'professional-notebook']); echo wp_json_encode($r ? ['version' => $r->version, 'changelog' => $r->sections['changelog']] : null);") or 'null')
switch(no_full_release=None)
d = details('')
check('View details shows the newest full release', d and d['version'] == '99.0.0', d)
d = details('99.1.0-beta.1')
check('View details shows the beta the store offers', d and d['version'] == '99.1.0-beta.1' and d['changelog'], d)
switch(no_full_release=True)
d = details('')
check('with only betas published, View details shows the newest beta (not an error)', d and d['version'] == '99.1.0-beta.1', d)
switch(no_full_release=None)
php("delete_site_transient('update_plugins');")

# cielo-license.json: the store fills in this product from the repo (server 1.5.0+).
spec = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'cielo-license.json')))
check('cielo-license.json names the same product slug as the plugin', spec.get('slug') == php("echo pronb_license_client() ? 'professional-notebook' : '';"), spec.get('slug'))
check('its settings use values the store knows', spec.get('updates_from') in ('github', 'url', 'server') and spec.get('unlicensed') in ('nothing', 'notify', 'update') and spec.get('betas') in ('beta_sites', 'everyone', 'off') and spec.get('features', 'full') in ('full', 'licensed') and all(set(p.get('includes', [])) <= {'updates', 'templates', 'addons', 'support'} for p in spec.get('plans', {}).values()), spec)
check('it holds no support end date, keys or secrets', not ({'updates_end', 'support_ends', 'key', 'secret', 'token'} & set(spec)) and 'PRIVATE' not in json.dumps(spec), list(spec))
client = spec.get('client', {})
check('it gives the plugin the store\'s address and public key', client.get('servers') == ['https://cielocloud.org/wp-json/cielo-licenses/v1/'] and list(client.get('public_keys', {})) == ['ad7c779d16052891'], client)
PLUG = ROOT + '/site/wp-content/plugins/professional-notebook/'
check('it is shipped in the plugin zip with the license SDK, and there is no second license client', os.path.exists(PLUG + 'cielo-license.json') and os.path.exists(PLUG + 'cielo-license/cielo-license.php') and not os.path.exists(PLUG + 'includes/class-pronb-license-client.php'), '')

php("delete_option('pronb_license'); delete_site_transient('update_plugins'); delete_transient('cls_client_' . md5('pronb_license')); global $wpdb; $wpdb->query(\"DELETE FROM {$wpdb->options} WHERE option_name LIKE '%cls_client_%'\");")
os.remove(MOCK)
ok = sum(1 for _, c in results if c)
print(f'{ok}/{len(results)} passed')
sys.exit(0 if ok == len(results) else 1)
