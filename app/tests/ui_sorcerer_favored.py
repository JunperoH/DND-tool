from combat_navigation import ready
import os,json
from urllib.request import Request,urlopen
def create(body):
 with urlopen(Request(m.API_BASE_URL+'/characters',data=json.dumps(body).encode(),headers={'Content-Type':'application/json'},method='POST')) as response:return json.load(response)
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import ui_creation_matrix as m
assert ':3001' not in m.API_BASE_URL and ':5173' not in m.UI_BASE_URL
record=create({'name':'众神眷恩页面验收','race_id':'human','class_id':'sorcerer','subclass_id':'divine-soul','level':1,'max_hp':10,'current_hp':10,'_classes':[{'class_id':'sorcerer','subclass_id':'divine-soul','level':1}],'_features':[{'feature_id':'divine-soul--favored-by-the-gods--lvl1','name':'众神眷恩'}]})
id=record['id']
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,executable_path=m.browser_executable())
  page=browser.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.add_init_script("if (!localStorage.getItem('dnd-language')) localStorage.setItem('dnd-language','zh')")
  page.goto(f'{m.UI_BASE_URL}/characters/{id}',wait_until='networkidle')
  save=page.get_by_test_id('saving-throws')
  ready(save.get_by_label('已知 DC（可留空）',exact=True)).fill('5')
  ready(save.get_by_label('录入实体豁免骰',exact=True)).check()
  ready(save.get_by_label('原始 d20（1 颗）',exact=True)).fill('1')
  ready(save.get_by_test_id('roll-saving-throw')).click()
  favored=save.get_by_test_id('favored-save');expect(ready(favored, interact=False)).to_be_visible()
  ready(favored.get_by_test_id('favored-save-confirm')).check()
  ready(favored.get_by_label('录入实体 2d4',exact=True)).check()
  ready(favored.get_by_test_id('favored-save-dice')).fill('4 4')
  ready(favored.get_by_test_id('favored-save-apply')).click()
  expect(favored).to_have_count(0)
  expect(ready(save, interact=False)).to_contain_text('成功')
  actual=m.request_json(f'/characters/{id}');history=json.loads(actual['combat_state_json'])['history']
  assert history[0]['favoredByGods']['dice']==[4,4]
  assert history[0]['total']==history[1]['total']+8
  ready(page.get_by_role('button',name='Switch to English',exact=True)).click()
  page.set_viewport_size({'width':390,'height':844});ready(save).scroll_into_view_if_needed()
  expect(ready(save, interact=False)).to_contain_text('Favored by the Gods')
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True)
  page.screenshot(path=str(artifacts/'favored-save-mobile.png'))
  page.reload(wait_until='networkidle');expect(ready(page.get_by_test_id('saving-throws'), interact=False)).to_contain_text('Favored by the Gods')
  assert not errors,errors
  browser.close()
 print('PASS Favored save UI: physical 2d4, linked total, bilingual mobile and refresh persistence')
finally:m.request_json(f'/characters/{id}',method='DELETE')
