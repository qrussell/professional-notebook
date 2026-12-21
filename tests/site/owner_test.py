"""1.0.0-b checks: the Notebook owner box in WordPress admin and the owner's setup link.
Run after setup-site.sh. Changes the notebook owner, then puts the test owner back."""
import json, os, re, sys, requests

SITE = 'http://localhost:8099'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
MAIL = ROOT + '/site/wp-content/mail.log'
B = SITE + '/wp-json/professional-notebook/v1'
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)

def login(user, pw):
    s = requests.Session()
    s.post(SITE + '/wp-login.php', data={'log': user, 'pwd': pw, 'wp-submit': 'Log In', 'testcookie': '1'}, cookies={'wordpress_test_cookie': 'WP Cookie check'})
    return s

def api(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r

def setup_token(email):
    for line in reversed(open(MAIL).read().splitlines()):
        m = json.loads(line)
        if email in (m['to'] if isinstance(m['to'], list) else [m['to']]):
            t = re.search(r'pronb_setup=([0-9a-f]{64})', m['message'])
            if t: return t.group(1)
    return None

SETTINGS = SITE + '/wp-admin/admin.php?page=professional-notebook'
def form_nonce(s, action):
    page = s.get(SETTINGS).text
    m = re.search(r'name="action" value="%s">\s*<input type="hidden" id="pronb_owner_nonce" name="pronb_owner_nonce" value="([^"]+)"' % action, page)
    return m.group(1) if m else None, page

def save_owner(s, name, email):
    nonce, _ = form_nonce(s, 'pronb_save_owner')
    return s.post(SITE + '/wp-admin/admin-post.php', data={'action': 'pronb_save_owner', 'pronb_owner_nonce': nonce, 'owner_name': name, 'owner_email': email}, allow_redirects=False)

admin = login('admin', 'admin-pass-123')
nonce, page = form_nonce(admin, 'pronb_save_owner')
check('the settings page has the Notebook owner box', 'Notebook owner' in page and nonce, '')
check('it shows the current owner', 'owner@example.test' in page, '')

# A shared workspace that exists before the handoff (made by the old owner).
old = api('owner')
ws = old.post(B + '/workspaces/create', json={'name': 'Before handoff', 'color': '#0f766e', 'kind': 'shared'}).json()

r = save_owner(admin, 'Bo Boss', 'boss@example.test')
check('saving a new email creates the owner and sends the link', r.status_code == 302 and 'pronb_owner=saved' in r.headers.get('Location', ''), r.headers.get('Location'))
tok = setup_token('boss@example.test'); check('the setup email carries a 64-character link', tok, '')
me = api('owner').get(B + '/me').json(); check('the previous owner loses the owner role (becomes a member)', me['roles'] == ['pronb_member'] and not me['can']['manage_notebook'], me)
r = save_owner(admin, 'Bad', 'not-an-email'); check('an invalid email is refused', 'pronb_owner_error' in r.headers.get('Location', ''), r.headers.get('Location'))

anon = requests.Session()
p = anon.get(f'{SITE}/pro/?pronb_setup={tok}').text
check('the setup link shows a choose-password card', 'Choose a password' in p and 'boss@example.test' in p, p[:200])
sn = re.search(r'name="pronb_setup_nonce" value="([^"]+)"', p).group(1)
r = anon.post(SITE + '/wp-admin/admin-post.php', data={'action': 'pronb_owner_setup', 'pronb_setup': tok, 'pronb_setup_nonce': sn, 'password': 'short'}, allow_redirects=False)
check('a short password is refused', 'pronb_setup_error=password' in r.headers.get('Location', ''), r.headers.get('Location'))
r = anon.post(SITE + '/wp-admin/admin-post.php', data={'action': 'pronb_owner_setup', 'pronb_setup': tok, 'pronb_setup_nonce': sn, 'password': 'boss-pass-123'}, allow_redirects=False)
check('choosing a password signs the owner in and opens the app', r.status_code == 302 and r.headers.get('Location', '').rstrip('/').endswith('/pro'), r.headers.get('Location'))
boss = login('boss@example.test', 'boss-pass-123')
r = boss.get(SITE + '/wp-admin/', allow_redirects=False); check('the new owner is sent from wp-admin to the app', r.status_code == 302 and '/pro/' in r.headers.get('Location', ''), r.headers.get('Location'))
# The REST nonce from WordPress itself (the first "nonce" in the page HTML is not always it).
nonce_rest = boss.get(SITE + '/wp-admin/admin-ajax.php?action=rest-nonce').text.strip()
me = boss.get(B + '/me', headers={'X-WP-Nonce': nonce_rest}).json()
check('the new owner manages the notebook', me.get('is_notebook_owner') and me['can']['manage_notebook'], me)
roles = {u['email']: u['role'] for u in boss.get(f"{B}/workspaces/{ws['id']}/users", headers={'X-WP-Nonce': nonce_rest}).json()}
check('the new owner owns the existing shared workspace', roles.get('boss@example.test') == 'owner', roles)
check('the previous owner left it (security review 2026-12-21)', 'owner@example.test' not in roles and api('owner').get(f"{B}/workspaces/{ws['id']}/users").status_code == 403, roles)
p = requests.get(f'{SITE}/pro/?pronb_setup={tok}').text; check('a used setup link stops working', 'expired or was already used' in p, '')
page = admin.get(SETTINGS).text; check('the admin box says the link was used', 'Setup link used' in page, '')

# Copy link and Resend
ln, _ = form_nonce(admin, 'pronb_owner_link')
admin.post(SITE + '/wp-admin/admin-post.php', data={'action': 'pronb_owner_link', 'pronb_owner_nonce': ln, 'do': 'copy'}, allow_redirects=False)
page = admin.get(SETTINGS).text; m = re.search(r'id="pronb-setup-link" value="[^"]*pronb_setup=([0-9a-f]{64})', page)
check('Copy link shows a new link once', m, '')
check('and not on the next page load', 'pronb-setup-link' not in admin.get(SETTINGS).text, '')
copied = m.group(1) if m else ''
ln, _ = form_nonce(admin, 'pronb_owner_link')
r = admin.post(SITE + '/wp-admin/admin-post.php', data={'action': 'pronb_owner_link', 'pronb_owner_nonce': ln, 'do': 'resend'}, allow_redirects=False)
check('Resend sends a new link', 'pronb_owner=resent' in r.headers.get('Location', '') and setup_token('boss@example.test') not in (tok, copied), r.headers.get('Location'))
check('the copied link stops working after a resend', 'expired or was already used' in requests.get(f'{SITE}/pro/?pronb_setup={copied}').text, '')

# Another administrator's account can't be made owner (its setup link could reset their password)
php_admin2 = __import__('subprocess').run(['php', '-r', "$_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '" + ROOT + "/site/wp-load.php'; if (!username_exists('admin2')) wp_insert_user(['user_login'=>'admin2','user_pass'=>'admin2-pass-123','user_email'=>'admin2@example.test','role'=>'administrator']);"], capture_output=True)
r = save_owner(admin, 'Admin Two', 'admin2@example.test')
check('another administrator cannot be made the owner', 'pronb_owner_error' in r.headers.get('Location', ''), r.headers.get('Location'))

# Only administrators
staff = login('staff', 'staff-pass-123')
r = staff.post(SITE + '/wp-admin/admin-post.php', data={'action': 'pronb_save_owner', 'pronb_owner_nonce': ln, 'owner_name': 'x', 'owner_email': 'staff@example.test'}, allow_redirects=False)
check('staff cannot set the owner (403)', r.status_code == 403, r.status_code)
r = requests.post(SITE + '/wp-admin/admin-post.php', data={'action': 'pronb_save_owner', 'owner_name': 'x', 'owner_email': 'x@example.test'}, allow_redirects=False)
check('a signed-out visitor cannot set the owner', r.status_code in (302, 400, 403) and 'pronb_owner=saved' not in r.headers.get('Location', ''), r.status_code)

# Put the test owner back for the other scripts.
save_owner(admin, 'Owner', 'owner@example.test')
me = api('owner').get(B + '/me').json(); check('an existing account can be made owner again', me['is_notebook_owner'], me)

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed}/{len(results)} passed')
sys.exit(0 if passed == len(results) else 1)
