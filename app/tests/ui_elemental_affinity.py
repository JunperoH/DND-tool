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
   id=create(7,subclass_id='draconic',_classes=[{'class_id':'sorcerer','subclass_id':'draconic','level':7}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','dragon-ancestor','elemental-affinity','spellcasting-sorcerer']],_rule_choices=[{'choice_id':'choice--class-feature--dragon-ancestor--1--1','owner_type':'class_feature','owner_id':'dragon-ancestor','class_id':'sorcerer','level':1,'option_type':'class_feature','option_id':'draconic--option--red-dragon'}],_spells=[{'spell_id':s,'spellcasting_source':'sorcerer'} for s in ['fireball','wall-of-fire']])
   action(id,{'ability':'cast-spell','spellId':'fireball','pool':'regular','slotLevel':3})
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   row=page.get_by_test_id('combat-action-spell:fireball');instance=row.get_by_test_id('spell-roll-instance-0')
   ready(instance.get_by_label('Enter physical dice' if en else '录入实体骰',exact=True)).check()
   ready(instance.get_by_label('Raw damage dice' if en else '伤害原始骰点',exact=True)).fill('1,1,1,1,1,1,1,1')
   ready(instance.get_by_test_id('elemental-affinity-enable')).check();ready(instance.get_by_test_id('elemental-affinity-resist')).check()
   ready(instance.get_by_test_id('spell-roll-damage')).click();expect(ready(instance.get_by_test_id('elemental-affinity-receipt'), interact=False)).to_contain_text('+5')
   assert state(id)['classState']['spellRolls'][-1]['instances'][0]['damage']['total']==13;assert used(id)==1
   ready(instance).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('elemental-affinity-en.png' if en else 'elemental-affinity-zh.png')))
   open_all(page,id,en);expect(ready(row.get_by_test_id('elemental-affinity-receipt'), interact=False)).to_contain_text('+5')
   timer=page.get_by_test_id('elemental-affinity-active');expect(ready(timer, interact=False)).to_contain_text('3600')
   ready(timer.get_by_test_id('affinity-elapsed')).fill('3599');expect(ready(timer.get_by_test_id('affinity-time-advance'), interact=False)).to_be_disabled();ready(timer.get_by_test_id('affinity-time-confirm')).check();ready(timer.get_by_test_id('affinity-time-advance')).click()
   expect(ready(timer, interact=False)).to_contain_text('1 seconds' if en else '1秒')
   ready(timer.get_by_test_id('affinity-elapsed')).fill('1');ready(timer.get_by_test_id('affinity-time-advance')).click();expect(timer).to_have_count(0)
   turn(id);action(id,{'ability':'cast-spell','spellId':'wall-of-fire','pool':'regular','slotLevel':4});open_all(page,id,en)
   manual=page.get_by_test_id('combat-action-spell:wall-of-fire').get_by_test_id('spell-manual-instance-0')
   ready(manual.get_by_label('Target and triggered effect' if en else '目标与触发效果',exact=True)).fill('Ogre entered wall; one damage roll')
   ready(manual.get_by_label('Recorded damage type 1' if en else '记录伤害类型 1',exact=True)).select_option('fire')
   ready(manual.get_by_label('Recorded damage total 1' if en else '记录伤害合计 1',exact=True)).fill('10')
   ready(manual.get_by_label('The effect triggered; these are damage totals before reductions' if en else '该效果已触发，填写的是减免前伤害',exact=True)).check()
   ready(manual.get_by_test_id('elemental-affinity-enable')).check();ready(manual.get_by_test_id('spell-manual-save')).click()
   expect(ready(manual.get_by_test_id('spell-manual-result'), interact=False)).to_contain_text('15');assert used(id)==1
   assert not errors,errors;page.close()
  browser.close()
 print('PASS affinity UI: automatic and manual damage, optional paid resistance, explicit elapsed time, expiry, persistence, Chinese desktop and English mobile')
finally:
 for id in ids[::-1]:api(f'/characters/{id}','DELETE')
