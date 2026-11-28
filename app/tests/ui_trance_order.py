from combat_navigation import ready, show_history, show_initiative
"""Psionic Spells level-up replacement in an isolated character store."""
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
   id=create(14,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':14}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','clockwork-soul--trance-of-order--lvl14']],_spells=[{'spell_id':'fire-bolt','spellcasting_source':'sorcerer'}],_inventory=[])
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en);panel=page.get_by_test_id('trance-controls')
   ready(panel.get_by_test_id('trance-start')).click();expect(ready(panel.get_by_test_id('trance-status'), interact=False)).to_contain_text('60');expect(ready(panel.get_by_test_id('trance-start'), interact=False)).to_be_disabled();assert used(id)==0
   action(id,{'ability':'cast-spell','spellId':'fire-bolt'});open_all(page,id,en);show_history(page)
   page.get_by_role('button', name='Cast record · Fire Bolt' if en else '施法记录 · 火焰箭', exact=True).click()
   cast = page.get_by_test_id('spell-cast-dialog');spell = cast.get_by_test_id('spell-roll-session')
   ready(spell.get_by_label('Attack target' if en else '攻击目标',exact=True)).fill('Guard');ready(spell.get_by_label('Enter physical dice' if en else '录入实体骰',exact=True)).check();ready(spell.get_by_label('Raw attack dice' if en else '命中原始骰点',exact=True)).fill('1')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(spell.get_by_test_id('spell-roll-attack')).click()
   expect(ready(spell.get_by_test_id('spell-trance-receipt'), interact=False)).to_be_visible();expect(ready(spell.get_by_test_id('spell-attack-result'), interact=False)).to_contain_text('20');expect(ready(spell.get_by_test_id('spell-outcome-hit'), interact=False)).to_be_visible();assert state(id)['classState']['spellRolls'][-1]['instances'][0]['attack']['dice']==[1]
   cast.get_by_role('button', name='Close cast resolution' if en else '关闭施法结算', exact=True).click()
   form=page.get_by_test_id('ability-check-form');ready(form.get_by_label('Check to make' if en else '检定项目',exact=True)).select_option('cha');ready(form.get_by_label('Enter physical check dice' if en else '录入本次实体骰',exact=True)).check();ready(form.get_by_label('Raw d20 results (1 dice)' if en else '原始 d20 点数（1 颗）',exact=True)).fill('1')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(form.get_by_test_id('roll-ability-check')).click()
   assert state(id)['classState']['abilityChecks'][-1]['original']['total']==15;assert state(id)['classState']['abilityChecks'][-1]['original']['dice']==[1]
   saves=page.get_by_test_id('saving-throws');ready(saves.get_by_label('Saving throw ability' if en else '豁免属性',exact=True)).select_option('cha');ready(saves.get_by_label('Enter physical save dice' if en else '录入实体豁免骰',exact=True)).check();ready(saves.get_by_label('Raw d20 (1 dice)' if en else '原始 d20（1 颗）',exact=True)).fill('1')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(saves.get_by_test_id('roll-saving-throw')).click()
   assert state(id)['history'][0]['d20Minimum']==10;assert state(id)['history'][0]['total']==20;assert state(id)['history'][0]['rows'][0]['dice']==[1]
   turn(id);open_all(page,id,en);ready(panel.get_by_test_id('trance-start')).click();expect(ready(panel.get_by_test_id('trance-status'), interact=False)).to_contain_text('60');assert used(id)==5
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(panel.get_by_test_id('trance-time')).click()
   expect(ready(panel.get_by_test_id('trance-status'), interact=False)).to_contain_text('0');assert state(id)['classState']['sorcerer']['trance']['remaining']==0;ready(panel).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('trance-en.png' if en else 'trance-zh.png')));assert not errors,errors
   warrior=create(19,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':14},{'class_id':'fighter','level':5}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','clockwork-soul--trance-of-order--lvl14','extra-attack-1']],_spells=[],_inventory=[{'equipment_id':'dagger','quantity':1,'is_equipped':1}]);action(warrior,{'ability':'trance-of-order'});open_all(page,warrior,en)
   weapon=page.get_by_test_id('combat-action-weapon:dagger').get_by_test_id('weapon-controls');ready(weapon.get_by_test_id('weapon-trance-dice')).fill('1')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(weapon.get_by_test_id('quick-attack')).click()
   expect(ready(weapon.get_by_test_id('weapon-trance-receipt'), interact=False)).to_be_visible();assert state(warrior)['history'][0]['rows'][0]['dice']==[1];assert state(warrior)['history'][0]['d20Minimum']==10
   board=page.get_by_test_id('attack-actions');ready(board.get_by_label('Confirm this action is available' if en else '确认本次动作可用',exact=True)).check();ready(board.get_by_test_id('start-attack-action')).click();current=page.get_by_test_id('sequence-current-strike');ready(current.get_by_label('Weapon or preset for this attack' if en else '本击武器或预设',exact=True)).select_option('weapon:dagger');ready(current.get_by_test_id('weapon-trance-dice')).fill('1')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(current.get_by_test_id('quick-attack')).click()
   expect(ready(current.get_by_test_id('weapon-trance-receipt'), interact=False)).to_be_visible();assert state(warrior)['classState']['attacks']['action']['strikes'][0]['natural']==10;ready(current).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('trance-weapon-en.png' if en else 'trance-weapon-zh.png')));assert not errors,errors
   custom=create(14,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':14}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','clockwork-soul--trance-of-order--lvl14']],_spells=[],_inventory=[]);pid=str(uuid.uuid4());preset={'id':pid,'name':'Trance bolt','sourceType':'custom','sourceId':'','category':'action','enabledParts':[],'attack':True,'attackAbility':'cha','attackProficiency':True,'attackBonus':0,'parts':[{'id':'base','name':'Force','count':1,'die':6,'bonus':0,'ability':'none','damageType':'force','optional':False,'enabled':True,'critical':True,'condition':''}]};draft=state(custom);draft['presets']=[preset];api(f'/characters/{custom}','PUT',{'combat_state_json':json.dumps(draft)});action(custom,{'ability':'trance-of-order'});open_all(page,custom,en);controls=page.get_by_test_id('custom-attack-controls');ready(controls.get_by_test_id('custom-attack-target')).fill('Guard');ready(controls.get_by_test_id('custom-attack-raw')).fill('1')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(controls.get_by_test_id('custom-attack-roll')).click()
   expect(ready(controls.get_by_test_id('custom-trance-pending'), interact=False)).to_be_visible();expect(ready(controls.get_by_test_id('custom-attack-outcome'), interact=False)).to_have_value('hit');ready(controls.get_by_test_id('custom-damage-physical')).check();ready(controls.get_by_test_id('custom-damage-raw-base')).fill('4')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(controls.get_by_test_id('custom-resolve-result')).click()
   expect(ready(controls.get_by_test_id('custom-trance-receipt'), interact=False)).to_be_visible();assert state(custom)['classState']['customAttacks'][0]['damage']['total']==4;assert state(custom)['classState']['customAttacks'][0]['dice']==[1];ready(controls).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('trance-custom-en.png' if en else 'trance-custom-zh.png')));assert not errors,errors
   beast=create(16,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':14},{'class_id':'druid','subclass_id':'moon','level':2}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','clockwork-soul--trance-of-order--lvl14','wild-shape-cr-1-4-or-below-no-flying-or-swim-speed','moon--circle-forms--lvl2','moon--combat-wild-shape--lvl2']],_spells=[],_inventory=[]);action(beast,{'ability':'trance-of-order'});action(beast,{'ability':'wild-shape','formId':'brown-bear','timing':'action','seen':True,'mergeEquipment':True});turn(beast);open_all(page,beast,en)
   natural=page.get_by_test_id('natural-actions');expect(ready(natural.get_by_test_id('natural-trance'), interact=False)).to_be_visible();ready(natural.get_by_label('Form attack target' if en else '形态攻击目标',exact=True)).fill('Guard');ready(natural.get_by_role('button',name='Start Multiattack' if en else '开始多重攻击',exact=True)).click();strike=natural.get_by_test_id('natural-strike-0');ready(natural.get_by_label('Physical form attack dice' if en else '形态攻击实体骰',exact=True)).fill('1')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(strike.get_by_role('button',name='Attack +5' if en else '命中 +5',exact=True)).click()
   expect(ready(strike, interact=False)).to_contain_text('d20 = 10');assert state(beast)['history'][0]['rows'][0]['dice']==[1];ready(natural.get_by_label('Physical form attack dice' if en else '形态攻击实体骰',exact=True)).fill('4')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(strike.get_by_role('button',name='Hit damage' if en else '命中伤害',exact=True)).click()
   assert state(beast)['history'][0]['total']==8;ready(natural).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('trance-natural-en.png' if en else 'trance-natural-zh.png')));assert not errors,errors
   dying=create(14,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':14}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','clockwork-soul--trance-of-order--lvl14']],_spells=[],_inventory=[]);action(dying,{'ability':'trance-of-order'});action(dying,{'ability':'receive-damage','amount':100});open_all(page,dying,en)
   death=page.get_by_test_id('favored-death');expect(ready(death.get_by_test_id('death-trance'), interact=False)).to_be_visible();ready(death.get_by_test_id('death-roll-manual')).check();ready(death.get_by_test_id('death-roll-die')).fill('1')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(death.get_by_test_id('death-roll-submit')).click()
   expect(ready(death.get_by_test_id('death-roll-result'), interact=False)).to_contain_text('max(10, 1)');assert api(f'/characters/{dying}')['death_save_successes']==1;assert api(f'/characters/{dying}')['death_save_failures']==0;ready(death).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('trance-death-en.png' if en else 'trance-death-zh.png')));assert not errors,errors
   ready(death.get_by_test_id('death-use-minimum')).uncheck()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(death.get_by_test_id('death-roll-submit')).click()
   assert api(f'/characters/{dying}')['death_save_failures']==2;expect(death.get_by_test_id('death-roll-result')).not_to_contain_text('max(')
   incoming_id=create(14,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':14}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','clockwork-soul--trance-of-order--lvl14']],_spells=[],_inventory=[]);action(incoming_id,{'ability':'trance-of-order'});open_all(page,incoming_id,en)
   incoming=page.get_by_test_id('trance-incoming');ready(incoming.get_by_test_id('incoming-attacker')).fill('Guard');ready(incoming.get_by_test_id('incoming-modifier')).fill('5');ready(incoming.get_by_test_id('incoming-other')).select_option('advantage');expect(ready(incoming.get_by_test_id('incoming-mode'), interact=False)).to_contain_text('1d20');ready(incoming.get_by_test_id('incoming-raw')).fill('1 20');expect(ready(incoming.get_by_test_id('incoming-roll'), interact=False)).to_be_disabled();ready(incoming.get_by_test_id('incoming-raw')).fill('1')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(incoming.get_by_test_id('incoming-roll')).click()
   expect(ready(incoming.get_by_test_id('incoming-result'), interact=False)).to_contain_text('= 6');assert state(incoming_id)['history'][0]['rows'][0]['dice']==[1];assert api(f'/characters/{incoming_id}')['current_hp']==100;assert used(incoming_id)==0
   ready(incoming.get_by_test_id('incoming-other')).select_option('both');expect(ready(incoming.get_by_test_id('incoming-mode'), interact=False)).to_contain_text('2d20');ready(incoming.get_by_test_id('incoming-raw')).fill('1 20')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(incoming.get_by_test_id('incoming-roll')).click()
   expect(ready(incoming.get_by_test_id('incoming-result'), interact=False)).to_contain_text('2d20kl1');assert state(incoming_id)['history'][0]['total']==6;ready(incoming).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('trance-incoming-en.png' if en else 'trance-incoming-zh.png')))
   action(incoming_id,{'ability':'trance-time','seconds':60,'elapsedInGame':True});open_all(page,incoming_id,en);ready(incoming.get_by_test_id('incoming-attacker')).fill('Guard');ready(incoming.get_by_test_id('incoming-modifier')).fill('5');ready(incoming.get_by_test_id('incoming-other')).select_option('advantage');ready(incoming.get_by_test_id('incoming-raw')).fill('1 20')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(incoming.get_by_test_id('incoming-roll')).click()
   expect(ready(incoming.get_by_test_id('incoming-result'), interact=False)).to_contain_text('= 25');assert state(incoming_id)['history'][0]['mode']=='advantage';assert not errors,errors
   initiative_id=create(14,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':14}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic','clockwork-soul--trance-of-order--lvl14']],_spells=[],_inventory=[]);action(initiative_id,{'ability':'trance-of-order'});open_all(page,initiative_id,en)
   initiative=show_initiative(page).get_by_test_id('initiative-controls');expect(ready(initiative.get_by_test_id('initiative-minimum-preview'), interact=False)).to_be_visible();ready(initiative.get_by_test_id('initiative-new-confirm')).check();ready(initiative.get_by_test_id('initiative-mode')).select_option('disadvantage');ready(initiative.get_by_test_id('initiative-raw')).fill('1 9')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(initiative.get_by_test_id('initiative-roll')).click()
   expect(ready(initiative.get_by_test_id('initiative-result'), interact=False)).to_contain_text('12');expect(ready(initiative.get_by_test_id('initiative-minimum-result'), interact=False)).to_be_visible();assert state(initiative_id)['initiative']['encounters'][0]['result']['dice']==[1,9]
   action(initiative_id,{'ability':'trance-time','seconds':60,'elapsedInGame':True});enc=state(initiative_id)['initiative']['encounters'][0];action(initiative_id,{'ability':'close-ability-check','checkId':enc['checkId'],'resolvedOrCancelled':True});open_all(page,initiative_id,en);show_initiative(page);expect(ready(initiative.get_by_test_id('initiative-minimum-result'), interact=False)).to_be_visible();expect(ready(initiative.get_by_test_id('initiative-result'), interact=False)).to_contain_text('12');ready(initiative).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('trance-initiative-en.png' if en else 'trance-initiative-zh.png')));assert not errors,errors;page.close()
  browser.close()
 print('PASS Trance UI: zh/en start/reuse, actual check floor with original die, game time and mobile layout')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
