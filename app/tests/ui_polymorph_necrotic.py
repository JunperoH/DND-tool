from combat_navigation import ready
"""Actual recurring Polymorph and necrotic healing across five body/life states."""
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
    record = api('/characters', 'POST', {'name': '变形术黯蚀治疗验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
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
def cycling(percentile, roll):
 id=create(3,subclass_id='wild-magic',max_hp=30,current_hp=21,_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_spells=[{'spell_id':'misty-step','spellcasting_source':'sorcerer'}],_inventory=[])
 action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[1]});action(id,{'ability':'wild-surge-effect','id':source});turn(id)
 source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[77]});action(id,{'ability':'wild-surge-effect','id':source,'polymorph':{'componentsAvailable':True,'shapechanger':False,'rolls':[1]}});pending=state(id)['classState']['sorcerer']['surge']['polymorphs'][0];action(id,{'ability':'wild-surge-polymorph-resolve','castId':pending['cast']['id'],'rollId':pending['save']['id']});turn(id)
 source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[percentile]});action(id,{'ability':'wild-surge-effect','id':source,'necrotic':{'others':[{'name':'Scene target','feet':10}],'allCreaturesInRange':True,'roll':roll}});return id

def click(page,button):
 with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
 assert response.value.status==200,response.value.text()

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for mode in ['sheep','overflow','dispel','dying','dead']:
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    roll=2 if mode in ['sheep','dispel'] else 5;id=cycling(83 if mode=='sheep' else 84,roll);page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
    panel=page.get_by_test_id('necrotic-result');expect(ready(panel.get_by_test_id('necrotic-heal'), interact=False)).to_be_disabled();click(page,panel.get_by_test_id('necrotic-self'));expect(ready(panel.get_by_test_id('necrotic-self-damage'), interact=False)).to_contain_text(str(roll));expect(ready(panel.get_by_test_id('necrotic-heal'), interact=False)).to_be_disabled()
    if mode=='dispel':
     form=page.get_by_test_id('polymorph-record');ready(form.get_by_test_id('polymorph-dispel-confirm')).check();click(page,form.get_by_test_id('polymorph-dispel'))
    if mode in ['dying','dead']:
     ready(page.get_by_test_id('hp-amount')).fill('19' if mode=='dying' else '49');click(page,page.get_by_test_id('take-damage'));assert record(id)['life_status']==mode
    target=panel.get_by_test_id('necrotic-target-0');expect(ready(target.get_by_test_id('necrotic-target-save'), interact=False)).to_be_disabled();ready(target.get_by_test_id('necrotic-target-confirm')).check();click(page,target.get_by_test_id('necrotic-target-save'))
    before=record(id);click(page,panel.get_by_test_id('necrotic-heal'));after=record(id);receipt=state(id)['classState']['sorcerer']['surge']['necrotic'][0]['healing']
    expected={'sheep':21,'overflow':29,'dispel':25,'dying':10,'dead':0}[mode];assert after['current_hp']==expected and after['life_status']==('dead' if mode=='dead' else 'alive')
    assert receipt['total']==roll*2 and receipt['restored']==(2 if mode=='sheep' else 0 if mode=='dead' else roll*2) and receipt['dead']==(mode=='dead')
    assert after['feature_resources_json']==before['feature_resources_json'] and after['spell_slots_used_json']==before['spell_slots_used_json'];expect(ready(panel.get_by_test_id('necrotic-healed'), interact=False)).to_contain_text(str(receipt['restored']));expect(panel.get_by_test_id('necrotic-heal')).to_have_count(0)
    if mode=='dead':expect(ready(panel.get_by_test_id('necrotic-healed'), interact=False)).to_contain_text('cannot revive' if en else '不能由此复活')
    expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('3' if mode=='sheep' else str(expected));overflow(page);open_all(page,id,en);expect(ready(panel.get_by_test_id('necrotic-healed'), interact=False)).to_be_visible();expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('3' if mode=='sheep' else str(expected));overflow(page);page.close()
  browser.close()
 print('PASS Polymorph necrotic UI: 20 bilingual desktop/mobile flows, five body/life states, actual self damage, complete scene target receipt before healing, cap/overflow/death behavior and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
