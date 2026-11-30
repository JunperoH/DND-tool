from combat_navigation import ready, show_initiative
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

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en in [False,True]:
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'))
   for poison in [False,True]:
    id=create(5,subclass_id='wild-magic',ability_scores_json=json.dumps({'str':14,'dex':14,'con':14,'int':10,'wis':10,'cha':18}),_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':5}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','wild-magic--tides-of-chaos--lvl1']],_spells=[],_inventory=[])
    if poison: action(id,{'ability':'apply-self-effect','name':'Poison','kind':'poison','conditions':['poisoned']})
    open_all(page,id,en);tides=page.get_by_test_id('tides-controls');ready(tides.get_by_test_id('tides-kind')).select_option('check')
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(tides.get_by_test_id('tides-arm')).click()
    initiative=show_initiative(page).get_by_test_id('initiative-controls');expect(ready(initiative.get_by_test_id('initiative-tides-preview'), interact=False)).to_be_visible();expect(ready(initiative.get_by_test_id('initiative-preview'), interact=False)).to_contain_text('1d20' if poison else '2d20kh1')
    ready(initiative.get_by_test_id('initiative-new-confirm')).check()
    button=ready(initiative.get_by_test_id('initiative-roll'))
    before=record(id)['revision']
    with action_dice(page,[1,20] if poison else [3]), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as rejected:
     button.click()
    assert not rejected.value.ok and record(id)['revision']==before
    assert not state(id)['classState']['sorcerer']['tides']['used']
    with action_dice(page,[7] if poison else [3,17]), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as accepted:
     button.click()
    assert accepted.value.ok, accepted.value.text()
    expect(ready(initiative.get_by_test_id('initiative-result'), interact=False)).to_contain_text('9' if poison else '19');expect(ready(initiative.get_by_test_id('initiative-tides-result'), interact=False)).to_be_visible();page.keyboard.press('Escape');expect(ready(tides.get_by_test_id('tides-status'), interact=False)).to_contain_text('Spent' if en else '已使用');assert used(id)==0
    enc=state(id)['initiative']['encounters'][0];assert enc['tidesOfChaos'];action(id,{'ability':'close-ability-check','checkId':enc['checkId'],'resolvedOrCancelled':True});open_all(page,id,en);show_initiative(page);expect(ready(initiative.get_by_test_id('initiative-tides-result'), interact=False)).to_be_visible();expect(ready(initiative.get_by_test_id('initiative-result'), interact=False)).to_contain_text('9' if poison else '19')
    ready(initiative).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('tides-initiative-%s-%s.png' % ('poison' if poison else 'adv','en' if en else 'zh'))))
   assert not errors,errors;page.close()
  browser.close()
 print('PASS Tides initiative UI: zh/en desktop/mobile arm, cancellation, raw dice validation, consumption, no SP cost, frozen receipt after pruning and reload')
finally:
 for id in ids: api(f'/characters/{id}','DELETE')
