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
me = OWN.get(B + '/me').json(); check('/me carries setup progress for the owner', me['setup']['steps']['business'] == 'done' and me['setup']['finished'] is False, me['setup'])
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
mine = CL.post(B + '/workspaces/create', json={'name': 'Client private', 'color': '#123456'}).json()
check('personal workspaces never show in the portal list', 'Client private' not in names and 'Client private' not in [w['name'] for w in A.get(B + '/portal/workspaces').json()], names)

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed}/{len(results)} passed')
sys.exit(0 if passed == len(results) else 1)
