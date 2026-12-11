"""1.1.0 checks: announcements (audience, schedule, dismiss), marketing consent (history,
CSV, sign-up box), "Provided by" footer, last seen, template packs, personal-data
export and erase. Run after setup-site.sh (owner, staff, client, client2 users)."""
import csv, io, json, os, re, subprocess, requests
from datetime import datetime, timedelta, timezone

SITE_URL = 'http://localhost:8099'
B = SITE_URL + '/wp-json/professional-notebook/v1'
ROOT = os.environ.get('SITE_ROOT', '/tmp/pronb-site')
C = json.load(open(os.environ.get('CREDS', ROOT + '/creds.json')))
MAIL = ROOT + '/site/wp-content/mail.log'

def s(u):
    r = requests.Session(); r.auth = (u, C[u]['app'].replace(' ', '')); return r
A, OWN, STF, CL, CL2 = [s(u) for u in ['admin', 'owner', 'staff', 'client', 'client2']]
results = []
def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)

def php(code):
    src = "<?php $_SERVER['HTTP_HOST']='localhost:8099'; $_SERVER['REQUEST_URI']='/'; require '%s/site/wp-load.php'; global $wpdb; %s" % (ROOT, code)
    open('/tmp/pronb-php-check.php', 'w').write(src)
    return subprocess.run(['php', '/tmp/pronb-php-check.php'], capture_output=True, text=True).stdout.strip()

def uid(login):
    return int(php("echo get_user_by('login', '%s')->ID;" % login))

def add_member(ws, login, role='viewer'):
    php("$wpdb->insert($wpdb->prefix.'pronb_workspace_members', ['workspace_id'=>%d,'user_id'=>%d,'app_role'=>'%s']);" % (ws, uid(login), role))

iso = lambda d: d.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
now = datetime.now(timezone.utc)

# --- Template packs ---
packs = CL.get(B + '/template-packs').json()
keys = {(p['pack'], p['template']) for p in packs}
check('template packs list Real estate and Household templates', {('real-estate', 'buying-a-home'), ('real-estate', 'selling-a-home'), ('real-estate', 'recommended-pros'), ('real-estate', 'market-updates'), ('household', 'household')} <= keys, packs)
check('template-packs needs sign-in (401)', requests.get(B + '/template-packs').status_code == 401)
SH = OWN.post(B + '/workspaces/create', json={'name': 'Smith home search', 'color': '#0f766e', 'kind': 'shared', 'pack': 'real-estate', 'template': 'buying-a-home'}).json()
notes = OWN.get(B + '/notes', params={'workspace_id': SH['id']}).json()
titles = {n.get('title') for n in notes}
check('a shared workspace created from Buying a home has its folders and notes', {'Start here', 'Key dates', 'Closing checklist', 'Documents to gather'} <= titles, titles)
cl = [n for n in notes if n.get('title') == 'Closing checklist']
content = OWN.get(f"{B}/notes/{cl[0]['id']}").json().get('content', {}) if cl else {}
content = json.loads(content) if isinstance(content, str) else content
check('the Closing checklist note has three pages of checklists', len(content.get('tabs', [])) == 3 and content['tabs'][0]['blocks'][0]['type'] == 'checklist' and content['tabs'][0]['blocks'][0]['items'][0]['text'], content)
blank = CL.post(B + '/workspaces/create', json={'name': 'Blank', 'color': '#123456', 'template': 'blank'}).json()
check('a personal workspace created as Blank starts empty (no starter kit)', CL.get(B + '/notes', params={'workspace_id': blank['id']}).json() == [])
house = CL.post(B + '/workspaces/create', json={'name': 'Our house', 'color': '#123456', 'pack': 'household', 'template': 'household'}).json()
check('a member can create a personal workspace from the Household template', len(CL.get(B + '/notes', params={'workspace_id': house['id']}).json()) >= 4)
OTHER = OWN.post(B + '/workspaces/create', json={'name': 'Jones sale', 'color': '#b45309', 'kind': 'shared', 'template': 'blank'}).json()
r = CL.post(B + '/workspaces/create', json={'name': 'Bad', 'color': '#123456', 'pack': 'nope', 'template': 'nothing'})
check('an unknown template is refused (400) and no workspace is created', r.status_code == 400 and not any(w['name'] == 'Bad' for w in CL.get(B + '/workspaces').json()), r.text)
add_member(SH['id'], 'client')
add_member(OTHER['id'], 'client2')

