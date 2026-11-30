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
   id=create(18,subclass_id='draconic',_classes=[{'class_id':'sorcerer','subclass_id':'draconic','level':18}],_features=[{'feature_id':f,'name':f} for f in ['draconic-presence','font-of-magic']])
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1100});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   panel=page.get_by_test_id('draconic-presence-panel');ready(panel.get_by_test_id('presence-mode')).select_option('fear');ready(panel.get_by_test_id('presence-start')).click()
   expect(ready(panel.get_by_test_id('presence-status'), interact=False)).to_contain_text('19');assert used(id)==5
   ready(panel.get_by_test_id('presence-name')).fill('Ogre');ready(panel.get_by_test_id('presence-add')).click();expect(panel.get_by_test_id('presence-target').locator('option')).to_have_count(2)
   tid=state(id)['classState']['sorcerer']['presence']['targets'][0]['id'];ready(panel.get_by_test_id('presence-target')).select_option(tid)
   ready(panel.get_by_test_id('presence-input-mode')).select_option('total');ready(panel.get_by_test_id('presence-total')).fill('18');expect(ready(panel.get_by_test_id('presence-save'), interact=False)).to_be_disabled();ready(panel.get_by_test_id('presence-confirm')).check();ready(panel.get_by_test_id('presence-save')).click()
   expect(ready(panel.get_by_test_id('presence-target-status'), interact=False)).to_contain_text('Frightened' if en else '恐慌')
   ready(panel.get_by_test_id('presence-total')).fill('19');ready(panel.get_by_test_id('presence-confirm')).check();ready(panel.get_by_test_id('presence-save')).click();expect(ready(panel.get_by_test_id('presence-target-status'), interact=False)).to_contain_text('86400');expect(ready(panel.get_by_test_id('presence-save'), interact=False)).to_be_disabled()
   ready(panel).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('draconic-presence-en.png' if en else 'draconic-presence-zh.png')))
   ready(panel.get_by_test_id('presence-seconds')).fill('60');ready(panel.get_by_test_id('presence-elapsed')).check();ready(panel.get_by_test_id('presence-time')).click();expect(ready(panel.get_by_test_id('presence-status'), interact=False)).to_contain_text('ended' if en else '结束')
   open_all(page,id,en);ready(panel.get_by_test_id('presence-target')).select_option(tid);expect(ready(panel.get_by_test_id('presence-target-status'), interact=False)).to_contain_text('86340')
   turn(id);open_all(page,id,en);ready(panel.get_by_test_id('presence-start')).click();expect(ready(panel.get_by_test_id('presence-status'), interact=False)).to_contain_text('19')
   ready(panel.get_by_test_id('presence-name')).fill('Rolled guard');ready(panel.get_by_test_id('presence-add')).click();expect(panel.get_by_test_id('presence-target').locator('option')).to_have_count(3)
   rid=state(id)['classState']['sorcerer']['presence']['targets'][1]['id'];ready(panel.get_by_test_id('presence-target')).select_option(rid)
   ready(panel.get_by_test_id('presence-input-mode')).select_option('auto');ready(panel.get_by_test_id('presence-advantage')).check();ready(panel.get_by_test_id('presence-bonus')).fill('-5');ready(panel.get_by_test_id('presence-confirm')).check()
   before=record(id);button=panel.get_by_test_id('presence-save')
   with action_dice(page,[2]), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as rejected:
    ready(button).click()
   assert rejected.value.status==400,rejected.value.text()
   assert record(id)['revision']==before['revision']
   ready(panel.get_by_test_id('presence-note')).fill('Wisdom adjustment')
   with action_dice(page,[2,19]):
    ready(button).click()
   expect(ready(panel.get_by_test_id('presence-roll-receipt'), interact=False)).to_contain_text('[2, 19]');expect(ready(panel.get_by_test_id('presence-roll-receipt'), interact=False)).to_contain_text('= 14')
   ready(panel.get_by_test_id('presence-roll-receipt')).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('draconic-presence-roll-en.png' if en else 'draconic-presence-roll-zh.png')))
   open_all(page,id,en);ready(panel.get_by_test_id('presence-target')).select_option(rid);expect(ready(panel.get_by_test_id('presence-roll-receipt'), interact=False)).to_contain_text('Wisdom adjustment')
   ready(panel.get_by_test_id('presence-bonus')).fill('-100');ready(panel.get_by_test_id('presence-confirm')).check();ready(panel.get_by_test_id('presence-save')).click();expect(ready(panel.get_by_test_id('presence-roll-receipt'), interact=False)).to_contain_text('modifier -100' if en else '修正 -100')
   saves=state(id)['classState']['sorcerer']['presence']['targets'][1]['saves'];assert len(saves)==2 and saves[1]['roll']['manualDice']==False
   assert not errors,errors;page.close()
  browser.close()
 print('PASS Draconic Presence UI: zh/en, desktop/mobile, action, points, target, save gate, fear, success immunity, expiry and refresh')
finally:
 for id in ids: api(f'/characters/{id}','DELETE')
