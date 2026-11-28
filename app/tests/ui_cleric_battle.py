from combat_navigation import ready
"""Cleric battle controls in action rows, using an isolated character database."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
F = {'war': 'war--war-priest--lvl1', 'storm': 'tempest--wrath-of-the-storm--lvl1', 'sentinel': 'grave--sentinel-at-death-door--lvl6', 'soul': 'grave--keeper-of-souls--lvl17'}

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

def create(domain, features, level, **extra):
    record = api('/characters', 'POST', {'name': '牧师行内操作验收', 'race_id': 'human', 'class_id': 'cleric', 'level': level, 'max_hp': 100, 'current_hp': 100,
        'ability_scores_json': '{"str":14,"dex":12,"con":14,"int":10,"wis":10,"cha":20}',
        '_classes': [{'class_id': 'cleric', 'subclass_id': domain, 'level': level}],
        '_features': [{'feature_id': feature, 'name': feature} for feature in ['channel-divinity-1-rest', *features]],
        '_inventory': [{'equipment_id': weapon, 'quantity': 1, 'is_equipped': 1} for weapon in ['rapier', 'longbow']], **extra})
    ids.append(record['id']); return record['id']

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def battle(id): return state(id)['classState']['cleric']['battle']
def used(id, name): return json.loads(record(id)['feature_resources_json'])[f'rule:cleric:{name}']['used']
def runtime(id, body): return api(f'/characters/{id}/actions', 'POST', body)
def action(id, selection):
    return runtime(id, {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
    ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
def overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'

try:
    war = create('war', [F['war']], 1)
    storm = create('tempest', [F['storm'], 'tempest--channel-divinity-destructive-wrath--lvl2'], 6)
    guard = create('grave', [F['sentinel']], 6)
    keeper = create('grave', [F['soul']], 17, current_hp=95)
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000}); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('dnd-language','zh')")
        open_all(page, war)
        priest = page.get_by_test_id('cleric-battle-war-priest')
        expect(ready(priest.get_by_test_id('quick-attack'), interact=False)).to_be_visible()
        expect(ready(priest.get_by_test_id('quick-attack'), interact=False)).to_be_disabled()
        expect(priest.get_by_test_id('quick-settings')).to_have_count(0)
        ready(priest.get_by_label('本回合已在桌上使用攻击动作', exact=False)).check()
        expect(ready(priest.get_by_test_id('quick-attack'), interact=False)).to_be_enabled()
        ready(priest.get_by_label('战争祭司武器', exact=True)).select_option('weapon:longbow')
        # Physical input avoids a random natural 1/20 when checking reload and a paid final use.
        ready(priest.get_by_test_id('quick-options')).click()
        ready(priest.get_by_label('实体骰录入', exact=True)).check()
        ready(priest.get_by_label('实体骰类型', exact=True)).select_option('attack')
        ready(priest.get_by_label('命中合计', exact=False)).fill('15')
        ready(priest.get_by_role('button', name='记录并结算', exact=True)).click()
        expect(ready(priest.get_by_test_id('quick-result'), interact=False)).to_be_visible(); assert used(war, 'war-priest') == 1
        open_all(page, war)
        expect(ready(priest.get_by_label('战争祭司武器', exact=True), interact=False)).to_have_value('weapon:longbow')
        expect(ready(priest.get_by_label('战争祭司武器', exact=True), interact=False)).to_be_disabled()
        expect(priest.get_by_test_id('quick-settings')).to_have_count(0)
        ready(priest.get_by_label('本击命中情况', exact=True)).select_option('hit')
        expect(ready(priest.get_by_test_id('quick-damage'), interact=False)).to_be_enabled()
        ready(priest.get_by_test_id('quick-damage')).dblclick()
        expect(ready(priest.get_by_test_id('quick-damage'), interact=False)).to_be_disabled()
        assert used(war, 'war-priest') == 1 and state(war)['classState']['attacks']['priest']['strike']['damageId']
        assert len(state(war)['history']) == 2
        print('War Priest: inline controls, paid last use, reload, weapon binding and double-click passed', flush=True)

        open_all(page, storm)
        wrath = page.get_by_test_id('cleric-battle-wrath-of-the-storm')
        ready(wrath.get_by_label('风暴狂怒目标', exact=True)).fill('兽人')
        ready(wrath.get_by_label('风暴狂怒伤害类型', exact=True)).select_option('thunder')
        ready(wrath.get_by_label('能看见的生物在 5 尺内', exact=False)).check()
        ready(wrath.get_by_label('该类型抗性', exact=True)).check(); ready(wrath.get_by_label('该类型易伤', exact=True)).check()
        ready(wrath.get_by_label('2d8 合计', exact=False)).fill('15')
        ready(wrath.get_by_test_id('resolve-storm')).dblclick(); expect(ready(wrath.get_by_test_id('storm-result'), interact=False)).to_be_visible()
        assert used(storm, 'wrath-of-the-storm') == 1 and len(battle(storm)['storms']) == 1
        expect(ready(wrath.get_by_role('button', name='已在目标卡处理', exact=True), interact=False)).to_be_disabled()
        assert record(storm)['current_hp'] == 100
        runtime(storm, {'type': 'takeDamage', 'amount': 100}); open_all(page, storm)
        expect(ready(wrath.get_by_role('button', name='目标豁免成功', exact=True), interact=False)).to_be_enabled()
        ready(wrath.get_by_role('button', name='目标豁免成功', exact=True)).click()
        expect(ready(wrath.get_by_test_id('storm-final-damage'), interact=False)).to_have_text('目标伤害: 6')
        assert record(storm)['current_hp'] == 0 and used(storm, 'wrath-of-the-storm') == 1
        ready(wrath.get_by_role('button', name='已在目标卡处理', exact=True)).click()
        expect(ready(wrath.get_by_test_id('storm-final-damage'), interact=False)).to_contain_text('已处理')
        runtime(storm, {'type': 'heal', 'amount': 1}); runtime(storm, {'type': 'longRest'}); open_all(page, storm)
        ready(wrath.get_by_label('风暴狂怒目标', exact=True)).fill('食人魔')
        ready(wrath.get_by_label('能看见的生物在 5 尺内', exact=False)).check()
        ready(wrath.get_by_label('目标敏捷豁免', exact=True)).select_option('failed')
        ready(wrath.get_by_label('毁灭狂怒取 16', exact=False)).check()
        ready(wrath.get_by_test_id('resolve-storm')).click()
        expect(ready(wrath.get_by_test_id('storm-final-damage').first, interact=False)).to_have_text('目标伤害: 16')
        assert json.loads(record(storm)['feature_resources_json'])['rule:channel-divinity']['used'] == 1
        ready(wrath).scroll_into_view_if_needed(); overflow(page); page.screenshot(path=str(artifacts/'cleric-battle-desktop.png'))
        print('Wrath: pending save, zero HP continuation, typed mitigation, long rest and shared maximum cost passed', flush=True)

        runtime(guard, {'type': 'gainTempHp', 'amount': 5}); open_all(page, guard)
        sentinel = page.get_by_test_id('cleric-battle-sentinel-death-door')
        ready(sentinel.get_by_label('普通命中的伤害', exact=True)).fill('13')
        ready(sentinel.get_by_label('普通命中伤害类型', exact=True)).select_option('piercing')
        ready(sentinel.get_by_label('该类型抗性', exact=True)).check()
        ready(sentinel.get_by_label('我刚被暴击命中', exact=False)).check()
        ready(sentinel.get_by_test_id('resolve-sentinel')).dblclick()
        expect(ready(sentinel.get_by_test_id('sentinel-result'), interact=False)).to_contain_text('临时生命减少 5，生命减少 1')
        assert record(guard)['current_hp'] == 99 and record(guard)['temp_hp'] == 0 and used(guard, 'sentinel-death-door') == 1
        runtime(guard, {'type': 'longRest'}); open_all(page, guard)
        ready(sentinel.get_by_label('哨卫保护对象', exact=True)).select_option('other')
        ready(sentinel.get_by_label('哨卫目标', exact=True)).fill('前排盟友')
        ready(sentinel.get_by_label('30 尺内我能看见的目标', exact=False)).check()
        ready(sentinel.get_by_test_id('resolve-sentinel')).click()
        expect(ready(sentinel.get_by_test_id('sentinel-result').first, interact=False)).to_contain_text('前排盟友')
        assert record(guard)['current_hp'] == 100

        open_all(page, keeper)
        soul = page.get_by_test_id('cleric-battle-keeper-of-souls')
        ready(soul.get_by_label('死亡的敌人', exact=True)).fill('食人魔')
        ready(soul.get_by_label('敌人的生命骰数量', exact=True)).fill('12')
        ready(soul.get_by_label('能看见的敌人刚在我 60 尺内死亡', exact=True)).check()
        ready(soul.get_by_test_id('resolve-soul')).dblclick()
        expect(ready(soul.get_by_test_id('soul-result'), interact=False)).to_contain_text('实际恢复 5 生命')
        assert record(keeper)['current_hp'] == 100 and not state(keeper)['classState']['reactionUsed']
        assert len(battle(keeper)['souls']) == 1 and not state(keeper)['history']
        action(keeper, {'ability': 'next-turn'}); open_all(page, keeper)
        expect(ready(soul, interact=False)).to_contain_text('等待自己下回合开始')
        action(keeper, {'ability': 'start-own-turn'}); open_all(page, keeper)
        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        page.set_viewport_size({'width': 390, 'height': 844})
        ready(soul.get_by_label('Enemy who died', exact=True)).fill('Ogre')
        ready(soul.get_by_label('Enemy Hit Dice count', exact=True)).fill('18')
        ready(soul.get_by_label('Heal myself', exact=True)).uncheck()
        ready(soul.get_by_label('Soul healing recipient', exact=True)).fill('Ally')
        ready(soul.get_by_label('A visible enemy just died within 60 ft;', exact=False)).check()
        ready(soul.get_by_test_id('resolve-soul')).click()
        expect(ready(soul.get_by_test_id('soul-result').first, interact=False)).to_contain_text('can restore 18 HP')
        assert record(keeper)['current_hp'] == 100
        ready(soul).scroll_into_view_if_needed(); overflow(page); page.screenshot(path=str(artifacts/'cleric-battle-mobile.png'))
        assert page.get_by_role('dialog').count() == 0
        assert not errors, errors
        browser.close()
    print('Cleric battle UI: four direct feature controls, resource/HP effects, persistence, own-turn timing, Chinese/English and 390px passed')
finally:
    for id in reversed(ids): api(f'/characters/{id}', 'DELETE')
