from combat_navigation import ready
"""Longstrider and Levitate movement, with an isolated character store."""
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
  for lifted in [False,True]:
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    if lifted:
     id=create(5,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':5}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_inventory=[]);lift(id,'At the wall');own_cast=None
    else:
     id=create(5,_spells=[{'spell_id':'haste','spellcasting_source':'sorcerer','is_prepared':1}],_inventory=[]);action(id,{'ability':'cast-spell','spellId':'haste','pool':'regular','slotLevel':3});own_cast=state(id)['classState']['spellCasts'][0]['id']
    page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
    movement=page.get_by_test_id('movement-controls');ready(movement.locator('summary').first).click();panel=page.get_by_test_id('haste-controls');ready(panel.locator('summary')).click()
    if own_cast:ready(panel.get_by_test_id('haste-cast')).select_option(own_cast)
    else:ready(panel.get_by_test_id('haste-caster')).fill('Scene wizard')
    expect(ready(panel.get_by_test_id('haste-receive'), interact=False)).to_be_disabled();ready(panel.get_by_test_id('haste-confirm')).check()
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(panel.get_by_test_id('haste-receive')).click()
    assert response.value.status==200,response.value.text();expect(ready(movement.get_by_test_id('movement-remaining'), interact=False)).to_contain_text('60')
    expect(ready(panel.get_by_test_id('haste-action-use'), interact=False)).to_be_disabled();ready(panel.get_by_test_id('haste-action-confirm')).check()
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(panel.get_by_test_id('haste-action-use')).click()
    assert response.value.status==200,response.value.text();expect(ready(movement.get_by_test_id('movement-remaining'), interact=False)).to_contain_text('120');assert state(id)['classState']['attacks']['hasteUsed'];expect(ready(panel.get_by_test_id('haste-action-use'), interact=False)).to_be_disabled()
    if lifted:
     aerial=page.get_by_test_id('aerial-result');ready(aerial.locator('details summary')).click();ready(aerial.get_by_test_id('aerial-location')).fill('Along wall');ready(aerial.get_by_test_id('aerial-support-feet')).fill('50');ready(aerial.get_by_test_id('aerial-support-confirm')).check();button=aerial.get_by_test_id('aerial-support')
    else:
     ready(movement.get_by_test_id('movement-feet')).fill('100');ready(movement.get_by_test_id('movement-route')).fill('Across courtyard');ready(movement.get_by_test_id('movement-confirm')).check();button=movement.get_by_test_id('movement-save')
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
    assert response.value.status==200,response.value.text();assert state(id)['classState']['movement']['spent']==100
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(panel.get_by_test_id('haste-end')).click()
    assert response.value.status==200,response.value.text();expect(ready(panel.get_by_test_id('haste-lethargy'), interact=False)).to_be_visible();expect(ready(movement.get_by_test_id('movement-remaining'), interact=False)).to_contain_text('0')
    overflow(page);panel.screenshot(path=str(artifacts/f'haste-{lifted}-{en}-{width}.png'))
    page.reload(wait_until='networkidle');assert state(id)['classState']['movement']['spent']==100;assert state(id)['classState']['haste'][0]['lethargy']
    turn(id);assert state(id)['classState']['haste'][0]['lethargy'];action(id,{'ability':'next-turn'});assert 'lethargy' not in state(id)['classState']['haste'][0]
    overflow(page);page.close()
  for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    id=create(14,subclass_id='divine-soul',_classes=[{'class_id':'sorcerer','subclass_id':'divine-soul','level':14}],_features=[{'feature_id':f,'name':f} for f in ['divine-soul--otherworldly-wings--lvl14','divine-soul--option--good']]);action(id,{'ability':'otherworldly-wings','manifest':True,'bonusAvailable':True});action(id,{'ability':'longstrider-receive','caster':'Druid','remainingSeconds':3600,'selfTargetAndSpellResolved':True});action(id,{'ability':'haste-receive','caster':'Wizard','remainingSeconds':60,'willingSelfAndSpellResolved':True,'concentrationMaintained':True})
    page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
    expect(ready(page.get_by_test_id('divine-flight-status'), interact=False)).to_contain_text('80');movement=page.get_by_test_id('movement-controls');ready(movement.locator('summary').first).click();ready(movement.get_by_test_id('movement-mode')).select_option('fly');expect(ready(movement.get_by_test_id('movement-remaining'), interact=False)).to_contain_text('80')
    ready(movement.get_by_test_id('movement-feet')).fill('80');ready(movement.get_by_test_id('movement-route')).fill('Along tower');ready(movement.get_by_test_id('movement-confirm')).check()
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(movement.get_by_test_id('movement-save')).click()
    assert response.value.status==200,response.value.text();assert state(id)['classState']['movement']['spent']==80
    panel=page.get_by_test_id('haste-controls');ready(panel.locator('summary')).click()
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(panel.get_by_test_id('haste-end')).click()
    assert response.value.status==200,response.value.text();expect(ready(page.get_by_test_id('divine-flight-status'), interact=False)).to_contain_text('0');expect(ready(movement.get_by_test_id('movement-remaining'), interact=False)).to_contain_text('0');overflow(page);page.screenshot(path=str(artifacts/f'haste-wings-{en}-{width}.png'),full_page=True);page.close()
  browser.close()
 print('PASS Haste UI: own and scene casting, Dash, Levitate support, lethargy, turn boundary and reload, bilingual desktop/mobile')
finally:
 for id in reversed(ids):api(f'/characters/{id}','DELETE')