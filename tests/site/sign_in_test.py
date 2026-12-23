"""Sign-in comfort (#53): the branded "Forgot password?" card on the app page (never says whether
an account exists, 5 requests an hour, CAPTCHA plugins on lostpassword_post still apply), the
branded email whose link opens the app page, choosing the new password there (mismatch, too
short, single use, old sessions ended, signed in), wp-login.php's own reset unchanged, and
Sign out on other devices. Run after setup-site.sh; puts the client's password back."""
import json, os, re, subprocess, requests

ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
U = 'http://localhost:8099'
APP = U + '/pro/'
B = U + '/wp-json/professional-notebook/v1'
MAIL = ROOT + '/site/wp-content/mail.log'
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else str(info)[:300])
def php(code):
    path = '/tmp/pronb-sign-in-test.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()
def mails():
    return open(MAIL).read() if os.path.exists(MAIL) else ''
def browser(login=None, pw=None):
    s = requests.Session()
    if login:
        s.cookies.set('wordpress_test_cookie', 'WP Cookie check', domain='localhost.local')
        s.get(U + '/wp-login.php')
        s.post(U + '/wp-login.php', data={'log': login, 'pwd': pw, 'wp-submit': 'Log In', 'testcookie': '1', 'redirect_to': APP})
    return s
def rest(s, path, method='GET'):
    nonce = s.get(U + '/wp-admin/admin-ajax.php?action=rest-nonce').text
    return s.request(method, B + path, headers={'X-WP-Nonce': nonce})
def field(html, name):
    m = re.search(r'name="%s" value="([^"]*)"' % re.escape(name), html)
    return m.group(1) if m else ''
def ask(s, email):
    page = s.get(APP + '?pronb_lost=1').text
    return s.post(U + '/wp-admin/admin-post.php', data={'action': 'pronb_lost_password', 'pronb_lost_nonce': field(page, 'pronb_lost_nonce'), 'user_login': email}, allow_redirects=False)

