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
   r=api('/characters','POST',{'name':'Favored concentration UI','race_id':'human','class_id':'sorcerer','subclass_id':'divine-soul','level':6,'max_hp':80,'current_hp':80,'_classes':[{'class_id':'sorcerer','subclass_id':'divine-soul','level':6}],'_spells':[{'spell_id':'cure-wounds','spellcasting_source':'sorcerer'}],'_features':[{'feature_id':x,'name':x} for x in ['divine-soul--empowered-healing--lvl6','font-of-magic','divine-soul--divine-magic--lvl1','spellcasting-sorcerer']]});id=r['id'];ids.append(id)
   context=browser.new_context(viewport={'width':1440 if lang=='zh' else 390,'height':1000 if lang=='zh' else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
   page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(f'{UI}/characters/{id}',wait_until='networkidle')
   ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click();panel=page.get_by_test_id('allied-healing');expect(ready(panel, interact=False)).to_be_visible()
   ready(panel.get_by_test_id('allied-healing-caster')).fill('Cleric ally');ready(panel.get_by_test_id('allied-healing-level')).select_option('2');ready(panel.get_by_test_id('allied-healing-targets')).fill('Target');ready(panel.get_by_test_id('allied-healing-bonus')).fill('4')
   ready(panel.get_by_test_id('allied-healing-roll')).click()
   dice=[int(panel.get_by_test_id(f'allied-healing-select-{index}').locator('..').inner_text().split(':')[-1]) for index in range(2)]
   assert all(1<=die<=8 for die in dice)
   ready(panel.get_by_test_id('allied-healing-select-0')).check();ready(panel.get_by_test_id('allied-healing-now')).check();ready(panel.get_by_test_id('allied-healing-eligible')).check();expect(ready(panel.get_by_test_id('empower-allied-healing'), interact=False)).to_be_disabled();ready(panel.get_by_test_id('allied-healing-near')).check()
   with action_dice(page,[1]):
    panel.get_by_test_id('empower-allied-healing').click()
   values=[1,dice[1]]
   original_label=', '.join(map(str,dice));rerolled_label=', '.join(map(str,values));total=sum(values)+4
   receipt=panel.get_by_test_id('allied-healing-receipt');expect(ready(receipt, interact=False)).to_contain_text(original_label);expect(ready(receipt, interact=False)).to_contain_text(rerolled_label);expect(ready(receipt, interact=False)).to_contain_text(l(f'治疗 {total}',f'Healing {total}'));ready(receipt.get_by_test_id('apply-allied-healing')).click();expect(ready(receipt, interact=False)).to_contain_text(l('已在目标卡处理','Applied on target sheets'))
   result=api(f'/characters/{id}');state=json.loads(result['combat_state_json']);roll=state['classState']['sorcerer']['alliedHealing'][0];assert roll['values']==values and roll['original']==dice and roll['applied'] and result['current_hp']==80
   page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click();expect(ready(receipt, interact=False)).to_contain_text(rerolled_label);ready(receipt).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
   artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True);page.screenshot(path=str(artifacts/f'allied-healing-{lang}.png'));assert not errors,errors;context.close()
  browser.close()
 print('PASS allied healing UI: ally range confirmation, spell dice, retained reroll, receipt, bilingual mobile and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
