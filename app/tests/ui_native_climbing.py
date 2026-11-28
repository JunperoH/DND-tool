from combat_navigation import ready
"""Native and walking-speed climbing choices, with an isolated character store."""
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
    record = api('/characters', 'POST', {'name': '困惑混合路线验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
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
 origin=create(3,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_inventory=[])
 action(origin,{'ability':'cast-spell','spellId':'thunderwave','pool':'regular','slotLevel':1});cast=state(origin)['classState']['sorcerer']['surge']['window']['castId']
 action(origin,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(origin)['classState']['sorcerer']['surge']['records'][0]['id']
 action(origin,{'ability':'wild-surge-roll','id':source,'rolls':[45]});action(origin,{'ability':'wild-surge-effect','id':source,'levitate':{'weight':100,'rise':20,'location':'Along wall','spaceConfirmed':True}})
 saved=record(origin)['combat_state_json']
 turn(origin);action(origin,{'ability':'cast-spell','spellId':'thunderwave','pool':'regular','slotLevel':1});cast=state(origin)['classState']['sorcerer']['surge']['window']['castId'];action(origin,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(origin)['classState']['sorcerer']['surge']['records'][0]['id']
 action(origin,{'ability':'wild-surge-roll','id':source,'rolls':[13]});action(origin,{'ability':'wild-surge-effect','id':source,'area':{'location':'Along wall'}});confusion_cast=state(origin)['classState']['sorcerer']['surge']['areas'][0]['cast']['id']
 action(origin,{'ability':'spell-target-save','castId':confusion_cast,'index':0,'number':1,'saveAbility':'wis','result':'failed'});save_id=state(origin)['classState']['spellSaves'][0]['targets'][0]['saves'][0]['id'];action(origin,{'ability':'spell-save-applied','castId':confusion_cast,'index':0,'saveId':save_id});turn(origin)
 action(origin,{'ability':'spell-confusion-turn','castId':confusion_cast,'index':0,'saveId':save_id,'targetTurn':1,'startOfTargetTurn':True,'roll':1,'direction':1,'candidates':[],'allCreaturesInReach':True});confused=record(origin)['combat_state_json']
 panther=next(x['form'] for x in api(f'/characters/{origin}/wild-shape-forms')['forms'] if x['form']['id']=='panther')
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for mode in ['ordinary','aerial','confusion']:
   seed=json.loads(confused if mode=='confusion' else saved)
   seed['classState']['druid']['shape']={'id':str(uuid.uuid4()),'form':panther,'currentHp':panther['maxHp'],'hitDiceUsed':0,'remainingSeconds':3600,'equipment':'merged'}
   if mode=='ordinary':seed['classState']['sorcerer']['surge']['aerial']=[]
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    id=create(3,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}],_inventory=[],combat_state_json=json.dumps(seed))
    page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
    if mode=='ordinary':
     panel=page.get_by_test_id('movement-controls');ready(panel.locator('summary').first).click();ready(panel.get_by_test_id('movement-mode')).select_option('climb');expect(ready(panel.get_by_test_id('movement-remaining'), interact=False)).to_contain_text('40')
     ready(panel.get_by_test_id('movement-feet')).fill('41');ready(panel.get_by_test_id('movement-route')).fill('Along first wall');ready(panel.get_by_test_id('movement-confirm')).check();button=panel.get_by_test_id('movement-save');expect(ready(button, interact=False)).to_be_disabled();ready(panel.get_by_test_id('movement-feet')).fill('40');ready(panel.get_by_test_id('movement-confirm')).check()
    elif mode=='aerial':
     panel=page.get_by_test_id('aerial-result');ready(panel.locator('details summary')).click();ready(panel.get_by_test_id('aerial-location')).fill('Along first wall');ready(panel.get_by_test_id('aerial-support-feet')).fill('41');ready(panel.get_by_test_id('aerial-support-confirm')).check();button=panel.get_by_test_id('aerial-support');expect(ready(button, interact=False)).to_be_disabled();ready(panel.get_by_test_id('aerial-support-feet')).fill('40')
    else:
     panel=page.get_by_test_id('confusion-movement');ready(panel.get_by_test_id('confusion-move-locomotion')).select_option('climb');expect(ready(panel.get_by_test_id('confusion-move-budget'), interact=False)).to_have_value('40');ready(panel.get_by_test_id('confusion-fixed-support')).check()
     for field,value in [('feet','40'),('cost','40'),('route','North along first wall'),('basis','Panther climbing speed 40')]:ready(panel.get_by_test_id('confusion-move-'+field)).fill(value)
     ready(panel.get_by_test_id('confusion-move-confirm')).check();ready(panel.get_by_test_id('confusion-move-add')).click();button=None
    if button is not None:
     with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
     assert response.value.status==200,response.value.text();assert state(id)['classState']['movement']['spent']==40
    ready(panel.get_by_test_id('walking-speed-option')).check()
    if mode=='ordinary':
     expect(ready(panel.get_by_test_id('movement-remaining'), interact=False)).to_contain_text('10');ready(panel.get_by_test_id('movement-feet')).fill('5');ready(panel.get_by_test_id('movement-route')).fill('Along second wall');ready(panel.get_by_test_id('movement-confirm')).check()
    elif mode=='aerial':
     ready(panel.get_by_test_id('aerial-support-feet')).fill('5');ready(panel.get_by_test_id('aerial-location')).fill('Along second wall');ready(panel.get_by_test_id('aerial-support-confirm')).check()
    else:
     expect(ready(panel.get_by_test_id('confusion-move-budget'), interact=False)).to_have_value('10')
     for field,value in [('feet','5'),('cost','10'),('route','North along second wall'),('basis','Walking speed 50, climbing costs two per foot')]:ready(panel.get_by_test_id('confusion-move-'+field)).fill(value)
     ready(panel.get_by_test_id('confusion-move-confirm')).check();button=panel.get_by_test_id('confusion-move-save')
    overflow(page);panel.screenshot(path=str(artifacts/f'native-climb-{mode}-{en}-{width}.png'))
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
    assert response.value.status==200,response.value.text();assert state(id)['classState']['movement']['spent']==50
    page.reload(wait_until='networkidle');assert state(id)['classState']['movement']['spent']==50;overflow(page);page.close()
  browser.close()
 print('PASS native climb UI: 40-ft native allowance then walking fallback at extra cost, ordinary/Levitate/Confusion, bilingual desktop/mobile')
finally:
 for id in reversed(ids):api(f'/characters/{id}','DELETE')