# --- Announcements ---
r = CL.post(B + '/portal/announcements', json={'title': 'x'}); check('a client cannot write announcements (403)', r.status_code == 403, r.status_code)
r = STF.post(B + '/portal/announcements', json={'title': 'x'}); check('staff cannot write announcements (403)', r.status_code == 403, r.status_code)
r = CL.get(B + '/portal/announcements'); check('a client cannot list the portal announcements (403)', r.status_code == 403, r.status_code)
all_ = OWN.post(B + '/portal/announcements', json={'title': 'Open house Saturday', 'body': '<p>Join us<script>alert(1)</script></p>', 'link': 'javascript:alert(1)', 'audience': 'all'}).json()
check('owner posts an announcement for everyone; script and javascript: links removed', all_.get('state') == 'live' and '<script' not in all_['body'] and all_['link'] == '', all_)
to_sh = OWN.post(B + '/portal/announcements', json={'title': 'Inspection booked', 'link': 'https://example.com/x', 'audience': [SH['id']]}).json()
check('audience of chosen shared workspaces is stored', to_sh.get('audience') == [SH['id']] and to_sh['link'] == 'https://example.com/x', to_sh)
r = OWN.post(B + '/portal/announcements', json={'title': 'Sneaky', 'audience': [house['id']]})
check('a personal workspace cannot be an audience, and it is never widened to everyone (400)', r.status_code == 400 and not any(a['title'] == 'Sneaky' for a in OWN.get(B + '/portal/announcements').json()), r.text)
r = OWN.patch(f"{B}/portal/announcements/{to_sh['id']}", json={'audience': [999999]})
check('editing to a workspace that no longer exists is refused and keeps the audience', r.status_code == 400 and OWN.get(B + '/portal/announcements').json() and [a for a in OWN.get(B + '/portal/announcements').json() if a['id'] == to_sh['id']][0]['audience'] == [SH['id']], r.text)
later = OWN.post(B + '/portal/announcements', json={'title': 'Next month', 'starts_at': iso(now + timedelta(days=3))}).json()
check('an announcement starting later is scheduled', later.get('state') == 'scheduled', later)
gone = OWN.post(B + '/portal/announcements', json={'title': 'Old news', 'starts_at': iso(now - timedelta(days=3)), 'ends_at': iso(now - timedelta(days=1))}).json()
check('an announcement that ended is expired', gone.get('state') == 'expired', gone)
draft = OWN.post(B + '/portal/announcements', json={'title': 'Draft', 'status': 'draft'}).json()
check('a draft is kept as draft', draft.get('state') == 'draft', draft)

ids = lambda sess: [a['id'] for a in sess.get(B + '/announcements').json()]
c1, c2 = ids(CL), ids(CL2)
check('client in the chosen workspace sees both live announcements, newest first', c1 == [to_sh['id'], all_['id']], c1)
check('client not in that workspace sees only the one for everyone', c2 == [all_['id']], c2)
check('scheduled, expired and draft announcements are not shown', not {later['id'], gone['id'], draft['id']} & set(c1 + c2))
check('the notebook owner\'s home screen has no announcements of their own', OWN.get(B + '/announcements').json() == [])
OUT = s('outsider')
check('a site user outside the notebook gets no announcements', OUT.get(B + '/announcements').json() == [] and OUT.get(B + '/home').json()['announcements'] == [])
check('a member sees no audience or schedule fields', set(CL.get(B + '/announcements').json()[0].keys()) == {'id', 'title', 'body', 'link', 'date'})
r = CL.post(f"{B}/announcements/{all_['id']}/dismiss"); check('client dismisses an announcement', r.status_code == 200, r.text)
check('a dismissed announcement stays hidden for that client only', ids(CL) == [to_sh['id']] and ids(CL2) == [all_['id']], (ids(CL), ids(CL2)))
r = CL.post(f"{B}/announcements/{SH['id'] + 999999}/dismiss"); check('dismissing something that is not an announcement is 404', r.status_code == 404, r.status_code)
upd = OWN.patch(f"{B}/portal/announcements/{later['id']}", json={'starts_at': ''}).json()
check('editing the start date makes a scheduled announcement live', upd.get('state') == 'live' and later['id'] in ids(CL2), upd)
r = OWN.delete(f"{B}/portal/announcements/{later['id']}"); check('owner deletes an announcement', r.status_code == 200 and later['id'] not in ids(CL2), r.text)
home = CL.get(B + '/home').json()
check('GET /home has announcements and the footer', 'announcements' in home and home['provided_by']['name'] and home['provided_by']['hideable'] is False, home)

