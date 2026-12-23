"""Email alerts (ported from Family Notebook !53): personal choices, mention and comment
alerts through WP-Cron, date reminders, weekly summary, the owner's on/off switch in the
portal, archived shared workspaces left out. Reads emails from wp-content/mail.log."""
import json, os, subprocess, datetime, requests
B = 'http://localhost:8099/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
LOG = ROOT + '/site/wp-content/mail.log'
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
OWN, STF, M, CL2, X = [s(u) for u in ['owner', 'staff', 'member', 'client2', 'outsider']]
results = []
def check(name, cond, info=''):
    results.append(bool(cond)); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)
def php(code):
    open('/tmp/pronb-al.php', 'w').write("<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code))
    return subprocess.run(['php', '/tmp/pronb-al.php'], capture_output=True, text=True).stdout.strip()
def clear():
    open(LOG, 'w').close()
def mails():
    return [json.loads(l) for l in open(LOG) if l.strip()] if os.path.exists(LOG) else []
def to(u):
    return [m for m in mails() if (m['to'] if isinstance(m['to'], str) else m['to'][0]) == f'{u}@example.test']
RUN_CRON = """foreach ( (array) _get_cron_array() as $ts => $hooks ) { foreach ( $hooks as $hook => $evs ) { if ( 'pronb_send_comment_alerts' !== $hook ) continue; foreach ( $evs as $ev ) { wp_unschedule_event( $ts, $hook, $ev['args'] ); do_action_ref_array( $hook, $ev['args'] ); echo 'ran '; } } }"""
def queued():
    return php("echo count(array_filter((array)_get_cron_array(), function($h){ return isset($h['pronb_send_comment_alerts']); }));")

php("delete_option('pronb_email_alerts'); foreach(['pronb_email_prefs','pronb_reminders_sent','pronb_digest_sent'] as $k) delete_metadata('user',0,$k,'',true); $b=get_option('pronb_brand',[]); $b['accent']='#7c3aed'; update_option('pronb_brand',$b);")

# Choices
r = CL2.get(B + '/me/email-prefs').json()
check('defaults: mentions, comments, reminders on; weekly summary off', r.get('enabled') is True and r.get('prefs') == {'mentions': True, 'comments': True, 'reminders': True, 'documents': True, 'digest': False}, r)
r = CL2.put(B + '/me/email-prefs', json={'digest': True, 'bogus': True}).json()
check('a person turns the weekly summary on; unknown keys ignored', r['prefs']['digest'] is True and 'bogus' not in r['prefs'], r)
check('choices are per person', M.get(B + '/me/email-prefs').json()['prefs']['digest'] is False)

# Shared workspace: owner, client2 (Contributor), member (Editor)
SH = OWN.post(B + '/workspaces/create', json={'name': 'Alerts shared', 'color': '#0f766e', 'kind': 'shared'}).json()['id']
for u, role in [('client2', 'contributor'), ('member', 'user')]:
    rr = OWN.post(f'{B}/workspaces/{SH}/users', json={'email': f'{u}@example.test', 'role': role})
    if not rr.ok: php(f"$wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>{SH},'user_id'=>{C[u]['id']},'app_role'=>'{role}']);")
f = OWN.post(B + '/notes/create', json={'workspace_id': SH, 'title': 'F', 'parent_id': 0}).json()
N = OWN.post(B + '/notes/create', json={'workspace_id': SH, 'title': 'Closing plan', 'parent_id': f['id']}).json()['id']
names = {u['id']: u['name'] for u in OWN.get(f'{B}/workspaces/{SH}/users').json()}
post = lambda sess, text, mentions=(): sess.post(f'{B}/notes/{N}/comments', json={'content': text, 'page_id': '', 'mentions': list(mentions)}).json()

clear(); php(RUN_CRON)
post(OWN, f"@{names[C['client2']['id']]} please sign", [C['client2']['id']])
check('a comment queues one alert job (WP-Cron)', queued() == '1', queued())
clear(); php(RUN_CRON)
m = to('client2')
check('the mentioned client gets a "mentioned you" email', len(m) == 1 and 'mentioned you' in m[0]['subject'] and 'Closing plan' in m[0]['subject'], [x['subject'] for x in mails()])
check('the email links to the note and uses the brand accent', m and f'/n/{N}' in m[0]['message'] and '#7c3aed' in m[0]['message'], m and m[0]['message'][:300])
check('the comment\'s author gets no email', to('owner') == [], to('owner'))
check('nobody outside the workspace gets one', to('outsider') == [] and to('staff') == [], [x['to'] for x in mails()])

clear(); post(CL2, 'Signed, thanks'); php(RUN_CRON)
check('the note\'s creator hears about a new comment', any('commented on' in x['subject'] for x in to('owner')), [x['subject'] for x in mails()])
check('the commenter does not get their own comment', to('client2') == [], to('client2'))

OWN.put(B + '/me/email-prefs', json={'comments': False})
clear(); post(M, 'Me too'); php(RUN_CRON)
check('turning comments off stops those emails', to('owner') == [], to('owner'))
check('earlier participants still hear (client2 commented)', any('commented on' in x['subject'] for x in to('client2')), [x['subject'] for x in mails()])

# Owner switch in the portal
r = STF.post(B + '/portal/email', json={'alerts': False}); check('staff cannot turn alerts off (403)', r.status_code == 403, r.status_code)
r = OWN.post(B + '/portal/email', json={'alerts': False}).json(); check('the notebook owner turns alerts off in the portal', r.get('alerts') is False, r)
check('members see alerts are off', CL2.get(B + '/me/email-prefs').json()['enabled'] is False)
clear(); php(RUN_CRON); post(M, f"@{names[C['client2']['id']]} hi", [C['client2']['id']])
check('with alerts off nothing is queued', queued() == '0', queued())
r = OWN.post(B + '/portal/email', json={'alerts': True}).json(); check('and back on', r.get('alerts') is True, r)

# Date reminders and weekly summary
today = datetime.date.today(); week_start = int(php("echo (int) get_option('start_of_week', 1);"))
content = {'tabs': [{'id': 'p1', 'title': 'Timeline', 'blocks': [{'id': 'b1', 'type': 'dates', 'title': 'Key dates', 'items': [
    {'id': 'i1', 'title': 'Final walkthrough', 'date': (today + datetime.timedelta(days=3)).isoformat(), 'repeat': 'none', 'remindDays': 3}]}]}]}
r = OWN.put(f'{B}/notes/{N}', json={'title': 'Closing plan', 'content': content}); check('a Dates block is saved', r.ok, r.text)
clear(); php(f"pronb_run_daily_emails('{today.isoformat()}');")
check('members get a reminder on the day the reminder window starts', any('coming up' in x['subject'] and 'Final walkthrough' in x['message'] for x in to('member')), [x['subject'] for x in mails()])
clear(); php(f"pronb_run_daily_emails('{today.isoformat()}');")
check('at most one reminder email a day', to('member') == [], to('member'))
# A day that starts the week: client2 opted in to the summary
# The next week start after today: on today itself the reminder email above would come first.
d = today + datetime.timedelta(days=((week_start - (today.isoweekday() % 7)) % 7) or 7)
php("delete_metadata('user',0,'pronb_reminders_sent','',true);")
clear(); php(f"pronb_run_daily_emails('{d.isoformat()}');")
check('the weekly summary goes to people who chose it', any('week' in x['subject'] for x in to('client2')), [(x['to'], x['subject']) for x in mails()])
check('and not to people who did not', not any('week' in x['subject'] for x in to('member')), [x['subject'] for x in to('member')])
# Archived shared workspace: no reminders or summaries
OWN.patch(f'{B}/portal/workspaces/{SH}', json={'archived': True})
php("delete_metadata('user',0,'pronb_reminders_sent','',true); delete_metadata('user',0,'pronb_digest_sent','',true);")
clear(); php(f"pronb_run_daily_emails('{today.isoformat()}');")
check('an archived shared workspace sends no reminders', not any('Final walkthrough' in x['message'] for x in mails()), [x['subject'] for x in mails()])
OWN.patch(f'{B}/portal/workspaces/{SH}', json={'archived': False})
check('the daily job is scheduled', php("echo wp_next_scheduled('pronb_daily_emails') ? 'yes' : 'no';") == 'yes')
print(f"\n{sum(results)}/{len(results)} passed")
raise SystemExit(0 if all(results) else 1)
