from combat_navigation import ready
"""Actual sheep Confusion behavior controls and movement."""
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
    record = api('/characters', 'POST', {'name': '变形术区域验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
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
def cycling(percentile):
 id=create(3,subclass_id='wild-magic',max_hp=30,current_hp=21,_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_spells=[{'spell_id':'misty-step','spellcasting_source':'sorcerer'}],_inventory=[])
 action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[1]});action(id,{'ability':'wild-surge-effect','id':source});turn(id)
 source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[percentile]});action(id,{'ability':'wild-surge-effect','id':source,'area':{'location':'Courtyard'}})
 if percentile==13:
  cast_id=state(id)['classState']['sorcerer']['surge']['areas'][0]['cast']['id'];action(id,{'ability':'spell-target-save','castId':cast_id,'index':0,'number':1,'saveAbility':'wis','result':'failed'});save=state(id)['classState']['spellSaves'][0]['targets'][0]['saves'][0];action(id,{'ability':'spell-save-applied','castId':cast_id,'index':0,'saveId':save['id']})
 turn(id)
 source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[77]});action(id,{'ability':'wild-surge-effect','id':source,'polymorph':{'componentsAvailable':True,'shapechanger':False,'rolls':[1]}});pending=state(id)['classState']['sorcerer']['surge']['polymorphs'][0];action(id,{'ability':'wild-surge-polymorph-resolve','castId':pending['cast']['id'],'rollId':pending['save']['id']})
 return id

def click(page,button):
 with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
 assert response.value.status==200,response.value.text()

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for roll in [7,1,8,9,10]:
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    id=cycling(13);page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en);before=record(id)
    cast_id=state(id)['classState']['sorcerer']['surge']['areas'][0]['cast']['id'];panel=page.locator('[data-cast-id="%s"]'%cast_id);behavior=panel.get_by_test_id('confusion-turns');ready(behavior.get_by_test_id('confusion-d10')).fill(str(roll))
    if roll==1:ready(behavior.get_by_test_id('confusion-direction')).fill('1')
    if roll==7:ready(behavior.get_by_test_id('confusion-candidates')).fill('Ally')
    ready(behavior.get_by_test_id('confusion-confirm')).check();click(page,behavior.get_by_test_id('confusion-roll'));expect(ready(behavior.get_by_test_id('confusion-receipt'), interact=False)).to_contain_text('d10='+str(roll))
    if roll==7:
     attack=behavior.get_by_test_id('confusion-attack');ready(attack.get_by_test_id('confusion-attack-dice')).fill('10');ready(attack.get_by_test_id('confusion-attack-reach')).check();expect(ready(attack.get_by_test_id('confusion-attack-roll'), interact=False)).to_be_disabled();expect(ready(attack.get_by_test_id('confusion-form-blocked'), interact=False)).to_be_visible();expect(ready(behavior.get_by_test_id('confusion-apply'), interact=False)).to_be_disabled();click(page,page.get_by_role('button',name='Next turn' if en else '下一回合',exact=True));click(page,behavior.get_by_test_id('confusion-apply'));assert not state(id)['classState']['spellSaves'][0]['targets'][0]['confusionTurns'][0].get('strike')
    elif roll==1:
     movement=behavior.get_by_test_id('confusion-movement');expect(ready(movement.get_by_test_id('confusion-move-budget'), interact=False)).to_have_value('30');expect(ready(behavior.get_by_test_id('confusion-apply'), interact=False)).to_be_disabled()
     for field,value in [('feet','30'),('cost','30'),('route','North across courtyard'),('basis','Current sheep walking speed')]:ready(movement.get_by_test_id('confusion-move-'+field)).fill(value)
     ready(movement.get_by_test_id('confusion-move-locomotion')).select_option('fly');expect(ready(movement.get_by_test_id('confusion-move-save'), interact=False)).to_be_disabled();ready(movement.get_by_test_id('confusion-move-locomotion')).select_option('walk');ready(movement.get_by_test_id('confusion-move-confirm')).check();click(page,movement.get_by_test_id('confusion-move-save'));expect(ready(behavior.get_by_test_id('confusion-movement-receipt'), interact=False)).to_contain_text('30 ft');assert state(id)['classState']['movement']['spent']==30;click(page,behavior.get_by_test_id('confusion-apply'))
    else:
     expect(behavior.get_by_test_id('confusion-attack')).to_have_count(0);click(page,behavior.get_by_test_id('confusion-apply'));assert state(id)['classState']['spellSaves'][0]['targets'][0]['confusionTurns'][0]['behavior']==('idle' if roll==8 else 'normal')
    after=record(id)
    for key in ['current_hp','feature_resources_json','spell_slots_used_json']:assert after[key]==before[key]
    expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('3');overflow(page);open_all(page,id,en);expect(ready(behavior.get_by_test_id('confusion-receipt'), interact=False)).to_be_visible();expect(behavior.get_by_test_id('confusion-apply')).to_have_count(0);expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('3');overflow(page);page.close()
  browser.close()
 print('PASS sheep Confusion UI: 20 bilingual desktop/mobile wander/forced attack/empty reach/normal branches, disabled invalid original attack, 30-ft actual movement, receipts and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
