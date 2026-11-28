"""Resource shortcuts settle actual uses, without charging merely for opening them."""
import json, os, urllib.request
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
def api(path, method='GET', body=None):
 with urllib.request.urlopen(urllib.request.Request(API+path, method=method, data=None if body is None else json.dumps(body).encode(), headers={'Content-Type':'application/json'})) as response:
  return json.load(response)
features=['font-of-magic','flexible-casting-creating-spell-slots','flexible-casting-converting-spell-slot','metamagic-1','metamagic-subtle-spell']
c=api('/characters','POST',{'name':'Sorcery usage shortcuts','race_id':'human','level':3,'max_hp':20,'current_hp':20,
 '_classes':[{'class_id':'sorcerer','level':3}], '_features':[{'feature_id':f,'name':f} for f in features],
 '_rule_choices':[{'choice_id':'choice--core--metamagic--3','owner_type':'class_feature','owner_id':'metamagic-1','class_id':'sorcerer','level':3,'option_type':'class_feature','option_id':'metamagic-subtle-spell'}],
 '_spells':[{'spell_id':'magic-missile','spellcasting_source':'sorcerer','is_prepared':1}],
 '_inventory':[{'equipment_id':'rapier','quantity':1,'is_equipped':1}]})
def record(): return api(f'/characters/{c["id"]}')
def points_used(): return json.loads(record()['feature_resources_json'])['rule:sorcerer:font-of-magic']['used']
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  page=browser.new_page(viewport={'width':1440,'height':1000}); errors=[]
  page.on('pageerror',lambda error:errors.append(str(error)))
  page.goto(f'{UI}/characters/{c["id"]}',wait_until='networkidle',timeout=60000)
  page.get_by_role('button',name='全部',exact=True).click()
  font=page.get_by_test_id('action-rules-trigger-feature:font-of-magic')
  font.hover()
  rules=page.get_by_test_id('combat-action-rules')
  expect(rules).to_be_visible()
  source=next(f for f in record()['features'] if f['feature_id']=='font-of-magic')
  description=source.get('description_zh') or source.get('description') or source.get('description_en')
  assert description
  expect(rules).to_contain_text(description[:40])
  assert points_used()==0
  page.mouse.move(0,0); expect(rules).to_be_hidden()
  page.get_by_test_id('action-rules-trigger-weapon:rapier').hover()
  expect(rules).to_contain_text('1d8')
  expect(rules).to_contain_text('灵巧')
  page.mouse.move(0,0); expect(rules).to_be_hidden()
  font.click()
  font_row=page.get_by_test_id('combat-action-feature:font-of-magic')
  font_row.get_by_test_id('action-rules-trigger-feature:font-of-magic').hover()
  expect(rules).to_be_visible()
  page.get_by_role('button',name='关闭行动说明',exact=True).click()
  expect(page.get_by_test_id('combat-action-popover')).to_be_visible()
  page.get_by_role('button',name='关闭行动气泡',exact=True).click()
  resource=page.get_by_test_id('resource-rule:sorcerer:font-of-magic')
  uses=resource.get_by_test_id('sorcery-point-uses')
  expect(resource.get_by_label('资源数量',exact=True)).to_be_hidden()
  def choose(action):
   uses.get_by_label('术法点用途',exact=True).select_option(action)
   uses.get_by_role('button',name='打开对应操作',exact=True).click()
  choose('feature:flexible-casting-creating-spell-slots')
  assert points_used()==0
  maker=page.get_by_test_id('sorcerer-create-spell-slot')
  maker.get_by_label('创造法术位环级',exact=True).select_option('5')
  expect(maker.get_by_test_id('create-spell-slot')).to_be_disabled()
  maker.get_by_label('创造法术位环级',exact=True).select_option('1')
  maker.get_by_test_id('create-spell-slot').dblclick()
  expect(page.get_by_test_id('created-remaining-1')).to_have_text('1 / 1')
  assert points_used()==2
  page.get_by_role('button',name='关闭行动气泡',exact=True).click()
  choose('feature:flexible-casting-converting-spell-slot')
  converter=page.get_by_test_id('sorcerer-convert-spell-slot')
  converter.get_by_label('转换的法术位',exact=True).select_option('regular:1')
  converter.get_by_test_id('convert-spell-slot').click()
  expect(converter.get_by_role('status')).to_contain_text('恢复 1 术法点')
  assert points_used()==1
  assert json.loads(record()['spell_slots_used_json'])[0]==1
  page.get_by_role('button',name='关闭行动气泡',exact=True).click()
  choose('spell:magic-missile')
  assert points_used()==1
  row=page.get_by_test_id('combat-action-spell:magic-missile')
  row.get_by_test_id('cast-metamagic').select_option('subtle')
  row.get_by_test_id('quick-slot').select_option('created:1')
  row.get_by_test_id('quick-cast').click()
  expect(row.get_by_role('status')).to_contain_text('已施放')
  assert points_used()==2
  state=json.loads(record()['combat_state_json'])
  assert state['classState']['sorcerer']['createdSlots'][0]=={'total':1,'used':1}
  assert state['classState']['spellCasts'][0]['metamagic']=='subtle'
  assert json.loads(record()['spell_slots_used_json'])[0]==1
  page.get_by_role('button',name='关闭法术气泡',exact=True).click()
  page.reload(wait_until='networkidle')
  page.set_viewport_size({'width':390,'height':844})
  resource.get_by_text('调整记录（手动扣除／返还）',exact=True).click()
  expect(resource.get_by_label('资源数量',exact=True)).to_be_visible()
  assert points_used()==2
  expect(uses).to_be_visible()
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  assert not errors,errors
  browser.close()
 print('PASS feature/weapon name previews and resource links: create, convert, Metamagic, no advance/double charges, manual mode, reload and narrow layout')
finally: api(f'/characters/{c["id"]}','DELETE')
