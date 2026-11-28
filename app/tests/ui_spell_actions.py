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
  browser=p.chromium.launch(channel='msedge',headless=True);seed=create(5)
  for en in [False,True]:
   for advanced in [False,True]:
    grant=str(uuid.uuid4());saved=state(seed);cs=saved['classState'];cs['sorcerer']['surge']={'records':[],'actions':[{'sourceId':grant,'turn':cs['turn'],'expired':False,'used':None}]}
    features=['font-of-magic','metamagic-1','metamagic-quickened-spell','metamagic-subtle-spell']
    picks=[{'choice_id':'choice--core--metamagic--3','option_type':'class_feature','option_id':'metamagic-'+option+'-spell','owner_type':'class_feature','owner_id':'metamagic-1','class_id':'sorcerer','level':3} for option in ['quickened','subtle']]
    id=create(5,_features=[{'feature_id':f,'name':f} for f in features],_rule_choices=picks,combat_state_json=json.dumps(saved))
    page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
    panel=page.get_by_test_id('combat-action-spell:fire-bolt')
    if advanced:ready(panel.get_by_test_id('action-details')).click();panel=page.get_by_role('dialog')
    button=panel.get_by_test_id('cast-action' if advanced else 'quick-cast-cantrip')
    ready(panel.get_by_test_id('spell-wild-action')).select_option(grant);ready(panel.get_by_test_id('cast-metamagic')).select_option('quickened')
    expect(ready(button, interact=False)).to_be_disabled();expect(ready(panel.get_by_test_id('spell-wild-action'), interact=False)).to_be_visible();ready(panel.get_by_test_id('spell-wild-action')).select_option('');expect(ready(button, interact=False)).to_be_enabled()
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(button).click()
    cs=state(id)['classState'];assert cs['attacks']['normalUsed']==False and cs['spellTiming']['bonus']==True and used(id)==2
    assert cs['sorcerer']['surge']['actions'][0]['used'] is None and cs['sorcerer']['surge']['actions'][0]['expired']==True
    open_all(page,id,en);row=page.get_by_test_id('combat-action-spell:fire-bolt');expect(ready(row.get_by_test_id('quick-cast-cantrip'), interact=False)).to_be_enabled()
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(row.get_by_test_id('quick-cast-cantrip')).click()
    expect(ready(row.get_by_test_id('quick-cast-cantrip'), interact=False)).to_be_disabled();assert state(id)['classState']['attacks']['normalUsed']==True
    overflow(page);page.close()
  id=create(5,_spells=[{'spell_id':'mage-hand','spellcasting_source':'sorcerer'}])
  page=browser.new_page(viewport={'width':390,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','en')");open_all(page,id,True)
  ready(page.get_by_test_id('combat-action-spell:mage-hand').get_by_test_id('action-details')).click();dialog=page.get_by_role('dialog')
  expect(ready(dialog.get_by_test_id('spell-wild-action'), interact=False)).to_be_visible()
  with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(dialog.get_by_test_id('cast-action')).click()
  expect(ready(dialog.get_by_test_id('cast-action'), interact=False)).to_be_disabled();cs=state(id)['classState'];assert cs['attacks']['normalUsed']==True and cs['spellCasts'][0]['spellId']=='mage-hand'
  page.screenshot(path=str(artifacts/'mage-hand-advanced-en.png'));overflow(page);open_all(page,id,True);expect(ready(page.get_by_test_id('combat-action-spell:mage-hand').get_by_test_id('quick-cast-cantrip'), interact=False)).to_be_disabled();page.close()
  browser.close()
 print('PASS spell action UI: row/advanced bilingual stale source can be cleared for Quickened, bonus fee, ordinary cantrip afterward and shared action exhaustion')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
