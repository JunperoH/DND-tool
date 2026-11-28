from combat_navigation import ready
import os,json
from urllib.request import Request,urlopen
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import ui_creation_matrix as m
assert ':3001' not in m.API_BASE_URL and ':5173' not in m.UI_BASE_URL
body={'name':'众神眷恩法术攻击验收','race_id':'human','class_id':'sorcerer','subclass_id':'divine-soul','level':1,'max_hp':10,'current_hp':10,'_classes':[{'class_id':'sorcerer','subclass_id':'divine-soul','level':1}],'_features':[{'feature_id':x,'name':x} for x in ['divine-soul--favored-by-the-gods--lvl1','spellcasting-sorcerer']],'_spells':[{'spell_id':'fire-bolt','spellcasting_source':'sorcerer'}]}
with urlopen(Request(m.API_BASE_URL+'/characters',data=json.dumps(body).encode(),headers={'Content-Type':'application/json'},method='POST')) as r:id=json.load(r)['id']
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,executable_path=m.browser_executable());page=browser.new_page(viewport={'width':1440,'height':1000})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.add_init_script("if (!localStorage.getItem('dnd-language')) localStorage.setItem('dnd-language','zh')")
  page.goto(f'{m.UI_BASE_URL}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name='全部',exact=True)).click()
  spell=page.get_by_test_id('combat-action-spell:fire-bolt');ready(spell.get_by_test_id('quick-cast-cantrip')).click()
  view=spell.get_by_test_id('spell-roll-instance-0')
  ready(view.get_by_label('录入实体骰',exact=True)).check();ready(view.get_by_label('攻击目标',exact=True)).fill('敌人');ready(view.get_by_label('命中原始骰点',exact=True)).fill('2');ready(view.get_by_test_id('spell-roll-attack')).click()
  ready(view.get_by_test_id('spell-outcome-miss')).click()
  favored=view.get_by_test_id('favored-spell-attack');ready(favored.get_by_test_id('favored-attack-confirm')).check();ready(favored.get_by_label('录入实体2d4',exact=True)).check();ready(favored.get_by_label('两颗d4',exact=True)).fill('3 4');ready(favored.get_by_test_id('favored-attack-apply')).click()
  expect(ready(view.get_by_test_id('favored-attack-receipt'), interact=False)).to_contain_text('3, 4')
  expect(ready(view.get_by_test_id('spell-outcome-hit'), interact=False)).to_be_visible()
  ready(view.get_by_test_id('spell-outcome-hit')).click();ready(view.get_by_label('伤害原始骰点',exact=True)).fill('6');ready(view.get_by_test_id('spell-roll-damage')).click()
  record=m.request_json(f'/characters/{id}');result=json.loads(record['combat_state_json'])['classState']['spellRolls'][-1]['instances'][0]
  assert result['attack']['favoredByGods']['bonus']==7 and result['damage']['total']==6
  ready(page.get_by_role('button',name='Switch to English',exact=True)).click();page.set_viewport_size({'width':390,'height':844});ready(view.get_by_test_id('favored-attack-receipt')).scroll_into_view_if_needed()
  expect(ready(view.get_by_test_id('favored-attack-receipt'), interact=False)).to_contain_text('Favored by the Gods');assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True);page.screenshot(path=str(artifacts/'favored-spell-attack-mobile.png'))
  page.reload(wait_until='networkidle');ready(page.get_by_role('button',name='All',exact=True)).click();expect(ready(page.get_by_test_id('favored-attack-receipt'), interact=False)).to_contain_text('3, 4')
  assert not errors,errors;browser.close()
 print('PASS Favored spell attack UI: missed attack, physical 2d4, new hit and damage, bilingual mobile, refresh')
finally:m.request_json(f'/characters/{id}',method='DELETE')
