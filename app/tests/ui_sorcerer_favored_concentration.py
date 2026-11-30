from combat_navigation import ready
from tracked_fixture import action_dice, tracked_creation_body
import json,os,uuid,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import ui_creation_matrix as m
API,UI=os.environ['API_BASE_URL'],os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids=[]
def api(path,method='GET',body=None):
 body = tracked_creation_body(path, method, body)
 with urllib.request.urlopen(urllib.request.Request(API+path,data=None if body is None else json.dumps(body).encode(),headers={'Content-Type':'application/json'},method=method)) as r:return json.load(r)
def act(id,selection):return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','selection':selection,'expectedRevision':api(f'/characters/{id}')['revision'],'requestId':str(uuid.uuid4())})
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path=m.browser_executable())
  for lang in ['zh','en']:
   l=lambda cn,en:cn if lang=='zh' else en
   r=api('/characters','POST',{'name':'Favored concentration UI','race_id':'human','class_id':'sorcerer','subclass_id':'divine-soul','level':3,'max_hp':80,'current_hp':80,'_classes':[{'class_id':'sorcerer','subclass_id':'divine-soul','level':3}],'_spells':[{'spell_id':'bless','spellcasting_source':'sorcerer'}],'_features':[{'feature_id':x,'name':x} for x in ['divine-soul--favored-by-the-gods--lvl1','divine-soul--divine-magic--lvl1','spellcasting-sorcerer']]});id=r['id'];ids.append(id)
   act(id,{'ability':'cast-spell','spellId':'bless','castingClass':'sorcerer','pool':'regular','slotLevel':1});act(id,{'ability':'receive-damage','amount':1})
   context=browser.new_context(viewport={'width':1440 if lang=='zh' else 390,'height':1000 if lang=='zh' else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
   page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(f'{UI}/characters/{id}',wait_until='networkidle')
   panel=page.get_by_test_id('concentration-check')
   with action_dice(page,[1]):
    ready(panel.get_by_test_id('roll-concentration-save')).click()
   favor=panel.get_by_test_id('concentration-favored');expect(ready(favor, interact=False)).to_be_visible();ready(favor.get_by_test_id('concentration-favored-confirm')).check()
   before=api(f'/characters/{id}')
   with action_dice(page,[4,5]), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:
    favor.get_by_test_id('concentration-favored-apply').click()
   assert response.value.status==400,response.value.text()
   assert api(f'/characters/{id}')['revision']==before['revision']
   with action_dice(page,[4,4]):
    favor.get_by_test_id('concentration-favored-apply').click()
   expect(ready(panel, interact=False)).to_contain_text(l('专注保持','Concentration maintained'));expect(ready(panel.get_by_test_id('concentration-favored-receipt'), interact=False)).to_contain_text('4, 4')
   result=api(f'/characters/{id}');state=json.loads(result['combat_state_json']);assert state['concentration']=='bless' and result['current_hp']==79
   page.reload(wait_until='networkidle');expect(ready(panel.get_by_test_id('concentration-favored-receipt'), interact=False)).to_contain_text('4, 4');ready(panel).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
   artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True);page.screenshot(path=str(artifacts/f'favored-concentration-{lang}.png'));assert not errors,errors;context.close()
  browser.close()
 print('PASS Favored concentration UI: failure, invalid dice blocked, 2d4 retains Bless, HP unchanged, bilingual mobile and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
