from combat_navigation import ready
"""Overlapping Levitate control and landing, with an isolated character store."""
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
    record = api('/characters', 'POST', {'name': '重叠浮空验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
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

def lift(id,location):
 action(id,{'ability':'cast-spell','spellId':'thunderwave','pool':'regular','slotLevel':1});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id']
 action(id,{'ability':'wild-surge-roll','id':source,'rolls':[45]});action(id,{'ability':'wild-surge-effect','id':source,'levitate':{'weight':100,'rise':20,'location':location,'spaceConfirmed':True}})
 return state(id)['classState']['sorcerer']['surge']['aerial'][0]['cast']['id']

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
   id=create(3,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_inventory=[])
   older=lift(id,'First height');turn(id);newer=lift(id,'Second height')
   page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   old=page.locator(f'[data-cast-id="{older}"]');new=page.locator(f'[data-cast-id="{newer}"]')
   ready(old.get_by_test_id('aerial-delta')).fill('10');ready(old.get_by_test_id('aerial-location')).fill('Shared position');ready(old.get_by_test_id('aerial-confirm')).check();expect(ready(old.get_by_test_id('aerial-move'), interact=False)).to_be_disabled();expect(ready(old.get_by_test_id('aerial-controller'), interact=False)).to_contain_text('newer' if en else '较新')
   ready(new.get_by_test_id('aerial-delta')).fill('10');ready(new.get_by_test_id('aerial-location')).fill('Shared position');ready(new.get_by_test_id('aerial-confirm')).check()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(new.get_by_test_id('aerial-move')).click()
   assert response.value.status==200,response.value.text();ready(new.get_by_label('Dispel has been resolved successfully' if en else '驱散已成功结算',exact=True)).check()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(new.get_by_test_id('aerial-dispel')).click()
   assert response.value.status==200,response.value.text();expect(page.get_by_test_id('aerial-settle')).to_have_count(0);expect(ready(old.get_by_test_id('aerial-controller'), interact=False)).to_contain_text('currently' if en else '当前')
   ready(old.get_by_test_id('aerial-delta')).fill('10');ready(old.get_by_test_id('aerial-location')).fill('Restored movement destination');ready(old.get_by_test_id('aerial-confirm')).check();expect(ready(old.get_by_test_id('aerial-move'), interact=False)).to_be_enabled()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(old.get_by_test_id('aerial-move')).click()
   assert response.value.status==200,response.value.text();expect(ready(old.get_by_test_id('aerial-move'), interact=False)).to_be_disabled();expect(ready(old.get_by_test_id('aerial-movement-budget'), interact=False)).to_contain_text('0 ft available for altitude' if en else '升降可用0尺');old.screenshot(path=str(artifacts/f'levitate-overlap-{en}-{width}.png'))
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(old.get_by_test_id('aerial-time')).click()
   assert response.value.status==200,response.value.text();expect(page.get_by_test_id('aerial-settle')).to_have_count(1);ready(page.get_by_test_id('aerial-ground')).fill('Courtyard ground')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(page.get_by_test_id('aerial-settle')).click()
   assert response.value.status==200,response.value.text();assert all(r.get('settled') for r in state(id)['classState']['sorcerer']['surge']['aerial']);overflow(page);page.close()
  browser.close()
 print('PASS overlapping Levitate UI: latest control, restored older effect, shared limit and one landing, bilingual desktop/mobile')
finally:
 for id in reversed(ids):api(f'/characters/{id}','DELETE')
