from combat_navigation import ready
"""Actual recurring Polymorph with delayed poison, piercing and lightning receipts."""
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
    record = api('/characters', 'POST', {'name': '变形术延后回执验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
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

def effect(id, percentile, key, choice):
 source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[percentile]});action(id,{'ability':'wild-surge-effect','id':source,key:choice})

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for reverted in [False,True]:
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    id=cycling();effect(id,95,'piercing',{'others':[{'name':'Scene target','feet':30}],'allCreaturesInRange':True});turn(id)
    effect(id,74,'poison',{'candidates':[{'name':'Self','feet':0,'self':True},{'name':'Scene target','feet':60}],'allCreaturesInRange':True,'targetRoll':2,'hoursRoll':2});turn(id)
    effect(id,66 if reverted else 65,'lightning',{'targets':[{'name':'A','feet':10},{'name':'B','feet':20},{'name':'C','feet':30}],'creaturesInRange':True,'rolls':[1,2,3,4]})
    page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
    if reverted:
     form=page.get_by_test_id('polymorph-record');ready(form.get_by_test_id('polymorph-dispel-confirm')).check();click(page,form.get_by_test_id('polymorph-dispel'))
    before=record(id);click(page,page.get_by_test_id('piercing-applied-0'));click(page,page.get_by_test_id('poison-applied'))
    for index in range(3):
     target=page.get_by_test_id('lightning-target-'+str(index));expect(ready(target.get_by_test_id('lightning-save-target'), interact=False)).to_be_disabled()
     if index==0:ready(target.get_by_test_id('lightning-resistant')).check()
     elif index==1:
      ready(target.get_by_test_id('lightning-mode')).select_option('final');ready(target.get_by_test_id('lightning-final-amount')).fill('7');ready(target.get_by_test_id('lightning-confirm-applied')).check();expect(ready(target.get_by_test_id('lightning-save-target'), interact=False)).to_be_disabled();ready(target.get_by_test_id('lightning-adjustment-note')).fill('Scene ward absorbed 3')
     else:ready(target.get_by_test_id('lightning-immune')).check()
     ready(target.get_by_test_id('lightning-confirm-applied')).check();click(page,target.get_by_test_id('lightning-save-target'));expect(ready(target.get_by_test_id('lightning-applied'), interact=False)).to_contain_text(str([5,7,0][index]))
    after=record(id);surge=state(id)['classState']['sorcerer']['surge'];assert [t['finalDamage'] for t in surge['lightning'][0]['targets']]==[5,7,0];assert surge['piercing'][0]['others'][0]['applied'] and surge['poison'][0]['applied']
    for key in ['current_hp','feature_resources_json','spell_slots_used_json']:assert after[key]==before[key]
    expected='21' if reverted else '3';expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text(expected);overflow(page);open_all(page,id,en);expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text(expected)
    ready(page.get_by_test_id('lightning-applied').first, interact=False);expect(page.get_by_test_id('piercing-applied-0')).to_have_count(0);expect(page.get_by_test_id('poison-applied')).to_have_count(0);expect(page.get_by_test_id('lightning-applied')).to_have_count(3);overflow(page);page.close()
  browser.close()
 print('PASS Polymorph delayed receipts UI: 8 bilingual desktop/mobile sheep/reverted flows, piercing/poison confirmations, lightning resistance/final adjustment/immunity, unchanged resources and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
