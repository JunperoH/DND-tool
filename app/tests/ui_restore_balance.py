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

def api(path, method='GET', body=None):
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
    page.get_by_role('button', name='All' if en else '全部', exact=True).click()
def overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
def rest_preview(page, kind):
    button = page.get_by_test_id(f'{kind}-rest')
    if not button.is_visible(): page.locator('details').filter(has=button).locator('summary').first.click()
    button.click(); expect(page.get_by_test_id('rest-preview')).to_be_visible()

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en in [False,True]:
   id=create(1,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':1}],_features=[{'feature_id':'clockwork-soul--restore-balance--lvl1','name':'Restore Balance'}],_spells=[],_inventory=[])
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en);panel=page.get_by_test_id('balance-controls')
   panel.get_by_test_id('balance-target').fill('Guard');panel.get_by_test_id('balance-context').fill('First longsword attack');panel.get_by_test_id('balance-visible').check();expect(panel.get_by_test_id('balance-use')).to_be_disabled();expect(panel.get_by_test_id('balance-die')).to_have_count(0);panel.get_by_test_id('balance-before').check()
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):panel.get_by_test_id('balance-use').click()
   expect(panel.get_by_test_id('balance-remaining')).to_contain_text('1');panel.get_by_test_id('balance-die').fill('1')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):panel.get_by_test_id('balance-roll').click()
   expect(panel.get_by_test_id('balance-result')).to_have_text('1d20 = 1');expect(panel.get_by_test_id('balance-roll')).to_have_count(0);panel.get_by_test_id('balance-applied').click();expect(panel.get_by_test_id('balance-applied')).to_be_disabled()
   turn(id);open_all(page,id,en);checks=page.get_by_test_id('ability-checks');form=checks.get_by_test_id('ability-check-form');form.get_by_label('Check to make' if en else '检定项目',exact=True).select_option('cha');form.get_by_label('Check mode' if en else '检定方式',exact=True).select_option('disadvantage');form.get_by_test_id('check-restore-balance').check();expect(form.get_by_test_id('ability-check-preview')).to_contain_text('1d20');form.get_by_label('Enter physical check dice' if en else '录入本次实体骰',exact=True).check();form.get_by_label('Raw d20 results (1 dice)' if en else '原始 d20 点数（1 颗）',exact=True).fill('7')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):form.get_by_test_id('roll-ability-check').click()
   expect(checks.get_by_test_id('check-balance-receipt')).to_be_visible();assert state(id)['classState']['abilityChecks'][-1]['original']['total']==12;expect(form.get_by_test_id('check-restore-balance')).not_to_be_checked();open_all(page,id,en);expect(checks.get_by_test_id('check-balance-receipt')).to_be_visible();checks.scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('balance-check-en.png' if en else 'balance-check-zh.png')))
   runtime(id,{'type':'longRest'});open_all(page,id,en);saves=page.get_by_test_id('saving-throws');saves.get_by_label('Saving throw ability' if en else '豁免属性',exact=True).select_option('cha');saves.get_by_test_id('save-options').get_by_role('combobox').first.select_option('disadvantage');saves.get_by_test_id('save-restore-balance').check();expect(saves.get_by_test_id('effective-save-mode')).to_contain_text('Normal' if en else '普通');saves.get_by_label('Enter physical save dice' if en else '录入实体豁免骰',exact=True).check();saves.get_by_label('Raw d20 (1 dice)' if en else '原始 d20（1 颗）',exact=True).fill('8')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):saves.get_by_test_id('roll-saving-throw').click()
   expect(saves.get_by_test_id('save-balance-receipt')).to_be_visible();assert state(id)['history'][0]['total']==15;expect(saves.get_by_test_id('save-restore-balance')).not_to_be_checked();open_all(page,id,en);expect(saves.get_by_test_id('save-balance-receipt')).to_be_visible();saves.scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('balance-save-en.png' if en else 'balance-save-zh.png')))
   focus_id=create(5,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':5}],_features=[{'feature_id':f,'name':f} for f in ['clockwork-soul--restore-balance--lvl1','war-caster']],_spells=[{'spell_id':'darkness','spellcasting_source':'sorcerer'}],_inventory=[]);action(focus_id,{'ability':'cast-spell','spellId':'darkness','pool':'regular','slotLevel':2});action(focus_id,{'ability':'receive-damage','amount':10});open_all(page,focus_id,en);focus=page.get_by_test_id('concentration-check');expect(focus.get_by_test_id('concentration-mode-preview')).to_contain_text('2d20');focus.get_by_test_id('concentration-restore-balance').check();expect(focus.get_by_test_id('concentration-mode-preview')).to_contain_text('1d20');focus.get_by_test_id('concentration-manual').check();focus.get_by_test_id('concentration-dice').fill('20')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):focus.get_by_test_id('roll-concentration-save').click()
   expect(focus.get_by_test_id('concentration-balance-receipt')).to_be_visible();assert state(focus_id)['classState']['concentrationChecks'][-1]['status']=='passed';open_all(page,focus_id,en);expect(focus.get_by_test_id('concentration-balance-receipt')).to_be_visible();focus.scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('balance-focus-en.png' if en else 'balance-focus-zh.png')))
   caster=create(5,subclass_id='clockwork-soul',_classes=[{'class_id':'sorcerer','subclass_id':'clockwork-soul','level':5}],_features=[{'feature_id':'clockwork-soul--restore-balance--lvl1','name':'Restore Balance'}],_spells=[{'spell_id':'scorching-ray','spellcasting_source':'sorcerer'}],_inventory=[]);action(caster,{'ability':'cast-spell','spellId':'scorching-ray','pool':'regular','slotLevel':2});open_all(page,caster,en);attack=page.get_by_test_id('spell-roll-instance-0');attack.get_by_label('Enter physical dice' if en else '录入实体骰',exact=True).check();attack.get_by_label('Attack target' if en else '攻击目标',exact=True).fill('Guard');attack.get_by_label('Attack mode' if en else '攻击方式',exact=True).select_option('disadvantage');attack.get_by_test_id('spell-restore-balance').check();attack.get_by_label('Raw attack dice' if en else '命中原始骰点',exact=True).fill('20')
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):attack.get_by_test_id('spell-roll-attack').click()
   expect(attack.get_by_test_id('spell-balance-receipt')).to_be_visible();assert state(caster)['classState']['spellRolls'][-1]['instances'][0]['outcome']=='critical';open_all(page,caster,en);expect(attack.get_by_test_id('spell-balance-receipt')).to_be_visible();attack.scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('balance-attack-en.png' if en else 'balance-attack-zh.png')));assert not errors,errors;page.close()
  browser.close()
 print('PASS Restore Balance UI: zh/en desktop/mobile pre-roll consent, one d20, no reroll, applied and refresh')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
