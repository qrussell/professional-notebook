import json, os, requests, sys
B='http://localhost:8099/wp-json/professional-notebook/v1'
C=json.load(open(os.environ.get('CREDS','/tmp/pronb-site/creds.json')))
def s(u):
    r=requests.Session(); r.auth=(u, C[u]['app'].replace(' ','')); return r
A,O,M,V,X=[s(u) for u in ['admin','organizer','member','viewer','outsider']]
results=[]
def check(name, cond, info=''):
    results.append((name, bool(cond))); print(('PASS' if cond else 'FAIL'), name, '' if cond else info)

r=requests.get('http://localhost:8099/wp-json/wp/v2/pronb_note_page'); check('anonymous REST list of notes is gone', r.status_code==404, r.status_code)
r=requests.get('http://localhost:8099/?post_type=pronb_note_page'); check('anonymous front-end note query shows no notes', 'pronb_note_page' not in r.text or r.status_code==404, r.status_code)

ws=A.post(B+'/workspaces/create', json={'name':'Test Family','color':'#336699'}).json(); W=ws['id']; check('admin creates workspace as owner', ws.get('role')=='owner', ws)
for u,role in [('organizer','organizer'),('member','user'),('viewer','viewer')]:
    r=A.post(f'{B}/workspaces/{W}/users', json={'email':f'{u}@example.test','role':role}); check(f'owner adds {u} as {role}', r.ok, r.text)
items=A.get(f'{B}/notes', params={'workspace_id':W}).json()
check('new workspace got starter-kit folders cloned', len(items)>0, items)

lst={int(w['id']):w for w in V.get(B+'/workspaces').json()}; check('viewer does not get the join code', 'join_code' not in lst[W], lst[W])
lst={int(w['id']):w for w in A.get(B+'/workspaces').json()}; check('owner does not get a join code either (invites use tokens)', 'join_code' not in lst[W] and lst[W]['kind']=='personal', lst[W])

folder=M.post(B+'/notes/create', json={'workspace_id':W,'title':'Groceries','parent_id':0}).json(); check('user-role member creates folder', 'id' in folder, folder)
note=M.post(B+'/notes/create', json={'workspace_id':W,'title':'Weekly list','parent_id':folder['id']}).json(); check('member creates note in folder', 'id' in note, note)

r=V.get(f"{B}/notes/{note['id']}"); check('viewer can read a note', r.ok, r.text)
# /search (1.3.0 Organize port; more in organize_test.py)
r=V.get(B+'/search', params={'workspace_id':W,'q':'Weekly'}); check('viewer can search the workspace', r.ok and any(h['id']==note['id'] for h in r.json()), r.text)
r=X.get(B+'/search', params={'workspace_id':W,'q':'Weekly'}); check('outsider cannot search the workspace (403)', r.status_code==403, r.status_code)
r=requests.get(B+'/search', params={'workspace_id':W,'q':'Weekly'}); check('signed-out search refused (401)', r.status_code==401, r.status_code)
r=V.post(B+'/notes/create', json={'workspace_id':W,'title':'hack','parent_id':0}); check('viewer cannot create notes (403)', r.status_code==403, r.status_code)
r=V.put(f"{B}/notes/{note['id']}", json={'title':'hacked'}); check('viewer cannot edit notes (403)', r.status_code==403, r.status_code)
r=V.delete(f"{B}/notes/{note['id']}"); check('viewer cannot delete notes (403)', r.status_code==403, r.status_code)
r=V.post(f'{B}/workspaces/{W}/users', json={'email':'outsider@example.test','role':'owner'}); check('viewer cannot invite (403)', r.status_code==403, r.status_code)
r=M.post(f'{B}/workspaces/{W}/users', json={'email':'outsider@example.test','role':'viewer'}); check('user-role member cannot invite (403)', r.status_code==403, r.status_code)
r=O.post(f'{B}/workspaces/{W}/users', json={'email':'outsider@example.test','role':'owner'}); check('organizer cannot add an owner (403)', r.status_code==403, r.status_code)
r=O.post(f'{B}/workspaces/{W}/users', json={'email':'outsider@example.test','role':'superadmin'}); check('invalid role rejected (400)', r.status_code==400, r.status_code)
r=O.put(f'{B}/workspaces/{W}/users/1', json={'role':'viewer'}); check('organizer cannot demote the owner (403)', r.status_code==403, r.status_code)
r=O.put(f'{B}/workspaces/{W}/users/4', json={'role':'owner'}); check('organizer cannot promote to owner (403)', r.status_code==403, r.status_code)
r=O.delete(f'{B}/workspaces/{W}/users/1'); check('organizer cannot remove the owner (403)', r.status_code==403, r.status_code)
r=A.put(f'{B}/workspaces/{W}/users/1', json={'role':'organizer'}); check('last owner cannot demote themselves (400)', r.status_code==400, r.status_code)
r=O.put(f'{B}/workspaces/{W}/users/4', json={'role':'user'}); check('organizer can change viewer to user', r.ok, r.text)
O.put(f'{B}/workspaces/{W}/users/4', json={'role':'viewer'})

