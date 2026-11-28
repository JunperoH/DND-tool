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
  for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
   id=create(3,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_inventory=[])
   action(id,{'ability':'cast-spell','spellId':'thunderwave','pool':'regular','slotLevel':1});cast_id=state(id)['classState']['sorcerer']['surge']['window']['castId']
   action(id,{'ability':'wild-magic-surge','castId':cast_id,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[31]})
   page=browser.new_page(viewport={'width':width,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   form=page.get_by_test_id('astral-choice');expect(ready(form.get_by_test_id('astral-create'), interact=False)).to_be_disabled();ready(form.get_by_test_id('astral-plane')).fill('Material');ready(form.get_by_test_id('astral-origin')).fill('Bridge center');ready(form.get_by_test_id('astral-confirm')).check()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(form.get_by_test_id('astral-create')).click()
   assert response.value.status==200,response.value.text();panel=page.get_by_test_id('astral-result');expect(ready(panel.get_by_test_id('astral-status'), interact=False)).to_contain_text('2');expect(ready(page.get_by_test_id('astral-current-plane'), interact=False)).to_contain_text('Astral Plane' if en else '星界')
   turn(id);open_all(page,id,en);expect(ready(panel.get_by_test_id('astral-status'), interact=False)).to_contain_text('1');expect(panel.get_by_test_id('astral-return')).to_have_count(0)
   action(id,{'ability':'next-turn'});open_all(page,id,en);expect(ready(panel.get_by_test_id('astral-return'), interact=False)).to_be_disabled()
   if en:ready(panel.get_by_test_id('astral-occupied')).check();ready(panel.get_by_test_id('astral-destination')).fill('Nearest free square')
   ready(panel.get_by_test_id('astral-return-confirm')).check();overflow(page);panel.screenshot(path=str(artifacts/f'astral-return-{en}-{width}.png'))
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(panel.get_by_test_id('astral-return')).click()
   assert response.value.status==200,response.value.text();open_all(page,id,en);expect(ready(panel.get_by_test_id('astral-status'), interact=False)).to_contain_text('Nearest free square' if en else 'Bridge center');expect(panel.get_by_test_id('astral-return')).to_have_count(0);expect(ready(page.get_by_test_id('astral-current-plane'), interact=False)).to_contain_text('Material');expect(ready(page.get_by_test_id('astral-current-plane'), interact=False)).to_contain_text('Nearest free square' if en else 'Bridge center');assert not errors,errors;page.close()
  browser.close()
 print('PASS Astral surge UI: origin, timing, return position, reload and bilingual layout')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
