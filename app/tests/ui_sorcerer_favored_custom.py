from combat_navigation import ready
from tracked_fixture import tracked_creation_body
import os,json,uuid,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import ui_creation_matrix as m
API,UI=os.environ['API_BASE_URL'],os.environ['UI_BASE_URL'];assert ':3001' not in API and ':5173' not in UI
ids=[]
def api(path,method='GET',body=None):
 body = tracked_creation_body(path, method, body)
 with urllib.request.urlopen(urllib.request.Request(API+path,data=None if body is None else json.dumps(body).encode(),headers={'Content-Type':'application/json'},method=method)) as r:return json.load(r)
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path=m.browser_executable())
  for lang in ['zh','en']:
   r=api('/characters','POST',{'name':'Favored weapon UI','race_id':'human','class_id':'sorcerer','subclass_id':'divine-soul','level':1,'max_hp':20,'current_hp':20,'_classes':[{'class_id':'sorcerer','subclass_id':'divine-soul','level':1}],'_features':[{'feature_id':'divine-soul--favored-by-the-gods--lvl1','name':'Favored'}],'_inventory':[{'equipment_id':'dagger','quantity':1,'is_equipped':1}]});id=r['id'];ids.append(id)
   pid=str(uuid.uuid4());state=json.loads(r['combat_state_json'] or '{}');state['presets']=[{'id':pid,'name':'Favored custom','sourceType':'custom','sourceId':'','enabledParts':[],'category':'action','attack':True,'attackAbility':'none','attackProficiency':False,'attackBonus':0,'parts':[{'id':'base','name':'Fire','count':1,'die':6,'bonus':0,'ability':'none','damageType':'fire','optional':False,'enabled':True,'critical':True,'condition':''}]}]
   api(f'/characters/{id}','PUT',{'combat_state_json':json.dumps(state)})
   context=browser.new_context(viewport={'width':1440 if lang=='zh' else 390,'height':1000 if lang=='zh' else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')");page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name='全部' if lang=='zh' else 'All',exact=True)).click()
   row=page.get_by_test_id(f'combat-action-preset:{pid}');ready(row.get_by_test_id('custom-attack-target')).fill('Ogre');ready(row.get_by_test_id('custom-attack-raw')).fill('5');ready(row.get_by_test_id('custom-attack-roll')).click();expect(ready(row.get_by_test_id('custom-attack-pending'), interact=False)).to_be_visible();original=json.loads(api(f'/characters/{id}')['combat_state_json'])['classState']['customAttacks'][0]['attackId'];favor=row.get_by_test_id('favored-weapon');ready(favor.get_by_test_id('favored-weapon-confirm')).check();ready(favor.get_by_test_id('favored-weapon-manual')).check();ready(favor.get_by_test_id('favored-weapon-dice')).fill('3 4');ready(favor.get_by_test_id('favored-weapon-apply')).click();expect(ready(row.get_by_test_id('favored-weapon-receipt'), interact=False)).to_contain_text('12')
   ready(row.get_by_test_id('custom-attack-outcome')).select_option('hit');ready(row.get_by_test_id('custom-damage-physical')).check();ready(row.get_by_test_id('custom-damage-raw-base')).fill('4')
   ready(row.get_by_test_id('custom-resolve-result')).click();expect(ready(row.get_by_test_id('custom-attack-receipt'), interact=False)).to_be_visible()
   result=json.loads(api(f'/characters/{id}')['combat_state_json'])['classState']['customAttacks'][0];assert result['attackId']==original and result['damage']['total']==4 and result['favoredByGods']['total']==12
   page.reload(wait_until='networkidle');ready(page.get_by_role('button',name='全部' if lang=='zh' else 'All',exact=True)).click();expect(ready(row.get_by_test_id('favored-weapon-receipt'), interact=False)).to_contain_text('3, 4');ready(row.get_by_test_id('favored-weapon-receipt')).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
   artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True);page.screenshot(path=str(artifacts/f'favored-custom-{lang}.png'));assert not errors,errors;context.close()
  browser.close()
 print('PASS favored custom UI: physical 2d4, updated total, original-bound damage, bilingual mobile and refresh')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
