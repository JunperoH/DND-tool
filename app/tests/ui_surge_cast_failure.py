from combat_navigation import ready
"""Immediate failed surge casting through real recurring surges in an isolated stack."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids=[]
artifacts=Path(os.environ.get('TEMP','.'))/'dnd-combat-acceptance'
artifacts.mkdir(parents=True,exist_ok=True)
from tracked_fixture import tracked_creation_body

def api(path,method='GET',body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Content-Type':'application/json'})) as response:return json.load(response)
def record(id):return api(f'/characters/{id}')
def state(id):return json.loads(record(id)['combat_state_json'])
def action(id,selection):return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':record(id)['revision'],'selection':selection})
def current(id):return state(id)['classState']['sorcerer']['surge']['records'][0]['id']
def create():
    r=api('/characters','POST',{'name':'Blocked surge UI','race_id':'human','class_id':'sorcerer','subclass_id':'wild-magic','level':3,'max_hp':30,'current_hp':21,'ability_scores_json':'{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',
      '_classes':[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}], '_features':[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}], '_spells':[{'spell_id':'misty-step','spellcasting_source':'sorcerer'}]})
    id=r['id'];ids.append(id)
    action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2})
    cast=state(id)['classState']['sorcerer']['surge']['window']['castId']
    action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1})
    for percentile in [1,49]:
        source=current(id);action(id,{'ability':'wild-surge-roll','id':source,'rolls':[percentile]});action(id,{'ability':'wild-surge-effect','id':source})
        action(id,{'ability':'next-turn'});action(id,{'ability':'start-own-turn'})
    return id
def open_all(page,id,en):
    page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en,width in [(False,1440),(True,390),(False,390),(True,1440)]:
   id=create();page=browser.new_page(viewport={'width':width,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   panel=page.get_by_test_id('surge-controls');ready(panel.get_by_test_id('surge-percent')).fill('85')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(panel.get_by_test_id('surge-roll')).click()
   assert response.value.status==200,response.value.text()
   expect(ready(panel.get_by_test_id('surge-resolution'), interact=False)).to_contain_text('verbal component' if en else '言语成分');expect(panel.get_by_test_id('surge-roll')).to_have_count(0)
   assert state(id)['classState']['sorcerer']['surge']['records'][0]['applied']
   assert not state(id)['classState']['sorcerer']['surge'].get('mirrors')
   open_all(page,id,en);expect(ready(panel.get_by_test_id('surge-resolution'), interact=False)).to_contain_text('resolved' if en else '已结束');assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');panel.screenshot(path=str(artifacts/f'surge-cast-failure-{en}-{width}.png'));assert not errors,errors;page.close()
  browser.close()
 print('PASS surge failure UI: recurring trigger, immediate terminal receipt, refresh, zh/en at 1440/390px')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
