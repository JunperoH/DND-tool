from combat_navigation import ready
from tracked_fixture import action_dice, tracked_creation_body
import json,os,urllib.request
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
   r=api('/characters','POST',{'name':'Divine death save UI','race_id':'human','class_id':'sorcerer','subclass_id':'divine-soul','level':1,'max_hp':10,'current_hp':0,'_classes':[{'class_id':'sorcerer','subclass_id':'divine-soul','level':1}],'_features':[{'feature_id':'divine-soul--favored-by-the-gods--lvl1','name':'Favored'}]});id=r['id'];ids.append(id)
   for i in range(2):api(f'/characters/{id}/actions','POST',{'type':'recordDeathSave','outcome':'failure'})
   context=browser.new_context(viewport={'width':1440 if lang=='zh' else 390,'height':1000 if lang=='zh' else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')");page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.goto(f'{UI}/characters/{id}',wait_until='networkidle');panel=page.get_by_test_id('favored-death')
   before=api(f'/characters/{id}')
   with action_dice(page,[21]), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:
    ready(panel.get_by_test_id('death-roll-submit')).click()
   assert response.value.status==400,response.value.text()
   assert api(f'/characters/{id}')['revision']==before['revision']
   with action_dice(page,[4]):
    panel.get_by_test_id('death-roll-submit').click()
   expect(ready(panel.get_by_test_id('death-favor-use'), interact=False)).to_be_visible();assert api(f'/characters/{id}')['death_save_failures']==2
   page.reload(wait_until='networkidle');expect(ready(panel.get_by_test_id('death-favor-use'), interact=False)).to_be_visible()
   with action_dice(page,[4,4]):
    panel.get_by_test_id('death-favor-use').click()
   expect(ready(panel.get_by_test_id('death-roll-result'), interact=False)).to_contain_text('12');expect(panel.get_by_test_id('death-favor-use')).to_have_count(0)
   result=api(f'/characters/{id}');assert result['life_status']=='dying' and result['death_save_failures']==2 and result['death_save_successes']==1
   page.reload(wait_until='networkidle');expect(ready(panel.get_by_test_id('death-roll-result'), interact=False)).to_contain_text('4, 4');ready(panel).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
   artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True);page.screenshot(path=str(artifacts/f'favored-death-{lang}.png'));assert not errors,errors;context.close()
  browser.close()
 print('PASS Divine death UI: raw dice validation, provisional third failure and reload, 2d4 rescue, exact counters, bilingual mobile')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
