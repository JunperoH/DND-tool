from combat_navigation import ready, show_cast_record, show_history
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

from tracked_fixture import action_dice, tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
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
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_role('button', name='全部', exact=True)).click()
def row(page, id): return page.get_by_test_id('combat-action-spell:'+id)
def no_overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
def choose(row, option, slot=None):
    ready(row.get_by_test_id('cast-metamagic')).select_option(option)
    if slot: ready(row.get_by_test_id('quick-slot')).select_option(slot)

def update(id, body):
    request=urllib.request.Request(API+f'/characters/{id}',data=json.dumps(body).encode(),method='PUT',headers={'Content-Type':'application/json','If-Match':str(record(id)['revision'])})
    with urllib.request.urlopen(request) as response: return json.load(response)

def session(id, spell): return next(entry for entry in state(id)['classState']['spellSaves'] if entry['cast']['spellId']==spell)
def save_result(id, spell, index=0): return session(id,spell)['targets'][index]['saves'][-1]
def cast_target(row, option, slot, name):
    choose(row,option,slot)
    expect(ready(row.get_by_test_id('quick-cast'), interact=False)).to_be_disabled()
    ready(row.get_by_test_id('spell-target-input-0')).fill(name)
    ready(row.get_by_test_id('spell-targets-eligible')).check()

def target_view(row,index=0): return row.get_by_test_id(f'spell-save-target-{index}')


