from combat_navigation import ready, close_cast_record
"""Create Divine Soul from visible controls and verify cleric-list and affinity provenance."""
import json, os, re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import ui_creation_matrix as m
assert ':3001' not in m.API_BASE_URL and ':5173' not in m.UI_BASE_URL
ids=[]
case=m.CreationCase('sorcerer','Sorcerer','divine-soul','Human','human','Sailor','sailor')
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,executable_path=m.browser_executable())
  page=browser.new_page(viewport={'width':1440,'height':1000})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.add_init_script("localStorage.setItem('dnd-language','zh')")
  page.goto(m.UI_BASE_URL+'/characters/new',wait_until='networkidle')
  m.go_next(page,'种族');m.select_race(page,case)
  m.go_next(page,'职业');m.select_class(page,case)
  m.go_next(page,'背景');m.select_background(page,case)
  m.go_next(page,'属性');m.select_standard_array(page)
  m.go_next(page,'技能');m.select_skills(page)
  m.go_next(page,'特性');m.select_features(page,case)
  m.go_next(page,'专长');m.select_feats(page,case)
  m.go_next(page,'法术')
  expect(page.get_by_test_id('divine-magic-choice')).to_have_count(1,timeout=15000)
  expect(ready(page.get_by_test_id('creation-spell-sacred-flame'), interact=False)).to_be_visible()
  ready(page.get_by_test_id('creation-spell-sacred-flame')).click()
  ready(page.get_by_test_id('creation-spell-healing-word')).click()
  grant=page.get_by_test_id('divine-magic-choice')
  expect(ready(grant.get_by_test_id('choice-spell-aid'), interact=False)).to_be_visible()
  grant.get_by_role('button',name='清除',exact=True).click()
  expect(ready(grant, interact=False)).to_contain_text('0/1')
  ready(grant.get_by_test_id('choice-spell-aid')).click()
  m.select_spells(page)
  expect(ready(page.get_by_test_id('divine-magic-choice'), interact=False)).to_contain_text('1/1')
  ready(page.get_by_role('button',name='Switch to English',exact=True)).click()
  page.set_viewport_size({'width':390,'height':844})
  ready(page.get_by_test_id('divine-magic-choice')).scroll_into_view_if_needed()
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True)
  page.screenshot(path=str(artifacts/'divine-magic-choice-mobile.png'))
  ready(page.get_by_role('button',name='切换为中文',exact=True)).click()
  m.go_next(page,'装备');m.choose_equipment_package(page)
  m.go_next(page,'确认')
  ready(m.current_content(page).locator('#character-name')).fill('神圣魔法完整创建验收')
  ready(m.current_content(page).get_by_role('button',name='保存角色',exact=True)).click()
  page.wait_for_url(re.compile(r'/characters/\d+$'),timeout=30000)
  id=int(page.url.rsplit('/',1)[1]);ids.append(id)
  record=m.request_json(f'/characters/{id}')
  spellids={s['spell_id'] for s in record['spells']}
  assert {'sacred-flame','healing-word'} <= spellids, spellids
  grants=[s for s in record['spells'] if (s.get('grant_owner_id') or '').startswith('divine-soul--option--')]
  assert len(grants)==1 and grants[0]['spell_id']=='aid', grants
  assert grants[0]['spellcasting_source']=='sorcerer' and grants[0]['casting_origin']=='feature'
  choices=json.loads(record['input_json'])['featureChoices']
  divine_choices=[c for group in choices.values() for c in group if c['optionType']=='spell' and c['ownerId'].startswith('divine-soul--option--')]
  assert len(divine_choices)==1,divine_choices
  ready(page.get_by_role('button',name='全部',exact=True)).click()
  aid=page.get_by_test_id('combat-action-spell:aid')
  expect(ready(aid.get_by_test_id('quick-cast'), interact=False)).to_be_enabled(timeout=15000)
  ready(aid.get_by_test_id('quick-cast')).click()
  expect(page.get_by_test_id('spell-cast-dialog')).to_contain_text('已施放')
  close_cast_record(page)
  after=m.request_json(f'/characters/{id}')
  casts=json.loads(after['combat_state_json'])['classState']['spellCasts']
  assert casts[-1]['spellId']=='aid' and casts[-1]['castingClass']=='sorcerer',casts
  assert json.loads(after['spell_slots_used_json'])[1]==1
  ready(page.locator('[role="tab"][aria-controls="character-panel-spells"]')).click()
  learning=page.get_by_test_id('sorcerer-learning')
  expect(ready(learning, interact=False)).to_contain_text('当前没有待处理的升级换法机会')
  ready(page.get_by_role('button',name='Switch to English',exact=True)).click()
  ready(learning).scroll_into_view_if_needed()
  expect(ready(learning, interact=False)).to_contain_text('No level-up replacements are pending')
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
  page.screenshot(path=str(artifacts/'sorcerer-learning-mobile.png'))
  ready(page.get_by_role('button',name='切换为中文',exact=True)).click()
  page.set_viewport_size({'width':1440,'height':1000})
  page.get_by_test_id('character-tab-abilities').click()
  page.locator(f'a[href="/characters/{id}/edit?step=class"]').click()
  page.wait_for_url(re.compile(r'/characters/\d+/edit(?:\?|$)'))
  ready(page.locator('nav button').filter(has_text=re.compile(r'法术'))).click()
  expect(ready(page.get_by_test_id('creation-spell-healing-word'), interact=False)).to_be_visible(timeout=15000)
  ready(page.get_by_test_id('creation-spell-healing-word')).click()
  replacement=next(x for x in ['bane','bless','shield','sleep'] if x not in spellids)
  ready(page.get_by_test_id('creation-spell-'+replacement)).click()
  m.go_next(page,'装备')
  m.go_next(page,'确认')
  ready(page.get_by_role('button',name='保存角色',exact=True)).click()
  try:
   expect(ready(page.get_by_text(re.compile('术士每个新等级只能替换一个已知法术')), interact=False)).to_be_visible(timeout=15000)
  except Exception:
   print(page.locator('body').inner_text()[-7000:])
   page.screenshot(path=str(artifacts/'sorcerer-learning-edit-failure.png'))
   raise
  unchanged=m.request_json(f'/characters/{id}')
  assert unchanged['revision']==after['revision']
  assert unchanged['spells']==after['spells']
  assert unchanged['combat_state_json']==after['combat_state_json']
  page.screenshot(path=str(artifacts/'sorcerer-learning-invalid-edit.png'))
  ready(page.get_by_role('button',name='Switch to English',exact=True)).click()
  ready(page.get_by_role('button',name=re.compile(r'^Save character$',re.I))).click()
  expect(ready(page.get_by_text(re.compile('Each new sorcerer level permits one known-spell replacement')), interact=False)).to_be_visible(timeout=15000)
  ready(page.get_by_role('button',name='切换为中文',exact=True)).click()
  ready(page.locator('nav button').filter(has_text=re.compile(r'法术'))).click()
  ready(page.get_by_test_id('creation-spell-'+replacement)).click()
  ready(page.get_by_test_id('creation-spell-healing-word')).click()
  m.go_next(page,'装备');m.go_next(page,'确认')
  ready(page.get_by_role('button',name='保存角色',exact=True)).click()
  page.wait_for_url(re.compile(r'/characters/\d+$'),timeout=30000)
  restored=m.request_json(f'/characters/{id}')
  assert restored['revision']>after['revision']
  assert {s['spell_id'] for s in restored['spells']}==spellids
  assert not errors,errors
  browser.close()
 print('PASS Divine Soul creation: one affinity grant, cleric cantrip/known spell survive save, sorcerer grant provenance, bilingual 390px learning panel, localized replacement rejection, rollback and legal edit recovery')
finally:
 for id in ids:m.request_json(f'/characters/{id}',method='DELETE')
