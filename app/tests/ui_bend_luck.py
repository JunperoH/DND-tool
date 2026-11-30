from combat_navigation import ready, close_cast_record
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

from tracked_fixture import action_dice, tracked_creation_body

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

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en in [False,True]:
   id=create(6,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':6}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','wild-magic--bend-luck--lvl6']],_spells=[],_inventory=[])
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   panel=page.get_by_test_id('bend-luck-controls');ready(panel.get_by_test_id('bend-target')).fill('Guard');ready(panel.get_by_test_id('bend-original')).fill('15');ready(panel.get_by_test_id('bend-visible')).check();ready(panel.get_by_test_id('bend-before')).check()
   with action_dice(page,4,field='roll'):
    ready(panel.get_by_test_id('bend-use')).click()
   expect(ready(panel.get_by_test_id('bend-result'), interact=False)).to_contain_text('19');assert used(id)==2;expect(ready(panel.get_by_test_id('bend-use'), interact=False)).to_be_disabled();ready(panel.get_by_test_id('bend-applied')).click();expect(ready(panel.get_by_test_id('bend-applied'), interact=False)).to_be_disabled();open_all(page,id,en);expect(ready(panel.get_by_test_id('bend-result'), interact=False)).to_contain_text('19')
   turn(id);action(id,{'ability':'next-turn'});open_all(page,id,en);ready(panel.get_by_test_id('bend-target')).fill('Enemy');ready(panel.get_by_test_id('bend-kind')).select_option('saving-throw');ready(panel.get_by_test_id('bend-direction')).select_option('penalty');ready(panel.get_by_test_id('bend-original')).fill('2');ready(panel.get_by_test_id('bend-visible')).check();ready(panel.get_by_test_id('bend-before')).check()
   with action_dice(page,4,field='roll'):
    ready(panel.get_by_test_id('bend-use')).click()
   expect(ready(panel.get_by_test_id('bend-result'), interact=False)).to_contain_text('-2');assert used(id)==4;expect(panel.get_by_test_id('bend-record').locator('option')).to_have_count(2)
   ready(panel.get_by_test_id('bend-result')).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('bend-luck-en.png' if en else 'bend-luck-zh.png')));assert not errors,errors;page.close()
   viewer=create(6,_spells=[{'spell_id':s,'spellcasting_source':'sorcerer'} for s in ['thunderwave','hold-person']],subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':6}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','metamagic-1','metamagic-twinned-spell','wild-magic--bend-luck--lvl6','wild-magic--wild-magic-surge--lvl1']],_rule_choices=[{'choice_id':'choice--core--metamagic--3','option_type':'class_feature','option_id':'metamagic-twinned-spell','owner_type':'class_feature','owner_id':'metamagic-1','class_id':'sorcerer','level':3}],_inventory=[])
   action(viewer,{'ability':'cast-spell','spellId':'thunderwave','pool':'regular','slotLevel':1});cast_id=state(viewer)['classState']['sorcerer']['surge']['window']['castId'];action(viewer,{'ability':'wild-magic-surge','castId':cast_id,'reason':'check','dmRequires':True,'roll':1});source_id=state(viewer)['classState']['sorcerer']['surge']['records'][0]['id'];action(viewer,{'ability':'wild-surge-roll','id':source_id,'rolls':[3]});action(viewer,{'ability':'wild-surge-effect','id':source_id})
   turn(viewer)
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,viewer,en);panel=page.get_by_test_id('bend-luck-controls')
   hold=page.get_by_test_id('combat-action-spell:hold-person');ready(hold.get_by_test_id('quick-slot')).select_option('regular:2');ready(hold.get_by_test_id('spell-use-sight-targets')).check();ready(hold.get_by_test_id('spell-target-input-0')).fill('Invisible guard');ready(hold.get_by_test_id('spell-target-sight-0')).check();expect(ready(hold.get_by_test_id('quick-cast'), interact=False)).to_be_disabled();ready(hold.get_by_test_id('spell-targets-eligible')).check()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(hold.get_by_test_id('quick-cast')).click()
   cast=page.get_by_test_id('spell-cast-dialog')
   expect(cast.get_by_test_id('spell-target-sight-source')).to_be_visible();saved=next(s for s in state(viewer)['classState']['spellSaves'] if s['cast']['spellId']=='hold-person');assert saved['targets'][0]['surgeSightSourceId']==source_id
   turn(viewer);open_all(page,viewer,en);ready(hold.get_by_test_id('quick-slot')).select_option('regular:2')
   ready(hold.get_by_test_id('cast-metamagic')).select_option('twinned');tw=hold.get_by_test_id('twin-target-controls');ready(tw.get_by_label('Twin target 1' if en else '孪生目标 1',exact=True)).fill('Invisible twin');ready(tw.get_by_label('Twin target 2' if en else '孪生目标 2',exact=True)).fill('Visible twin');ready(tw.get_by_test_id('twin-sight-0')).check();expect(ready(hold.get_by_test_id('quick-cast'), interact=False)).to_be_disabled();ready(tw.get_by_role('checkbox',name='Both distinct creatures meet range, visibility and spell targeting requirements' if en else '两个不同生物都满足射程、可见性及本法术目标条件',exact=True)).check()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(hold.get_by_test_id('quick-cast')).click()
   assert state(viewer)['classState']['spellCasts'][0]['twinSightSources']==[source_id,None];expect(cast.get_by_test_id('twin-sight-source')).to_have_count(1);ready(cast.get_by_test_id('twin-sight-source')).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('twin-sight-en.png' if en else 'twin-sight-zh.png')))
   close_cast_record(page)
   ready(panel.get_by_test_id('bend-target')).fill('Invisible guard');ready(panel.get_by_test_id('bend-surge-sight')).check();ready(panel.get_by_test_id('bend-before')).check();expect(ready(panel.get_by_test_id('bend-use'), interact=False)).to_be_disabled();ready(panel.get_by_test_id('bend-visible')).check()
   with action_dice(page,4,field='roll'), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):
    ready(panel.get_by_test_id('bend-use')).click()
   assert state(viewer)['classState']['sorcerer']['bendLuck'][0]['surgeSightSourceId']==source_id;assert used(viewer)==4;expect(ready(panel.get_by_test_id('bend-sight-source'), interact=False)).to_be_visible()
   open_all(page,viewer,en);expect(ready(panel.get_by_test_id('bend-sight-source'), interact=False)).to_be_visible();ready(panel.get_by_test_id('bend-sight-source')).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('bend-surge-sight-en.png' if en else 'bend-surge-sight-zh.png')));page.close()
  browser.close()
 print('PASS Bend Luck UI: zh/en desktop/mobile bonus, penalty off-turn, reaction/SP, applied record, refresh and history')
finally:
 for id in ids: api(f'/characters/{id}','DELETE')