def roll_save(page, target, dice, *, double=False, valid=True):
    submit = ready(target.get_by_test_id('spell-save-submit'))
    with action_dice(page, dice), page.expect_response(lambda r: '/actions' in r.url and r.request.method == 'POST') as response:
        if double:
            submit.dblclick()
        else:
            submit.click()
    assert response.value.ok == valid, response.value.text()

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
        ready(fireball.get_by_role('button',name='添加目标',exact=True)).click(); ready(fireball.get_by_test_id('spell-target-input-1')).fill('同伴甲')
        expect(ready(fireball.get_by_test_id('quick-cast'), interact=False)).to_be_disabled(); expect(ready(fireball, interact=False)).to_contain_text('每个目标只填写一次')
        ready(fireball.get_by_test_id('spell-target-input-1')).fill('同伴乙'); expect(fireball.get_by_test_id('spell-targets-eligible')).not_to_be_checked(); ready(fireball.get_by_test_id('spell-targets-eligible')).check(); ready(fireball.get_by_test_id('quick-cast')).dblclick()
        cast=page.get_by_test_id('spell-cast-dialog').get_by_test_id('exact-cast-record').filter(visible=True)
        target=target_view(cast); expect(ready(target.get_by_test_id('spell-target-last-save'), interact=False)).to_contain_text('自动成功')
        assert used(id)==1 and len(state(id)['classState']['spellSaves'])==1
        assert json.loads(record(id)['spell_slots_used_json'])[2]==1
        ready(target.get_by_test_id('spell-save-open-damage')).click()
        damage=target.get_by_test_id('spell-save-damage-input')
        expect(ready(damage, interact=False)).to_be_visible()
        ready(damage.get_by_role('combobox',name='伤害类型 1',exact=True)).select_option('fire'); ready(damage.get_by_role('spinbutton',name='伤害数值 1',exact=True)).fill('63')
        ready(damage.get_by_label('抗性',exact=True)).check(); ready(damage.get_by_label('易伤',exact=True)).check()
        expect(ready(damage.get_by_test_id('spell-save-record-damage'), interact=False)).to_be_disabled()
        ready(damage.get_by_label('确认伤害属于本次豁免，输入方式符合目标规则',exact=True)).check()
        ready(damage.get_by_test_id('spell-save-record-damage')).dblclick(); expect(ready(target.get_by_test_id('spell-target-damage'), interact=False)).to_contain_text('30')
        assert save_result(id,'fireball')['damage']['total']==30 and record(id)['current_hp']==100 and used(id)==1
        ready(target.get_by_label('目标效果备注',exact=True)).fill('火球豁免成功，已按目标抗性处理')
        ready(target.get_by_test_id('spell-save-mark-applied')).dblclick(); expect(ready(target, interact=False)).to_contain_text('已在目标卡处理')
        ready(target).scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-saves-careful-desktop.png'))

        turn(id); open_all(page,id); target=target_view(show_cast_record(page))
        expect(target.get_by_role('button',name='目标需要再次豁免',exact=True)).to_have_count(0)
        assert save_result(id,'fireball')['metamagic']=='careful' and save_result(id,'fireball')['result']=='passed'

        page.keyboard.press('Escape')
        hold=row(page,'hold-person'); cast_target(hold,'heightened','regular:2','敌人')
        ready(hold.get_by_test_id('quick-cast')).dblclick(); expect(cast.get_by_test_id('spell-save-session')).to_be_visible()
        assert used(id)==4 and session(id,'hold-person')['targets'][0]['saves']==[]
        open_all(page,id); target=target_view(show_cast_record(page))
        expect(ready(target.get_by_test_id('spell-save-required-mode'), interact=False)).to_contain_text('首次豁免升阶')
        ready(target.get_by_label('目标豁免加值',exact=True)).fill('2')
        before=record(id)['revision']
        roll_save(page,target,[19],valid=False)
        assert record(id)['revision']==before and not session(id,'hold-person')['targets'][0]['saves']
        roll_save(page,target,[19,3],double=True)
        expect(ready(target.get_by_test_id('spell-target-last-save'), interact=False)).to_contain_text('5 / DC 19')
        assert used(id)==4 and len(session(id,'hold-person')['targets'][0]['saves'])==1
        expect(target.get_by_test_id('spell-save-open-damage')).to_have_count(0)
        ready(target.get_by_label('目标效果备注',exact=True)).fill('定身豁免失败，在目标卡记录麻痹')
        ready(target.get_by_test_id('spell-save-mark-applied')).click(); expect(ready(target, interact=False)).to_contain_text('已在目标卡处理')
        update(id,{'custom_ability_scores_json':'{"cha":30}'}); turn(id); open_all(page,id)
        target=target_view(show_cast_record(page)); ready(target.get_by_role('button',name='目标需要再次豁免',exact=True)).click()
        expect(ready(target.get_by_test_id('spell-save-required-mode'), interact=False)).to_contain_text('普通，1d20')
        ready(target.get_by_label('目标豁免加值',exact=True)).fill('2'); roll_save(page,target,[17])
        expect(ready(target.get_by_test_id('spell-target-last-save'), interact=False)).to_contain_text('19 / DC 19')
        assert save_result(id,'hold-person')['metamagic'] is None
        ready(cast.get_by_test_id('spell-save-session')).scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-saves-heightened-desktop.png'))

        # The same illusion has separate non-damaging WIS and damaging INT saves.
        open_all(page,illusion); dragon=row(page,'illusory-dragon')
        cast_target(dragon,'heightened','regular:8','幻龙目标')
        ready(dragon.get_by_test_id('quick-cast')).click(); target=target_view(cast)
        ready(target.get_by_test_id('spell-save-trigger')).select_option('appearance')
        ready(target.get_by_label('确认该触发已发生',exact=True)).check()
        roll_save(page,target,[1,2]); expect(ready(target.get_by_test_id('spell-target-last-save'), interact=False)).to_contain_text('豁免失败')
        expect(target.get_by_test_id('spell-save-open-damage')).to_have_count(0)
        ready(target.get_by_test_id('spell-save-mark-applied')).click(); ready(target.get_by_role('button',name='目标需要再次豁免',exact=True)).click()
        ready(target.get_by_test_id('spell-save-trigger')).select_option('breath')
        ready(target.get_by_label('确认该触发已发生',exact=True)).check()
        roll_save(page,target,[20]); expect(ready(target.get_by_test_id('spell-target-last-save'), interact=False)).to_contain_text('豁免成功')
        stage=cast.get_by_test_id('spell-stage-instance-0')
        ready(stage.get_by_test_id('spell-stage-target')).fill('幻龙目标')
        ready(stage.get_by_test_id('spell-stage-type')).select_option('cold')
        ready(stage.get_by_test_id('spell-stage-confirm')).check()
        with page.expect_response(lambda r: '/actions' in r.url and r.request.method == 'POST') as response:
            ready(stage.get_by_test_id('spell-stage-roll')).click()
        assert response.value.ok, response.value.text()
        expect(stage.get_by_test_id('spell-stage-result')).to_be_visible()
        breath=state(illusion)['classState']['spellRolls'][0]['instances'][0]['damage']
        assert len(breath['parts'][0]['dice'])==7 and 7 <= breath['total'] <= 42
        expected=breath['total']//4
        ready(target.get_by_test_id('spell-save-open-damage')).click(); damage=target.get_by_test_id('spell-save-damage-input')
        expect(ready(damage.get_by_role('combobox',name='伤害输入方式',exact=True), interact=False)).to_have_value('base')
        expect(damage.get_by_role('combobox',name='伤害类型 1',exact=True)).to_have_value('cold')
        expect(damage.get_by_role('spinbutton',name='伤害数值 1',exact=True)).to_have_value(str(breath['total']))
        ready(damage.get_by_label('抗性',exact=True)).check()
        ready(damage.get_by_label('确认伤害属于本次豁免，输入方式符合目标规则',exact=True)).check()
        ready(damage.get_by_test_id('spell-save-record-damage')).click(); expect(ready(target.get_by_test_id('spell-target-damage'), interact=False)).to_contain_text(str(expected))
        assert used(illusion)==3 and save_result(illusion,'illusory-dragon')['damage']['total']==expected
        open_all(page,id)

        # A removed spell remains accessible for bookkeeping, even at zero HP.
        cast_id=session(id,'hold-person')['cast']['id']; update(id,{'_spells':[],'_features':[],'_rule_choices':[]}); runtime(id,{'type':'takeDamage','amount':100}); open_all(page,id)
        orphan=show_cast_record(page).get_by_test_id('spell-save-session').and_(page.locator(f'[data-cast-id="{cast_id}"]'))
        expect(orphan).to_be_visible()
        ready(orphan.get_by_test_id('spell-save-mark-applied')).click(); expect(ready(orphan, interact=False)).to_contain_text('已在目标卡处理')
        ready(orphan.get_by_role('button',name='关闭本次目标记录',exact=True)).click(); expect(orphan).to_have_count(0)
        assert record(id)['current_hp']==0

        open_all(page,mobile); ready(page.get_by_role('button',name='Switch to English',exact=True)).click(); page.set_viewport_size({'width':390,'height':900})
        hold=row(page,'hold-person'); cast_target(hold,'heightened','regular:2','Enemy')
        ready(hold.get_by_test_id('quick-cast')).dblclick(); target=target_view(cast)
        expect(ready(target.get_by_test_id('spell-save-required-mode'), interact=False)).to_contain_text('lowest of 2d20')
        ready(target.get_by_label('Target has advantage',exact=True)).check(); expect(ready(target.get_by_test_id('spell-save-required-mode'), interact=False)).to_contain_text('Normal, 1d20')
        ready(target.get_by_label('Target save modifier',exact=True)).fill('2'); roll_save(page,target,[17],double=True)
        expect(ready(target.get_by_test_id('spell-target-last-save'), interact=False)).to_contain_text('Save passed')
        assert used(mobile)==3 and save_result(mobile,'hold-person')['mode']=='normal'
        ready(target).scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-saves-mobile.png'))
        page.keyboard.press('Escape'); show_history(page)
        history=page.get_by_test_id('combat-history')
        history.get_by_role('button',name='Saves',exact=True).click()
        expect(history.locator('li[data-save="true"]').first).to_be_visible()
        assert not errors,errors
        browser.close()
    print('Spell saves UI: inline targets, Careful success and typed damage, first-only Heightened physical dice, cancellation, double clicks, frozen DC, removed-source results, zero HP and bilingual 390px passed')
finally:
    for id in ids[::-1]: api(f'/characters/{id}','DELETE')
