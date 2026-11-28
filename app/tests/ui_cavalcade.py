from combat_navigation import ready
"""Clockwork Cavalcade isolated bilingual UI acceptance."""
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

try:
 import ui_creation_matrix as m
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path=m.browser_executable())
  for en in [False,True]:
   id=create(18,current_hp=20,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':18}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','clockwork-soul--clockwork-cavalcade--lvl18']],_spells=[{'spell_id':'mirror-image','spellcasting_source':'sorcerer'}],_inventory=[])
   for slot in [2,7]:action(id,{'ability':'cast-spell','spellId':'mirror-image','pool':'regular','slotLevel':slot});turn(id)
   for name in ['Bless','High spell']:action(id,{'ability':'apply-self-effect','name':name,'kind':'spell','conditions':[]})
   context=browser.new_context(viewport={'width':390 if en else 1440,'height':1000});context.add_init_script(f"localStorage.setItem('dnd-language','{'en' if en else 'zh'}')");page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));open_all(page,id,en)
   panel=page.get_by_test_id('cavalcade-controls');ready(panel.get_by_test_id('cavalcade-cube')).fill('East from my square');ready(panel.get_by_test_id('cavalcade-self-heal')).fill('40');ready(panel.get_by_test_id('cavalcade-self-inside')).check();ready(panel.get_by_test_id('cavalcade-self-dispel')).check()
   for i,e in enumerate(state(id)['selfEffects']):ready(panel.get_by_test_id('cavalcade-self-level-'+e['id'])).select_option(str([1,7][i]))
   for mirror in state(id)['classState']['sorcerer']['surge']['mirrors']:
    select=panel.get_by_test_id('cavalcade-self-level-mirror:'+mirror['castId']);expect(ready(select, interact=False)).to_have_value(str(mirror['castLevel']));expect(ready(select, interact=False)).to_be_disabled()
   ready(panel.get_by_test_id('cavalcade-add-target')).click();target=panel.get_by_test_id('cavalcade-target');ready(target.get_by_test_id('cavalcade-target-name')).fill('Ally');ready(target.get_by_test_id('cavalcade-target-heal')).fill('61');ready(panel.get_by_test_id('cavalcade-objects')).fill('Door');ready(panel.get_by_test_id('cavalcade-confirm')).check();expect(ready(panel.get_by_test_id('cavalcade-use'), interact=False)).to_be_disabled();ready(target.get_by_test_id('cavalcade-target-heal')).fill('60');ready(target.get_by_test_id('cavalcade-target-dispel')).check();ready(target.get_by_role('button',name='Add existing spell' if en else '添加现存法术',exact=True)).click();ready(target.get_by_test_id('cavalcade-spell-name')).fill('Haste');ready(target.get_by_test_id('cavalcade-spell-level')).select_option('3')
   overflow(page);ready(target).scroll_into_view_if_needed();page.screenshot(path=str(artifacts/('cavalcade-form-en.png' if en else 'cavalcade-form-zh.png')))
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(panel.get_by_test_id('cavalcade-use')).click()
   expect(ready(panel.get_by_test_id('cavalcade-record'), interact=False)).to_contain_text('40');assert record(id)['current_hp']==60;assert [e['name'] for e in state(id)['selfEffects']]==['High spell'];assert used(id)==0
   mirrors=state(id)['classState']['sorcerer']['surge']['mirrors'];assert mirrors[0]['seconds']==54 and mirrors[0].get('ended') is None;assert mirrors[1]['seconds']==0 and mirrors[1]['ended']=='dispelled';expect(ready(panel.get_by_test_id('cavalcade-record'), interact=False)).to_contain_text('Mirror Image' if en else '镜影术')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(panel.get_by_test_id('cavalcade-apply-target')).click()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(panel.get_by_test_id('cavalcade-apply-object')).click()
   page.reload(wait_until='networkidle');ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click();expect(ready(panel.get_by_test_id('cavalcade-cost'), interact=False)).to_contain_text('7');expect(ready(panel.get_by_test_id('cavalcade-record'), interact=False)).to_contain_text('Haste');assert state(id)['classState']['sorcerer']['cavalcade']['records'][0]['targets'][0]['applied'];ready(panel.get_by_test_id('cavalcade-record')).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('cavalcade-en.png' if en else 'cavalcade-zh.png')));assert not errors,errors;context.close()
  browser.close()
 print('PASS Cavalcade UI: bilingual allocation limit, self spell levels, external target and object receipts, actual healing, reload and mobile layout')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
