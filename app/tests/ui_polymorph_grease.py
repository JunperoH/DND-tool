from combat_navigation import ready
"""Current sheep versus covered air elemental immunity in actual Grease save UI."""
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
    record = api('/characters', 'POST', {'name': '变形术油腻术验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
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
def cycling():
 id=create(3,subclass_id='wild-magic',max_hp=30,current_hp=21,_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_spells=[{'spell_id':'misty-step','spellcasting_source':'sorcerer'}],_inventory=[])
 action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[1]});action(id,{'ability':'wild-surge-effect','id':source});turn(id)
 source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[77]});action(id,{'ability':'wild-surge-effect','id':source,'polymorph':{'componentsAvailable':True,'shapechanger':False,'rolls':[1]}});pending=state(id)['classState']['sorcerer']['surge']['polymorphs'][0];action(id,{'ability':'wild-surge-polymorph-resolve','castId':pending['cast']['id'],'rollId':pending['save']['id']});turn(id)
 return id

def click(page,button):
 with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
 assert response.value.status==200,response.value.text()

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  sheep=cycling()
  grease=create(3,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_spells=[{'spell_id':'misty-step','spellcasting_source':'sorcerer'}],_inventory=[])
  action(grease,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(grease)['classState']['sorcerer']['surge']['window']['castId'];action(grease,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(grease)['classState']['sorcerer']['surge']['records'][0]['id'];action(grease,{'ability':'wild-surge-roll','id':source,'rolls':[19]});action(grease,{'ability':'wild-surge-effect','id':source,'area':{'location':'Courtyard'}})
  for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
   original=create(10,class_id='druid',subclass_id='moon',max_hp=30,current_hp=21,_classes=[{'class_id':'druid','subclass_id':'moon','level':10}],_features=[{'feature_id':f,'name':f} for f in ['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed','moon--circle-forms--lvl2','moon--combat-wild-shape--lvl2','moon--elemental-wild-shape--lvl10']],_spells=[],_inventory=[])
   action(original,{'ability':'wild-shape','formId':'air-elemental','timing':'bonus','seen':True,'mergeEquipment':True});document=api(f'/characters/{original}/export');body=json.loads(document['character']['combat_state_json']);body['classState']['polymorph']=state(sheep)['classState']['polymorph'];body['classState']['sorcerer']['surge']=state(grease)['classState']['sorcerer']['surge'];body['classState']['sorcerer']['surge']['polymorphs']=state(sheep)['classState']['sorcerer']['surge']['polymorphs'];body['classState']['spellSaves']=state(grease)['classState']['spellSaves'];document['character']['combat_state_json']=json.dumps(body);id=api('/characters/import','POST',document)['id'];ids.append(id)
   before=record(id);cast_id=body['classState']['sorcerer']['surge']['areas'][0]['cast']['id'];page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   panel=page.locator('[data-cast-id="%s"]'%cast_id);target=panel.get_by_test_id('spell-save-target-0');ready(target.get_by_role('combobox',name='Save result method' if en else '豁免处理',exact=True)).select_option('failed');click(page,target.get_by_test_id('spell-save-submit'));expect(ready(target.get_by_test_id('spell-save-self-prone'), interact=False)).to_be_visible();assert state(id)['classState']['spellSaves'][0]['targets'][0]['saves'][0]['selfConsequence']=='prone';expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('3');click(page,target.get_by_test_id('spell-save-mark-applied'))
   form=page.get_by_test_id('polymorph-record');ready(form.get_by_test_id('polymorph-dispel-confirm')).check();click(page,form.get_by_test_id('polymorph-dispel'))
   position=panel.get_by_test_id('grease-position-change');click(page,position);click(page,position);ready(target.get_by_role('button',name='Target needs another save' if en else '目标需要再次豁免',exact=True)).click();ready(target.get_by_role('combobox',name='Save result method' if en else '豁免处理',exact=True)).select_option('failed');click(page,target.get_by_test_id('spell-save-submit'));assert state(id)['classState']['spellSaves'][0]['targets'][0]['saves'][-1]['selfConsequence']=='prone-immune';expect(ready(target.get_by_test_id('spell-save-self-prone'), interact=False)).to_contain_text('immune to prone' if en else '免疫倒地');click(page,target.get_by_test_id('spell-save-mark-applied'))
   after=record(id)
   for key in ['current_hp','feature_resources_json','spell_slots_used_json']:assert after[key]==before[key]
   overflow(page);open_all(page,id,en);assert state(id)['classState']['spellSaves'][0]['targets'][0]['saves'][-1]['selfConsequence']=='prone-immune';expect(ready(panel, interact=False)).to_be_visible();overflow(page);page.close()
  browser.close()
 print('PASS Polymorph Grease UI: four bilingual desktop/mobile imported sheep over actual air, failed save causes prone, reversion and next entry immunity, persistence')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
