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
  for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
   for percentile,spell,seconds in [(13,'confusion',60),(20,'grease',60),(63,'fog-cloud',3600)]:
    id=create(3,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_inventory=[])
    action(id,{'ability':'cast-spell','spellId':'thunderwave','pool':'regular','slotLevel':1});cast_id=state(id)['classState']['sorcerer']['surge']['window']['castId']
    action(id,{'ability':'wild-magic-surge','castId':cast_id,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[percentile]})
    before=record(id)
    page=browser.new_page(viewport={'width':width,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
    controls=page.get_by_test_id('surge-controls');button=controls.get_by_test_id('surge-effect');expect(ready(button, interact=False)).to_be_disabled();ready(controls.get_by_test_id('surge-area-location')).fill('Bridge center')
    if spell=='grease':ready(controls.get_by_test_id('surge-area-standing')).uncheck()
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(button).click()
    area=page.get_by_test_id('surge-area');expect(ready(area.get_by_test_id('surge-area-time'), interact=False)).to_contain_text(str(seconds));expect(ready(area, interact=False)).to_contain_text('Bridge center')
    saved=state(id);effect=saved['classState']['sorcerer']['surge']['areas'][0];assert effect['cast']['spellId']==spell and effect['seconds']==seconds
    assert record(id)['spell_slots_used_json']==before['spell_slots_used_json'];assert record(id)['feature_resources_json']==before['feature_resources_json']
    if spell!='fog-cloud':
     saves=next(s for s in saved['classState']['spellSaves'] if s['cast']['id']==effect['cast']['id']);assert len(saves['targets'])==(0 if spell=='grease' else 1)
     panel=page.locator('[data-cast-id="%s"]'%effect['cast']['id']);expect(panel.get_by_test_id('surge-spell-source')).not_to_contain_text('Fireball');expect(ready(panel, interact=False)).to_be_visible()
    if spell!='fog-cloud':
     if spell=='grease':
      ready(panel.get_by_text('Add another affected target' if en else '添加其他受影响目标',exact=True)).click();ready(panel.get_by_label('New target name' if en else '新目标姓名',exact=True)).fill('Nearby creature');ready(panel.get_by_label('Target is eligible; no additional Metamagic' if en else '目标符合本次法术条件，不追加超魔',exact=True)).check()
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(panel.get_by_role('button',name='Add target record' if en else '添加目标记录',exact=True)).click()
     target=panel.get_by_test_id('spell-save-target-0')
     ready(target.get_by_role('combobox',name='Save result method' if en else '豁免处理',exact=True)).select_option('failed')
     with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(target.get_by_test_id('spell-save-submit')).click()
     with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(target.get_by_test_id('spell-save-mark-applied')).click()
     again=target.get_by_role('button',name='Target needs another save' if en else '目标需要再次豁免',exact=True);expect(again).to_have_count(0 if spell=='confusion' else 1)
     if spell=='grease':
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(panel.get_by_test_id('grease-add-self')).click()
      own=panel.get_by_test_id('spell-save-target-1');ready(own.get_by_role('combobox',name='Save result method' if en else '豁免处理',exact=True)).select_option('failed')
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(own.get_by_test_id('spell-save-submit')).click()
      expect(ready(own.get_by_test_id('spell-save-self-prone'), interact=False)).to_be_visible();assert any('prone' in e['conditions'] for e in state(id)['selfEffects'])
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(own.get_by_test_id('spell-save-mark-applied')).click()
      repeat_self=own.get_by_role('button',name='Target needs another save' if en else '目标需要再次豁免',exact=True);expect(repeat_self).to_have_count(0)
      controls_self=panel.get_by_test_id('grease-self-controls');expect(ready(controls_self.get_by_test_id('grease-pending'), interact=False)).to_contain_text('0')
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(controls_self.get_by_test_id('grease-position-change')).click()
      expect(ready(controls_self.get_by_test_id('grease-self-position'), interact=False)).to_contain_text('outside' if en else '区域外')
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(controls_self.get_by_test_id('grease-position-change')).click()
      expect(ready(controls_self.get_by_test_id('grease-pending'), interact=False)).to_contain_text('1');ready(repeat_self).click()
      ready(own.get_by_role('combobox',name='Save result method' if en else '豁免处理',exact=True)).select_option('passed')
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(own.get_by_test_id('spell-save-submit')).click()
      expect(ready(own.get_by_test_id('grease-save-trigger'), interact=False)).to_contain_text('Entered area' if en else '进入区域')
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(own.get_by_test_id('spell-save-mark-applied')).click()
      expect(repeat_self).to_have_count(0);expect(ready(controls_self.get_by_test_id('grease-pending'), interact=False)).to_contain_text('0')


     if spell=='confusion':
      expect(ready(target.get_by_test_id('confusion-roll'), interact=False)).to_be_disabled();turn(id);open_all(page,id,en)
      behavior=target.get_by_test_id('confusion-turns');ready(behavior.get_by_test_id('confusion-d10')).fill('1');ready(behavior.get_by_test_id('confusion-direction')).fill('4');ready(behavior.get_by_test_id('confusion-confirm')).check()
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(behavior.get_by_test_id('confusion-roll')).click()
      expect(ready(behavior.get_by_test_id('confusion-receipt'), interact=False)).to_contain_text('d10=1');expect(ready(behavior.get_by_test_id('confusion-receipt'), interact=False)).to_contain_text('Southeast' if en else '东南');expect(ready(behavior.get_by_test_id('confusion-roll'), interact=False)).to_be_disabled()
      expect(ready(behavior.get_by_test_id('confusion-apply'), interact=False)).to_be_disabled();movement=behavior.get_by_test_id('confusion-movement')
      for field,value in [('feet','15'),('cost','30'),('route','Southeast through mud'),('basis','Walking speed 30; difficult terrain')]:ready(movement.get_by_test_id('confusion-move-'+field)).fill(value)
      expect(ready(movement.get_by_test_id('confusion-move-budget'), interact=False)).to_have_value('30')
      expect(movement.get_by_test_id('confusion-move-budget')).to_have_attribute('readonly','')
      ready(movement.get_by_test_id('confusion-move-locomotion')).select_option('fly')
      expect(ready(movement.get_by_test_id('confusion-move-save'), interact=False)).to_be_disabled()
      ready(movement.get_by_test_id('confusion-move-locomotion')).select_option('walk')
      movement.screenshot(path=str(artifacts/f'confusion-movement-{en}-{width}.png'))
      ready(movement.get_by_test_id('confusion-move-confirm')).check()
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(movement.get_by_test_id('confusion-move-save')).click()
      expect(ready(movement.get_by_test_id('confusion-movement-receipt'), interact=False)).to_contain_text('15 ft');expect(ready(movement.get_by_test_id('confusion-movement-receipt'), interact=False)).to_contain_text('30 ft');assert state(id)['classState']['movement']['spent']==30

      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(behavior.get_by_test_id('confusion-apply')).click()
      expect(ready(behavior.get_by_test_id('confusion-roll'), interact=False)).to_be_disabled();turn(id);open_all(page,id,en)
      ready(behavior.get_by_test_id('confusion-d10')).fill('7');ready(behavior.get_by_test_id('confusion-candidates')).fill('Near A\nNear B');ready(behavior.get_by_test_id('confusion-confirm')).check()
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(behavior.get_by_test_id('confusion-roll')).click()
      expect(ready(behavior.get_by_test_id('confusion-receipt').first, interact=False)).to_contain_text('Near');expect(behavior.get_by_test_id('confusion-receipt')).to_have_count(2)
      expect(ready(behavior.get_by_test_id('confusion-apply'), interact=False)).to_be_disabled()
      attack=behavior.get_by_test_id('confusion-attack');ready(attack.get_by_test_id('confusion-attack-dice')).fill('20');ready(attack.get_by_test_id('confusion-attack-reach')).check()
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(attack.get_by_test_id('confusion-attack-roll')).click()
      expect(ready(attack.get_by_test_id('confusion-attack-total'), interact=False)).to_be_visible();expect(attack.get_by_test_id('confusion-attack-roll')).to_have_count(0)
      ready(attack.get_by_test_id('confusion-attack-hit')).check()
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(attack.get_by_test_id('confusion-attack-damage')).click()
      expect(ready(attack.get_by_test_id('confusion-damage-total'), interact=False)).to_be_visible()

      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(behavior.get_by_test_id('confusion-apply')).click()
      expect(again).to_have_count(0);expect(ready(target.get_by_test_id('spell-save-turn-wait'), interact=False)).to_be_visible();action(id,{'ability':'next-turn'});open_all(page,id,en);expect(again).to_have_count(1)
      ready(again).click();ready(target.get_by_role('combobox',name='Save result method' if en else '豁免处理',exact=True)).select_option('passed')
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(target.get_by_test_id('spell-save-submit')).click()
      with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(target.get_by_test_id('spell-save-mark-applied')).click()
      expect(again).to_have_count(0);expect(ready(target.get_by_test_id('spell-save-effect-ended'), interact=False)).to_be_visible();expect(behavior.get_by_test_id('confusion-roll')).to_have_count(0);expect(behavior.get_by_test_id('confusion-receipt')).to_have_count(2)
    open_all(page,id,en);ready(area).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('surge-area-'+spell+('-en-' if en else '-zh-')+str(width)+'.png')))
    if spell=='fog-cloud':
     ready(area.locator('details').last.locator('summary')).click();ready(area.get_by_test_id('surge-area-end-reason')).select_option('wind');ready(area.get_by_test_id('surge-area-wind')).fill('9');ready(area.get_by_test_id('surge-area-note')).fill('Wind dispersed the fog');ready(area.get_by_test_id('surge-area-confirm')).check();expect(ready(area.get_by_test_id('surge-area-end'), interact=False)).to_be_disabled();ready(area.get_by_test_id('surge-area-wind')).fill('10');ready(area.get_by_test_id('surge-area-confirm')).check()
     with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(area.get_by_test_id('surge-area-end')).click()
     expect(ready(area.get_by_test_id('surge-area-ended'), interact=False)).to_contain_text('Wind dispersed')
    else:
     with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(area.get_by_test_id('surge-area-advance')).click()
     assert response.value.status==200,response.value.text()
    assert state(id)['classState']['sorcerer']['surge']['areas'][0]['seconds']==0
    if spell=='grease':assert any('prone' in e['conditions'] for e in state(id)['selfEffects'])
    open_all(page,id,en);expect(area.get_by_test_id('surge-area-advance')).to_have_count(0)
    if spell!='fog-cloud':expect(again).to_have_count(0);expect(ready(target.get_by_test_id('spell-save-effect-ended'), interact=False)).to_be_visible()
    assert not errors,errors;page.close()
  browser.close()
 print('PASS surge areas UI: three fixed-location spells, no extra fees, empty ground area, source labels, timers, wind gate, refresh and bilingual mobile layout')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
