from combat_navigation import ready
"""Existing Confusion and Fog Cloud through actual recurring Polymorph."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
FEATURES = ['font-of-magic', 'flexible-casting-creating-spell-slots', 'flexible-casting-converting-spell-slot', 'sorcerous-restoration', 'tcoe2020--sorcerer-magical-guidance']

from tracked_fixture import action_dice, tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

def create(level=7, **extra):
    record = api('/characters', 'POST', {'name': '变形术区域验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
        'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":20}',
        '_classes': [{'class_id': 'sorcerer', 'level': level}],
        '_features': [{'feature_id': feature, 'name': feature} for feature in FEATURES],
        '_spells': [{'spell_id': spell, 'spellcasting_source': 'sorcerer'} for spell in ['thunderwave', 'fire-bolt']],
        '_inventory': [{'equipment_id': 'rapier', 'quantity': 1, 'is_equipped': 1}], **extra})
    ids.append(record['id']); return record['id']

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def runtime(id, body): return api(f'/characters/{id}/actions', 'POST', body)
def action(id, selection):
    return runtime(id, {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def turn(id): action(id, {'ability': 'next-turn'}); action(id, {'ability': 'start-own-turn'})
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
    ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
def overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
def cycling(percentile):
 id=create(3,subclass_id='wild-magic',max_hp=30,current_hp=21,_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_spells=[{'spell_id':'misty-step','spellcasting_source':'sorcerer'}],_inventory=[])
 action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[1]});action(id,{'ability':'wild-surge-effect','id':source});turn(id)
 source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[percentile]});action(id,{'ability':'wild-surge-effect','id':source,'area':{'location':'Courtyard'}})
 if percentile==13:
  cast_id=state(id)['classState']['sorcerer']['surge']['areas'][0]['cast']['id'];action(id,{'ability':'spell-target-save','castId':cast_id,'index':0,'number':1,'saveAbility':'wis','result':'failed'});save=state(id)['classState']['spellSaves'][0]['targets'][0]['saves'][0];action(id,{'ability':'spell-save-applied','castId':cast_id,'index':0,'saveId':save['id']})
 turn(id)
 source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[77]});action(id,{'ability':'wild-surge-effect','id':source,'polymorph':{'componentsAvailable':True,'shapechanger':False,'rolls':[1]}});pending=state(id)['classState']['sorcerer']['surge']['polymorphs'][0];action(id,{'ability':'wild-surge-polymorph-resolve','castId':pending['cast']['id'],'rollId':pending['save']['id']})
 return id

def click(page,button):
 with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
 assert response.value.status==200,response.value.text()

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for percentile in [13,63]:
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    id=cycling(percentile);page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en);before=record(id);area=page.get_by_test_id('surge-area');expect(ready(area, interact=False)).to_contain_text('Courtyard');expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('3')
    if percentile==13:
     cast_id=state(id)['classState']['sorcerer']['surge']['areas'][0]['cast']['id'];panel=page.locator('[data-cast-id="%s"]'%cast_id);target=panel.get_by_test_id('spell-save-target-0');behavior=target.get_by_test_id('confusion-turns');ready(behavior.get_by_test_id('confusion-confirm')).check()
     with action_dice(page,2,field='roll'):
      click(page,behavior.get_by_test_id('confusion-roll'))
     expect(ready(behavior.get_by_test_id('confusion-receipt'), interact=False)).to_contain_text('d10=2');expect(ready(behavior.get_by_test_id('confusion-roll'), interact=False)).to_be_disabled()
     form=page.get_by_test_id('polymorph-record');ready(form.get_by_test_id('polymorph-dispel-confirm')).check();click(page,form.get_by_test_id('polymorph-dispel'));again=target.get_by_role('button',name='Target needs another save' if en else '目标需要再次豁免',exact=True);expect(again).to_have_count(0)
     click(page,page.get_by_role('button',name='Next turn' if en else '下一回合',exact=True));ready(again).click();ready(target.get_by_role('combobox',name='Save result method' if en else '豁免处理',exact=True)).select_option('passed');click(page,target.get_by_test_id('spell-save-submit'));click(page,target.get_by_test_id('spell-save-mark-applied'));expect(ready(target.get_by_test_id('spell-save-effect-ended'), interact=False)).to_be_visible()
    else:
     ready(area.locator('details').last.locator('summary')).click();ready(area.get_by_test_id('surge-area-end-reason')).select_option('wind');ready(area.get_by_test_id('surge-area-wind')).fill('9');ready(area.get_by_test_id('surge-area-note')).fill('Wind dispersed the fog');ready(area.get_by_test_id('surge-area-confirm')).check();expect(ready(area.get_by_test_id('surge-area-end'), interact=False)).to_be_disabled();ready(area.get_by_test_id('surge-area-wind')).fill('10');ready(area.get_by_test_id('surge-area-confirm')).check();click(page,area.get_by_test_id('surge-area-end'));expect(ready(area.get_by_test_id('surge-area-ended'), interact=False)).to_contain_text('Wind dispersed');expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('3')
    after=record(id)
    for key in ['current_hp','feature_resources_json','spell_slots_used_json']:assert after[key]==before[key]
    overflow(page);open_all(page,id,en);expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('21' if percentile==13 else '3');expect(ready(area, interact=False)).to_be_visible();overflow(page);page.close()
  browser.close()
 print('PASS Polymorph areas UI: eight bilingual desktop/mobile recurring Confusion/Fog before sheep, idle and reversion, own-end save window, valid wind ending and refresh')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
