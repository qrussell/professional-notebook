"""1.0.0-c/d checks: owner portal routes (brand, business profile, setup state, shared
workspaces, summary, members, email) and who may use them. Run after setup-site.sh."""
import json, os, sys, requests

SITE = 'http://localhost:8099'
B = SITE + '/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
OWN, STF, CL, A = s('owner'), s('staff'), s('client'), s('admin')
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)

# Who may use which portal routes
for path in ['/portal/brand', '/portal/business']:
    r = STF.get(B + path); check(f'staff cannot open {path} (403)', r.status_code == 403, r.status_code)
    r = CL.get(B + path); check(f'client cannot open {path} (403)', r.status_code == 403, r.status_code)
r = STF.post(B + '/portal/brand', json={'app_name': 'Hacked'}); check('staff cannot change the brand (403)', r.status_code == 403, r.status_code)
r = CL.post(B + '/portal/setup', json={'step': 'business', 'state': 'done'}); check('client cannot change setup state (403)', r.status_code == 403, r.status_code)
r = CL.get(B + '/portal/summary'); check('client cannot open portal home (403)', r.status_code == 403, r.status_code)
r = STF.get(B + '/portal/summary'); check('staff can open portal home, without setup state', r.ok and r.json()['setup'] is None, r.text)

# Brand
r = OWN.post(B + '/portal/brand', json={'app_name': '<b>Smith</b> Notebook', 'accent': 'red; x', 'short_name': 'Smith', 'login_welcome': 'Hi <script>x</script>'})
b = r.json(); check('owner saves the brand; text is cleaned, a bad colour dropped', r.ok and b['app_name'] == 'Smith Notebook' and b['accent'] == '' and '<script' not in b['login_welcome'], b)
r = OWN.post(B + '/portal/brand', json={'accent': '#7C2D12'}); check('a hex accent is kept and other fields stay', r.json()['accent'].lower() == '#7c2d12' and r.json()['app_name'] == 'Smith Notebook', r.text)
me = CL.get(B + '/me').json(); check('members get the new app name in /me', me['brand']['app_name'] == 'Smith Notebook' and me['brand']['short_name'] == 'Smith', me['brand'])
before = OWN.get(B + '/portal/brand').json()['logo_id']
r = OWN.post(B + '/portal/brand', json={'logo_id': 1}); check('a non-image id cannot be the logo', r.status_code == 403 and OWN.get(B + '/portal/brand').json()['logo_id'] == before, r.text)

# Business profile
r = OWN.post(B + '/portal/business', json={'business_name': 'Smith Realty', 'person_name': 'Sam Smith', 'phone': '555-0100<script>', 'email': 'not an email', 'website': 'javascript:alert(1)', 'social': {'instagram': 'instagram.com/smith', 'evil': 'x'}})
b = r.json()
check('owner saves the business profile with cleaned fields', r.ok and b['business_name'] == 'Smith Realty' and '<' not in b['phone'] and b['email'] == '', b)
check('website must be http(s)', not b['website'].startswith('javascript'), b['website'])
check('social links are limited to known networks and get https', b['social'].get('instagram') == 'https://instagram.com/smith' and 'evil' not in b['social'], b['social'])
card = CL.get(B + '/me').json()['owner_card']; check('members see the owner card in /me', card['business_name'] == 'Smith Realty' and card['person_name'] == 'Sam Smith', card)

# Setup state
OWN.post(B + '/portal/setup', json={'finished': False})
r = OWN.post(B + '/portal/setup', json={'step': 'business', 'state': 'done'}); check('owner marks a setup step done', r.ok and r.json()['steps']['business'] == 'done', r.text)
r = OWN.post(B + '/portal/setup', json={'step': 'hack', 'state': 'done'}); check('unknown steps are refused (400)', r.status_code == 400, r.status_code)
me = OWN.get(B + '/me').json(); check('/me carries setup progress for the owner', me['setup']['steps']['business'] == 'done' and isinstance(me['setup']['finished'], bool), me['setup'])
check('steps whose data exists are ticked (password chosen, business name, contact name)', all(me['setup']['steps'][k] == 'done' for k in ('password', 'business', 'contact')), me['setup'])
check('/me has no setup progress for clients', CL.get(B + '/me').json()['setup'] is None, '')

