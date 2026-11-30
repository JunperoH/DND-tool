from combat_navigation import ready
"""Actual recurring Mirror Image before Polymorph; current body duplicate AC."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
FEATURES = ['font-of-magic', 'flexible-casting-creating-spell-slots', 'flexible-casting-converting-spell-slot', 'sorcerous-restoration', 'tcoe2020--sorcerer-magical-guidance']

from tracked_fixture import action_dice, click_client_die, tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

def create(level=7, **extra):
    record = api('/characters', 'POST', {'name': '变形术镜影验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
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
 source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[percentile]});action(id,{'ability':'wild-surge-effect','id':source});turn(id)
 source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[77]});action(id,{'ability':'wild-surge-effect','id':source,'polymorph':{'componentsAvailable':True,'shapechanger':False,'rolls':[1]}});pending=state(id)['classState']['sorcerer']['surge']['polymorphs'][0];action(id,{'ability':'wild-surge-polymorph-resolve','castId':pending['cast']['id'],'rollId':pending['save']['id']});turn(id)
 return id

def click(page,button):
 with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
 assert response.value.status==200,response.value.text()

def mirror_attack(page,key,roll,redirect=None,bypass='none'):
 panel=page.get_by_test_id('surge-mirror');ready(panel.get_by_test_id('mirror-key')).fill(key);ready(panel.get_by_test_id('mirror-bypass')).select_option(bypass)
 ready(panel.get_by_test_id('mirror-bonus')).fill('0')
 button=ready(panel.get_by_test_id('mirror-roll-attack'))
 click_client_die(button,20,roll)
 expect(button).to_contain_text(str(roll))
 ready(panel.get_by_test_id('mirror-confirm')).check()
 with action_dice(page,redirect,field='redirectRoll'):
  click(page,panel.get_by_test_id('mirror-resolve'))

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for percentile in [85,86]:
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    id=cycling(percentile);page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en);before=record(id)
    mirror_attack(page,'sheep-hit',10,6);mirror=state(id)['classState']['sorcerer']['surge']['mirror'];assert mirror['duplicates']==2 and mirror['attacks'][0]['ac']==10;expect(ready(page.get_by_test_id('mirror-result').first, interact=False)).to_contain_text('AC 10');expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('3')
    mirror_attack(page,'truesight',20,bypass='true-sight');mirror=state(id)['classState']['sorcerer']['surge']['mirror'];assert mirror['duplicates']==2 and not mirror['attacks'][0]['redirected']
    form=page.get_by_test_id('polymorph-record');ready(form.get_by_test_id('polymorph-dispel-confirm')).check();click(page,form.get_by_test_id('polymorph-dispel'));expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('21')
    mirror_attack(page,'original-miss',10,8);mirror=state(id)['classState']['sorcerer']['surge']['mirror'];assert mirror['duplicates']==2 and mirror['attacks'][0]['ac']==12;expect(ready(page.get_by_test_id('mirror-result').first, interact=False)).to_contain_text('AC 12')
    mirror_attack(page,'original-hit',12,8);assert state(id)['classState']['sorcerer']['surge']['mirror']['duplicates']==1
    click(page,page.get_by_test_id('mirror-time'));expect(page.get_by_test_id('mirror-resolve')).to_have_count(0);assert state(id)['classState']['sorcerer']['surge']['mirror']['seconds']==0
    after=record(id)
    for key in ['current_hp','feature_resources_json','spell_slots_used_json']:assert after[key]==before[key]
    overflow(page);open_all(page,id,en);expect(ready(page.get_by_test_id('mirror-result').first, interact=False)).to_be_visible();expect(page.get_by_test_id('mirror-result')).to_have_count(4);expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('21');expect(page.get_by_test_id('mirror-resolve')).to_have_count(0);overflow(page);page.close()
  browser.close()
 print('PASS Polymorph mirror UI: 8 bilingual desktop/mobile actual 85/86 before sheep, duplicate AC 10/12, attacker truesight bypass, reversion, expiry and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