CLIENT = int(php("echo get_user_by('login', 'client')->ID;"))
php("global $wpdb; $wpdb->query(\"DELETE FROM {$wpdb->options} WHERE option_name LIKE '%pronb_rl_%'\");")
try:
    page = requests.get(APP).text
    check('the sign-in card links Forgot password? to the app page', 'pronb_lost=1' in page and 'wp-login.php?action=lostpassword' not in page)
    # Signing in clears a waiting reset key, so the other session starts first.
    other = browser('client', 'client-pass-123')
    check('the client is signed in elsewhere', rest(other, '/me').ok)
    v = browser()
    page = v.get(APP + '?pronb_lost=1').text
    check('the reset card is in the notebook brand, with lostpassword_form', 'id="pn-lost-form"' in page and 'pn-login-head' in page and 'pronb_lost_nonce' in page)
    before = len(mails())
    r = ask(v, 'client@example.test')
    new = mails()[before:]
    key = (re.findall(r'pronb_reset=([A-Za-z0-9]+)', new) or [''])[-1]
    check('asking for a link says "sent"', r.status_code == 302 and 'pronb_lost=sent' in r.headers.get('Location', ''), r.headers)
    check('the email is branded and links to the app page, not wp-login.php', key and '/pro/?pronb_reset=' in new.replace('\\/', '/') and 'wp-login.php' not in new and 'Choose a new password' in new, new[:400])
    before = len(mails())
    r = ask(v, 'nobody-here@example.test')
    check('an unknown email gets the same answer and no email', 'pronb_lost=sent' in r.headers.get('Location', '') and len(mails()) == before)
    r = v.post(U + '/wp-admin/admin-post.php', data={'action': 'pronb_lost_password', 'pronb_lost_nonce': 'bad', 'user_login': 'client@example.test'}, allow_redirects=False)
    check('a bad nonce sends nothing', 'sent' not in r.headers.get('Location', ''))
    for _ in range(4):
        r = ask(v, 'nobody-here@example.test')
    check('more than 5 requests an hour are refused', 'pronb_pw_error=busy' in r.headers.get('Location', ''), r.headers.get('Location'))
    php("global $wpdb; $wpdb->query(\"DELETE FROM {$wpdb->options} WHERE option_name LIKE '%pronb_rl_%'\");")
    # A CAPTCHA plugin refusing on lostpassword_post shows its check, and nothing is sent.
    mu = ROOT + '/site/wp-content/mu-plugins/sign-in-test-captcha.php'
    open(mu, 'w').write("<?php add_action('lostpassword_form', function () { echo '<input name=\"fake_captcha\" id=\"fake-captcha\">'; }); add_action('lostpassword_post', function ($errors) { if (empty($_POST['fake_captcha'])) $errors->add('captcha', 'Captcha!'); });")
    try:
        page = v.get(APP + '?pronb_lost=1').text
        before = len(mails())
        r = ask(v, 'client@example.test')
        check('CAPTCHA plugins show their field and can refuse', 'fake-captcha' in page and 'pronb_pw_error=check' in r.headers.get('Location', '') and len(mails()) == before, r.headers.get('Location'))
    finally:
        os.remove(mu)

    page = v.get(APP + f'?pronb_reset={key}&login=client').text
    check('the reset link opens the choose-password card for that account', 'id="pn-reset-form"' in page and 'client@example.test' in page)
    check('a wrong key says the link has expired', 'expired' in v.get(APP + '?pronb_reset=wrongkey&login=client').text)
    nonce = field(page, 'pronb_reset_nonce')
    def reset(p1, p2, k=key):
        return v.post(U + '/wp-admin/admin-post.php', data={'action': 'pronb_reset_password', 'pronb_reset_nonce': nonce, 'rp_key': k, 'rp_login': 'client', 'pass1': p1, 'pass2': p2}, allow_redirects=False)
    check('two different passwords are refused', 'pronb_pw_error=mismatch' in reset('new-pass-1234', 'other-pass-1234').headers.get('Location', ''))
    check('a short password is refused', 'pronb_pw_error=short' in reset('short', 'short').headers.get('Location', ''))
    r = reset('new-pass-1234', 'new-pass-1234')
    check('a good password saves and goes to the app', r.status_code == 302 and r.headers.get('Location', '').rstrip('/').endswith('/pro') and any(c.name.startswith('wordpress_logged_in') for c in v.cookies), r.headers)
    check('the person is signed in', rest(v, '/me').ok)
    check('the old password no longer works, the new one does', php("echo (int) is_wp_error(wp_authenticate('client', 'client-pass-123')) . (int) ! is_wp_error(wp_authenticate('client', 'new-pass-1234'));") == '11')
    check('other sessions ended', rest(other, '/me').status_code in (401, 403))
    check('the link works once', 'expired' in requests.get(APP + f'?pronb_reset={key}&login=client').text)

    before = len(mails())
    php("retrieve_password('client');")
    new = mails()[before:]
    check("wp-login.php's own reset email is unchanged", 'wp-login.php?' in new.replace('\\/', '/') and 'action=rp' in new and 'pronb_reset' not in new, new[:300])

    # Sign out on other devices.
    a = browser('client', 'new-pass-1234'); b = browser('client', 'new-pass-1234')
    r = rest(a, '/me/sessions')
    check('Account knows about the other sessions', r.ok and r.json()['others'] >= 2, r.text)
    r = rest(a, '/me/sessions/end', 'POST')
    check('Sign out on other devices ends them and keeps this one', r.ok and r.json()['others'] == 0 and rest(a, '/me').ok and rest(b, '/me').status_code in (401, 403) and rest(v, '/me').status_code in (401, 403), r.text)
    check('signed-out visitors may not use it', requests.post(B + '/me/sessions/end').status_code == 401)
finally:
    php(f"wp_set_password('client-pass-123', {CLIENT});")
    php("global $wpdb; $wpdb->query(\"DELETE FROM {$wpdb->options} WHERE option_name LIKE '%pronb_rl_%'\");")

print(f"{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
