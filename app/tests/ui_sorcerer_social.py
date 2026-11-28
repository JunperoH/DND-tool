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
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'))
   for clock in [False,True]:
    origin='clockwork-soul' if clock else 'wild-magic';sorc=14 if clock else 5;bard=6 if clock else 3;feature='whispers--mantle-of-whispers--lvl6' if clock else 'eloquence--silver-tongue--lvl3'
    id=create(sorc+bard,subclass_id=origin,_classes=[{'class_id':'sorcerer','subclass_id':origin,'level':sorc},{'class_id':'bard','subclass_id':'whispers' if clock else 'eloquence','level':bard}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic',feature,'clockwork-soul--trance-of-order--lvl14' if clock else 'wild-magic--tides-of-chaos--lvl1']],_spells=[],_inventory=[])
    if clock:
     action(id,{'ability':'mantle-of-whispers','persona':'Guard','humanoidDiedWithin30':True});shadow=state(id)['classState']['bard']['social']['shadows'][0];action(id,{'ability':'use-whisper-shadow','shadowId':shadow['id']});action(id,{'ability':'trance-of-order'})
    else: action(id,{'ability':'tides-of-chaos','kind':'check'})
    open_all(page,id,en);panel=page.get_by_test_id('whisper-disguise-check' if clock else 'class-controls-silver-tongue');expect(ready(panel.get_by_test_id('social-trance-preview' if clock else 'social-tides-preview'), interact=False)).to_be_visible();ready(panel.get_by_label('Enter physical d20' if en else '录入实体 d20',exact=True)).check();ready(panel.get_by_label('First d20' if en else '第一颗 d20',exact=True)).fill('2')
    if not clock: ready(panel.get_by_label('Second d20' if en else '第二颗 d20',exact=True)).fill('7')
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(panel.get_by_role('button',name='Resolve check' if en else '结算检定',exact=True)).click()
    expect(ready(panel.get_by_role('status'), interact=False)).to_contain_text('→ 10');assert state(id)['classState']['abilityChecks'][-1]['floor']==10
    if not clock: assert state(id)['classState']['sorcerer']['tides']['used'];expect(ready(panel.get_by_role('status'), interact=False)).to_contain_text('Tides of Chaos spent' if en else '已消耗混乱之潮')
    ready(panel).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('sorcerer-social-%s-%s.png' % ('clock' if clock else 'wild','en' if en else 'zh'))))
   assert not errors,errors;page.close()
  browser.close()
 print('PASS Sorcerer social UI: legal multiclass zh/en desktop/mobile, Tides dice/consumption and Trance disguise floor')
finally:
 for id in ids: api(f'/characters/{id}','DELETE')
