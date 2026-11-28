from combat_navigation import ready
"""Dimension Door failure defenses through both actual casting entries."""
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
    record = api('/characters', 'POST', {'name': '星界传送验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
        'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":20}',
        '_classes': [{'class_id': 'sorcerer', 'level': level}],
        '_features': [{'feature_id': feature, 'name': feature} for feature in FEATURES],
        '_spells': [{'spell_id': spell, 'spellcasting_source': 'sorcerer'} for spell in ['thunderwave', 'fire-bolt']],
        '_inventory': [{'equipment_id': 'rapier', 'quantity': 1, 'is_equipped': 1}], **extra})
    ids.append(record['id']); return record['id']

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def runtime(id, body): return api(f'/characters/{id}/actions', 'POST', body)
def action(id, selection):
    return runtime(id, {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def turn(id): action(id, {'ability': 'next-turn'}); action(id, {'ability': 'start-own-turn'})
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
    ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
def overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
try:
 with sync_playwright() as p:
  browser = p.chromium.launch(channel='msedge', headless=True)
  for advanced in [False, True]:
   for mode in ['bastion', 'grave']:
    for en, width in [(False,1440),(True,1440),(False,390),(True,390)]:
     origin = 'clockwork-soul' if mode == 'bastion' else 'shadow-magic'
     feature = 'clockwork-soul--bastion-of-law--lvl6' if mode == 'bastion' else 'shadow-magic--strength-of-the-grave--lvl1'
     id = create(7, current_hp=10 if mode == 'grave' else 100, subclass_id=origin,
       _classes=[{'class_id':'sorcerer','subclass_id':origin,'level':7}],
       _features=[{'feature_id':f,'name':f} for f in ['font-of-magic',feature]],
       _spells=[{'spell_id':s,'spellcasting_source':'sorcerer'} for s in ['invisibility','dimension-door']], _inventory=[])
     action(id, {'ability':'cast-spell','spellId':'invisibility','pool':'regular','slotLevel':2}); turn(id)
     if mode == 'bastion':
      action(id, {'ability':'bastion-of-law','points':3,'target':'self','name':'Self','feet':0}); turn(id)
     page = browser.new_page(viewport={'width':width,'height':1050})
     page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh')); open_all(page,id,en)
     landing = page.get_by_test_id('dimension-door-landing')
     row = landing.locator('xpath=ancestor::*[.//*[@data-testid="quick-cast"]][1]')
     if advanced:
      ready(row.get_by_test_id('action-details')).click(); button = page.get_by_test_id('cast-action')
      section = button.locator('xpath=ancestor::section[1]'); landing = section.get_by_test_id('dimension-door-landing')
      ready(section.get_by_label('Choose spell slot' if en else '选择法术位',exact=True)).select_option(index=1)
     else:
      button = row.get_by_test_id('quick-cast'); ready(row.get_by_test_id('quick-slot')).select_option(index=1)
     ready(landing.get_by_test_id('dimension-to')).fill('Occupied room'); ready(landing.get_by_test_id('dimension-weight')).fill('0')
     ready(landing.get_by_test_id('dimension-occupied')).check()
     ready(landing.get_by_test_id('dimension-dice')).fill('4 4 4 4' if mode == 'grave' else '6 6 6 6')
     if mode == 'bastion':
      ready(landing.get_by_test_id('dimension-bastion')).select_option('2')
      dice = landing.get_by_test_id('dimension-bastion-dice')
      ready(dice).fill('8'); ready(landing.get_by_test_id('dimension-confirm')).check(); expect(ready(button, interact=False)).to_be_disabled()
      dice.press('End'); dice.press('Space'); dice.press('8'); expect(ready(dice, interact=False)).to_have_value('8 8')
     else:
      ready(landing.get_by_test_id('strength-grave-enable')).check()
      ready(landing.get_by_test_id('strength-grave-rolls')).fill('20')
     expect(landing.get_by_test_id('dimension-confirm')).not_to_be_checked()
     ready(landing.get_by_test_id('dimension-confirm')).check()
     with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response: ready(button).click()
     assert response.value.status == 200, response.value.text()
     c = state(id); receipt = c['classState']['spellCasts'][0]['dimensionDoor']; actual = 8 if mode == 'bastion' else 16
     assert receipt['selfDamage'] == actual and receipt['failed'] and not receipt['companionPending']
     assert record(id)['current_hp'] == (92 if mode == 'bastion' else 1)
     assert c['concentration'] == 'invisibility' and len(c['classState']['concentrationChecks']) == 1
     if mode == 'bastion':
      assert c['classState']['sorcerer']['bastion']['remaining'] == 1
      assert json.loads(record(id)['feature_resources_json'])['rule:sorcerer:font-of-magic']['used'] == 3
     else:
      assert c['classState']['sorcerer']['grave']['used']
      expect(ready(landing.get_by_test_id('strength-grave-result'), interact=False)).to_contain_text('21')
     expect(ready(landing.get_by_test_id('dimension-receipt'), interact=False)).to_contain_text(str(actual)); overflow(page)
     landing.screenshot(path=str(artifacts/f'dimension-defense-{mode}-{en}-{width}-{advanced}.png'))
     page.reload(wait_until='networkidle'); ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click()
     expect(ready(page.get_by_test_id('dimension-receipt'), interact=False)).to_contain_text(str(actual)); page.close()
  browser.close()
 print('PASS Dimension Door defenses: Bastion physical dice, Grave survival, real costs/concentration, both casting entries, bilingual desktop/mobile and reload')
finally:
 for id in ids: api(f'/characters/{id}','DELETE')