# Shared workspaces through the portal
r = CL.post(B + '/portal/workspaces', json={'name': 'x'}); check('client cannot create portal workspaces (403)', r.status_code == 403, r.status_code)
ws = OWN.post(B + '/portal/workspaces', json={'name': 'Portal made', 'color': '#123456', 'pack': 'none', 'template': 'none'}).json()
check('owner creates a shared workspace in the portal', ws.get('kind') == 'shared' and ws.get('role') == 'owner', ws)
sw = STF.post(B + '/portal/workspaces', json={'name': 'Staff portal made', 'color': '#123456'}).json()
check('staff create one as Manager', sw.get('role') == 'organizer', sw)
names = [w['name'] for w in STF.get(B + '/portal/workspaces').json()]
check('staff list only shared workspaces they manage', 'Staff portal made' in names and 'Portal made' not in names, names)
names = [w['name'] for w in OWN.get(B + '/portal/workspaces').json()]
check('the owner lists every shared workspace', {'Portal made', 'Staff portal made'} <= set(names), names)
st = OWN.get(B + '/portal/summary').json()['setup']
check('a shared workspace made outside the wizard ticks that setup step', st['steps']['workspace'] == 'done', st)
mine = CL.post(B + '/workspaces/create', json={'name': 'Client private', 'color': '#123456'}).json()
check('personal workspaces never show in the portal list', 'Client private' not in names and 'Client private' not in [w['name'] for w in A.get(B + '/portal/workspaces').json()], names)


# --- Step d: workspace settings, members, email, privacy ---
import re, subprocess
def php(code):
    src = "<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '" + ROOT + "/site/wp-load.php'; global $wpdb; " + code
    open('/tmp/pronb-php-check.php', 'w').write(src)
    return subprocess.run(['php', '/tmp/pronb-php-check.php'], capture_output=True, text=True).stdout.strip()
CL2 = s('client2')
r = STF.patch(f"{B}/portal/workspaces/{ws['id']}", json={'name': 'Hacked'}); check("staff cannot edit the owner's shared workspace (404)", r.status_code == 404, r.status_code)
r = CL.patch(f"{B}/portal/workspaces/{mine['id']}", json={'name': 'x'}); check('client cannot use portal workspace edits (403)', r.status_code == 403, r.status_code)
r = A.patch(f"{B}/portal/workspaces/{mine['id']}", json={'name': 'x'}); check("even the administrator cannot edit a personal workspace through the portal (404)", r.status_code == 404, r.status_code)
r = OWN.patch(f"{B}/portal/workspaces/{ws['id']}", json={'name': 'Renamed <i>ws</i>', 'color': '#abcdef'}); check('owner renames a shared workspace', r.ok and any(w['name'] == 'Renamed ws' for w in OWN.get(B + '/portal/workspaces').json()), r.text)
r = OWN.patch(f"{B}/portal/workspaces/{ws['id']}", json={'contact': {'name': 'x', 'photo_id': 1}}); check("a workspace contact card cannot use someone else's file as its photo (403)", r.status_code == 403, r.status_code)

# Members
OWN.patch(f"{B}/portal/members/{C['client']['id']}", json={'workspaces': [{'id': ws['id'], 'role': 'viewer'}]})
people = {p['email']: p for p in OWN.get(B + '/portal/members').json()}
check('the owner sees the client and their shared-workspace access', any(w['id'] == ws['id'] and w['role'] == 'viewer' for w in people['client@example.test']['workspaces']), people.get('client@example.test'))
check('personal workspaces never appear in the members list', all(w['id'] != mine['id'] for p in people.values() for w in p['workspaces']), '')
r = CL.get(B + '/portal/members'); check('client cannot list members (403)', r.status_code == 403, r.status_code)
staff_people = [p['email'] for p in STF.get(B + '/portal/members').json()]
check('staff only see people in workspaces they manage', 'client@example.test' not in staff_people, staff_people)
r = OWN.patch(f"{B}/portal/members/{C['client']['id']}", json={'workspaces': [{'id': ws['id'], 'role': 'contributor'}]}); check('owner makes the client a Contributor', r.ok and any(w['role'] == 'contributor' for w in {p['email']: p for p in OWN.get(B + '/portal/members').json()}['client@example.test']['workspaces']), r.text)
r = OWN.patch(f"{B}/portal/members/{C['client']['id']}", json={'workspaces': [{'id': ws['id'], 'role': 'organizer'}]}); check('the portal only gives Viewer or Contributor (400)', r.status_code == 400, r.status_code)
r = OWN.patch(f"{B}/portal/members/{C['owner']['id']}", json={'workspaces': [{'id': ws['id'], 'role': 'viewer'}]}); check('the workspace owner cannot be demoted here (403)', r.status_code == 403, r.status_code)
r = STF.patch(f"{B}/portal/members/{C['client']['id']}", json={'workspaces': [{'id': ws['id'], 'role': None}]}); check("staff cannot change access to the owner's workspace (403)", r.status_code == 403, r.status_code)
r = STF.delete(f"{B}/portal/members/{C['client2']['id']}"); check('staff cannot remove people from the notebook (403)', r.status_code == 403, r.status_code)
r = OWN.delete(f"{B}/portal/members/{C['staff']['id']}"); check('staff cannot be removed as if they were clients (404)', r.status_code == 404, r.status_code)

