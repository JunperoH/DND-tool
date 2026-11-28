from combat_navigation import ready
"""No-save visual targets in fog, without a 03 sight source."""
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
    record = api('/characters', 'POST', {'name': '术士行内转换验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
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

def click(page, button):
 with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response: ready(button).click()
 assert response.value.status==200,response.value.text()

def fog_fixture():
 id=create(6,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':6}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','metamagic-1','metamagic-twinned-spell','wild-magic--wild-magic-surge--lvl1']],_rule_choices=[{'choice_id':'choice--core--metamagic--3','option_type':'class_feature','option_id':'metamagic-twinned-spell','owner_type':'class_feature','owner_id':'metamagic-1','class_id':'sorcerer','level':3}],_spells=[{'spell_id':s,'spellcasting_source':'sorcerer'} for s in ['misty-step','magic-missile','haste']],_inventory=[])
 action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[1]});action(id,{'ability':'wild-surge-effect','id':source})
 for result in [63]:
  turn(id);source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[result]});selection={'ability':'wild-surge-effect','id':source}
  if result==63:selection['area']={'location':'Courtyard'}
  action(id,selection)
 return id

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for mode in ['inline','advanced','twin']:
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    print('START',mode,'en' if en else 'zh',width,flush=True)
    id=fog_fixture();page=browser.new_page(viewport={'width':width,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
    spell='haste' if mode=='twin' else 'magic-missile';slot='regular:3' if mode=='twin' else 'regular:1'
    hold=page.get_by_test_id('combat-action-spell:'+spell);panel=hold
    if mode=='advanced':
     ready(hold.get_by_test_id('action-details')).click();panel=page.get_by_role('dialog');ready(panel.get_by_label('Choose spell slot' if en else '选择法术位',exact=True)).select_option(slot)
    else:ready(hold.get_by_test_id('quick-slot')).select_option(slot)
    button=panel.get_by_test_id('cast-action' if mode=='advanced' else 'quick-cast')
    if mode=='twin':
     ready(panel.get_by_test_id('cast-metamagic')).select_option('twinned');controls=panel.get_by_test_id('twin-target-controls')
     for i,name in enumerate(['First','Second']):ready(controls.get_by_label(('Twin target ' if en else '孪生目标 ')+str(i+1),exact=True)).fill(name)
     eligible=controls.get_by_role('checkbox',name='Both distinct creatures meet range, visibility and spell targeting requirements' if en else '两个不同生物都满足射程、可见性及本法术目标条件',exact=True)
    else:
     controls=panel.get_by_test_id('spell-target-controls');ready(controls.get_by_test_id('spell-target-input-0')).fill('Guard');eligible=controls.get_by_test_id('spell-targets-eligible')
    rays=controls.get_by_test_id('sight-fog-ray');expect(rays).to_have_count(2 if mode=='twin' else 1);expect(controls.get_by_test_id('spell-target-sight-0')).to_have_count(0);before=record(id);ready(eligible).check();expect(ready(button, interact=False)).to_be_disabled()
    for i in range(2 if mode=='twin' else 1):
     for relation in ['unknown','observer-inside','target-inside','crosses']:
      ready(rays.nth(i)).select_option(relation);ready(eligible).check();expect(ready(button, interact=False)).to_be_disabled()
     ready(rays.nth(i)).select_option('clear')
    blocks=controls.get_by_test_id('sight-other-obstruction');ready(blocks.last).check();ready(eligible).check();expect(ready(button, interact=False)).to_be_disabled();ready(blocks.last).uncheck();ready(eligible).check();expect(ready(button, interact=False)).to_be_enabled();assert record(id)['revision']==before['revision'];click(page,button)
    saved=state(id)['classState']['spellCasts'][0];assert saved['spellId']==spell
    proofs=saved['twinVisual'] if mode=='twin' else [t['visual'] for t in saved['visualTargets']]
    assert len(proofs)==(2 if mode=='twin' else 1)
    for proof in proofs:assert proof['targetInvisible']==False;assert proof['fog'][0]['relation']=='clear'
    assert not any(s['cast']['id']==saved['id'] for s in state(id)['classState']['spellSaves']);assert used(id)==(3 if mode=='twin' else 0)
    open_all(page,id,en);receipt=page.get_by_test_id('twin-visual-evidence' if mode=='twin' else 'spell-visual-targets-receipt');ready(receipt.first, interact=False);expect(receipt).to_have_count(2 if mode=='twin' else 1);overflow(page);assert not errors,errors;page.close();print('PASS no-save case',mode,en,width,flush=True)
  browser.close()
 print('PASS no-save fog target UI without 03: inline/advanced/twin x zh/en x 1440/390, required controls, unknown/blocked/other obstruction, atomic casting and saved evidence')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
