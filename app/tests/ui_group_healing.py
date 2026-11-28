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
   r=api('/characters','POST',{'name':'Favored concentration UI','race_id':'human','class_id':'sorcerer','subclass_id':'divine-soul','level':12,'max_hp':80,'current_hp':80,'_classes':[{'class_id':'sorcerer','subclass_id':'divine-soul','level':12}],'_spells':[{'spell_id':'mass-cure-wounds','spellcasting_source':'sorcerer'}],'_features':[{'feature_id':x,'name':x} for x in ['divine-soul--empowered-healing--lvl6','font-of-magic','divine-soul--divine-magic--lvl1','spellcasting-sorcerer']]});id=r['id'];ids.append(id)
   act(id,{'ability':'cast-spell','spellId':'mass-cure-wounds','castingClass':'sorcerer','pool':'regular','slotLevel':6})
   context=browser.new_context(viewport={'width':1440 if lang=='zh' else 390,'height':1000 if lang=='zh' else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
   page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(f'{UI}/characters/{id}',wait_until='networkidle')
   ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click();group=page.get_by_test_id('combat-action-spell:mass-cure-wounds').get_by_test_id('spell-healing-session');expect(ready(group, interact=False)).to_be_visible()
   ready(group.get_by_test_id('group-healing-targets')).fill('A, a');ready(group.get_by_test_id('group-healing-eligible')).check();expect(ready(group.get_by_test_id('choose-healing-targets'), interact=False)).to_be_disabled();ready(group.get_by_test_id('group-healing-targets')).fill('Alpha, Beta');ready(group.get_by_test_id('choose-healing-targets')).click();panels=group.get_by_test_id('spell-healing-target');expect(panels).to_have_count(2);panel=panels.nth(0);other=panels.nth(1)
   ready(panel.get_by_test_id('healing-eligible')).check();ready(panel.get_by_test_id('healing-dice')).fill('7 2 1 1');ready(panel.get_by_test_id('roll-healing')).click();expect(ready(other.get_by_test_id('healing-total'), interact=False)).to_contain_text('7, 2, 1, 1');expect(other.get_by_test_id('empower-healing')).to_have_count(0)
   ready(panel.get_by_test_id('healing-select-0')).check();ready(panel.get_by_test_id('healing-now')).check();ready(panel.get_by_test_id('healing-replacements')).fill('1');ready(panel.get_by_test_id('empower-healing')).click();expect(ready(other.get_by_test_id('healing-total'), interact=False)).to_contain_text('1, 2, 1, 1')
   ready(other.get_by_test_id('apply-healing')).click();expect(ready(other.get_by_test_id('healing-applied'), interact=False)).to_be_visible();expect(panel.get_by_test_id('healing-applied')).to_have_count(0)
   result=api(f'/characters/{id}');state=json.loads(result['combat_state_json']);targets=state['classState']['sorcerer']['healing'][0]['targets'];assert targets[0]['roll']['values']==targets[1]['roll']['values']==[1,2,1,1] and not targets[0]['roll']['applied'] and targets[1]['roll']['applied'] and result['current_hp']==80
   page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click();expect(ready(other.get_by_test_id('healing-total'), interact=False)).to_contain_text('1, 2, 1, 1');expect(ready(other.get_by_test_id('healing-applied'), interact=False)).to_be_visible();ready(other).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
   artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True);page.screenshot(path=str(artifacts/f'group-healing-{lang}.png'));assert not errors,errors;context.close()
  browser.close()
 print('PASS group healing UI: distinct targets, shared roll/reroll, separate applied states, bilingual mobile and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
