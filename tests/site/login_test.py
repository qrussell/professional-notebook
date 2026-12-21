"""The app's sign-in card with other plugins' login fields (security review 2026-12-21, #41).
Run after setup-site.sh. Adds a throwaway mu-plugin that acts like a CAPTCHA plugin, then removes it."""
import os, re, sys, requests

SITE = 'http://localhost:8099'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
MU = ROOT + '/site/wp-content/mu-plugins/pronb-test-captcha.php'
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)

def sign_in(user, pw, extra=None, card=True):
    s = requests.Session()
    page = s.get(SITE + '/pro/').text
    data = {'log': user, 'pwd': pw, 'wp-submit': 'Sign in', 'redirect_to': SITE + '/pro/', 'testcookie': '1'}
    if card: data['pronb_login'] = '1'
    data.update(extra or {})
    r = s.post(SITE + '/wp-login.php', data=data, cookies={'wordpress_test_cookie': 'WP Cookie check'}, allow_redirects=False)
    return s, page, r

os.makedirs(os.path.dirname(MU), exist_ok=True)
open(MU, 'w').write("""<?php
// Test only: a pretend CAPTCHA, like plugins that add a field with login_form and check it in authenticate.
add_action( 'login_form', function () { echo '<p><label for="pn-test-captcha">Two plus two</label><input type="text" name="pn_test_captcha" id="pn-test-captcha"></p>'; } );
add_filter( 'authenticate', function ( $user ) {
    if ( isset( $_POST['log'] ) && ( $_POST['pn_test_captcha'] ?? '' ) !== '4' ) return new WP_Error( 'pn_test_captcha', 'Please answer the question.' );
    return $user;
}, 30 );
// Like reCAPTCHA plugins that load the service's script only for the login page.
add_action( 'login_enqueue_scripts', function () { wp_enqueue_script( 'pn-test-captcha-api', 'http://localhost:8099/pn-test-captcha-api.js', array(), '1', true ); } );
""")
try:
    _, page, _ = sign_in('member', 'x')
    check('the app\'s sign-in card shows fields other plugins add (login_form)', 'name="pn_test_captcha"' in page, '')
    form = re.search(r'<form name="loginform".*?</form>', page, re.S)
    check('...inside the sign-in form', form and 'pn_test_captcha' in form.group(0), '')
    check('scripts that plugins load for the login page come with the card (login_enqueue_scripts)', 'pn-test-captcha-api.js' in page, '')
    s, _, r = sign_in('member', 'member-pass-123')
    check('without the answer the plugin refuses the sign-in', r.status_code != 302 or 'pronb_login_error' not in r.headers.get('Location', ''), r.headers.get('Location'))
    check('...and wp-login.php shows that plugin\'s own message', 'Please answer the question.' in r.text, r.status_code)
    s, _, r = sign_in('member', 'member-pass-123', {'pn_test_captcha': '4'})
    check('with the answer the member signs in and goes back to the app', r.status_code == 302 and r.headers.get('Location', '').rstrip('/').endswith('/pro'), r.headers.get('Location'))
    check('...and those scripts are not loaded once signed in', 'pn-test-captcha-api.js' not in s.get(SITE + '/pro/').text, '')
    s, _, r = sign_in('member', 'wrong-password', {'pn_test_captcha': '4'})
    loc = r.headers.get('Location', '')
    check('a wrong password goes back to the app\'s card, not wp-login.php', r.status_code == 302 and '/pro/' in loc and 'pronb_login_error=1' in loc, loc)
    page = requests.get(loc).text
    check('the card says the email or password is not right', 'is not right' in page and 'pn-login-error' in page, '')
    s, _, r = sign_in('nobody-here', 'x', {'pn_test_captcha': '4'})
    check('an unknown email gives the same answer', 'pronb_login_error=1' in r.headers.get('Location', ''), r.headers.get('Location'))
    s, _, r = sign_in('member', 'wrong-password', {'pn_test_captcha': '4'}, card=False)
    check('wp-login.php\'s own form is unchanged', r.status_code == 200 and 'pronb_login_error' not in r.headers.get('Location', ''), r.status_code)
    s, _, r = sign_in('member', 'wrong', {'pn_test_captcha': '4', 'redirect_to': 'https://evil.example/'})
    check('a foreign redirect_to is never followed', 'evil.example' not in r.headers.get('Location', ''), r.headers.get('Location'))
finally:
    os.remove(MU)

passed = sum(1 for _, ok in results if ok)
print(f'{passed}/{len(results)} passed')
sys.exit(0 if passed == len(results) else 1)
