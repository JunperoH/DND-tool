from combat_navigation import ready
"""Actual wizard ancestry selection and persisted canonical choice, bilingual."""
import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import ui_creation_matrix as m
assert ':3001' not in m.API_BASE_URL and ':5173' not in m.UI_BASE_URL
artifacts=Path(os.environ.get('TEMP','.'))/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True)
choice='choice--class-feature--dragon-ancestor--1--1'
colors=['black','blue','brass','bronze','copper','gold','green','red','silver','white']
ids=[]
def select_features(page,case):
 content=m.current_content(page);ready(content.locator('select').first).select_option('draconic')
 group=page.get_by_test_id('feature-choice-'+choice)
 expect(ready(group, interact=False)).to_be_visible();expect(group.locator('button[data-testid^="feature-option-"]')).to_have_count(10)
 for color in colors:
  button=group.get_by_test_id('feature-option-draconic--option--'+color+'-dragon')
  ready(button).click();expect(button).to_have_attribute('aria-pressed','true')
  expect(group.locator('button[aria-pressed="true"]')).to_have_count(1)
  ready(button).click();expect(group.locator('button[aria-pressed="true"]')).to_have_count(0)
 ready(group.get_by_test_id('feature-option-draconic--option--red-dragon')).click()
 m.complete_until_next(page,('button[data-testid^="feature-option-"][aria-pressed="false"]:not([disabled])',))
 expect(group.get_by_test_id('feature-option-draconic--option--red-dragon')).to_have_attribute('aria-pressed','true')
 filters = content.get_by_role('group', name='Filter by selection' if m.UI_LANGUAGE == 'en' else '按选择状态筛选')
 filters.get_by_role('button', name='Selected' if m.UI_LANGUAGE == 'en' else '已选', exact=True).click()
 expect(group.locator('button[data-testid^="feature-option-"]')).to_have_count(1)
 expect(group.get_by_test_id('feature-option-draconic--option--red-dragon')).to_be_visible()
 filters.get_by_role('button', name='All' if m.UI_LANGUAGE == 'en' else '全部', exact=True).click()
 expect(group.locator('button[data-testid^="feature-option-"]')).to_have_count(10)
 ready(group).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.screenshot(path=str(artifacts/('dragon-ancestor-create-'+m.UI_LANGUAGE+'.png')))
m.select_features=select_features
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=m.browser_executable(),headless=True)
  for en in [False,True]:
   m.UI_LANGUAGE='en' if en else 'zh'
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script("localStorage.setItem('dnd-language','%s')" % m.UI_LANGUAGE)
   case=m.CreationCase('sorcerer','Sorcerer','draconic','Human','human','Sage','sage')
   m.run_case(page,case,ids)
   record=m.request_json('/characters/'+str(ids[-1]));chosen=[r for r in record['ruleChoices'] if r['choice_id']==choice]
   assert len(chosen)==1 and chosen[0]['option_id']=='draconic--option--red-dragon',chosen
   assert chosen[0]['class_id']=='sorcerer' and chosen[0]['level']==1
   ancestry=[f['feature_id'] for f in record['features'] if f['feature_id'].startswith(('dragon-ancestor-','draconic--option--'))]
   assert ancestry==['draconic--option--red-dragon'],ancestry
   assert 'draconic' in record['derived']['snapshot']['languages']
   page.reload(wait_until='networkidle');assert not errors,errors;page.close()
  browser.close()
 print('PASS ancestry creation: all ten choices, single selection, canonical saved source, only selected feature, Draconic language, bilingual desktop/mobile')
finally:
 for id in ids:m.delete_character(id)
