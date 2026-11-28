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
 ready(group).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path=str(artifacts/('adept-create-'+m.UI_LANGUAGE+'.png')))
m.select_feats=feats
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=m.browser_executable(),headless=True)
  for en in [False,True]:
   m.UI_LANGUAGE='en' if en else 'zh';page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('response',lambda r:print('FAILED RESPONSE',r.status,r.url,r.text()[:1800]) if r.status>=400 else None);page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % m.UI_LANGUAGE)
   case=m.CreationCase('sorcerer','Sorcerer','wild-magic','Human','human','Sage','sage','Human Variant','variant-human')
   m.run_case(page,case,ids);id=ids[-1];record=m.request_json('/characters/'+str(id));chosen=[r for r in record['ruleChoices'] if r['choice_id']==choice];assert len(chosen)==2;assert {r['option_id'] for r in chosen}=={'metamagic-subtle-spell','metamagic-empowered-spell'};assert all(r['owner_type']=='feat' and r['level']==0 and not r['class_id'] for r in chosen)
   assert json.loads(record['feature_resources_json'])['rule:feat:metamagic-adept']['max']==2
   cantrip=next(s['spell_id'] for s in record['spells'] if s['level']==0);ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click();row=page.get_by_test_id('combat-action-spell:'+cantrip);ready(row.get_by_test_id('cast-metamagic')).select_option('subtle')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(row.get_by_test_id('quick-cast-cantrip')).click()
   after=m.request_json('/characters/'+str(id));assert json.loads(after['feature_resources_json'])['rule:feat:metamagic-adept']['used']==1;page.reload(wait_until='networkidle')
   page.goto(f'{m.UI_BASE_URL}/characters/{id}/edit',wait_until='networkidle')
   def jump(index,label):
    if en: ready(page.locator('#wizard-step-select')).select_option(str(index))
    else: ready(page.locator('nav').get_by_role('button',name=re.compile(label))).click()
   jump(7,'专长');preview=page.get_by_test_id('adept-replacement-preview');expect(ready(preview, interact=False)).to_contain_text('Replacement opportunities: 0' if en else '可用替换机会 0')
   group=page.get_by_test_id('feat-choice-'+choice);ready(group.get_by_test_id('feat-option-metamagic-subtle-spell')).click();ready(group.get_by_test_id('feat-option-metamagic-distant-spell')).click();expect(preview).to_have_attribute('role','alert');expect(ready(m.next_button(page), interact=False)).to_be_disabled()
   ready(group.get_by_test_id('feat-option-metamagic-distant-spell')).click();ready(group.get_by_test_id('feat-option-metamagic-subtle-spell')).click();expect(preview).to_have_attribute('role','status')
   jump(2,'职业');ready(m.current_content(page).locator('select').first).select_option('4');m.go_next(page,'背景');m.go_next(page,'属性');m.go_next(page,'技能');m.go_next(page,'特性');m.select_features(page,case);m.go_next(page,'专长');expect(ready(preview, interact=False)).to_contain_text('Replacement opportunities: 1' if en else '可用替换机会 1')
   ready(m.current_content(page).get_by_role('button',name='Improve abilities' if en else '提升属性',exact=True)).click();increase=m.current_content(page).get_by_role('button',name='Increase CHA improvement' if en else '增加魅力提升',exact=True);ready(increase).click();ready(increase).click();expect(ready(m.next_button(page), interact=False)).to_be_enabled()
   ready(group.get_by_test_id('feat-option-metamagic-subtle-spell')).click();ready(group.get_by_test_id('feat-option-metamagic-distant-spell')).click();expect(preview).to_have_attribute('role','status')
   ready(group.get_by_test_id('feat-option-metamagic-empowered-spell')).click();ready(group.get_by_test_id('feat-option-metamagic-careful-spell')).click();expect(preview).to_have_attribute('role','alert');expect(ready(m.next_button(page), interact=False)).to_be_disabled();ready(preview).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path=str(artifacts/('adept-edit-'+m.UI_LANGUAGE+'.png')))
   ready(group.get_by_test_id('feat-option-metamagic-careful-spell')).click();ready(group.get_by_test_id('feat-option-metamagic-empowered-spell')).click();expect(ready(m.next_button(page), interact=False)).to_be_enabled()
   m.go_next(page,'法术');m.select_spells(page);m.go_next(page,'装备');m.go_next(page,'确认');ready(m.current_content(page).get_by_role('button',name='Save character' if en else '保存角色',exact=True)).click();
   try: page.wait_for_url(re.compile(r'/characters/\d+$'),timeout=15000)
   except Exception:
    print(m.current_content(page).inner_text()[-3000:]);raise
   saved=m.request_json('/characters/'+str(id));assert saved['level']==4;ledger=json.loads(saved['combat_state_json'])['classState']['sorcerer']['adeptLearning'];assert ledger['used']==['sorcerer:4'];assert set(ledger['options'])=={'metamagic-distant-spell','metamagic-empowered-spell'};assert json.loads(saved['feature_resources_json'])['rule:feat:metamagic-adept']['used']==1
   page.goto(f'{m.UI_BASE_URL}/characters/{id}/edit',wait_until='networkidle');jump(7,'专长');expect(ready(page.get_by_test_id('adept-replacement-preview'), interact=False)).to_contain_text('Replacement opportunities: 0' if en else '可用替换机会 0');assert not errors,errors;page.close()
  browser.close()
 print('PASS Adept edit preview: real creation then editing, zero same-level allowance, restored original, one new ASI allowance, completed ASI isolates two-change rejection, real upgrade save and re-edit, no resource refund, zh/en desktop/mobile')
finally:
 for id in ids:m.delete_character(id)
