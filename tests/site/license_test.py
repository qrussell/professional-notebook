"""License for updates (GitHub build): the License box, activation by email + key, one site at a
time, moving to another domain, update downloads only with an active license, what is sent.
Uses the pretend Cielo License Server in license-mock.php (wp-content/license-mock.json)."""
import html, json, os, re, subprocess, sys, requests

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
    return r, r.headers.get('Location', '')

def check_updates(s):
    page = s.get(SITE + '/wp-admin/plugins.php').text
    m = re.search(r'href="([^"]*pronb_check_for_updates=1[^"]*)"', page)
    r = s.get(html.unescape(m.group(1)), allow_redirects=False)
    return r.headers.get('Location', '')

def package():
    return php("$u = get_site_transient('update_plugins'); $b = plugin_basename(PRONB_PLUGIN_FILE); echo isset($u->response[$b]) ? 'UPD:' . $u->response[$b]->package : 'NONE';")

KEY = 'PN-FREE-1234-ABCD'
set_mock({'github_version': '99.0.0', 'log': [], 'licenses': {
    KEY: {'email': 'Pat@Example.test', 'site': '', 'expires': '2027-12-31'},
    'PN-PAID-5678-EFGH': {'email': 'pat@example.test', 'site': 'other.example', 'expires': 'lifetime'},
    'PN-OLD-0000-ZZZZ': {'email': 'pat@example.test', 'site': '', 'expires': '2020-01-01'}}})
php("delete_option('pronb_license'); delete_site_transient('update_plugins');")

admin = login('admin', 'admin-pass-123')
page = admin.get(SETTINGS).text
check('the settings page has the License box', 'id="pronb-license"' in page and 'License key' in page, '')
check('it links to the key page and to GitHub issues', 'cielocloud.org/professional-notebook/license/' in page and 'github.com/qrussell/professional-notebook/issues' in page, '')
check('it says which site address is sent', 'localhost:8099' in page, '')
check('it shows the license terms (sole discretion, a year\'s notice)', 'sole discretion' in page and 'one year' in page.replace('&#039;', "'"), '')
check('the Plugins row offers "Add license for updates"', 'Add license for updates' in admin.get(SITE + '/wp-admin/plugins.php').text, '')
check('nothing is sent to the license server while no license is saved', mock()['log'] == [], mock()['log'])

loc = check_updates(admin)
check('without a license a new version is announced', 'pronb_update_check=nolicense' in loc, loc)
check('but there is no download link', package() == 'UPD:', package())
p = admin.get(SITE + '/wp-admin/plugins.php').text
check('the Plugins screen says to add a license for the update', 'Add your license' in p, '')
check('still nothing sent to the license server', mock()['log'] == [], mock()['log'])

r, loc = license_post(admin, 'activate', license_email='pat@example.test', license_key='WRONG-KEY')
check('an unknown key is refused', 'pronb_license_error' in loc and 'not+found' in loc.replace('%20', '+'), loc)
r, loc = license_post(admin, 'activate', license_email='someone@else.test', license_key=KEY)
check('a key with another email is refused', 'pronb_license_error' in loc and 'different+email' in loc.replace('%20', '+'), loc)
r, loc = license_post(admin, 'activate', license_email='not-an-email', license_key=KEY)
check('an invalid email is refused before asking the server', 'pronb_license_error' in loc and mock()['log'][-1]['email'] == 'someone@else.test', loc)
r, loc = license_post(admin, 'activate', license_email='pat@example.test', license_key=KEY)
check('the right email and key activate (email in any case)', 'pronb_license=activated' in loc, loc)
sent = mock()['log'][-1]
check('only key, email, domain, product and version are sent, as JSON', set(sent) - {'_action', '_type'} == {'license_key', 'email', 'domain', 'plugin', 'version'} and sent['_type'] == 'application/json' and sent['_action'] == 'activate', sent)
check('the site is sent as its domain', sent['domain'] == 'localhost:8099', sent['domain'])
check('the server locks the license to this site', mock()['licenses'][KEY]['site'] == 'localhost:8099', '')
page = admin.get(SETTINGS).text
check('the box shows Active and the end date, key masked', 'Active on this site' in page and 'Updates until' in page and KEY not in page, '')
check('the Plugins row no longer asks for a license', 'Add license for updates' not in admin.get(SITE + '/wp-admin/plugins.php').text, '')

loc = check_updates(admin)
check('with a license the update can be installed', 'pronb_update_check=update' in loc and package() == 'UPD:https://cielocloud.org/wp-json/cielo-licenses/v1/download?t=test', (loc, package()))
check('the download link comes from the license server', mock()['log'][-1]['_action'] == 'update', mock()['log'][-1])

