from combat_navigation import ready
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

def submit(page,panel):
 with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):
  ready(panel.get_by_test_id('roll-saving-throw')).click()

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en in [False,True]:
   id=create(6,subclass_id='aberrant-mind',_classes=[{'class_id':'sorcerer','subclass_id':'aberrant-mind','level':6}],_features=[{'feature_id':'aberrant-mind--psychic-defenses--lvl6','name':'Psychic Defenses'}],_spells=[],_inventory=[])
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   panel=page.get_by_test_id('saving-throws');ready(panel.get_by_label('Saving throw ability' if en else '豁免属性',exact=True)).select_option('wis');ready(panel.get_by_test_id('psychic-defense-effect')).select_option('charmed');expect(ready(panel.get_by_test_id('effective-save-mode'), interact=False)).to_contain_text('Advantage' if en else '优势');ready(panel.get_by_label('Enter physical save dice' if en else '录入实体豁免骰',exact=True)).check();ready(panel.get_by_label('Raw d20 (2 dice)' if en else '原始 d20（2 颗）',exact=True)).fill('3 18');submit(page,panel);expect(ready(panel.get_by_test_id('psychic-defense-receipt'), interact=False)).to_be_visible();assert state(id)['history'][0]['psychicDefense']=='charmed'
   ready(panel.get_by_test_id('psychic-defense-effect')).select_option('frightened');ready(panel.get_by_test_id('save-options').locator('select').first).select_option('disadvantage');expect(ready(panel.get_by_test_id('effective-save-mode'), interact=False)).to_contain_text('Normal' if en else '普通');ready(panel.get_by_label('Raw d20 (1 dice)' if en else '原始 d20（1 颗）',exact=True)).fill('8');submit(page,panel);assert state(id)['history'][0]['mode']=='normal';ready(panel.get_by_test_id('psychic-defense-receipt')).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('psychic-defenses-en.png' if en else 'psychic-defenses-zh.png')));assert not errors,errors;page.close()
  browser.close()
 print('PASS Psychic Defenses UI: zh/en desktop/mobile mental-effect selection, advantage/physical dice, disadvantage cancellation and saved receipt')
finally:
 for id in ids: api(f'/characters/{id}','DELETE')
