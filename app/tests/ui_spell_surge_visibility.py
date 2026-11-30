from combat_navigation import ready, close_cast_record, show_history
"""Flexible Casting and created-slot consumers, with an isolated character store."""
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

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
   id=create(6,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':6}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','metamagic-1','metamagic-twinned-spell','wild-magic--wild-magic-surge--lvl1']],_rule_choices=[{'choice_id':'choice--core--metamagic--3','option_type':'class_feature','option_id':'metamagic-twinned-spell','owner_type':'class_feature','owner_id':'metamagic-1','class_id':'sorcerer','level':3}],_spells=[{'spell_id':s,'spellcasting_source':'sorcerer'} for s in ['misty-step','hold-person']],_inventory=[])
   action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[1]});action(id,{'ability':'wild-surge-effect','id':source})
   for result in [63,3]:
    turn(id);source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[result]});selection={'ability':'wild-surge-effect','id':source}
    if result==63:selection['area']={'location':'Courtyard'}
    action(id,selection)
   page=browser.new_page(viewport={'width':width,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   cast_records=[]
   for twin in [False,True]:
    if twin:turn(id);open_all(page,id,en)
    hold=page.get_by_test_id('combat-action-spell:hold-person');ready(hold.get_by_test_id('quick-slot')).select_option('regular:2')
    if twin:
     ready(hold.get_by_test_id('cast-metamagic')).select_option('twinned');controls=hold.get_by_test_id('twin-target-controls')
     for i,name in enumerate(['First','Second']):ready(controls.get_by_label(('Twin target ' if en else '孪生目标 ')+str(i+1),exact=True)).fill(name);ready(controls.get_by_test_id(f'twin-sight-{i}')).check()
     eligible=controls.get_by_role('checkbox',name='Both distinct creatures meet range, visibility and spell targeting requirements' if en else '两个不同生物都满足射程、可见性及本法术目标条件',exact=True)
    else:
     ready(hold.get_by_test_id('spell-use-sight-targets')).check();ready(hold.get_by_test_id('spell-target-input-0')).fill('Guard');ready(hold.get_by_test_id('spell-target-sight-0')).check();controls=hold.get_by_test_id('spell-target-controls');eligible=hold.get_by_test_id('spell-targets-eligible')
    before=record(id);rays=controls.get_by_test_id('sight-fog-ray');expect(rays).to_have_count(2 if twin else 1);ready(eligible).check();expect(ready(hold.get_by_test_id('quick-cast'), interact=False)).to_be_disabled()
    for i in range(2 if twin else 1):
     ready(rays.nth(i)).select_option('crosses');ready(eligible).check();expect(ready(hold.get_by_test_id('quick-cast'), interact=False)).to_be_disabled();ready(rays.nth(i)).select_option('clear')
    blocks=controls.get_by_test_id('sight-other-obstruction');ready(blocks.last).check();ready(eligible).check();expect(ready(hold.get_by_test_id('quick-cast'), interact=False)).to_be_disabled();ready(blocks.last).uncheck();ready(eligible).check();expect(ready(hold.get_by_test_id('quick-cast'), interact=False)).to_be_enabled();assert record(id)['revision']==before['revision']
    click(page,hold.get_by_test_id('quick-cast'));saved=state(id)['classState']['spellCasts'][0];session=next(s for s in state(id)['classState']['spellSaves'] if s['cast']['id']==saved['id']);assert len(session['targets'])==(2 if twin else 1)
    for target in session['targets']:assert target['surgeVisual']['target']==target['name'];assert target['surgeVisual']['fog'][0]['relation']=='clear'
    assert used(id)==(2 if twin else 0)
    cast=page.get_by_test_id('spell-cast-dialog').get_by_test_id('exact-cast-record').filter(visible=True)
    expect(cast).to_have_attribute('data-cast-id',saved['id'])
    expect(cast.get_by_test_id('spell-target-visual-evidence')).to_have_count(2 if twin else 1)
    cast_records.append((saved['id'],2 if twin else 1))
    overflow(page)
   action(id,{'ability':'wild-surge-time','seconds':60,'elapsedInGame':True})
   open_all(page,id,en);show_history(page)
   cast_name=saved['nameEn' if en else 'name']
   label=('Cast record · ' if en else '施法记录 · ')+cast_name
   recents=page.get_by_test_id('combat-history').get_by_role('button',name=label,exact=True)
   expect(recents).to_have_count(2)
   for index,(cast_id,targets) in enumerate(reversed(cast_records)):
    recents.nth(index).click()
    expect(cast).to_have_attribute('data-cast-id',cast_id)
    expect(cast.get_by_test_id('spell-target-visual-evidence')).to_have_count(targets)
    close_cast_record(page)
   overflow(page);assert not errors,errors;page.close()
  browser.close()
 print('PASS spell/twin 03 fog UI: zh/en 1440/390 independent target evidence, blocked/unknown/other obstruction, actual casting costs and persistent historical records')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