# A copy of the database on another domain (staging, a move) is not licensed there.
php("$l = get_option('pronb_license'); $l['site'] = 'old.example'; update_option('pronb_license', $l, false);")
n = len(mock()['log'])
loc = check_updates(admin)
check('a copied site on another domain gets no download', 'nolicense' in loc and package() == 'UPD:', (loc, package()))
check('and sends nothing for it', len(mock()['log']) == n, mock()['log'][n:])
check('its box says to activate here', 'Not active on this site' in admin.get(SETTINGS).text, '')
php("$l = get_option('pronb_license'); $l['site'] = 'localhost:8099'; update_option('pronb_license', $l, false);")

# An announced end of support (at least a year ahead) is shown in the License box.
m = mock(); m['notice'] = 'Cielo Cloud will stop support and updates for Professional Notebook after January 31, 2029.'; set_mock(m)
license_post(admin, 'check')
check('an announced end of support is shown in the License box', 'will stop support and updates' in admin.get(SETTINGS).text, '')
m = mock(); m.pop('notice'); set_mock(m)
license_post(admin, 'check')
check('and goes away when the server no longer announces it', 'will stop support and updates' not in admin.get(SETTINGS).text, '')

# Server down: keep the last answer, say so.
m = mock(); m['down'] = True; set_mock(m)
r, loc = license_post(admin, 'check')
check('Check now says when the server cannot be reached', 'did+not+answer' in loc.replace('%20', '+'), loc)
check('and the license stays active', php("echo pronb_license_is_active() ? 'yes' : 'no';") == 'yes', '')
m = mock(); m['down'] = False; set_mock(m)

# Moving to another domain: activating the same key elsewhere is refused until freed here.
m = mock(); m['licenses']['PN-PAID-5678-EFGH']['site'] = 'other.example'; set_mock(m)
php("delete_option('pronb_license');")
r, loc = license_post(admin, 'activate', license_email='pat@example.test', license_key='PN-PAID-5678-EFGH')
check('a license active on another domain is refused, naming it', 'already+active+on+other.example' in loc.replace('%20', '+'), loc)
m = mock(); m['licenses']['PN-PAID-5678-EFGH']['site'] = ''; set_mock(m)   # deactivated on other.example
r, loc = license_post(admin, 'activate', license_email='pat@example.test', license_key='PN-PAID-5678-EFGH')
check('once freed there it activates here', 'pronb_license=activated' in loc, loc)
check('a lifetime license says updates for life', 'Updates for life' in admin.get(SETTINGS).text, '')
check('the earlier free key was not touched', mock()['licenses'][KEY]['site'] == 'localhost:8099', '')

r, loc = license_post(admin, 'deactivate')
check('Deactivate frees the license on the server', 'pronb_license=deactivated' in loc and mock()['licenses']['PN-PAID-5678-EFGH']['site'] == '', loc)
check('and forgets it here', php("echo get_option('pronb_license') === false ? 'gone' : 'kept';") == 'gone', '')

r, loc = license_post(admin, 'activate', license_email='pat@example.test', license_key='PN-OLD-0000-ZZZZ')
check('an expired license is refused with a clear message', 'expired' in loc, loc)
check('the plugin keeps working without a license', admin.get(SITE + '/pro/').status_code == 200, '')

# Switching keys frees the old one first.
m = mock(); m['licenses'][KEY]['site'] = ''; set_mock(m)
license_post(admin, 'activate', license_email='pat@example.test', license_key=KEY)
license_post(admin, 'activate', license_email='pat@example.test', license_key='PN-PAID-5678-EFGH')
check('activating another key frees the first', mock()['licenses'][KEY]['site'] == '' and mock()['licenses']['PN-PAID-5678-EFGH']['site'] == 'localhost:8099', mock()['licenses'])
# An expiry noticed by the daily check stops downloads.
m = mock(); m['licenses']['PN-PAID-5678-EFGH']['expires'] = '2020-01-01'; set_mock(m)
r, loc = license_post(admin, 'check')
check('a license that expired since is shown as expired', 'has expired' in admin.get(SETTINGS).text, '')
loc = check_updates(admin)
check('and gets no download', 'nolicense' in loc and package() == 'UPD:', (loc, package()))

staff = login('staff', 'staff-pass-123')
r = staff.post(SITE + '/wp-admin/admin-post.php', data={'action': 'pronb_license', 'do': 'deactivate', 'pronb_license_nonce': 'x'}, allow_redirects=False)
check('people who are not administrators cannot change the license', r.status_code in (302, 403) and php("echo get_option('pronb_license') ? 'kept' : 'gone';") == 'kept', r.status_code)

php("delete_option('pronb_license'); delete_site_transient('update_plugins');")
os.remove(MOCK)
ok = sum(1 for _, c in results if c)
print(f'{ok}/{len(results)} passed')
sys.exit(0 if ok == len(results) else 1)
