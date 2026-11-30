from combat_navigation import ready
"""Polymorph defenses use the current body, using isolated imported nested forms."""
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
  browser=p.chromium.launch(channel='msedge',headless=True)
  sheep=create(3,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_spells=[{'spell_id':'misty-step','spellcasting_source':'sorcerer'}],_inventory=[])
  action(sheep,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(sheep)['classState']['sorcerer']['surge']['window']['castId'];action(sheep,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});surge=state(sheep)['classState']['sorcerer']['surge']['records'][0]['id'];action(sheep,{'ability':'wild-surge-roll','id':surge,'rolls':[77]});action(sheep,{'ability':'wild-surge-effect','id':surge,'polymorph':{'componentsAvailable':True,'shapechanger':False,'rolls':[1]}});pending=state(sheep)['classState']['sorcerer']['surge']['polymorphs'][0];action(sheep,{'ability':'wild-surge-polymorph-resolve','castId':pending['cast']['id'],'rollId':pending['save']['id']})
  for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
   original=create(6,subclass_id='clockwork-soul',max_hp=30,current_hp=21,temp_hp=2,_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':6}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','clockwork-soul--bastion-of-law--lvl6']],_spells=[],_inventory=[])
   action(original,{'ability':'bastion-of-law','points':3,'target':'self','name':'Self','feet':0,'visible':True})
   exported=api(f'/characters/{original}/export');body=json.loads(exported['character']['combat_state_json']);body['classState']['polymorph']=state(sheep)['classState']['polymorph'];exported['character']['combat_state_json']=json.dumps(body);id=api('/characters/import','POST',exported)['id'];ids.append(id)
   before=record(id);page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   panel=page.get_by_test_id('damage-modifiers');ready(panel.locator(':scope > summary')).click();ready(panel.get_by_label('Damage type' if en else '伤害类型',exact=True)).select_option('fire');ready(panel.get_by_label('Other resistance' if en else '其他抗性',exact=True)).check()
   ready(panel.get_by_test_id('bastion-damage-count')).select_option('2');ready(page.get_by_test_id('hp-amount')).fill('20');button=page.get_by_test_id('take-damage')
   expect(ready(button, interact=False)).to_be_enabled()
   for invalid in [[3],[9,4]]:
    with action_dice(page,invalid,selection_key='bastion'), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:
     ready(button).click()
    assert response.value.status==400,response.value.text()
    assert record(id)['revision']==before['revision']
   with action_dice(page,[3,4],selection_key='bastion'), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:
    ready(button).click()
   assert response.value.status==200,response.value.text()
   after=record(id);c=state(id);assert after['current_hp']==20 and after['temp_hp']==0 and c['classState'].get('polymorph') is None and c['classState']['sorcerer']['bastion']['remaining']==1
   assert after['feature_resources_json']==before['feature_resources_json'] and not c['classState']['reactionUsed'];expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('20');overflow(page)
   page.reload(wait_until='networkidle');expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('20');overflow(page);page.close()
  for form,kind,second in [('air-elemental','poison',0),('air-elemental','slashing',2),('water-elemental','cold',5)]:
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    original=create(10,class_id='druid',subclass_id='moon',_classes=[{'class_id':'druid','subclass_id':'moon','level':10}],_features=[{'feature_id':f,'name':f} for f in ['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed','moon--circle-forms--lvl2','moon--combat-wild-shape--lvl2','moon--elemental-wild-shape--lvl10']],_spells=[],_inventory=[])
    action(original,{'ability':'wild-shape','formId':form,'timing':'bonus','seen':True,'mergeEquipment':True})
    exported=api(f'/characters/{original}/export');body=json.loads(exported['character']['combat_state_json']);hp=body['classState']['druid']['shape']['currentHp'];body['classState']['polymorph']=state(sheep)['classState']['polymorph'];exported['character']['combat_state_json']=json.dumps(body);id=api('/characters/import','POST',exported)['id'];ids.append(id)
    page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
    panel=page.get_by_test_id('damage-modifiers');ready(panel.locator(':scope > summary')).click();ready(panel.get_by_label('Damage type' if en else '伤害类型',exact=True)).select_option(kind);ready(page.get_by_test_id('hp-amount')).fill('5')
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(page.get_by_test_id('take-damage')).click()
    assert response.value.status==200,response.value.text()
    current=state(id)['classState'];assert current.get('polymorph') is None and current['druid']['shape']['currentHp']==hp-2 and not current['druid']['shape'].get('freeze')
    expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text(str(hp-2))
    if kind=='slashing':ready(panel.get_by_label('From a nonmagical weapon (elemental form resistance)' if en else '来自非魔法武器（用于元素形态抗性）',exact=True)).check()
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(page.get_by_test_id('take-damage')).click()
    assert response.value.status==200,response.value.text()
    current=state(id)['classState']['druid']['shape'];assert current['currentHp']==hp-2-second and bool(current.get('freeze'))==(kind=='cold')
    expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text(str(hp-2-second));overflow(page)
    page.reload(wait_until='networkidle');expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text(str(hp-2-second));overflow(page)
    page.get_by_test_id('hp-current').locator('..').screenshot(path=str(artifacts/f'polymorph-defense-{kind}-{en}-{width}.png'));page.close()
  browser.close()
 print('PASS Polymorph defenses UI: 16 bilingual desktop/mobile flows including Bastion input validation and mitigation order, poison/slashing/cold hit sheep then restored elemental, actual HP and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