r=X.get(f'{B}/notes', params={'workspace_id':W}); check('outsider cannot list notes (403)', r.status_code==403, r.status_code)
r=X.get(f"{B}/notes/{note['id']}"); check('outsider cannot read a note (403)', r.status_code==403, r.status_code)
r=X.get(f'{B}/templates', params={'workspace_id':W}); check('outsider cannot list workspace templates (403)', r.status_code==403, r.status_code)
r=X.delete(f'{B}/templates/8'); check('DELETE /templates on a page id is refused (404)', r.status_code==404, r.status_code)
r=requests.get('http://localhost:8099/pro/'); check('the app page still exists', r.status_code==200, r.status_code)
r=X.post(B+'/templates', json={'workspace_id':W,'title':'x','content':[]}); check('outsider cannot save a template here (403)', r.status_code==403, r.status_code)
r=X.post(B+'/templates', json={'workspace_id':0,'title':'x','content':[]}); check('non-admin cannot save a global template (403)', r.status_code==403, r.status_code)
t=M.post(B+'/templates', json={'workspace_id':W,'title':'Shop tpl','content':{'tabs':[{'id':'t','title':'P','blocks':[{'id':'b','type':'checklist','items':[{'id':1,'text':'milk','completed':True}]}]}]}}).json()
check('member saves a workspace template', 'id' in t, t)
r=V.delete(f"{B}/templates/{t['id']}"); check('viewer cannot delete the template (403)', r.status_code==403, r.status_code)
r=M.delete(f"{B}/templates/{t['id']}"); check('member deletes the workspace template', r.ok, r.text)

evil={'tabs':[{'id':'t1','title':'Page 1','blocks':[
  {'id':'b1','type':'rich-text','content':'<b>ok</b><img src=x onerror="alert(1)"><script>alert(2)</script>'},
  {'id':'b2','type':'recipe-prep','baseServings':4,'ingredients':[{'id':1,'qty':'1/2','text':'cup flour','category':'','completed':False}],'instructions':'<p onclick="x()">Mix</p>'}]}]}
r=M.put(f"{B}/notes/{note['id']}", json={'content':evil}); check('member saves note with HTML', r.ok, r.text)
got=M.get(f"{B}/notes/{note['id']}").json(); blocks=got['content']['tabs'][0]['blocks']
check('rich text keeps <b> but drops onerror and <script>', '<b>ok</b>' in blocks[0]['content'] and 'onerror' not in blocks[0]['content'] and '<script' not in blocks[0]['content'], blocks[0]['content'])
check('recipe instructions lose onclick', 'onclick' not in blocks[1]['instructions'] and 'Mix' in blocks[1]['instructions'], blocks[1]['instructions'])
check('recipe ingredients survive the round trip', blocks[1]['ingredients'][0]['qty']=='1/2', blocks[1])
check('JSON quotes survive (no slash loss)', got['title']=='Weekly list', got['title'])

lm=got['last_modified']
r=M.put(f"{B}/notes/{note['id']}", json={'title':'Weekly list','last_modified':'2000-01-01 00:00:00'}); check('stale last_modified gets 409', r.status_code==409, r.status_code)

other=A.post(B+'/workspaces/create', json={'name':'Other','color':'#aa0000'}).json()
ofold=A.post(B+'/notes/create', json={'workspace_id':other['id'],'title':'Other folder','parent_id':0}).json()
r=M.put(f"{B}/notes/{note['id']}", json={'parent_id':ofold['id']}); check('cannot move a note into another workspace (400)', r.status_code==400, r.status_code)
r=M.post(B+'/notes/create', json={'workspace_id':W,'title':'x','parent_id':ofold['id']}); check('cannot create a note under another workspace folder (400)', r.status_code==400, r.status_code)

r=V.post(B+'/scrape-recipe', json={'url':'https://example.com','workspace_id':W}); check('viewer cannot use recipe importer (403)', r.status_code==403, r.status_code)
r=M.post(B+'/scrape-recipe', json={'url':'http://127.0.0.1:8099/','workspace_id':W}); check('importer refuses local/internal URLs', r.status_code in (400,502), (r.status_code, r.text[:200]))
r=M.post(B+'/scrape-recipe', json={'url':'file:///etc/passwd','workspace_id':W}); check('importer refuses non-http URLs (400)', r.status_code==400, r.status_code)

r=M.delete(f"{B}/notes/{folder['id']}"); check('member deletes folder', r.ok, r.text)
r=A.get(f"{B}/notes/{note['id']}"); check('note inside the deleted folder is gone too', r.status_code==403, (r.status_code, r.text[:100]))

r=O.delete(f'{B}/workspaces/{W}'); check('organizer cannot delete workspace', r.status_code==403, r.status_code)
print(f"\n{sum(ok for _,ok in results)}/{len(results)} passed")
raise SystemExit(0 if all(ok for _, ok in results) else 1)
