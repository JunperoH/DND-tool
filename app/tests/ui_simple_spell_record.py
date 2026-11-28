import json,os,urllib.request
from playwright.sync_api import sync_playwright,expect
API,UI=os.environ['API_BASE_URL'],os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
def api(path,method='GET',body=None):
 with urllib.request.urlopen(urllib.request.Request(API+path,method=method,data=None if body is None else json.dumps(body).encode(),headers={'Content-Type':'application/json'})) as r:return json.load(r)
c=api('/characters','POST',{'name':'Simple spell recording','race_id':'human','level':2,'max_hp':20,'current_hp':20,'spell_slots_total_json':'[3]','spell_slots_used_json':'[0]','_classes':[{'class_id':'sorcerer','level':2}], '_spells':[{'spell_id':'magic-missile','spellcasting_source':'sorcerer','is_prepared':1}]})
try:
 with sync_playwright() as p:
  b=p.chromium.launch(channel='msedge',headless=True);page=b.new_page(viewport={'width':390,'height':844})
  page.goto(f'{UI}/characters/{c["id"]}',wait_until='networkidle')
  page.get_by_role('button',name='全部',exact=True).click()
  name=page.get_by_test_id('spell-rules-trigger-magic-missile')
  expect(name).to_have_text('魔法飞弹')
  expect(page.get_by_role('button',name='法术说明',exact=True)).to_have_count(0)
  name.hover()
  expect(page.get_by_test_id('combat-spell-rules')).to_be_visible()
  expect(page.get_by_test_id('combat-spell-popover')).to_be_hidden()
  assert json.loads(api(f'/characters/{c["id"]}')['spell_slots_used_json'])[0]==0
  page.get_by_test_id('combat-spell-rules').hover()
  expect(page.get_by_test_id('combat-spell-rules')).to_be_visible()
  page.mouse.move(0,0)
  expect(page.get_by_test_id('combat-spell-rules')).to_be_hidden()
  name.click()
  expect(page.get_by_test_id('combat-spell-rules')).to_be_hidden()
  row=page.get_by_test_id('combat-action-spell:magic-missile')
  row.get_by_test_id('spell-rules-trigger-magic-missile').hover()
  expect(page.get_by_test_id('combat-spell-rules')).to_contain_text('升环施法')
  expect(page.get_by_test_id('combat-spell-rules')).to_contain_text('1d4')
  page.get_by_role('button',name='关闭法术说明',exact=True).click()
  expect(page.get_by_test_id('combat-spell-popover')).to_be_visible()
  assert page.locator('button button').count()==0
  row.get_by_test_id('quick-cast').click()
  expect(row.get_by_role('status')).to_contain_text('已施放')
  optional=row.get_by_test_id('optional-spell-record')
  expect(optional.get_by_test_id('spell-roll-session')).to_be_hidden()
  optional.locator(':scope > summary').click()
  entry=row.get_by_test_id('surge-missiles')
  entry.get_by_test_id('missile-name-0').fill('目标')
  entry.get_by_test_id('missile-targets-confirm').check()
  entry.get_by_test_id('missile-roll').click()
  expect(entry.get_by_test_id('missile-die-result')).to_be_visible()
  saved=api(f'/characters/{c["id"]}')
  assert json.loads(saved['spell_slots_used_json'])[0]==1
  result=json.loads(saved['combat_state_json'])['classState']['spellRolls'][0]['surgeMissiles']
  assert result['targets'][0]['base']==3*(result['roll']+1) and not result['manual']
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  b.close()
 print('PASS mobile spell rules/upcasting, optional recording, electronic missile damage and one slot spent')
finally:api(f'/characters/{c["id"]}','DELETE')
