from combat_navigation import ready
"""Flexible Casting and created-slot consumers, with an isolated character store."""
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
   id=create(6,subclass_id='shadow-magic',_classes=[{'class_id':'sorcerer','subclass_id':'shadow-magic','level':6}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','shadow-magic--hound-of-ill-omen--lvl6']],_spells=[],_inventory=[])
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   panel=page.get_by_test_id('hound-controls');ready(panel.get_by_test_id('hound-target')).fill('Guard');ready(panel.get_by_test_id('hound-eligible')).check();ready(panel.get_by_test_id('hound-initiative')).fill('10');ready(panel.get_by_test_id('hound-summon')).click();expect(ready(panel.get_by_test_id('hound-status'), interact=False)).to_contain_text('37/37');assert used(id)==3;overflow(page);ready(panel.get_by_test_id('hound-status')).scroll_into_view_if_needed();page.screenshot(path=str(artifacts/('hound-active-en.png' if en else 'hound-active-zh.png')))
   ready(panel.get_by_test_id('hound-its-turn')).check();ready(panel.get_by_test_id('hound-start')).click();expect(ready(panel.get_by_test_id('hound-start'), interact=False)).to_be_disabled();ready(panel.get_by_test_id('hound-direct')).check();ready(panel.get_by_test_id('hound-move')).click();expect(ready(panel.get_by_test_id('hound-status'), interact=False)).to_contain_text('5ft')
   ready(panel.get_by_test_id('hound-attack-dice')).fill('20');ready(panel.get_by_test_id('hound-damage-dice')).fill('1 2 3 4');ready(panel.get_by_test_id('hound-bite')).click();result=panel.get_by_test_id('hound-bite-result');expect(ready(result, interact=False)).to_contain_text('13');ready(panel.get_by_test_id('hound-save-dice')).fill('1');ready(panel.get_by_test_id('hound-save')).click();expect(ready(result, interact=False)).to_contain_text('prone' if en else '倒地');ready(panel.get_by_test_id('hound-applied')).click();expect(result).to_have_count(0)
   ready(panel.get_by_test_id('hound-inside')).check();ready(panel.get_by_test_id('hound-end')).click();expect(ready(panel.get_by_test_id('hound-status'), interact=False)).to_contain_text('35/37');open_all(page,id,en);expect(ready(panel.get_by_test_id('hound-status'), interact=False)).to_contain_text('35/37')
   turn(id);open_all(page,id,en);ready(panel.get_by_test_id('hound-target')).fill('Scout');ready(panel.get_by_test_id('hound-eligible')).check();ready(panel.get_by_test_id('hound-summon')).click();expect(panel.get_by_test_id('hound-select').locator('option')).to_have_count(2);assert used(id)==6
   ready(panel.get_by_test_id('hound-seconds')).fill('300');ready(panel.get_by_test_id('hound-elapsed')).check();ready(panel.get_by_test_id('hound-time')).click();expect(ready(panel.get_by_test_id('hound-status'), interact=False)).to_contain_text('Gone' if en else '已消失');ready(panel).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('hounds-en.png' if en else 'hounds-zh.png')));assert not errors,errors;page.close()
  browser.close()
 print('PASS hound UI: zh/en desktop/mobile summon, movement, critical Bite/save/apply, object damage, refresh, multiple hounds and expiry')
finally:
 for id in ids: api(f'/characters/{id}','DELETE')
