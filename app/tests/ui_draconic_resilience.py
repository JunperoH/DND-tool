from combat_navigation import ready
from tracked_fixture import tracked_creation_body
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
   r=api('/characters','POST',{'name':'Draconic resilience UI','race_id':'human','class_id':'sorcerer','subclass_id':'draconic','level':3,'max_hp':23,'current_hp':23,'ability_scores_json':'{"str":14,"dex":16,"con":14,"int":10,"wis":10,"cha":16}','_classes':[{'class_id':'sorcerer','subclass_id':'draconic','level':3}],'_features':[{'feature_id':'draconic-resilience','name':'Draconic Resilience'}],'_inventory':[{'equipment_id':'shield','quantity':1,'is_equipped':1},{'equipment_id':'leather-armor','quantity':1,'is_equipped':0}]});id=r['id'];ids.append(id)
   context=browser.new_context(viewport={'width':1440 if lang=='zh' else 390,'height':1000 if lang=='zh' else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
   page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(f'{UI}/characters/{id}',wait_until='networkidle')
   expect(ready(page.get_by_test_id('stat-armorClass'), interact=False)).to_have_text('18');ready(page.get_by_test_id('character-tab-equipment')).click();ready(page.get_by_test_id('toggle-equipment-shield')).click();expect(ready(page.get_by_test_id('stat-armorClass'), interact=False)).to_have_text('16');ready(page.get_by_test_id('toggle-equipment-shield')).click();expect(ready(page.get_by_test_id('stat-armorClass'), interact=False)).to_have_text('18');ready(page.get_by_test_id('toggle-equipment-leather-armor')).click();expect(ready(page.get_by_test_id('stat-armorClass'), interact=False)).to_have_text('16');ready(page.get_by_test_id('toggle-equipment-leather-armor')).click();expect(ready(page.get_by_test_id('stat-armorClass'), interact=False)).to_have_text('18')
   ready(page.get_by_test_id('character-tab-combat')).click();ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
   page.get_by_test_id('inspect-action-feature:draconic-resilience').click()
   expect(page.get_by_test_id('combat-inspector-body')).to_contain_text('13')
   page.reload(wait_until='networkidle');expect(ready(page.get_by_test_id('stat-armorClass'), interact=False)).to_have_text('18');ready(page.get_by_test_id('stat-armorClass')).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');result=api(f'/characters/{id}');assert result['derived']['snapshot']['maxHp']==23 and result['current_hp']==23
   artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True);page.screenshot(path=str(artifacts/f'draconic-resilience-{lang}.png'));assert not errors,errors;context.close()
  browser.close()
 print('PASS Draconic Resilience UI: shield equip, armor exclusion, return to scales, HP preserved, bilingual mobile and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
