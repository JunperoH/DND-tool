from combat_navigation import ready
"""Psionic Spells level-up replacement in an isolated character store."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
FEATURES = ['font-of-magic', 'flexible-casting-creating-spell-slots', 'flexible-casting-converting-spell-slot', 'sorcerous-restoration', 'tcoe2020--sorcerer-magical-guidance']

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

def create(level=7, **extra):
    record = api('/characters', 'POST', {'name': '术士行内转换验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
        'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":20}',
        '_classes': [{'class_id': 'sorcerer', 'level': level}],
        '_features': [{'feature_id': feature, 'name': feature} for feature in FEATURES],
        '_spells': [{'spell_id': spell, 'spellcasting_source': 'sorcerer'} for spell in ['thunderwave', 'fire-bolt']],
        '_inventory': [{'equipment_id': 'rapier', 'quantity': 1, 'is_equipped': 1}], **extra})
    ids.append(record['id']); return record['id']

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def created(id): return state(id)['classState']['sorcerer']['createdSlots']
def used(id): return json.loads(record(id)['feature_resources_json'])['rule:sorcerer:font-of-magic']['used']
def runtime(id, body): return api(f'/characters/{id}/actions', 'POST', body)
def action(id, selection):
    return runtime(id, {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def turn(id): action(id, {'ability': 'next-turn'}); action(id, {'ability': 'start-own-turn'})
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
    ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
def overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
def rest_preview(page, kind):
    button = page.get_by_test_id(f'{kind}-rest')
    if not button.is_visible(): ready(page.locator('details').filter(has=button).locator('summary').first).click()
    ready(button).click(); expect(ready(page.get_by_test_id('rest-preview'), interact=False)).to_be_visible()

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en in [False,True]:
   id=create(5,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':5}],_features=[{'feature_id':'clockwork-soul--restore-balance--lvl1','name':'Restore Balance'}],_spells=[],_inventory=[{'equipment_id':'dagger','quantity':1,'is_equipped':1}]);page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   panel=page.get_by_test_id('combat-action-weapon:dagger').get_by_test_id('weapon-controls');ready(panel.get_by_test_id('quick-options')).click();ready(panel.get_by_label('Attack mode' if en else '命中方式',exact=True)).select_option('disadvantage');ready(panel.get_by_test_id('weapon-restore-balance')).check();ready(panel.get_by_test_id('weapon-balance-die')).fill('20')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(panel.get_by_test_id('quick-attack')).click()
   expect(ready(panel.get_by_test_id('weapon-balance-receipt'), interact=False)).to_be_visible();assert state(id)['history'][0]['rows'][0]['dice']==[20];assert state(id)['history'][0]['mode']=='normal';expect(panel.get_by_test_id('weapon-restore-balance')).not_to_be_checked();expect(ready(panel.get_by_test_id('quick-result'), interact=False)).to_contain_text('22');ready(panel).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('balance-weapon-en.png' if en else 'balance-weapon-zh.png')))
   seq_id=create(6,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':1},{'class_id':'fighter','level':5}],_features=[{'feature_id':f,'name':f} for f in ['clockwork-soul--restore-balance--lvl1','extra-attack-1']],_spells=[],_inventory=[{'equipment_id':'dagger','quantity':1,'is_equipped':1}]);open_all(page,seq_id,en);board=page.get_by_test_id('attack-actions');ready(board.get_by_label('Confirm this action is available' if en else '确认本次动作可用',exact=True)).check();ready(board.get_by_test_id('start-attack-action')).click();current=page.get_by_test_id('attack-sequence-action').get_by_test_id('sequence-current-strike');ready(current.get_by_label('Weapon or preset for this attack' if en else '本击武器或预设',exact=True)).select_option('weapon:dagger')
   if not current.get_by_test_id('quick-settings').is_visible():ready(current.get_by_test_id('quick-options')).click()
   ready(current.get_by_label('Attack mode' if en else '命中方式',exact=True)).select_option('disadvantage');ready(current.get_by_test_id('weapon-restore-balance')).check();ready(current.get_by_test_id('weapon-balance-die')).fill('20')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(current.get_by_test_id('quick-attack')).click()
   expect(ready(current.get_by_test_id('quick-attack'), interact=False)).to_be_disabled();assert state(seq_id)['classState']['attacks']['action']['strikes'][0]['natural']==20;expect(ready(current.get_by_test_id('weapon-balance-receipt'), interact=False)).to_be_visible()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(current.get_by_test_id('quick-damage')).click()
   assert state(seq_id)['classState']['attacks']['action']['strikes'][0]['damageId'];assert state(seq_id)['classState']['sorcerer']['balance']['used']==1;ready(current).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('balance-sequence-en.png' if en else 'balance-sequence-zh.png')));assert not errors,errors
   saver=create(10,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':1},{'class_id':'fighter','level':9}],_features=[{'feature_id':f,'name':f} for f in ['clockwork-soul--restore-balance--lvl1','indomitable-1-use']],_spells=[],_inventory=[])
   action(saver,{'ability':'apply-self-effect','name':'Ropes','kind':'other','conditions':['restrained']});action(saver,{'ability':'roll-saving-throw','save':'dex','rolls':[1],'dc':15,'restoreBalance':{'visible':True}});source=state(saver)['history'][0]['id'];open_all(page,saver,en)
   reroll=page.get_by_test_id('combat-action-feature:indomitable-1-use');ready(reroll.get_by_label('Saving throw ability' if en else '豁免属性',exact=True)).select_option('dex');ready(reroll.get_by_test_id('save-reroll-source')).select_option(source);expect(ready(reroll.get_by_test_id('effective-save-mode'), interact=False)).to_contain_text('Normal' if en else '普通');ready(reroll.get_by_label('Use physical dice' if en else '使用实体骰',exact=True)).check();ready(reroll.get_by_label('Raw die result' if en else '原始骰点',exact=True)).fill('20');ready(reroll.get_by_label('This save failed; use the new result' if en else '本次豁免已失败；采用新结果',exact=True)).check()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(reroll.get_by_test_id('resolve-class-action')).click()
   expect(ready(reroll.get_by_test_id('save-reroll-balance-receipt'), interact=False)).to_be_visible();assert state(saver)['history'][0]['rows'][0]['dice']==[20];assert state(saver)['history'][0]['mode']=='normal';assert state(saver)['classState']['sorcerer']['balance']['used']==1;ready(reroll).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('balance-save-reroll-en.png' if en else 'balance-save-reroll-zh.png')));assert not errors,errors;page.close()
  browser.close()
 print('PASS Restore Balance weapon UI: zh/en, raw d20 with modifier, mode cancellation and fresh consent')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
