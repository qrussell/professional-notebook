"""Site Health checks (security and gaps review 2026-12-21, gap 8, issue #48): failed email,
late scheduled jobs, two-factor sign-in. Run after setup-site.sh; puts its settings back."""
import json, os, subprocess

ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else str(info)[:300])

def php(code):
    path = '/tmp/pronb-health.php'
    open(path, 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; require_once ABSPATH.'wp-admin/includes/admin.php'; %s" % (ROOT, code))
    return subprocess.run(['php', path], capture_output=True, text=True).stdout.strip()

def test(name):
    return json.loads(php(f"echo wp_json_encode({name}());"))

try:
    tests = json.loads(php("echo wp_json_encode(array_keys(apply_filters('site_status_tests', ['direct'=>[], 'async'=>[]])['direct']));"))
    check('the checks are listed under Site Health', {'pronb_page', 'pronb_owner', 'pronb_mail', 'pronb_cron', 'pronb_two_factor'} <= set(tests), tests)

    r = test('pronb_site_health_page')
    check('page: good, names the address people open', r['status'] == 'good' and '/pro/' in r['description'], r)
    login = php("echo get_option('pronb_app_login_url');")
    php("update_option('pronb_app_login_url', 'http://localhost:8099/elsewhere/');")
    check('page: recommended when App Login URL is another page', test('pronb_site_health_page')['status'] == 'recommended')
    php(f"update_option('pronb_app_login_url', '{login}'); wp_update_post(['ID' => get_page_by_path('pro')->ID, 'post_status' => 'draft']);")
    check('page: critical when no page shows the notebook', test('pronb_site_health_page')['status'] == 'critical')
    php("wp_update_post(['ID' => get_page_by_path('pro')->ID ?? get_posts(['name' => 'pro', 'post_type' => 'page', 'post_status' => 'any'])[0]->ID, 'post_status' => 'publish']);")
    check('owner: good with an owner', test('pronb_site_health_owner')['status'] == 'good', test('pronb_site_health_owner'))
    owner = php("echo pronb_notebook_owner_id();")
    php("delete_option('pronb_owner_user_id');")
    check('owner: critical without one', test('pronb_site_health_owner')['status'] == 'critical')
    php(f"update_option('pronb_owner_user_id', {owner});")
    php(f"update_user_meta({owner}, 'pronb_setup_token', ['hash' => 'x', 'created' => time() - 99, 'expires' => time() - 9]); $GLOBALS['d'] = get_user_meta({owner}, 'pronb_setup_done', true); delete_user_meta({owner}, 'pronb_setup_done');")
    r = test('pronb_site_health_owner')
    check('owner: recommended while the setup link is unused, and says it expired', r['status'] == 'recommended' and 'expired' in r['description'], r)
    php(f"delete_user_meta({owner}, 'pronb_setup_token');")

    php("delete_option('pronb_mail_failed');")
    check('email: good when nothing failed', test('pronb_site_health_mail')['status'] == 'good')
    php("do_action('wp_mail_failed', new WP_Error('wp_mail_failed', 'Could not instantiate mail function.'));")
    r = test('pronb_site_health_mail')
    check('email: critical after a failed wp_mail(), with the reason', r['status'] == 'critical' and 'Could not instantiate' in r['description'], r)
    php("update_option('pronb_mail_failed', ['at' => time() - 8 * DAY_IN_SECONDS, 'error' => 'old'], false);")
    check('email: good again after 7 days', test('pronb_site_health_mail')['status'] == 'good')

    saved = php("echo (int) wp_next_scheduled('pronb_daily_emails');")
    check('jobs: good when on time', test('pronb_site_health_cron')['status'] == 'good', test('pronb_site_health_cron'))
    php("wp_clear_scheduled_hook('pronb_daily_emails'); wp_schedule_single_event(time() - 5 * HOUR_IN_SECONDS, 'pronb_daily_emails');")
    r = test('pronb_site_health_cron')
    check('jobs: recommended when a job is hours late, with what to do', r['status'] == 'recommended' and '5 hours' in r['description'] and 'wp-cron.php' in r['description'], r)
    php(f"wp_clear_scheduled_hook('pronb_daily_emails'); wp_schedule_event({saved} ?: time() + 3600, 'daily', 'pronb_daily_emails');")

    r = test('pronb_site_health_two_factor')
    check('two-factor: recommended with no two-factor plugin', r['status'] == 'recommended' and 'two-factor' in r['description'].lower(), r)
    r = json.loads(php("add_filter('pronb_two_factor_active', '__return_true'); echo wp_json_encode(pronb_site_health_two_factor());"))
    check('two-factor: good when a two-factor plugin is active', r['status'] == 'good', r)
    r = json.loads(php("class Two_Factor_Core {} echo wp_json_encode(pronb_site_health_two_factor());"))
    check('two-factor: the Two Factor plugin is recognised', r['status'] == 'good', r)
finally:
    php("delete_option('pronb_mail_failed');")

print(f'{sum(results)}/{len(results)} passed')
raise SystemExit(0 if all(results) else 1)
