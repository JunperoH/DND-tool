from combat_navigation import ready
from combat_navigation import show_action, show_utility, close_reference, show_turns
"""2014 Swallow, Whirlwind, Whelm and Fire Form acceptance using isolated characters."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
features = ['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed', 'moon--combat-wild-shape--lvl2', 'moon--circle-forms--lvl2', 'moon--primal-strike--lvl6', 'moon--elemental-wild-shape--lvl10']

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)
def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def shape(id): return state(id)['classState']['druid']['shape']
def effects(id): return state(id)['classState']['druid']['specials']
def action(id, selection): return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def turn(id):
    action(id, {'ability': 'next-turn'}); action(id, {'ability': 'start-own-turn'})
def create(form):
    r = api('/characters', 'POST', {'name': '特殊形态流程验收', 'race_id': 'human', 'class_id': 'druid', 'level': 10, 'max_hp': 30, 'current_hp': 21,
        'ability_scores_json': '{"str":8,"dex":10,"con":14,"int":14,"wis":18,"cha":12}',
        '_classes': [{'class_id': 'druid', 'level': 10}], '_features': [{'feature_id': f, 'name': f} for f in features]})
    ids.append(r['id']); action(r['id'], {'ability': 'wild-shape', 'formId': form, 'timing': 'bonus', 'seen': True, 'mergeEquipment': True}); turn(r['id']); return r['id']
def form_action(id, name): return next(a for a in shape(id)['form']['actions'] if a['nameEn'] == name)
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
    ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
    show_action(page, ability='wild-shape')
def save(page, button):
    with page.expect_response(lambda r: '/actions' in r.url and r.request.method == 'POST') as response: ready(button).click()
    assert response.value.status == 200, response.value.text()
def own_turn(page):
    save(page, page.get_by_role('button', name='下一回合', exact=True)); save(page, page.get_by_role('button', name='我的回合开始', exact=True))
def card(page, label): return page.get_by_test_id('druid-special-effect').filter(has_text=label)
def reported_save(page, effect, result='failed'):
    ready(effect.get_by_label('目标检定录入方式', exact=True)).select_option(result)
    save(page, effect.get_by_test_id('resolve-target-check'))
def apply(page, effect): save(page, effect.get_by_test_id('apply-special-result'))
def area(page, kind, targets, dice):
    block = page.get_by_test_id('druid-' + kind)
    for index, (name, size) in enumerate(targets):
        if index: ready(block.get_by_role('button', name='添加范围目标', exact=True)).click()
        ready(block.get_by_label(f'范围目标 {index + 1}', exact=True)).fill(name)
        ready(block.get_by_label(f'目标体型 {index + 1}', exact=True)).select_option(size)
    ready(block.get_by_label('已列出当前处于形态空间内的所有生物', exact=True)).check()
    ready(block.get_by_label('范围伤害实体骰', exact=True)).fill(dice)
    save(page, block.get_by_role('button', name='施展淹没' if kind == 'whelm' else '施展旋风', exact=True))
    return block
def screenshot_card(page, effect, filename):
    effect.evaluate("el => { const top = document.querySelector('[data-testid=character-tab-combat]').getBoundingClientRect().bottom; window.scrollBy(0, el.getBoundingClientRect().top - top - 12); }")
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
    page.screenshot(path=str(artifacts / filename))

try:
    frog, air, water, fire = create('giant-frog'), create('air-elemental'), create('water-elemental'), create('fire-elemental')
    action(frog, {'ability': 'wild-shape-roll', 'shapeId': shape(frog)['id'], 'actionId': form_action(frog, 'Bite')['id'], 'kind': 'damage', 'hit': True, 'target': '地精 1', 'rolls': [4]}); turn(frog)
    with sync_playwright() as pw:
        executable = next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser = pw.chromium.launch(headless=True, executable_path=executable)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000}); errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('dnd-language','zh')")
        open_all(page, frog)
        ready(page.get_by_role('button', name='动作', exact=True)).click()
        swallow = page.get_by_test_id('druid-swallow')
        expect(swallow).to_have_count(1)
        for term in ['吞咽', 'Swallow']:
            ready(page.get_by_role('textbox', name='搜索行动', exact=True)).fill(term)
            expect(swallow).to_have_count(1)
        ready(page.get_by_role('textbox', name='搜索行动', exact=True)).fill('not-a-form-action')
        expect(page.locator('[data-combat-ability=wild-shape]')).to_have_count(0)
        ready(page.get_by_role('textbox', name='搜索行动', exact=True)).fill('')
        ready(swallow.get_by_label('吞咽目标体型', exact=True)).select_option('Medium')
        expect(ready(swallow.get_by_role('button', name='吞咽命中 +3', exact=True), interact=False)).to_be_disabled()
        ready(swallow.get_by_label('吞咽目标体型', exact=True)).select_option('Small')
        ready(swallow.get_by_label('吞咽目标免疫目盲', exact=True)).check()
        ready(swallow.get_by_label('吞咽实体骰', exact=True)).fill('20, 4')
        save(page, swallow.get_by_role('button', name='吞咽命中 +3', exact=True))
        open_all(page, frog); expect(ready(swallow, interact=False)).to_contain_text('d20 = 20')
        expect(ready(swallow.get_by_label('吞咽目标体型', exact=True), interact=False)).to_be_disabled()
        expect(ready(swallow.get_by_label('吞咽目标免疫目盲', exact=True), interact=False)).to_be_checked()
        expect(ready(swallow.get_by_label('吞咽目标免疫目盲', exact=True), interact=False)).to_be_disabled()
        ready(swallow.get_by_label('吞咽实体骰', exact=True)).fill('3, 4')
        save(page, swallow.get_by_role('button', name='吞咽暴击伤害', exact=True))
        expect(ready(swallow.get_by_test_id('roll-total'), interact=False)).to_have_text('8')
        expect(ready(swallow.get_by_test_id('roll-result'), interact=False)).to_contain_text('[3, 4]')
        swallowed = card(page, '地精 1 · 吞咽'); expect(ready(swallowed, interact=False)).to_contain_text('全身掩护')
        expect(swallowed).not_to_contain_text('当前目盲')
        assert state(frog)['history'][0]['total'] == 8 and state(frog)['classState']['attacks']['normalUsed']
        apply(page, swallowed)
        assert state(frog)['classState']['druid']['targets'][0]['applied'], 'Swallow confirmation includes the ended grapple'
        own_turn(page)
        tick = swallowed.get_by_test_id('special-tick'); ready(tick.get_by_label('持续伤害实体骰', exact=True)).fill('3, 4')
        ready(tick.get_by_label('此伤害抗性', exact=True)).check()
        save(page, tick.get_by_role('button', name='结算持续伤害', exact=True))
        expect(ready(swallowed.get_by_test_id('special-damage-result'), interact=False)).to_contain_text('7 → 3')
        apply(page, swallowed); screenshot_card(page, swallowed, 'druid-swallow-desktop-zh.png')
        own_turn(page); save(page, page.get_by_test_id('end-wild-shape'))
        expect(ready(swallowed, interact=False)).to_contain_text('形态结束；待裁定脱离')
        expect(ready(swallowed.get_by_test_id('special-damage-result'), interact=False)).to_contain_text('此伤害已落实')
        apply(page, swallowed)
        ready(tick.get_by_label('持续伤害实体骰', exact=True)).fill('2, 2'); ready(tick.get_by_label('此伤害抗性', exact=True)).uncheck()
        save(page, tick.get_by_role('button', name='结算持续伤害', exact=True)); apply(page, swallowed)
        save(page, swallowed.get_by_role('button', name='已按 DM 裁定脱离形态', exact=True)); apply(page, swallowed)
        save(page, swallowed.get_by_role('button', name='关闭已结算特殊效果', exact=True)); assert record(frog)['current_hp'] == 21

        open_all(page, air)
        whirlwind = area(page, 'whirlwind', [('卫兵甲', 'Medium'), ('卫兵乙', 'Huge')], '3, 4, 5')
        first, second = card(page, '卫兵甲 · 旋风'), card(page, '卫兵乙 · 旋风')
        reported_save(page, first); apply(page, first)
        collision = first.get_by_test_id('whirlwind-impact')
        ready(collision.get_by_label('实际随机方向', exact=True)).fill('东北')
        ready(collision.get_by_label('抛飞碰撞类型', exact=True)).select_option('object')
        ready(collision.get_by_label('碰撞伤害实体骰', exact=True)).fill('4, 5')
        save(page, collision.get_by_role('button', name='记录抛飞结果', exact=True))
        expect(ready(first.get_by_test_id('special-damage-result').nth(0), interact=False)).to_contain_text('此伤害已落实')
        expect(ready(first.get_by_test_id('special-damage-result').nth(1), interact=False)).to_contain_text('9 → 9')
        reported_save(page, second, 'passed'); expect(ready(second.get_by_test_id('special-damage-result'), interact=False)).to_contain_text('14 → 7')
        expect(second.get_by_test_id('whirlwind-impact')).to_have_count(0)
        expect(ready(whirlwind.get_by_role('button', name='施展旋风', exact=True), interact=False)).to_be_disabled()
        own_turn(page); ready(whirlwind.get_by_label('范围行动充能骰', exact=True)).fill('4')
        save(page, whirlwind.get_by_role('button', name='检查范围行动充能', exact=True)); expect(ready(whirlwind, interact=False)).to_contain_text('可用')
        screenshot_card(page, first, 'druid-whirlwind-desktop-zh.png')

        open_all(page, water)
        area(page, 'whelm', [('食人魔', 'Large'), ('小地精', 'Small'), ('水下卫兵', 'Medium')], '3, 4')
        large, small, medium = card(page, '食人魔 · 淹没'), card(page, '小地精 · 淹没'), card(page, '水下卫兵 · 淹没')
        reported_save(page, large); apply(page, large)
        reported_save(page, small); apply(page, small); save(page, small.get_by_role('button', name='卷入此目标', exact=True)); apply(page, small)
        ready(medium.get_by_label('目标可水下呼吸', exact=True)).check()
        reported_save(page, medium); apply(page, medium); save(page, medium.get_by_role('button', name='卷入此目标', exact=True)); apply(page, medium)
        expect(ready(large.get_by_role('button', name='卷入此目标', exact=True), interact=False)).to_be_disabled()
        save(page, large.get_by_role('button', name='容量已满，此目标未卷入', exact=True))
        expect(ready(small, interact=False)).to_contain_text('目标无法呼吸'); expect(ready(medium, interact=False)).to_contain_text('目标可水下呼吸')
        own_turn(page)
        ready(small.get_by_label('淹没挣脱方式', exact=True)).select_option('pull-strength')
        ready(small.get_by_label('目标检定录入方式', exact=True)).select_option('roll')
        ready(small.get_by_label('目标检定加值', exact=True)).fill('2'); ready(small.get_by_label('目标检定实体骰', exact=True)).fill('12')
        ready(small.get_by_label('目标或援助者已使用动作', exact=True)).check()
        expect(ready(small.get_by_test_id('resolve-target-check'), interact=False)).to_be_disabled()
        ready(small.get_by_label('援助者在元素 5 尺内', exact=True)).check(); save(page, small.get_by_test_id('resolve-target-check'))
        expect(ready(small, interact=False)).to_contain_text('援助者已拉出目标'); apply(page, small)
        ready(small.get_by_label('持续伤害实体骰', exact=True)).fill('4, 5')
        save(page, small.get_by_role('button', name='结算持续伤害', exact=True))
        assert next(e for e in effects(water) if e['target'] == '小地精')['result']['total'] == 13
        ready(medium.get_by_label('持续伤害实体骰', exact=True)).fill('5, 6')
        save(page, medium.get_by_role('button', name='结算持续伤害', exact=True)); apply(page, medium)
        assert record(water)['current_hp'] == 21
        action(water, {'ability': 'apply-self-effect', 'name': 'Stunned', 'kind': 'other', 'conditions': ['stunned']}); open_all(page, water)
        expect(ready(medium, interact=False)).to_contain_text('形态失能，抓抱结束')

        open_all(page, fire)
        ready(page.get_by_role('button', name='其他／特性', exact=True)).click()
        fire_form = page.get_by_test_id('druid-fire-form')
        for term in ['火焰形态', 'Fire Form']:
            ready(page.get_by_role('textbox', name='搜索行动', exact=True)).fill(term)
            expect(fire_form).to_have_count(1)
        ready(page.get_by_role('textbox', name='搜索行动', exact=True)).fill('')
        ready(fire_form.get_by_label('火焰形态目标', exact=True)).fill('路过卫兵')
        ready(fire_form.get_by_label('上述触发实际发生', exact=True)).check(); ready(fire_form.get_by_label('火焰触发实体骰', exact=True)).fill('5')
        save(page, fire_form.get_by_role('button', name='记录火焰触发', exact=True))
        apply(page, card(page, '路过卫兵 · 燃烧'))
        ready(fire_form.get_by_label('上述触发实际发生', exact=True)).check()
        expect(ready(fire_form.get_by_role('button', name='记录火焰触发', exact=True), interact=False)).to_be_disabled()
        natural = page.get_by_test_id('natural-actions'); ready(natural.get_by_label('形态攻击目标', exact=True)).fill('着火地精')
        ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('20')
        touch = page.get_by_test_id('natural-' + form_action(fire, 'Touch')['id'])
        save(page, touch.get_by_role('button', name='命中 +6', exact=True))
        ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('2, 3, 4, 5')
        save(page, touch.get_by_role('button', name='暴击伤害', exact=True))
        burning = card(page, '着火地精 · 燃烧'); apply(page, burning)
        expect(ready(burning.get_by_role('button', name='结算持续伤害', exact=True), interact=False)).to_be_disabled()
        save(page, page.get_by_role('button', name='下一回合', exact=True))
        ready(burning.get_by_label('当前记录的回合是该目标回合开始', exact=True)).check()
        ready(burning.get_by_label('持续伤害实体骰', exact=True)).fill('8')
        save(page, burning.get_by_role('button', name='结算持续伤害', exact=True)); apply(page, burning)
        ready(burning.get_by_label('当前记录的回合是该目标回合开始', exact=True)).check()
        expect(ready(burning.get_by_role('button', name='结算持续伤害', exact=True), interact=False)).to_be_disabled()
        save(page, page.get_by_role('button', name='我的回合开始', exact=True)); save(page, page.get_by_test_id('end-wild-shape'))
        assert next(e for e in effects(fire) if e['target'] == '着火地精')['status'] == 'active'
        en = browser.new_context(viewport={'width': 390, 'height': 844}); en.add_init_script("localStorage.setItem('dnd-language','en')")
        mobile = en.new_page(); mobile.on('pageerror', lambda error: errors.append(str(error)))
        open_all(mobile, fire, True)
        burn = card(mobile, '着火地精 · Burning')
        save(mobile, mobile.get_by_role('button', name='Next turn', exact=True))
        ready(burn.get_by_label('The recorded turn is now this target’s turn start', exact=True)).check()
        ready(burn.get_by_label('Physical ongoing damage dice', exact=True)).fill('6'); ready(burn.get_by_label('Resistance to this damage', exact=True)).check()
        save(mobile, burn.get_by_role('button', name='Resolve ongoing damage', exact=True)); apply(mobile, burn)
        expect(ready(burn.get_by_test_id('special-damage-result'), interact=False)).to_contain_text('6 → 3')
        screenshot_card(mobile, burn, 'druid-burning-mobile-en.png')
        expect(ready(burn.get_by_role('button', name='Record fire doused', exact=True), interact=False)).to_be_disabled()
        ready(burn.get_by_label('A creature used an action to douse the fire', exact=True)).check()
        save(mobile, burn.get_by_role('button', name='Record fire doused', exact=True)); expect(ready(burn.get_by_test_id('special-damage-result'), interact=False)).to_contain_text('This damage is already applied')
        apply(mobile, burn)
        close = burn.get_by_role('button', name='Close resolved special effect', exact=True); ready(close).focus(); expect(close).to_be_focused()
        tab_box = mobile.get_by_test_id('character-tab-combat').bounding_box(); assert close.bounding_box()['y'] >= tab_box['y'] + tab_box['height']
        assert close.bounding_box()['y'] + close.bounding_box()['height'] < 844 - 64
        save(mobile, close); expect(burn).to_have_count(0)
        assert record(fire)['current_hp'] == 21 and shape(fire) is None
        assert not errors, errors
        browser.close()
    print('Druid special UI passed: direct Swallow/critical/reload/immunity, source-turn debts after reversion, Whelm sizes/capacity/pull actions, Whirlwind saves/collision/recharge, first-entry Fire Form, independent burning/dousing, Chinese/English 390px and visible focus')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
