"""Selected Metamagic travels with a real cast; only isolated characters are used."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
options = ['careful', 'heightened']
features = ['font-of-magic', 'flexible-casting-creating-spell-slots', 'flexible-casting-converting-spell-slot', 'sorcerous-restoration', 'metamagic-1', 'metamagic-2', 'metamagic-3'] + ['metamagic-'+option+'-spell' for option in options]
picks = []
for i, option in enumerate(options):
    level = 3 if i < 2 else 10 if i == 2 else 17
    picks.append({'choice_id': f'choice--core--metamagic--{level}', 'option_type': 'class_feature', 'option_id': 'metamagic-'+option+'-spell', 'owner_type': 'class_feature', 'owner_id': 'metamagic-'+str(1 if i < 2 else 2 if i == 2 else 3), 'class_id': 'sorcerer', 'level': level})

def api(path, method='GET', body=None):
    request = urllib.request.Request(API+path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response: return json.load(response)

def create(level=20, **extra):
    record = api('/characters', 'POST', {'name': '超魔行内施法验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
        'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":12,"wis":10,"cha":20}', '_classes': [{'class_id': 'sorcerer', 'level': level}],
        '_features': [{'feature_id': f, 'name': f} for f in features], '_rule_choices': picks,
        '_spells': [{'spell_id': spell, 'spellcasting_source': 'sorcerer'} for spell in ['dragon-breath','fireball','hold-person','hypnotic-pattern','web','thunderwave','fire-bolt','mage-hand','haste','mage-armor','counterspell','shield','chromatic-orb','cure-wounds', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration']], **extra})
    ids.append(record['id']); return record['id']

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def used(id): return json.loads(record(id)['feature_resources_json'])['rule:sorcerer:font-of-magic']['used']
def last(id): return state(id)['classState']['spellCasts'][0]
def runtime(id, body): return api(f'/characters/{id}/actions', 'POST', body)
def action(id, selection): return runtime(id, {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def turn(id): action(id, {'ability': 'next-turn'}); action(id, {'ability': 'start-own-turn'})
def open_all(page, id):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); page.get_by_role('button', name='全部', exact=True).click()
def row(page, id): return page.get_by_test_id('combat-action-spell:'+id)
def no_overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
def choose(row, option, slot=None):
    row.get_by_test_id('cast-metamagic').select_option(option)
    if slot: row.get_by_test_id('quick-slot').select_option(slot)

def update(id, body):
    request=urllib.request.Request(API+f'/characters/{id}',data=json.dumps(body).encode(),method='PUT',headers={'Content-Type':'application/json','If-Match':str(record(id)['revision'])})
    with urllib.request.urlopen(request) as response: return json.load(response)

def session(id, spell): return next(entry for entry in state(id)['classState']['spellSaves'] if entry['cast']['spellId']==spell)
def save_result(id, spell, index=0): return session(id,spell)['targets'][index]['saves'][-1]
def cast_target(row, option, slot, name):
    choose(row,option,slot)
    expect(row.get_by_test_id('quick-cast')).to_be_disabled()
    row.get_by_test_id('spell-target-input-0').fill(name)
    row.get_by_test_id('spell-targets-eligible').check()

def target_view(row,index=0): return row.get_by_test_id(f'spell-save-target-{index}')

try:
    id,mobile=create(),create()
    illusion=create(_classes=[{'class_id':'sorcerer','level':3},{'class_id':'wizard','level':17}],
        _spells=[{'spell_id':'illusory-dragon','spellcasting_source':'wizard','is_prepared':1}])
    with sync_playwright() as pw:
        exe=next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        page=browser.new_page(viewport={'width':1440,'height':1000}); errors=[]; page.on('pageerror',lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('dnd-language','zh')")
        open_all(page,id)
        fireball=row(page,'fireball'); cast_target(fireball,'careful','regular:3','同伴甲')
        fireball.get_by_role('button',name='添加目标',exact=True).click(); fireball.get_by_test_id('spell-target-input-1').fill('同伴甲')
        expect(fireball.get_by_test_id('quick-cast')).to_be_disabled(); expect(fireball).to_contain_text('每个目标只填写一次')
        fireball.get_by_test_id('spell-target-input-1').fill('同伴乙'); expect(fireball.get_by_test_id('spell-targets-eligible')).not_to_be_checked(); fireball.get_by_test_id('spell-targets-eligible').check(); fireball.get_by_test_id('quick-cast').dblclick()
        target=target_view(fireball); expect(target.get_by_test_id('spell-target-last-save')).to_contain_text('自动成功')
        assert used(id)==1 and len(state(id)['classState']['spellSaves'])==1
        assert json.loads(record(id)['spell_slots_used_json'])[2]==1
        target.get_by_test_id('spell-save-open-damage').click()
        damage=target.get_by_test_id('spell-save-damage-input')
        expect(damage).to_be_visible()
        damage.get_by_role('combobox',name='伤害类型 1',exact=True).select_option('fire'); damage.get_by_role('spinbutton',name='伤害数值 1',exact=True).fill('63')
        damage.get_by_label('抗性',exact=True).check(); damage.get_by_label('易伤',exact=True).check()
        expect(damage.get_by_test_id('spell-save-record-damage')).to_be_disabled()
        damage.get_by_label('确认伤害属于本次豁免，输入方式符合目标规则',exact=True).check()
        damage.get_by_test_id('spell-save-record-damage').dblclick(); expect(target.get_by_test_id('spell-target-damage')).to_contain_text('30')
        assert save_result(id,'fireball')['damage']['total']==30 and record(id)['current_hp']==100 and used(id)==1
        target.get_by_label('目标效果备注',exact=True).fill('火球豁免成功，已按目标抗性处理')
        target.get_by_test_id('spell-save-mark-applied').dblclick(); expect(target).to_contain_text('已在目标卡处理')
        target.scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-saves-careful-desktop.png'))

        turn(id); open_all(page,id); fireball=row(page,'fireball'); target=target_view(fireball)
        expect(target.get_by_role('button',name='目标需要再次豁免',exact=True)).to_have_count(0)
        assert save_result(id,'fireball')['metamagic']=='careful' and save_result(id,'fireball')['result']=='passed'

        hold=row(page,'hold-person'); cast_target(hold,'heightened','regular:2','敌人')
        hold.get_by_test_id('quick-cast').dblclick(); expect(hold.get_by_test_id('spell-save-session')).to_be_visible()
        assert used(id)==4 and session(id,'hold-person')['targets'][0]['saves']==[]
        open_all(page,id); hold=row(page,'hold-person'); target=target_view(hold)
        expect(target.get_by_test_id('spell-save-required-mode')).to_contain_text('首次豁免升阶')
        target.get_by_label('录入实体骰',exact=True).check(); target.get_by_label('2 颗 d20 原始点数',exact=True).fill('19')
        expect(target.get_by_test_id('spell-save-submit')).to_be_disabled()
        target.get_by_label('2 颗 d20 原始点数',exact=True).fill('19, 3'); target.get_by_label('目标豁免加值',exact=True).fill('2')
        target.get_by_test_id('spell-save-submit').dblclick(); expect(target.get_by_test_id('spell-target-last-save')).to_contain_text('5 / DC 19')
        assert used(id)==4 and len(session(id,'hold-person')['targets'][0]['saves'])==1
        expect(target.get_by_test_id('spell-save-open-damage')).to_have_count(0)
        target.get_by_label('目标效果备注',exact=True).fill('定身豁免失败，在目标卡记录麻痹')
        target.get_by_test_id('spell-save-mark-applied').click(); expect(target).to_contain_text('已在目标卡处理')
        update(id,{'custom_ability_scores_json':'{"cha":30}'}); turn(id); open_all(page,id)
        hold=row(page,'hold-person'); target=target_view(hold); target.get_by_role('button',name='目标需要再次豁免',exact=True).click()
        expect(target.get_by_test_id('spell-save-required-mode')).to_contain_text('普通，1d20')
        target.get_by_label('录入实体骰',exact=True).check(); target.get_by_label('1 颗 d20 原始点数',exact=True).fill('17')
        target.get_by_label('目标豁免加值',exact=True).fill('2'); target.get_by_test_id('spell-save-submit').click()
        expect(target.get_by_test_id('spell-target-last-save')).to_contain_text('19 / DC 19')
        assert save_result(id,'hold-person')['metamagic'] is None
        hold.get_by_test_id('spell-save-session').scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-saves-heightened-desktop.png'))

        # The same illusion has separate non-damaging WIS and damaging INT saves.
        open_all(page,illusion); dragon=row(page,'illusory-dragon')
        cast_target(dragon,'heightened','regular:8','幻龙目标')
        dragon.get_by_test_id('quick-cast').click(); target=target_view(dragon)
        target.get_by_label('录入实体骰',exact=True).check(); target.get_by_label('2 颗 d20 原始点数',exact=True).fill('1, 2')
        target.get_by_test_id('spell-save-submit').click(); expect(target.get_by_test_id('spell-target-last-save')).to_contain_text('豁免失败')
        expect(target.get_by_test_id('spell-save-open-damage')).to_have_count(0)
        target.get_by_test_id('spell-save-mark-applied').click(); target.get_by_role('button',name='目标需要再次豁免',exact=True).click()
        target.get_by_role('combobox',name='豁免属性',exact=True).select_option('int')
        target.get_by_label('1 颗 d20 原始点数',exact=True).fill('20')
        target.get_by_test_id('spell-save-submit').click(); expect(target.get_by_test_id('spell-target-last-save')).to_contain_text('豁免成功')
        target.get_by_test_id('spell-save-open-damage').click(); damage=target.get_by_test_id('spell-save-damage-input')
        expect(damage.get_by_role('combobox',name='伤害输入方式',exact=True)).to_have_value('base')
        damage.get_by_role('combobox',name='伤害类型 1',exact=True).select_option('cold')
        damage.get_by_role('spinbutton',name='伤害数值 1',exact=True).fill('25'); damage.get_by_label('抗性',exact=True).check()
        damage.get_by_label('确认伤害属于本次豁免，输入方式符合目标规则',exact=True).check()
        damage.get_by_test_id('spell-save-record-damage').click(); expect(target.get_by_test_id('spell-target-damage')).to_contain_text('6')
        assert used(illusion)==3 and save_result(illusion,'illusory-dragon')['damage']['total']==6
        open_all(page,id)

        # A removed spell remains accessible for bookkeeping, even at zero HP.
        cast_id=session(id,'hold-person')['cast']['id']; update(id,{'_spells':[],'_features':[],'_rule_choices':[]}); runtime(id,{'type':'takeDamage','amount':100}); open_all(page,id)
        orphan=page.locator(f'[data-cast-id="{cast_id}"]'); expect(orphan).to_be_visible()
        orphan.get_by_test_id('spell-save-mark-applied').click(); expect(orphan).to_contain_text('已在目标卡处理')
        orphan.get_by_role('button',name='关闭本次目标记录',exact=True).click(); expect(orphan).to_have_count(0)
        assert record(id)['current_hp']==0

        open_all(page,mobile); page.get_by_role('button',name='Switch to English',exact=True).click(); page.set_viewport_size({'width':390,'height':900})
        hold=row(page,'hold-person'); cast_target(hold,'heightened','regular:2','Enemy')
        hold.get_by_test_id('quick-cast').dblclick(); target=target_view(hold)
        expect(target.get_by_test_id('spell-save-required-mode')).to_contain_text('lowest of 2d20')
        target.get_by_label('Target has advantage',exact=True).check(); expect(target.get_by_test_id('spell-save-required-mode')).to_contain_text('Normal, 1d20')
        target.get_by_label('Enter physical dice',exact=True).check(); target.get_by_label('1 raw d20 results',exact=True).fill('17')
        target.get_by_label('Target save modifier',exact=True).fill('2'); target.get_by_test_id('spell-save-submit').dblclick()
        expect(target.get_by_test_id('spell-target-last-save')).to_contain_text('Save passed')
        assert used(mobile)==3 and save_result(mobile,'hold-person')['mode']=='normal'
        history=page.get_by_test_id('combat-history')
        history.locator(':scope > summary').click()
        expect(history.locator('div > details > summary').first).to_contain_text(' · Saving throw')
        history.locator(':scope > summary').click()
        target.scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-saves-mobile.png')); assert not errors,errors
        browser.close()
    print('Spell saves UI: inline targets, Careful success and typed damage, first-only Heightened physical dice, cancellation, double clicks, frozen DC, removed-source results, zero HP and bilingual 390px passed')
finally:
    for id in ids[::-1]: api(f'/characters/{id}','DELETE')
