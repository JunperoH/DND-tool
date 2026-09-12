import json,os,uuid,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import ui_creation_matrix as m
API,UI=os.environ['API_BASE_URL'],os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids=[]
def api(path,method='GET',body=None):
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
   page.get_by_role('button',name=l('全部','All'),exact=True).click();panel=page.get_by_test_id('allied-healing');expect(panel).to_be_visible()
   panel.get_by_test_id('allied-healing-caster').fill('Cleric ally');panel.get_by_test_id('allied-healing-level').select_option('2');panel.get_by_test_id('allied-healing-targets').fill('Target');panel.get_by_test_id('allied-healing-bonus').fill('4');panel.get_by_test_id('allied-healing-original').fill('7 2');panel.get_by_test_id('allied-healing-select-0').check();panel.get_by_test_id('allied-healing-replacements').fill('1');panel.get_by_test_id('allied-healing-now').check();panel.get_by_test_id('allied-healing-eligible').check();expect(panel.get_by_test_id('empower-allied-healing')).to_be_disabled();panel.get_by_test_id('allied-healing-near').check();panel.get_by_test_id('empower-allied-healing').click()
   receipt=panel.get_by_test_id('allied-healing-receipt');expect(receipt).to_contain_text('7, 2');expect(receipt).to_contain_text('1, 2');expect(receipt).to_contain_text(l('治疗 7','Healing 7'));receipt.get_by_test_id('apply-allied-healing').click();expect(receipt).to_contain_text(l('已在目标卡处理','Applied on target sheets'))
   result=api(f'/characters/{id}');state=json.loads(result['combat_state_json']);roll=state['classState']['sorcerer']['alliedHealing'][0];assert roll['values']==[1,2] and roll['original']==[7,2] and roll['applied'] and result['current_hp']==80
   page.reload(wait_until='networkidle');page.get_by_role('button',name=l('全部','All'),exact=True).click();expect(receipt).to_contain_text('1, 2');receipt.scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
   artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True);page.screenshot(path=str(artifacts/f'allied-healing-{lang}.png'));assert not errors,errors;context.close()
  browser.close()
 print('PASS allied healing UI: ally range confirmation, spell dice, lower reroll, receipt, bilingual mobile and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
