from combat_navigation import ready
"""Legacy Dimension Door migration, using isolated characters."""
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
    record = api('/characters', 'POST', {'name': '星界传送验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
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
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
   original=create(7,_spells=[{'spell_id':'dimension-door','spellcasting_source':'sorcerer'}],_inventory=[])
   choice={'to':'Legacy landing','feet':50,'destinationPlane':'Material','destinationMethod':'visualized','destinationOccupied':False,'carriedWeight':0,'companion':{'name':'Companion','size':'Medium','feet':5,'willing':True,'gearWeight':0,'carryingCapacity':210}}
   action(original,{'ability':'cast-spell','spellId':'dimension-door','pool':'regular','slotLevel':4,'dimensionDoor':choice})
   exported=api(f'/characters/{original}/export');legacy=json.loads(exported['character']['combat_state_json']);cast_id=legacy['classState']['spellCasts'][0]['id'];del legacy['classState']['spellCasts'][0]['dimensionDoor']['casterCharacterId'];exported['character']['combat_state_json']=json.dumps(legacy)
   api(f'/characters/{original}','DELETE');ids.remove(original)
   source=api('/characters/import','POST',exported)['id'];ids.append(source);copy=api(f'/characters/{source}/copy','POST',{})['id'];ids.append(copy)
   page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,source,en)
   ready(page.get_by_test_id('movement-controls').locator(':scope > summary')).click();panel=page.get_by_test_id('dimension-migration');ready(panel.locator(':scope > summary')).click();ready(panel.get_by_test_id('migration-cast')).select_option(cast_id);ready(panel.get_by_test_id('migration-review')).click()
   expect(ready(panel.get_by_test_id('migration-copies'), interact=False)).to_contain_text('#'+str(copy));button=panel.get_by_test_id('migration-bind');expect(ready(button, interact=False)).to_be_disabled();ready(panel.get_by_test_id('migration-original')).check();expect(ready(button, interact=False)).to_be_disabled();ready(panel.get_by_test_id('migration-unresolved')).check()
   api(f'/characters/{copy}','PUT',{'name':'Changed copy'})
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
   assert response.value.status==400,response.value.text();expect(ready(panel.get_by_role('alert'), interact=False)).to_be_visible();assert 'casterCharacterId' not in state(source)['classState']['spellCasts'][0]['dimensionDoor']
   ready(panel.get_by_test_id('migration-review')).click();expect(ready(panel.get_by_test_id('migration-copies'), interact=False)).to_contain_text('Changed copy');ready(panel.get_by_test_id('migration-original')).check();ready(panel.get_by_test_id('migration-unresolved')).check()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
   assert response.value.status==200,response.value.text();expect(ready(panel.get_by_test_id('migration-receipt'), interact=False)).to_contain_text('#'+str(source));assert state(copy)['classState']['spellCasts'][0]['dimensionDoor']['casterCharacterId']==source;overflow(page)
   scene=page.get_by_test_id('scene-door-controls');ready(scene.locator(':scope > summary')).click();ready(scene.get_by_test_id('scene-door-cast')).select_option(cast_id);ready(scene.get_by_test_id('scene-door-confirm')).check()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(scene.get_by_test_id('scene-door-save')).click()
   assert response.value.status==200,response.value.text();expect(ready(scene.get_by_test_id('scene-door-receipt'), interact=False)).to_contain_text('Legacy landing')
   page.reload(wait_until='networkidle');ready(page.get_by_test_id('movement-controls').locator(':scope > summary')).click();panel=page.get_by_test_id('dimension-migration');ready(panel.locator(':scope > summary')).click();expect(ready(panel.get_by_test_id('migration-receipt'), interact=False)).to_contain_text('#'+str(source));panel.screenshot(path=str(artifacts/f'dimension-migration-{en}-{width}.png'))
   open_all(page,copy,en);expect(ready(page.get_by_test_id('dimension-receipt'), interact=False)).to_contain_text('historical copy' if en else '历史副本');expect(page.get_by_test_id('scene-door-controls')).to_have_count(0)
   later=api('/characters/import','POST',exported)['id'];ids.append(later);open_all(page,later,en);ready(page.get_by_test_id('movement-controls').locator(':scope > summary')).click();panel=page.get_by_test_id('dimension-migration');ready(panel.locator(':scope > summary')).click();ready(panel.get_by_test_id('migration-cast')).select_option(cast_id);ready(panel.get_by_test_id('migration-review')).click();expect(ready(panel.get_by_test_id('migration-claimed'), interact=False)).to_contain_text('#'+str(source));ready(panel.get_by_test_id('migration-original')).check();ready(panel.get_by_test_id('migration-unresolved')).check();expect(ready(panel.get_by_test_id('migration-bind'), interact=False)).to_be_disabled();page.close()
  browser.close()
 print('PASS Dimension Door migration UI: complete copy review, stale preview rollback/review, dual binding, restored scene settlement, copy labels and later-import guard, bilingual desktop/mobile')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
