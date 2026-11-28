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

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en in [False,True]:
   id=create(1,subclass_id='shadow-magic',_classes=[{'class_id':'sorcerer','subclass_id':'shadow-magic','level':1}],_features=[{'feature_id':'shadow-magic--eyes-of-the-dark--lvl1','name':'Eyes of the Dark'}],_spells=[],_inventory=[])
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'))
   page.goto(f'{UI}/characters/{id}',wait_until='networkidle')
   ready(page.get_by_role('tab',name='Abilities' if en else '能力',exact=True)).click()
   label=page.get_by_text('Darkvision 120 ft (Eyes of the Dark)' if en else '黑暗视觉 120 尺（黑暗之眼）',exact=True)
   expect(ready(label, interact=False)).to_be_visible();ready(label).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('shadow-vision-en.png' if en else 'shadow-vision-zh.png')))
   page.reload(wait_until='networkidle');ready(page.get_by_role('tab',name='Abilities' if en else '能力',exact=True)).click();expect(ready(label, interact=False)).to_be_visible();assert not errors,errors
   caster=create(3,subclass_id='shadow-magic',_classes=[{'class_id':'sorcerer','subclass_id':'shadow-magic','level':3}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','shadow-magic--eyes-of-the-dark--lvl1']],_spells=[],_inventory=[],spell_slots_total_json='[4,2]')
   open_all(page,caster,en);row=page.get_by_test_id('combat-action-spell:darkness');ready(row.get_by_test_id('quick-slot')).select_option('shadow:darkness');ready(row.get_by_test_id('quick-cast')).click()
   sight=row.get_by_test_id('shadow-darkness-sight');expect(ready(sight, interact=False)).to_contain_text('600');expect(ready(row.get_by_test_id('shadow-darkness-receipt'), interact=False)).to_contain_text('2');assert used(caster)==2
   open_all(page,caster,en);expect(ready(sight, interact=False)).to_contain_text('600');ready(row.get_by_test_id('shadow-darkness-seconds')).fill('600');ready(row.get_by_test_id('shadow-darkness-elapsed')).check();ready(row.get_by_test_id('shadow-darkness-time')).click();expect(ready(sight, interact=False)).to_contain_text('No active' if en else '当前没有')
   turn(caster);open_all(page,caster,en);ready(row.get_by_test_id('quick-slot')).select_option('regular:2');ready(row.get_by_test_id('quick-cast')).click();expect(ready(sight, interact=False)).to_contain_text('No active' if en else '当前没有');assert used(caster)==2;assert json.loads(record(caster)['spell_slots_used_json'])[1]==1
   ready(row).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('shadow-darkness-en.png' if en else 'shadow-darkness-zh.png')));assert not errors,errors;page.close()
  browser.close()
 print('PASS shadow UI: zh/en desktop/mobile vision; derived Darkness, sorcery vs slot payment, active sight, refresh and expiry')
finally:
 for id in ids: api(f'/characters/{id}','DELETE')
