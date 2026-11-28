from combat_navigation import ready
"""Create a real character through the rendered wizard, then cast with a feat option."""
import os,re,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import ui_creation_matrix as m
assert ':3001' not in m.API_BASE_URL and ':5173' not in m.UI_BASE_URL
artifacts=Path(os.environ.get('TEMP','.'))/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True)
ids=[]
choice='choice--feat--metamagic-adept--0--1'
def feats(page,case):
 content=m.current_content(page)
 card=content.get_by_test_id('creation-feat-metamagic-adept')
 expect(ready(card, interact=False)).to_be_enabled();ready(card).click()
 group=page.get_by_test_id('feat-choice-'+choice);expect(ready(group, interact=False)).to_be_visible()
 buttons=group.locator('button[data-testid^="feat-option-"]');expect(buttons).to_have_count(10)
 expect(ready(m.next_button(page), interact=False)).to_be_disabled()
 ready(group.get_by_test_id('feat-option-metamagic-subtle-spell')).click();expect(ready(m.next_button(page), interact=False)).to_be_disabled()
 ready(group.get_by_test_id('feat-option-metamagic-empowered-spell')).click();expect(ready(m.next_button(page), interact=False)).to_be_enabled()
 expect(ready(group.get_by_test_id('feat-option-metamagic-quickened-spell'), interact=False)).to_be_disabled()
 filters = content.get_by_role('group', name='Filter by selection' if m.UI_LANGUAGE == 'en' else '按选择状态筛选')
 filters.get_by_role('button', name='Selected' if m.UI_LANGUAGE == 'en' else '已选', exact=True).click()
 expect(content.locator('button[data-testid^="creation-feat-"]')).to_have_count(1)
 expect(card).to_have_attribute('aria-pressed', 'true')
 expect(buttons).to_have_count(2)
 filters.get_by_role('button', name='All' if m.UI_LANGUAGE == 'en' else '全部', exact=True).click()
 expect(buttons).to_have_count(10)
 ready(group).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path=str(artifacts/('adept-create-'+m.UI_LANGUAGE+'.png')))
m.select_feats=feats
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=m.browser_executable(),headless=True)
  for en in [False,True]:
   m.UI_LANGUAGE='en' if en else 'zh';page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % m.UI_LANGUAGE)
   # Paladin 3 can cast now, but could not qualify for this racial feat at level 1.
   late=m.CreationCase('paladin','Paladin','devotion','Human','human','Sage','sage','Human Variant','variant-human')
   page.goto(m.UI_BASE_URL+'/characters/new',wait_until='networkidle');m.wait_for_step(page,'规则设定');m.go_next(page,'种族')
   m.select_race(page,late);m.go_next(page,'职业');m.select_class(page,late);m.go_next(page,'背景');m.select_background(page,late)
   m.go_next(page,'属性');m.select_standard_array(page);m.go_next(page,'技能');m.select_skills(page);m.go_next(page,'特性');m.select_features(page,late);m.go_next(page,'专长')
   adept = m.current_content(page).get_by_test_id('creation-feat-metamagic-adept')
   expect(adept).to_be_disabled()
   adept.locator('xpath=..').locator('.wizard-choice-preview').click()
   expect(ready(page.get_by_text('A racial Metamagic Adept feat requires' if en else '种族超魔专长要求首职业在1级',exact=False), interact=False)).to_be_visible()
   expect(ready(m.next_button(page), interact=False)).to_be_disabled();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
   page.screenshot(path=str(artifacts/('adept-racial-prerequisite-'+m.UI_LANGUAGE+'.png')))
   discard = 'Discard draft' if en else '丢弃草稿'
   page.get_by_role('button', name=discard, exact=True).click()
   page.get_by_role('dialog').get_by_role('button', name=discard, exact=True).click()
   m.wait_for_step(page, '规则设定')
   case=m.CreationCase('sorcerer','Sorcerer','wild-magic','Human','human','Sage','sage','Human Variant','variant-human')
   m.run_case(page,case,ids);id=ids[-1];record=m.request_json('/characters/'+str(id));chosen=[r for r in record['ruleChoices'] if r['choice_id']==choice];assert len(chosen)==2;assert {r['option_id'] for r in chosen}=={'metamagic-subtle-spell','metamagic-empowered-spell'};assert all(r['owner_type']=='feat' and r['level']==0 and not r['class_id'] for r in chosen)
   assert json.loads(record['feature_resources_json'])['rule:feat:metamagic-adept']['max']==2
   cantrip=next(s['spell_id'] for s in record['spells'] if s['level']==0);ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click();row=page.get_by_test_id('combat-action-spell:'+cantrip);ready(row.get_by_test_id('cast-metamagic')).select_option('subtle')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(row.get_by_test_id('quick-cast-cantrip')).click()
   after=m.request_json('/characters/'+str(id));assert json.loads(after['feature_resources_json'])['rule:feat:metamagic-adept']['used']==1;page.reload(wait_until='networkidle');assert not errors,errors;page.close()
  browser.close()
 print('PASS Adept full creation: UI-only wizard, ten candidates, exact two choices, saved feat source, real cantrip cast and restricted payment, zh/en desktop/mobile')
finally:
 for id in ids:m.delete_character(id)
