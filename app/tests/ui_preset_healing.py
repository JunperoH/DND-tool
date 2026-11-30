from combat_navigation import ready, show_cast_record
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
   r=api('/characters','POST',{'name':'Favored concentration UI','race_id':'human','class_id':'sorcerer','subclass_id':'divine-soul','level':20,'max_hp':80,'current_hp':80,'_classes':[{'class_id':'sorcerer','subclass_id':'divine-soul','level':20}],'_spells':[{'spell_id':'wish','spellcasting_source':'sorcerer'}],'_features':[{'feature_id':x,'name':x} for x in ['divine-soul--empowered-healing--lvl6','font-of-magic','divine-soul--divine-magic--lvl1','spellcasting-sorcerer']]});id=r['id'];ids.append(id)
   state=json.loads(r['combat_state_json'] or '{}');state['presets']=[{'id':'wish-heal','name':'Wish healing','sourceType':'spell','sourceId':'wish','category':'action','attack':False,'attackAbility':'none','attackProficiency':False,'attackBonus':0,'parts':[{'id':'heal','name':'Healing','count':2,'die':8,'bonus':4,'ability':'none','damageType':'healing','optional':False,'enabled':True,'critical':False,'condition':''}]}];api(f'/characters/{id}','PUT',{'combat_state_json':json.dumps(state)})
   casted=act(id,{'ability':'cast-spell','spellId':'wish','castingClass':'sorcerer','pool':'regular','slotLevel':9,'presetId':'wish-heal'});cast_id=json.loads(casted['combat_state_json'])['classState']['spellRolls'][0]['cast']['id']
   act(id,{'ability':'spell-manual-damage','castId':cast_id,'index':0,'effect':'Wish duplicates second-level Cure Wounds','damageTriggered':True,'groups':[{'type':'force','amount':0}],'presetRolls':[[7,2]]})
   context=browser.new_context(viewport={'width':1440 if lang=='zh' else 390,'height':1000 if lang=='zh' else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
   page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(f'{UI}/characters/{id}',wait_until='networkidle')
   panel=show_cast_record(page).get_by_test_id('spell-preset-healing');expect(ready(panel, interact=False)).to_be_visible()
   ready(panel.get_by_test_id('preset-healing-die-0-0')).check();ready(panel.get_by_test_id('preset-healing-confirm')).check()
   before=api(f'/characters/{id}')
   with action_dice(page,[9]), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:
    panel.get_by_test_id('empower-preset-healing').click()
   assert response.value.status==400,response.value.text()
   assert api(f'/characters/{id}')['revision']==before['revision']
   with action_dice(page,[1]):
    panel.get_by_test_id('empower-preset-healing').click()
   expect(ready(panel.get_by_test_id('preset-healing-empowered'), interact=False)).to_contain_text('7, 2');expect(ready(panel, interact=False)).to_contain_text('1, 2')
   ready(panel.get_by_label(l('治疗目标','Healing target'),exact=True)).fill('Ally');ready(panel.get_by_role('button',name=l('治疗已在目标卡处理','Healing applied on target sheet'),exact=True)).click();expect(ready(panel, interact=False)).to_contain_text(l('目标治疗已确认','Target healing confirmed'))
   result=api(f'/characters/{id}');roll=json.loads(result['combat_state_json'])['classState']['spellRolls'][0]['instances'][0]['damage'];assert roll['healing'][0]['total']==7 and roll['healingRevision']==2 and roll['total']==0 and roll['healingApplied']
   page.reload(wait_until='networkidle');show_cast_record(page);expect(ready(panel.get_by_test_id('preset-healing-empowered'), interact=False)).to_contain_text('7, 2');ready(panel).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
   artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True);page.screenshot(path=str(artifacts/f'preset-healing-{lang}.png'));assert not errors,errors;context.close()
  browser.close()
 print('PASS preset healing UI: original healing dice, selected lower reroll, invalid die, applied revision, bilingual mobile and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
