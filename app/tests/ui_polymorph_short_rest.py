from combat_navigation import ready
"""Polymorph defenses use the current body, using isolated imported nested forms."""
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
  for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
   id=create(20,subclass_id='wild-magic',max_hp=30,current_hp=21,hit_dice_used=4,hit_dice_pools_json=json.dumps({'sorcerer':{'die':6,'total':20,'used':4}}),_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':20}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','sorcerous-restoration','wild-magic--wild-magic-surge--lvl1']],_spells=[{'spell_id':'misty-step','spellcasting_source':'sorcerer'}],_inventory=[])
   runtime(id,{'type':'useFeatureResource','resourceId':'rule:sorcerer:font-of-magic','amount':6})
   action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});surge=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':surge,'rolls':[77]});action(id,{'ability':'wild-surge-effect','id':surge,'polymorph':{'componentsAvailable':True,'shapechanger':False,'rolls':[1]}});pending=state(id)['classState']['sorcerer']['surge']['polymorphs'][0];action(id,{'ability':'wild-surge-polymorph-resolve','castId':pending['cast']['id'],'rollId':pending['save']['id']})
   page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   ready(page.get_by_test_id('hp-amount')).fill('1')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(page.get_by_test_id('take-damage')).click()
   assert response.value.status==200,response.value.text();expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('2')
   rests=page.get_by_test_id('rest-controls');ready(rests.locator(':scope > details > summary')).click();pool=rests.get_by_test_id('hit-dice-polymorph:'+pending['cast']['id']);expect(ready(pool, interact=False)).to_contain_text('Sheep' if en else '绵羊')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(pool.get_by_role('button')).click()
   assert response.value.status==200,response.value.text();expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('3');assert record(id)['current_hp']==21 and record(id)['hit_dice_used']==4
   ready(rests.get_by_test_id('short-rest')).click();expect(ready(rests.get_by_test_id('sorcery-rest-preview'), interact=False)).to_contain_text('4')
   before=record(id)
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(rests.get_by_test_id('confirm-rest')).click()
   assert response.value.status==200,response.value.text();after=record(id)
   assert state(id)['classState'].get('polymorph') is None and after['current_hp']==21 and after['hit_dice_used']==4
   assert json.loads(after['feature_resources_json'])['rule:sorcerer:font-of-magic']['used']==2 and after['spell_slots_used_json']==before['spell_slots_used_json']
   expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('21');overflow(page);page.reload(wait_until='networkidle');expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('21');page.close()
  browser.close()
 print('PASS Polymorph short-rest UI: four actual surge chains, sheep Hit Die healing, original spending preserved, correct Sorcerous Restoration preview and actual recovery, no slot refund, reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