# --- Footer ---
r = CL.post(B + '/me/footer', json={'hidden': True}); check('members cannot hide the footer by default (403)', r.status_code == 403, r.status_code)
r = CL.post(B + '/portal/footer', json={'hideable': True}); check('a client cannot change the footer setting (403)', r.status_code == 403, r.status_code)
OWN.post(B + '/portal/footer', json={'hideable': True})
r = CL.post(B + '/me/footer', json={'hidden': True}).json(); check('once the owner allows it, a member can hide the footer', r.get('hidden') is True, r)
OWN.post(B + '/portal/footer', json={'hideable': False})
check('turning the switch off shows the footer again', CL.get(B + '/home').json()['provided_by']['hidden'] is False)

# --- Last seen ---
php("delete_user_meta(%d, 'pronb_last_seen');" % uid('client2'))
CL2.get(B + '/home')
check('opening the app records today as last seen', php("echo get_user_meta(%d, 'pronb_last_seen', true);" % uid('client2')) == now.strftime('%Y-%m-%d'))
php("update_user_meta(%d, 'pronb_last_seen', '2020-01-01');" % uid('client'))
cnt = int(php("echo pronb_count_active_members(30);"))
php("update_user_meta(%d, 'pronb_last_seen', '2020-01-01');" % uid('client2'))
cnt2 = int(php("echo pronb_count_active_members(30);"))
check('active-in-30-days counts members seen recently, not old visits', cnt >= 1 and cnt2 == cnt - 1, (cnt, cnt2))
summ = json.loads(php("wp_set_current_user(%d); echo wp_json_encode(apply_filters('pronb_portal_summary', []));" % uid('owner')))
check('portal summary filter adds active and opted-in counts', [i['key'] for i in summ] == ['active_30', 'opted_in'], summ)

# --- Consent ---
c = CL.get(B + '/me/consent').json(); check('consent is off until the member opts in', c['granted'] is False and c['text'], c)
r = CL.post(B + '/me/consent', json={}); check('consent change needs a choice (400)', r.status_code == 400, r.status_code)
OWN.post(B + '/portal/consent', json={'text': 'Send me news from Acme Realty.'})
c = CL.post(B + '/me/consent', json={'granted': True}).json(); check('member opts in with the owner\'s wording and a date', c['granted'] and c['at'], c)
stored = json.loads(php("echo wp_json_encode(get_user_meta(%d, 'pronb_marketing_consent', true));" % uid('client')))
check('consent stored with date and the wording agreed to', stored['granted'] and stored['text'] == 'Send me news from Acme Realty.' and stored['at'], stored)
r = CL.get(B + '/portal/consent'); check('a client cannot list opted-in people (403)', r.status_code == 403, r.status_code)
r = STF.get(B + '/portal/consent.csv'); check('staff cannot export the consent CSV (403)', r.status_code == 403, r.status_code)
CL2.post(B + '/me/consent', json={'granted': True}); CL2.post(B + '/me/consent', json={'granted': False})
r = OWN.get(B + '/portal/consent.csv')
rows = list(csv.reader(io.StringIO(r.content.decode('utf-8-sig'))))
check('CSV download is text/csv with only opted-in people', r.headers.get('content-type', '').startswith('text/csv') and [x[1] for x in rows[1:]] == ['client@example.test'], (r.headers.get('content-type'), rows))
hist = json.loads(php("echo wp_json_encode(get_user_meta(%d, 'pronb_marketing_consent_history', true));" % uid('client2')))
check('withdrawing keeps the history (agreed, then withdrew)', [h['granted'] for h in hist] == [True, False], hist)
people = OWN.get(B + '/portal/consent').json()['people']; check('portal list shows only opted-in people', [p['email'] for p in people] == ['client@example.test'], people)
php("wp_update_user(['ID'=>%d,'display_name'=>'=HYPERLINK(\"x\")']);" % uid('client'))
rows = list(csv.reader(io.StringIO(OWN.get(B + '/portal/consent.csv').content.decode('utf-8-sig'))))
check('CSV cells starting with = are made safe for spreadsheets', rows[1][0].startswith("'="), rows)
hooked = php("$n=0; add_action('pronb_marketing_consent', function($u,$g) use (&$n){ $n++; }, 10, 2); pronb_set_consent(%d, true); pronb_set_consent(%d, true); echo $n;" % (uid('client2'), uid('client2')))
check('pronb_marketing_consent action fires once per change', hooked == '1', hooked)

