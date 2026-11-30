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

from tracked_fixture import action_fields, tracked_creation_body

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
  for mode in ['bastion','grave-pass','grave-fail','immune','vulnerable']:
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    grave=mode.startswith('grave');origin='clockwork-soul' if mode=='bastion' else 'shadow-magic' if grave else 'wild-magic'
    feature='clockwork-soul--bastion-of-law--lvl6' if mode=='bastion' else 'shadow-magic--strength-of-the-grave--lvl1'
    companion=create(7,name='Companion',current_hp=10 if grave else 100,subclass_id=origin,_classes=[{'class_id':'sorcerer','subclass_id':origin,'level':7}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic',feature]],_spells=[{'spell_id':'invisibility','spellcasting_source':'sorcerer'}],_inventory=[])
    action(companion,{'ability':'cast-spell','spellId':'invisibility','pool':'regular','slotLevel':2})
    if mode=='bastion':
     turn(companion);action(companion,{'ability':'bastion-of-law','points':3,'target':'self','name':'Self','feet':0})
    caster=create(7,name='Caster',_spells=[{'spell_id':'dimension-door','spellcasting_source':'sorcerer'}],_inventory=[])
    choice={'to':'Landing room','feet':50,'destinationPlane':'Material','destinationMethod':'visualized','destinationOccupied':True,'carriedWeight':0,'companion':{'name':'Companion','size':'Medium','feet':5,'willing':True,'gearWeight':0,'carryingCapacity':210},'failureDice':[4,4,4,4] if grave else [6,6,6,6]}
    action(caster,{'ability':'cast-spell','spellId':'dimension-door','pool':'regular','slotLevel':4,'dimensionDoor':choice});cast_id=state(caster)['classState']['spellCasts'][0]['id'];caster_before=record(caster)
    page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,companion,en)
    ready(page.get_by_test_id('movement-controls').locator(':scope > summary')).click();panel=page.get_by_test_id('dimension-companion-controls');ready(panel.locator(':scope > summary')).click()
    ready(panel.get_by_test_id('dimension-find-caster')).click();ready(panel.get_by_test_id('dimension-caster')).select_option(str(caster));ready(panel.get_by_test_id('dimension-companion-cast')).select_option(cast_id)
    button=panel.get_by_test_id('dimension-companion-resolve');expect(ready(button, interact=False)).to_be_disabled()
    valid_fields={}
    invalid_fields={}
    if mode=='bastion':
     ready(panel.get_by_test_id('companion-bastion')).select_option('2')
     valid_fields[('defense','bastion','rolls')]=[8,8]
     invalid_fields[('defense','bastion','rolls')]=[8]
    elif grave:
     ready(panel.get_by_test_id('strength-grave-enable')).check()
     valid_fields[('defense','strengthGrave','rolls')]=[20 if mode=='grave-pass' else 1]
     invalid_fields[('defense','strengthGrave','rolls')]=[21]
    else:
     ready(panel.get_by_test_id('companion-'+mode)).check();ready(panel.get_by_test_id('dimension-companion-confirm')).check();expect(ready(button, interact=False)).to_be_disabled();ready(panel.get_by_test_id('companion-defense-source')).fill('Companion force defense')
    expect(panel.get_by_test_id('dimension-companion-confirm')).not_to_be_checked();ready(panel.get_by_test_id('dimension-companion-confirm')).check()
    if invalid_fields:
     before=record(companion)
     with action_fields(page,invalid_fields), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as rejected:
      ready(button).click()
     assert rejected.value.status==400,rejected.value.text()
     assert record(companion)['revision']==before['revision'] and record(caster)['revision']==caster_before['revision']
    with action_fields(page,valid_fields), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:
     ready(button).click()
    assert response.value.status==200,response.value.text();c=state(companion);receipt=c['classState']['dimensionDoorArrivals'][0];source=state(caster)['classState']['spellCasts'][0]['dimensionDoor'];actual=8 if mode=='bastion' else 16 if grave else 0 if mode=='immune' else 48
    assert not source['companionPending'] and source['companionResolution']==receipt['resolution'];assert receipt['resolution']['damage']==actual
    hp=record(companion)['current_hp']
    assert hp==(1 if mode=='grave-pass' else 0 if mode=='grave-fail' else 100-actual), (mode,hp,receipt['resolution'])
    assert c['concentration']==('' if mode=='grave-fail' else 'invisibility');assert len(c['classState']['concentrationChecks'])==(0 if mode in ['grave-fail','immune'] else 1)
    if mode=='bastion':
     assert c['classState']['sorcerer']['bastion']['remaining']==1;assert json.loads(record(companion)['feature_resources_json'])['rule:sorcerer:font-of-magic']['used']==3
    if grave:assert c['classState']['sorcerer']['grave']['used']==(mode=='grave-pass')
    for key in ['current_hp','spell_slots_used_json','feature_resources_json']:assert record(caster)[key]==caster_before[key]
    expect(ready(panel.get_by_test_id('dimension-companion-receipt'), interact=False)).to_contain_text(str(actual));overflow(page);panel.screenshot(path=str(artifacts/f'dimension-companion-defense-{mode}-{en}-{width}.png'))
    page.reload(wait_until='networkidle');ready(page.get_by_test_id('movement-controls').locator(':scope > summary')).click();panel=page.get_by_test_id('dimension-companion-controls');ready(panel.locator(':scope > summary')).click();expect(ready(panel.get_by_test_id('dimension-companion-receipt'), interact=False)).to_contain_text(str(actual))
    open_all(page,caster,en);expect(ready(page.get_by_test_id('dimension-receipt'), interact=False)).to_contain_text('#'+str(companion));page.close()
  browser.close()
 print('PASS Dimension Door companion defenses: Bastion, Grave success/failure, immunity, vulnerability, dual receipts and reload across bilingual desktop/mobile')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
