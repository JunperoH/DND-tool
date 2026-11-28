from combat_navigation import ready
"""Dimension Door scene companion receipts, using isolated characters."""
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
  for failed in ([True] if os.environ.get('DIMENSION_SCENE_RECEIPTS') else [False,True]):
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    id=create(7,_spells=[{'spell_id':'dimension-door','spellcasting_source':'sorcerer'}],_inventory=[])
    choice={'to':'Landing room','feet':50,'destinationPlane':'Material','destinationMethod':'visualized','destinationOccupied':failed,'carriedWeight':0,'companion':{'name':'Scene ally','size':'Small','feet':5,'willing':True,'gearWeight':0,'carryingCapacity':50}}
    if failed:choice['failureDice']=[6,6,6,6]
    action(id,{'ability':'cast-spell','spellId':'dimension-door','pool':'regular','slotLevel':4,'dimensionDoor':choice});cast_id=state(id)['classState']['spellCasts'][0]['id'];hp=record(id)['current_hp']
    page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
    ready(page.get_by_test_id('movement-controls').locator(':scope > summary')).click();panel=page.get_by_test_id('scene-door-controls');ready(panel.locator(':scope > summary')).click();ready(panel.get_by_test_id('scene-door-cast')).select_option(cast_id)
    button=panel.get_by_test_id('scene-door-save');expect(ready(button, interact=False)).to_be_disabled()
    ready(panel.get_by_test_id('scene-door-plane')).fill('Astral');ready(panel.get_by_test_id('scene-door-confirm')).check();expect(ready(button, interact=False)).to_be_disabled();ready(panel.get_by_test_id('scene-door-plane')).fill('Material')
    if failed:
     ready(panel.get_by_test_id('scene-door-hp')).fill('40');ready(panel.get_by_test_id('scene-door-temp')).fill('5');ready(panel.get_by_test_id('scene-door-resistant')).check();ready(panel.get_by_test_id('scene-door-confirm')).check();expect(ready(button, interact=False)).to_be_disabled();ready(panel.get_by_test_id('scene-door-source')).fill('Scene force ward')
     ready(panel.get_by_test_id('scene-door-concentration')).check();ready(panel.get_by_test_id('scene-door-confirm')).check();expect(ready(button, interact=False)).to_be_disabled();ready(panel.get_by_test_id('scene-door-total')).fill('10');expect(ready(panel.get_by_test_id('scene-door-preview'), interact=False)).to_contain_text('33');expect(ready(panel.get_by_test_id('scene-door-preview'), interact=False)).to_contain_text('DC 10')
    expect(panel.get_by_test_id('scene-door-confirm')).not_to_be_checked();ready(panel.get_by_test_id('scene-door-confirm')).check()
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
    assert response.value.status==200,response.value.text();outcome=state(id)['classState']['spellCasts'][0]['dimensionDoor'];receipt=outcome['companionSceneResolution'];assert not outcome['companionPending'];assert receipt['damage']==(12 if failed else 0);assert record(id)['current_hp']==hp
    if failed:assert receipt['hpAfter']==33 and receipt['tempHpAfter']==0 and receipt['concentration']=='maintained'
    expect(ready(panel.get_by_test_id('scene-door-receipt'), interact=False)).to_contain_text('33' if failed else 'Landing room');overflow(page);panel.screenshot(path=str(artifacts/f'dimension-scene-{failed}-{en}-{width}.png'))
    page.reload(wait_until='networkidle');ready(page.get_by_test_id('movement-controls').locator(':scope > summary')).click();panel=page.get_by_test_id('scene-door-controls');ready(panel.locator(':scope > summary')).click();expect(ready(panel.get_by_test_id('scene-door-receipt'), interact=False)).to_contain_text('33' if failed else 'Landing room')
    if failed:
     expect(ready(panel.get_by_test_id('scene-door-evidence'), interact=False)).to_contain_text('Scene force ward');expect(ready(panel.get_by_test_id('scene-door-concentration-result'), interact=False)).to_contain_text('Concentration maintained' if en else '专注保持')
    page.close()
  browser.close()
 print('PASS Dimension Door scene UI: success/failure, original plane, sourced resistance, HP/temp HP/concentration, confirmation, bilingual desktop/mobile and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