# Sign-up form has the unticked box, and ticking it stores consent.
OWN.post(B + '/portal/invites', json={'emails': ['newbie@example.test'], 'workspace_ids': [SH['id']], 'role': 'viewer'})
token = None
for line in reversed(open(MAIL).read().splitlines()):
    m = json.loads(line)
    if m['to'] in ('newbie@example.test', ['newbie@example.test']):
        token = re.search(r'pronb_invite=([0-9a-f]{64})', m['message']).group(1); break
page = requests.get(SITE_URL + '/pro/?pronb_invite=' + token).text
box = re.search(r'<input type="checkbox" name="pronb_marketing_consent"[^>]*>', page)
check('sign-up form has an unticked consent box with the owner\'s wording', box and 'checked' not in box.group(0) and 'Send me news from Acme Realty.' in page)
nonce = re.search(r'name="pronb_invite_nonce" value="([^"]+)"', page).group(1)
sess = requests.Session()
sess.post(SITE_URL + '/wp-admin/admin-post.php', data={'action': 'pronb_invite_signup', 'pronb_invite': token, 'pronb_invite_nonce': nonce, 'name': 'New Bie', 'password': 'newbie-pass-123', 'pronb_marketing_consent': '1'}, allow_redirects=False)
st = php("$u=get_user_by('email','newbie@example.test'); echo $u ? wp_json_encode(get_user_meta($u->ID,'pronb_marketing_consent',true)) : 'none';")
check('ticking the box at sign-up stores consent', st != 'none' and json.loads(st).get('granted') is True, st)

# --- Personal data ---
exp = json.loads(php("echo wp_json_encode(pronb_export_stay_in_touch_data('client2@example.test'));"))
groups = {i['group_id'] for i in exp['data']}
check('exporter includes activity and consent history', {'professional-notebook-stay-in-touch', 'professional-notebook-consent'} <= groups, groups)
er = json.loads(php("echo wp_json_encode(pronb_erase_stay_in_touch_data('client2@example.test'));"))
left = php("$u=%d; echo (int) metadata_exists('user',$u,'pronb_marketing_consent') + (int) metadata_exists('user',$u,'pronb_last_seen') + (int) metadata_exists('user',$u,'pronb_marketing_consent_history');" % uid('client2'))
check('eraser removes consent, history and last seen', er['items_removed'] and left == '0', (er, left))
check('exporter and eraser are registered with WordPress', 'professional-notebook-stay-in-touch' in php("echo implode(',', array_keys(apply_filters('wp_privacy_personal_data_exporters', [])));") and 'professional-notebook-stay-in-touch' in php("echo implode(',', array_keys(apply_filters('wp_privacy_personal_data_erasers', [])));"))

# --- No outside requests ---
check('no outside URLs in the new server code', not re.search(r'https?://(?!example\.com)', ''.join(open(os.path.join(os.path.dirname(__file__), '../../includes', f)).read() for f in ['announcements.php', 'consent.php', 'usage.php', 'template-packs.php'])))

passed = sum(1 for _, ok in results if ok)
print(f'\n{passed}/{len(results)} passed')
raise SystemExit(0 if passed == len(results) else 1)