# Archive makes a shared workspace read only for clients (security review 2026-12-21)
OWN.patch(f"{B}/portal/workspaces/{ws['id']}", json={'archived': True})
arch = {w['id']: w for w in CL.get(B + '/workspaces').json()}.get(ws['id'], {})
check('an archived shared workspace stays in the client\'s list, archived and read only', arch.get('archived') and arch.get('role') == 'viewer', arch)
check('but stays in the owner\'s list', ws['id'] in [w['id'] for w in OWN.get(B + '/workspaces').json()], '')
OWN.patch(f"{B}/portal/workspaces/{ws['id']}", json={'archived': False})

# Email texts
r = STF.get(B + '/portal/email'); check('staff cannot open email settings (403)', r.status_code == 403, r.status_code)
r = OWN.post(B + '/portal/email', json={'sender_name': 'Sam <b>Smith</b>', 'reply_to': 'sam@example.test', 'invite_subject': '{inviter} shared {workspace}', 'invite_body': 'Hello!\n<script>x</script>See {workspace}.'})
e = r.json(); check('owner saves email texts, cleaned', r.ok and e['sender_name'] == 'Sam Smith' and '<script' not in e['invite_body'], e)
OWN.post(B + '/portal/invites', json={'emails': ['custom@example.test'], 'workspace_ids': [ws['id']], 'role': 'viewer'})
last = [json.loads(l) for l in open(ROOT + '/site/wp-content/mail.log').read().splitlines() if 'custom@example.test' in l][-1]
check('invitations use the owner\'s subject and message', last['subject'] == 'Owner shared Renamed ws' and 'See Renamed ws.' in last['message'] and 'pronb_invite=' in last['message'], last['subject'])
r = OWN.post(B + '/portal/email/test'); check('test email goes to the owner', r.ok and r.json()['to'] == 'owner@example.test', r.text)

# Privacy export and erase (WordPress Tools > Export / Erase Personal Data)
exp = json.loads(php("$e = apply_filters('wp_privacy_personal_data_exporters', array()); echo wp_json_encode(call_user_func($e['professional-notebook-memberships']['callback'], 'client@example.test', 1));"))
check('the export lists the client\'s workspaces and roles', any(any(d['value'] == 'Client private' for d in i['data']) for i in exp['data']), exp)
expi = json.loads(php("$e = apply_filters('wp_privacy_personal_data_exporters', array()); echo wp_json_encode(call_user_func($e['professional-notebook-profile']['callback'], 'custom@example.test', 1));"))
check('the export lists invitations sent to an email', any(i['group_id'] == 'pronb-invites' for i in expi['data']), expi)
er = json.loads(php("$e = apply_filters('wp_privacy_personal_data_erasers', array()); echo wp_json_encode(call_user_func($e['professional-notebook-memberships']['callback'], 'client@example.test', 1));"))
check('erasing removes the client from workspaces', er['items_removed'], er)
left = php("echo $wpdb->get_var(\"SELECT COUNT(*) FROM {$wpdb->prefix}pronb_workspace_members WHERE user_id = %d\") . '/' . $wpdb->get_var(\"SELECT COUNT(*) FROM {$wpdb->prefix}pronb_workspaces WHERE id = %d\");" % (C['client']['id'], mine['id']))
check('memberships gone except ones kept with a message (sole owner of a workspace others use); their own unshared workspace deleted', left == '%d/0' % len(er['messages']), (left, er['messages']))
check('the shared workspace is kept', ws['id'] in [w['id'] for w in OWN.get(B + '/portal/workspaces').json()], '')

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed}/{len(results)} passed')
sys.exit(0 if passed == len(results) else 1)
