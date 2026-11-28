from combat_navigation import ready
from combat_navigation import show_action, show_utility, close_reference, show_turns
"""Druid on-hit effects, bounded follow-up attacks and external target receipts."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
features = ['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed', 'moon--combat-wild-shape--lvl2', 'moon--circle-forms--lvl2', 'moon--primal-strike--lvl6']

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)
def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def shape(id): return state(id)['classState']['druid']['shape']
def effects(id): return state(id)['classState']['druid']['targets']
def action(id, selection): return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def turn(id):
    action(id, {'ability': 'next-turn'}); action(id, {'ability': 'start-own-turn'})
def create(form):
    r = api('/characters', 'POST', {'name': '形态触发效果验收', 'race_id': 'human', 'class_id': 'druid', 'level': 6, 'max_hp': 30, 'current_hp': 21,
        'ability_scores_json': '{"str":8,"dex":10,"con":14,"int":14,"wis":18,"cha":12}',
        '_classes': [{'class_id': 'druid', 'level': 6}], '_features': [{'feature_id': f, 'name': f} for f in features]})
    ids.append(r['id']); action(r['id'], {'ability': 'wild-shape', 'formId': form, 'timing': 'bonus', 'seen': True, 'mergeEquipment': True}); turn(r['id']); return r['id']
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
    ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
    show_action(page, ability='wild-shape')
def save(page, button):
    with page.expect_response(lambda r: '/actions' in r.url and r.request.method == 'POST') as response: ready(button).click()
    assert response.value.status == 200, response.value.text()
def form_action(id, name): return next(a for a in shape(id)['form']['actions'] if a['nameEn'] == name)
def row(page, id, name): return page.get_by_test_id('natural-' + form_action(id, name)['id'])
def overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'

try:
    lion, boar, snake, spider = create('lion'), create('boar'), create('giant-constrictor-snake'), create('giant-spider')
    with sync_playwright() as pw:
        exe = next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000}); errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('dnd-language','zh')")
        open_all(page, lion)
        natural = page.get_by_test_id('natural-actions')
        ready(natural.get_by_label('形态攻击目标', exact=True)).fill('守卫甲')
        claw = row(page, lion, 'Claw')
        ready(claw.get_by_label('本回合已先向该目标直线移动至少 20 尺', exact=True)).check()
        ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('20')
        save(page, claw.get_by_role('button', name='命中 +5', exact=True))
        open_all(page, lion)
        expect(ready(claw.get_by_label('本回合已先向该目标直线移动至少 20 尺', exact=True), interact=False)).to_be_checked()
        expect(ready(claw.get_by_label('本回合已先向该目标直线移动至少 20 尺', exact=True), interact=False)).to_be_disabled()
        ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('2, 3')
        save(page, claw.get_by_role('button', name='暴击伤害', exact=True))
        effect = page.get_by_test_id('druid-target-effect')
        expect(ready(effect, interact=False)).to_contain_text('等待力量豁免')
        ready(effect.get_by_label('目标检定录入方式', exact=True)).select_option('roll')
        ready(effect.get_by_label('目标检定加值', exact=True)).fill('0')
        ready(effect.get_by_label('目标检定实体骰', exact=True)).fill('3')
        save(page, effect.get_by_test_id('resolve-target-check'))
        expect(ready(effect.get_by_test_id('target-check-result'), interact=False)).to_contain_text('失败')
        save(page, effect.get_by_test_id('apply-target-effect'))
        bonus = effect.get_by_test_id('form-bonus-attack')
        expect(ready(bonus.get_by_role('button', name='附赠命中 +5', exact=True), interact=False)).to_be_disabled()
        ready(bonus.get_by_label('同一目标当前仍倒地', exact=True)).check()
        ready(bonus.get_by_label('附赠形态攻击实体骰', exact=True)).fill('20, 12')
        save(page, bonus.get_by_role('button', name='附赠命中 +5', exact=True))
        open_all(page, lion)
        expect(ready(bonus, interact=False)).to_contain_text('d20 = 20')
        ready(bonus.get_by_label('同一目标当前仍倒地', exact=True)).check()
        ready(bonus.get_by_label('附赠形态攻击实体骰', exact=True)).fill('3, 4')
        save(page, bonus.get_by_role('button', name='附赠暴击伤害', exact=True))
        expect(ready(bonus, interact=False)).to_contain_text('附赠伤害已记录')
        expect(ready(bonus.get_by_test_id('roll-total'), interact=False)).to_have_text('10')
        expect(ready(bonus.get_by_test_id('roll-result'), interact=False)).to_contain_text('[3, 4]')
        expect(ready(bonus.get_by_role('button', name='附赠暴击伤害', exact=True), interact=False)).to_be_disabled()
        assert state(lion)['history'][0]['total'] == 10 and state(lion)['classState']['attacks']['bonusUsed']
        overflow(page); ready(bonus).scroll_into_view_if_needed(); page.screenshot(path=str(artifacts / 'druid-pounce-desktop-zh.png'))

        open_all(page, boar)
        ready(natural.get_by_label('形态攻击目标', exact=True)).fill('训练木桩')
        ready(natural.get_by_label('目标是生物', exact=True)).uncheck()
        expect(ready(natural.get_by_label('目标当前倒地', exact=True), interact=False)).to_be_disabled()
        tusk = row(page, boar, 'Tusk'); ready(tusk.get_by_label('本回合已先向该目标直线移动至少 20 尺', exact=True)).check()
        ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('1, 2, 3, 4')
        save(page, tusk.get_by_role('button', name='暴击伤害', exact=True))
        assert state(boar)['history'][0]['total'] == 11 and not effects(boar)
        turn(boar); open_all(page, boar)
        ready(natural.get_by_label('形态攻击目标', exact=True)).fill('卫兵乙'); ready(natural.get_by_label('目标是生物', exact=True)).check()
        ready(tusk.get_by_label('本回合已先向该目标直线移动至少 20 尺', exact=True)).check()
        ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('3, 4')
        save(page, tusk.get_by_role('button', name='命中伤害', exact=True))
        ready(effect.get_by_label('目标免疫倒地', exact=True)).check(); save(page, effect.get_by_test_id('resolve-target-check'))
        expect(ready(effect, interact=False)).to_contain_text('目标免疫'); assert record(boar)['current_hp'] == 21

        open_all(page, snake)
        ready(natural.get_by_label('形态攻击目标', exact=True)).fill('食人魔甲')
        ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('2, 3')
        constrict = row(page, snake, 'Constrict')
        save(page, constrict.get_by_role('button', name='命中伤害', exact=True))
        expect(ready(effect, interact=False)).to_contain_text('抓抱并束缚')
        ready(natural.get_by_label('形态攻击目标', exact=True)).fill('食人魔乙')
        expect(ready(constrict.get_by_role('button', name='命中伤害', exact=True), interact=False)).to_be_disabled()
        ready(effect.get_by_label('目标检定录入方式', exact=True)).select_option('roll')
        ready(effect.get_by_label('目标检定加值', exact=True)).fill('3'); ready(effect.get_by_label('目标检定实体骰', exact=True)).fill('12')
        expect(ready(effect.get_by_test_id('resolve-target-check'), interact=False)).to_be_disabled()
        ready(effect.get_by_label('目标已使用动作尝试挣脱', exact=True)).check(); save(page, effect.get_by_test_id('resolve-target-check'))
        expect(ready(effect.get_by_test_id('target-check-result'), interact=False)).to_contain_text('失败')
        ready(effect.get_by_label('目标检定加值', exact=True)).fill('4'); ready(effect.get_by_label('目标已使用动作尝试挣脱', exact=True)).check()
        save(page, effect.get_by_test_id('resolve-target-check'))
        turn(snake); open_all(page, snake)
        ready(natural.get_by_label('形态攻击目标', exact=True)).fill('食人魔乙'); ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('2, 3')
        expect(ready(constrict.get_by_role('button', name='命中伤害', exact=True), interact=False)).to_be_enabled()
        save(page, constrict.get_by_role('button', name='命中伤害', exact=True))
        action(snake, {'ability': 'apply-self-effect', 'name': 'Stunned', 'kind': 'other', 'conditions': ['stunned']}); open_all(page, snake)
        expect(ready(effect.filter(has_text='食人魔乙'), interact=False)).to_contain_text('抓抱者失能')
        assert shape(snake) is not None and effects(snake)[1]['status'] == 'ended'

        open_all(page, spider)
        ready(natural.get_by_label('形态攻击目标', exact=True)).fill('地精丙'); ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('20')
        save(page, row(page, spider, 'Web').get_by_role('button', name='命中 +5', exact=True))
        expect(ready(effect.get_by_role('button', name='蛛网未命中', exact=True), interact=False)).to_be_disabled()
        save(page, effect.get_by_role('button', name='确认蛛网命中', exact=True)); save(page, effect.get_by_test_id('apply-target-effect'))
        ready(effect.get_by_label('蛛网原始伤害', exact=True)).fill('2'); ready(effect.get_by_label('蛛网伤害类型', exact=True)).select_option('fire')
        save(page, effect.get_by_role('button', name='记录蛛网受伤 · 4', exact=True)); expect(ready(effect, interact=False)).to_contain_text('HP 1/5')
        turn(spider); action(spider, {'ability': 'end-wild-shape'})
        en = browser.new_context(viewport={'width': 390, 'height': 844}); en.add_init_script("localStorage.setItem('dnd-language','en')")
        mobile = en.new_page(); mobile.on('pageerror', lambda error: errors.append(str(error)))
        open_all(mobile, spider, True)
        web = mobile.get_by_test_id('druid-target-effect'); expect(ready(web, interact=False)).to_contain_text('Effect active')
        web.evaluate("el => { const top = document.querySelector('[data-testid=character-tab-combat]').getBoundingClientRect().bottom; window.scrollBy(0, el.getBoundingClientRect().top - top - 12); }")
        mobile.screenshot(path=str(artifacts / 'druid-web-active-mobile-en.png'))
        ready(web.get_by_label('Raw webbing damage', exact=True)).fill('1'); ready(web.get_by_label('Webbing damage type', exact=True)).select_option('fire')
        save(mobile, web.get_by_role('button', name='Record webbing damage · 2', exact=True))
        expect(ready(web, interact=False)).to_contain_text('Webbing destroyed'); assert record(spider)['current_hp'] == 21
        overflow(mobile)
        close = web.get_by_role('button', name='Close resolved record', exact=True); ready(close).focus(); expect(close).to_be_focused()
        tab_box = mobile.get_by_test_id('character-tab-combat').bounding_box(); assert close.bounding_box()['y'] >= tab_box['y'] + tab_box['height']
        mobile.screenshot(path=str(artifacts / 'druid-web-mobile-en.png'))
        save(mobile, close); expect(mobile.get_by_test_id('druid-target-results')).to_have_count(0)
        assert not errors, errors
        browser.close()
    print('Druid target UI passed: saved moving-hit choices, separate saves, prone immunity, paid Pounce/reload/criticals, charge/object damage, grapple capacity and escape, incapacity release, persistent typed webbing, bilingual 390px and visible focus')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
