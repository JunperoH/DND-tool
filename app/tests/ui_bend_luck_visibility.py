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

from tracked_fixture import action_dice, tracked_creation_body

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

def click(page, button):
 with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response: ready(button).click()
 assert response.value.status==200,response.value.text()

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
   id=create(6,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':6}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','wild-magic--bend-luck--lvl6','wild-magic--wild-magic-surge--lvl1']],_spells=[{'spell_id':'misty-step','spellcasting_source':'sorcerer'}],_inventory=[])
   action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[1]});action(id,{'ability':'wild-surge-effect','id':source})
   for result in [63,3]:
    turn(id);source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[result]});selection={'ability':'wild-surge-effect','id':source}
    if result==63:selection['area']={'location':'Courtyard'}
    action(id,selection)
   page=browser.new_page(viewport={'width':width,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   panel=page.get_by_test_id('bend-luck-controls');ready(panel.get_by_test_id('bend-target')).fill('Guard');ready(panel.get_by_test_id('bend-surge-sight')).check();ready(panel.get_by_test_id('bend-before')).check();ray=panel.get_by_test_id('bend-fog-ray');expect(ready(ray, interact=False)).to_have_value('unknown')
   before=record(id)
   for relation in ['unknown','observer-inside','target-inside','crosses']:
    ready(ray).select_option(relation);expect(ready(panel.get_by_test_id('bend-visible'), interact=False)).to_be_disabled();expect(ready(panel.get_by_test_id('bend-use'), interact=False)).to_be_disabled();expect(ready(panel.get_by_test_id('bend-visual-blocked'), interact=False)).to_be_visible()
   ready(ray).select_option('clear');ready(panel.get_by_test_id('bend-obstructed')).check();expect(ready(panel.get_by_test_id('bend-visible'), interact=False)).to_be_disabled();ready(panel.get_by_test_id('bend-obstructed')).uncheck();ready(panel.get_by_test_id('bend-visible')).check();expect(ready(panel.get_by_test_id('bend-use'), interact=False)).to_be_enabled()
   assert record(id)['revision']==before['revision'];assert used(id)==0
   click(page,page.get_by_role('button',name='Next turn' if en else '下一回合',exact=True));expect(ready(ray, interact=False)).to_have_value('unknown');expect(ready(panel.get_by_test_id('bend-use'), interact=False)).to_be_disabled()
   ready(ray).select_option('clear');ready(panel.get_by_test_id('bend-visible')).check()
   with action_dice(page,2,field='roll'):
    click(page,panel.get_by_test_id('bend-use'))
   expect(ready(panel.get_by_test_id('bend-result'), interact=False)).to_contain_text('12');expect(ready(panel.get_by_test_id('bend-visual-evidence'), interact=False)).to_contain_text('1');assert used(id)==2
   saved=state(id)['classState']['sorcerer']['bendLuck'][0];assert saved['visual']['fog'][0]['relation']=='clear';assert saved['visual']['surgeSightSourceId']==source
   action(id,{'ability':'wild-surge-area-ended','castId':saved['visual']['fog'][0]['castId'],'reason':'wind','windMph':10,'note':'Wind dispersed cloud','resolvedAtTable':True});open_all(page,id,en);expect(panel.get_by_test_id('bend-fog-ray')).to_have_count(0);expect(ready(panel.get_by_test_id('bend-visual-evidence'), interact=False)).to_contain_text('1');click(page,panel.get_by_test_id('bend-applied'));assert used(id)==2;assert state(id)['classState']['sorcerer']['bendLuck'][0]['visual']==saved['visual'];overflow(page);assert not errors,errors;page.close()
  browser.close()
 print('PASS Bend Luck fog UI: zh/en 1440/390 unknown/inside/crossed/other obstruction, source, revision invalidation, actual use, historical receipt and refresh')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
