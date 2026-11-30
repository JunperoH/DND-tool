from combat_navigation import ready
"""Dimension Door companion resolution, using isolated characters."""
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
  for failed in [True]:
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    wolf=create(5,name='Companion',_rule_choices=[{'choice_id':'variant-human-feat','option_type':'feat','option_id':'war-caster','owner_type':'race','owner_id':'human','level':1}],spell_slots_total_json='[4,3,2]',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3},{'class_id':'druid','subclass_id':'moon','level':2}],_features=[{'feature_id':f,'name':f} for f in ['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed','moon--circle-forms--lvl2','moon--combat-wild-shape--lvl2']],_spells=[{'spell_id':'invisibility','spellcasting_source':'sorcerer'}],_inventory=[])
    action(wolf,{'ability':'cast-spell','spellId':'invisibility','pool':'regular','slotLevel':2});action(wolf,{'ability':'wild-shape','formId':'wolf','timing':'bonus','seen':True,'mergeEquipment':True})
    sheep=create(3,name='Sheep',subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_spells=[{'spell_id':'invisibility','spellcasting_source':'sorcerer'}],_inventory=[])
    action(sheep,{'ability':'cast-spell','spellId':'invisibility','pool':'regular','slotLevel':2});spell=state(sheep)['classState']['sorcerer']['surge']['window']['castId'];action(sheep,{'ability':'wild-magic-surge','castId':spell,'reason':'check','dmRequires':True,'roll':1});surge=state(sheep)['classState']['sorcerer']['surge']['records'][0]['id'];action(sheep,{'ability':'wild-surge-roll','id':surge,'rolls':[77]});action(sheep,{'ability':'wild-surge-effect','id':surge,'polymorph':{'componentsAvailable':True,'shapechanger':False,'rolls':[1]}});pending=state(sheep)['classState']['sorcerer']['surge']['polymorphs'][0];action(sheep,{'ability':'wild-surge-polymorph-resolve','castId':pending['cast']['id'],'rollId':pending['save']['id']})
    exported=api(f'/characters/{wolf}/export');body=json.loads(exported['character']['combat_state_json']);body['classState']['polymorph']=state(sheep)['classState']['polymorph'];exported['character']['combat_state_json']=json.dumps(body);companion=api('/characters/import','POST',exported)['id'];ids.append(companion)
    caster=create(7,name='Caster',_spells=[{'spell_id':'dimension-door','spellcasting_source':'sorcerer'}],_inventory=[])
    choice={'to':'Landing room','feet':50,'destinationPlane':'Material','destinationMethod':'visualized','destinationOccupied':failed,'carriedWeight':0,'companion':{'name':'Companion','size':'Small','feet':5,'willing':True,'gearWeight':0,'carryingCapacity':210}}
    if failed:choice['failureDice']=[6,6,6,6]
    action(caster,{'ability':'cast-spell','spellId':'dimension-door','pool':'regular','slotLevel':4,'dimensionDoor':choice})
    cast_id=state(caster)['classState']['spellCasts'][0]['id']
    page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,companion,en)
    ready(page.get_by_test_id('movement-controls').locator(':scope > summary')).click()
    panel=page.get_by_test_id('dimension-companion-controls');ready(panel.locator(':scope > summary')).click()
    ready(panel.get_by_test_id('dimension-find-caster')).click();ready(panel.get_by_test_id('dimension-caster')).select_option(str(caster));ready(panel.get_by_test_id('dimension-companion-cast')).select_option(cast_id)
    button=panel.get_by_test_id('dimension-companion-resolve');expect(ready(button, interact=False)).to_be_disabled()
    ready(panel.get_by_test_id('dimension-companion-plane')).fill('Astral');ready(panel.get_by_test_id('dimension-companion-confirm')).check();expect(ready(button, interact=False)).to_be_disabled();ready(panel.get_by_test_id('dimension-companion-plane')).fill('Material')
    expect(panel.get_by_test_id('dimension-companion-confirm')).not_to_be_checked();ready(panel.get_by_test_id('dimension-companion-confirm')).check()
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
    assert response.value.status==200,response.value.text()
    c=state(companion);receipt=c['classState']['dimensionDoorArrivals'][0];source=state(caster)['classState']['spellCasts'][0]['dimensionDoor']
    assert not source['companionPending'] and source['companionResolution']==receipt['resolution']
    assert record(companion)['current_hp']==90;assert c['classState'].get('polymorph') is None and c['classState']['druid']['shape'] is None
    assert c['concentration']=='invisibility' and len(c['classState']['concentrationChecks'])==(1 if failed else 0)
    expect(ready(panel.get_by_test_id('dimension-companion-receipt'), interact=False)).to_contain_text('24');overflow(page)
    check=page.get_by_test_id('concentration-check')
    expect(ready(check.get_by_test_id('concentration-mode-preview'), interact=False)).to_contain_text('2d20')
    before=record(companion)
    with action_dice(page,[1]), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as rejected:
     ready(check.get_by_test_id('roll-concentration-save')).click()
    assert rejected.value.status==400,rejected.value.text()
    assert record(companion)['revision']==before['revision']
    with action_dice(page,[1,20]), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as saved:
     ready(check.get_by_test_id('roll-concentration-save')).click()
    assert saved.value.status==200,saved.value.text()
    settled=state(companion)['classState']['concentrationChecks'][0]
    assert settled['spell'] and settled['status']=='passed' and settled['result']['mode']=='advantage'
    assert record(companion)['current_hp']==90 and state(companion)['concentration']=='invisibility'
    overflow(page)
    ready(panel).screenshot(path=str(artifacts/f'dimension-nested-body-{en}-{width}.png'))
    page.reload(wait_until='networkidle');ready(page.get_by_test_id('movement-controls').locator(':scope > summary')).click();panel=page.get_by_test_id('dimension-companion-controls');ready(panel.locator(':scope > summary')).click();expect(ready(panel.get_by_test_id('dimension-companion-receipt'), interact=False)).to_contain_text('24');page.close()
  browser.close()
 print('PASS Dimension Door nested body UI: imported sheep over actual wolf, current Small body accepted, 24 force damage through both pools, original 90 HP, reverted War Caster two-d20 save, dual receipts/reload, bilingual desktop/mobile')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
