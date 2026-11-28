from combat_navigation import ready
"""Wild Magic trigger boundary audit against isolated APIs and bilingual pages."""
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
def read(id):return api(f'/characters/{id}')
def state(id):return json.loads(read(id)['combat_state_json'])['classState']['sorcerer']
def act(id,selection):return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':read(id)['revision'],'selection':selection})
def open_all(page,id,en):
 page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click()
def click(page,button):
 with page.expect_response(lambda r:r.url.endswith('/actions') and r.request.method=='POST') as response:ready(button).click()
 assert response.value.status==200,response.value.text()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
   c=api('/characters','POST',{'name':'触发流程验收','race_id':'human','class_id':'sorcerer','subclass_id':'wild-magic','level':14,'max_hp':50,'current_hp':50,'ability_scores_json':'{"str":10,"dex":10,"con":12,"int":10,"wis":10,"cha":18}','_classes':[{'class_id':'sorcerer','subclass_id':'wild-magic','level':14}],'_features':[{'feature_id':f,'name':f} for f in ['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--tides-of-chaos--lvl1','wild-magic--controlled-chaos--lvl14']],'_spells':[{'spell_id':s,'casting_origin':'class','spellcasting_source':'sorcerer'} for s in ['thunderwave','shield']]});id=c['id'];ids.append(id)
   act(id,{'ability':'tides-of-chaos','kind':'check'});act(id,{'ability':'roll-ability-check','attribute':'str','rolls':[3,15]});act(id,{'ability':'cast-spell','spellId':'thunderwave','pool':'regular','slotLevel':1})
   page=browser.new_page(viewport={'width':width,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')"%('en' if en else 'zh'));open_all(page,id,en);panel=page.get_by_test_id('surge-controls')
   expect(ready(panel.get_by_test_id('surge-check'), interact=False)).to_be_disabled();expect(ready(panel.get_by_test_id('surge-tides'), interact=False)).to_be_disabled();ready(panel.get_by_test_id('surge-dm')).check();ready(panel.get_by_test_id('surge-d20')).fill('21');expect(ready(panel.get_by_test_id('surge-check'), interact=False)).to_be_disabled();ready(panel.get_by_test_id('surge-d20')).fill('12');click(page,panel.get_by_test_id('surge-check'));expect(ready(panel.get_by_test_id('surge-result'), interact=False)).to_contain_text('12');assert state(id)['tides']['used']
   act(id,{'ability':'cast-spell','spellId':'shield','pool':'regular','slotLevel':1});open_all(page,id,en);ready(panel.get_by_test_id('surge-dm')).check();expect(ready(panel.get_by_test_id('surge-check'), interact=False)).to_be_disabled();expect(ready(panel.get_by_test_id('surge-tides'), interact=False)).to_be_enabled();click(page,panel.get_by_test_id('surge-tides'));assert state(id)['tides']['used']
   ready(panel.get_by_test_id('surge-percent')).fill('1');expect(ready(panel.get_by_test_id('surge-roll'), interact=False)).to_be_disabled();ready(panel.get_by_test_id('surge-percent')).fill('1 99');click(page,panel.get_by_test_id('surge-roll'));expect(ready(panel.get_by_test_id('surge-choose-0'), interact=False)).to_be_visible();expect(ready(panel.get_by_test_id('surge-choose-1'), interact=False)).to_be_visible();assert not state(id)['tides']['used'];click(page,panel.get_by_test_id('surge-choose-0'));expect(panel.get_by_test_id('surge-choose-1')).to_have_count(0);click(page,panel.get_by_test_id('surge-effect'));expect(ready(panel.get_by_test_id('surge-recurring'), interact=False)).to_contain_text('60')
   act(id,{'ability':'next-turn'});act(id,{'ability':'start-own-turn'});open_all(page,id,en);expect(ready(panel.get_by_test_id('surge-result'), interact=False)).to_contain_text('Turn start' if en else '回合开始');expect(ready(panel.get_by_test_id('surge-recurring'), interact=False)).to_contain_text('54');ready(panel.get_by_test_id('surge-percent')).fill('2 99');click(page,panel.get_by_test_id('surge-roll'));click(page,panel.get_by_test_id('surge-choose-0'));expect(panel.get_by_test_id('surge-effect')).to_have_count(0);expect(ready(panel.get_by_test_id('surge-resolution'), interact=False)).to_contain_text('ignores' if en else '忽略');assert state(id)['surge']['recurring']['seconds']==54
   open_all(page,id,en);expect(ready(panel.get_by_test_id('surge-resolution'), interact=False)).to_contain_text('ignores' if en else '忽略');assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');ready(panel.get_by_test_id('surge-resolution')).scroll_into_view_if_needed();page.evaluate('window.scrollBy(0,-180)');page.screenshot(path=str(artifacts/f'surge-trigger-{en}-{width}.png'));assert not errors,errors
   act(id,{'ability':'cast-spell','spellId':'thunderwave','pool':'regular','slotLevel':1});open_all(page,id,en);expect(ready(panel.get_by_test_id('surge-check'), interact=False)).to_be_visible();api(f'/characters/{id}/actions','POST',{'type':'heal','amount':1});open_all(page,id,en);expect(panel.get_by_test_id('surge-check')).to_have_count(0);expect(ready(panel.get_by_test_id('surge-resolution'), interact=False)).to_contain_text('ignores' if en else '忽略');page.close()
  browser.close()
 print('PASS trigger UI: four language/viewport combinations, DM gate, one d20 across casts, direct Tides, recovery, two-roll choice, ignored recurring result and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
