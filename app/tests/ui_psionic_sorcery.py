from combat_navigation import ready, show_cast_record
"""Telepathic Speech connection lifecycle in an isolated character store."""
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
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en in [False,True]:
   seed=create(6);muted_state=state(seed);muted_state['classState']['sorcerer']['surge']={'records':[],'mute':{'sourceId':str(uuid.uuid4()),'seconds':60}}
   id=create(6,subclass_id='aberrant-mind',_classes=[{'class_id':'sorcerer','subclass_id':'aberrant-mind','level':6}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','aberrant-mind--psionic-spells--lvl1','aberrant-mind--psionic-sorcery--lvl6']],_spells=[],_inventory=[],combat_state_json=json.dumps(muted_state))
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   for feature in ['aberrant-mind--psionic-spells--lvl1','aberrant-mind--psionic-sorcery--lvl6']:
    expect(page.get_by_test_id('combat-action-feature:'+feature).get_by_role('button',name='Add dice' if en else '配置骰组',exact=True)).to_have_count(0)
   assert state(id)['classState']['sorcerer']['surge']['mute']['seconds']==60
   row=page.get_by_test_id('combat-action-spell:arms-of-hadar');ready(row.get_by_test_id('quick-slot')).select_option('regular:1');expect(ready(row.get_by_test_id('quick-cast'), interact=False)).to_be_disabled();ready(row.get_by_test_id('quick-slot')).select_option('psionic:arms-of-hadar');expect(ready(row.get_by_test_id('quick-cast'), interact=False)).to_be_enabled();expect(ready(row.get_by_test_id('psionic-components'), interact=False)).to_be_visible()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(row.get_by_test_id('quick-cast')).click()
   assert used(id)==1;assert state(id)['classState']['spellCasts'][0]['psionicSorcery'];assert all(n==0 for n in json.loads(record(id)['spell_slots_used_json']))
   open_all(page,id,en)
   receipt=show_cast_record(page).get_by_test_id('psionic-cast-receipt')
   expect(receipt).to_contain_text('1');receipt.scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('psionic-cast-en.png' if en else 'psionic-cast-zh.png')));assert not errors,errors
   material=create(9,subclass_id='aberrant-mind',_classes=[{'class_id':'sorcerer','subclass_id':'aberrant-mind','level':9}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','aberrant-mind--psionic-spells--lvl1','aberrant-mind--psionic-sorcery--lvl6']],_spells=[],_inventory=[{'equipment_id':'rations-1-day','quantity':2}])
   api(f'/characters/{material}','PUT',{'level':10,'_classes':[{'class_id':'sorcerer','subclass_id':'aberrant-mind','level':10}]});action(material,{'ability':'psionic-replace','at':10,'slot':'telekinesis','spell':'legend-lore'})
   open_all(page,material,en);row=page.get_by_test_id('combat-action-spell:legend-lore');ready(row.get_by_test_id('quick-slot')).select_option('psionic:legend-lore');expect(ready(row.get_by_test_id('quick-cast'), interact=False)).to_be_disabled();ready(row.get_by_test_id('psionic-material-quantity')).fill('1');expect(ready(row.get_by_test_id('quick-cast'), interact=False)).to_be_disabled();ready(row.get_by_test_id('psionic-material-confirm')).check()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(row.get_by_test_id('quick-cast')).click()
   assert used(material)==5;assert record(material)['inventory'][0]['quantity']==1
   ready(row.get_by_test_id('quick-slot')).select_option('psionic:legend-lore');expect(row.get_by_test_id('psionic-material-confirm')).not_to_be_checked();expect(ready(row.get_by_test_id('psionic-material-quantity'), interact=False)).to_have_value('0')
   open_all(page,material,en);receipt=show_cast_record(page).get_by_test_id('psionic-cast-receipt');expect(ready(receipt, interact=False)).to_contain_text('Consumed' if en else '已消耗');ready(receipt).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('psionic-material-en.png' if en else 'psionic-material-zh.png')));assert not errors,errors;page.close()
  browser.close()
 print('PASS Psionic Sorcery UI: zh/en desktop/mobile point casting, components, no slot payment and refresh')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
