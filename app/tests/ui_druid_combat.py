from combat_navigation import ready
from combat_navigation import show_action, show_utility, close_reference, show_turns
"""Exercise active-form controls with real browser actions against an isolated DB."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
features = ['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed', 'wild-shape-cr-1-2-or-below-no-flying-speed',
            'moon--combat-wild-shape--lvl2', 'moon--circle-forms--lvl2', 'moon--primal-strike--lvl6']

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def shape(id): return state(id)['classState']['druid']['shape']
def action(id, selection):
    return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def turn(id):
    action(id, {'ability': 'next-turn'}); action(id, {'ability': 'start-own-turn'})
def create():
    r = api('/characters', 'POST', {'name': '荒野形态行内验收', 'race_id': 'human', 'class_id': 'druid', 'level': 6, 'max_hp': 30, 'current_hp': 21,
        'ability_scores_json': '{"str":8,"dex":10,"con":14,"int":14,"wis":18,"cha":12}', 'skill_prof_json': '["athletics"]',
        '_classes': [{'class_id': 'druid', 'level': 6}], '_features': [{'feature_id': f, 'name': f} for f in features],
        '_spells': [{'spell_id': 'cure-wounds', 'spellcasting_source': 'druid', 'is_prepared': 1}],
        '_inventory': [{'equipment_id': 'quarterstaff', 'quantity': 1, 'is_equipped': 1}]})
    ids.append(r['id']); return r['id']
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
    ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
    show_action(page, ability='wild-shape')
def save(page, button):
    with page.expect_response(lambda r: '/actions' in r.url and r.request.method == 'POST') as response:
        ready(button).click()
    assert response.value.status == 200, response.value.text()
def overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'

try:
    bear, spider = create(), create()
    with sync_playwright() as pw:
        exe = next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000}); errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('dnd-language','zh')")
        open_all(page, bear)
        controls = page.get_by_test_id('druid-controls')
        expect(controls).to_have_count(1)
        ready(controls.get_by_label('荒野形态选择', exact=True)).select_option('brown-bear')
        expect(ready(controls.get_by_test_id('assume-wild-shape'), interact=False)).to_be_disabled()
        ready(controls.get_by_label('角色曾经见过这种野兽', exact=True)).check()
        save(page, controls.get_by_test_id('assume-wild-shape'))
        expect(ready(controls.get_by_test_id('form-hp'), interact=False)).to_contain_text('34/34')
        expect(ready(page.get_by_test_id('form-banner'), interact=False)).to_contain_text('21/30')
        assert record(bear)['current_hp'] == 21 and shape(bear)['currentHp'] == 34
        expect(ready(controls.get_by_test_id('end-wild-shape'), interact=False)).to_be_disabled()
        show_action(page, 'spell:cure-wounds')
        expect(ready(page.get_by_test_id('quick-cast'), interact=False)).to_be_disabled()
        show_action(page, ability='wild-shape')
        natural = controls.get_by_test_id('natural-actions')
        ready(natural.get_by_label('形态攻击目标', exact=True)).fill('食人魔')
        save(page, natural.get_by_role('button', name='开始多重攻击', exact=True))
        expect(ready(natural.get_by_test_id('natural-sequence'), interact=False)).to_be_visible()
        ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('20')
        save(page, natural.get_by_test_id('natural-strike-0').get_by_role('button', name='命中 +5', exact=True))
        expect(ready(natural.get_by_test_id('natural-strike-0'), interact=False)).to_contain_text('d20 = 20')
        ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('3, 4')
        save(page, natural.get_by_test_id('natural-strike-0').get_by_role('button', name='暴击伤害', exact=True))
        assert state(bear)['history'][0]['total'] == 11
        open_all(page, bear)
        expect(ready(natural.get_by_test_id('natural-strike-0'), interact=False)).to_contain_text('伤害已记录')
        expect(ready(natural.get_by_test_id('natural-strike-0').get_by_role('button', name='暴击伤害', exact=True), interact=False)).to_be_disabled()
        ready(natural.get_by_label('形态攻击目标', exact=True)).fill('地精')
        ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('1')
        save(page, natural.get_by_test_id('natural-strike-1').get_by_role('button', name='命中 +5', exact=True))
        expect(ready(natural.get_by_test_id('natural-strike-1').get_by_role('button', name='命中伤害', exact=True), interact=False)).to_be_disabled()
        save(page, natural.get_by_test_id('natural-strike-1').get_by_role('button', name='未命中／跳过', exact=True))
        api(f'/characters/{bear}/actions', 'POST', {'type': 'takeDamage', 'amount': 20}); turn(bear); open_all(page, bear)
        ready(controls.get_by_label('形态治疗法术位', exact=True)).select_option('regular:2')
        ready(controls.get_by_label('形态治疗实体骰', exact=True)).fill('4, 5')
        save(page, controls.get_by_test_id('heal-wild-shape'))
        expect(ready(controls.get_by_test_id('form-hp'), interact=False)).to_contain_text('23/34')
        assert state(bear)['history'][0]['total'] == 9 and json.loads(record(bear)['spell_slots_used_json'])[1] == 1
        overflow(page)
        ready(natural).scroll_into_view_if_needed()
        page.screenshot(path=str(artifacts / 'druid-desktop-zh.png'))
        close_reference(page)
        ready(page.get_by_test_id('rest-controls').locator('summary')).click()
        pool = page.get_by_test_id('hit-dice-wild-shape:brown-bear')
        expect(ready(pool, interact=False)).to_be_visible(); ready(pool.get_by_label('骰点', exact=True)).fill('4')
        save(page, pool.get_by_role('button'))
        expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('30')
        assert shape(bear)['hitDiceUsed'] == 1 and record(bear)['hit_dice_used'] == 0
        ready(page.get_by_test_id('long-rest')).click()
        expect(ready(page.get_by_test_id('recover-hit-dice-druid'), interact=False)).to_be_visible()
        expect(page.get_by_test_id('recover-hit-dice-wild-shape:brown-bear')).to_have_count(0)
        save(page, page.get_by_test_id('confirm-rest'))
        expect(page.get_by_test_id('form-banner')).to_have_count(0)
        assert shape(bear) is None and record(bear)['current_hp'] == 30

        open_all(page, spider)
        ready(controls.get_by_label('荒野形态选择', exact=True)).select_option('giant-spider')
        ready(controls.get_by_label('角色曾经见过这种野兽', exact=True)).check(); save(page, controls.get_by_test_id('assume-wild-shape'))
        ready(natural.get_by_label('形态攻击目标', exact=True)).fill('地精甲')
        ready(natural.get_by_label('形态攻击实体骰', exact=True)).fill('4, 4')
        save(page, natural.get_by_test_id('natural-giant-spider:action:0').get_by_role('button', name='暴击伤害', exact=True))
        venom = page.get_by_test_id('venom-result'); expect(ready(venom, interact=False)).to_contain_text('2d8')
        turn(spider); open_all(page, spider)
        save(page, controls.get_by_test_id('end-wild-shape'))
        expect(ready(venom, interact=False)).to_be_visible()
        ready(venom.get_by_label('毒素豁免结果', exact=True)).select_option('passed')
        ready(venom.get_by_label('毒素实体骰', exact=True)).fill('3, 4')
        ready(venom.get_by_label('抗性', exact=True)).check(); save(page, venom.get_by_test_id('roll-venom'))
        expect(ready(venom.get_by_test_id('venom-damage'), interact=False)).to_contain_text('7 → 实际 1')
        ready(venom.get_by_label('本次毒伤使目标降至 0 生命', exact=True)).check(); save(page, venom.get_by_test_id('apply-venom'))
        expect(ready(venom, interact=False)).to_contain_text('中毒持续 1 小时')
        assert record(spider)['current_hp'] == 21

        # A fresh browser context exercises English labels and a narrow layout without stale locale state.
        en = browser.new_context(viewport={'width': 390, 'height': 844})
        en.add_init_script("localStorage.setItem('dnd-language','en')")
        mobile = en.new_page(); mobile.on('pageerror', lambda error: errors.append(str(error)))
        turn(spider); open_all(mobile, spider, True)
        mc = mobile.get_by_test_id('druid-controls')
        ready(mc.get_by_label('Wild Shape form', exact=True)).select_option('giant-spider')
        ready(mc.get_by_label('My character has seen this beast before', exact=True)).check(); save(mobile, mc.get_by_test_id('assume-wild-shape'))
        mn = mc.get_by_test_id('natural-actions'); ready(mn.get_by_label('Form attack target', exact=True)).fill('Goblin B')
        ready(mn.get_by_label('Physical form attack dice', exact=True)).fill('12')
        web = mn.get_by_test_id('natural-giant-spider:action:1')
        save(mobile, web.get_by_role('button', name='Attack +5', exact=True))
        expect(ready(web.get_by_role('button', name='Attack +5', exact=True), interact=False)).to_be_disabled()
        expect(ready(web.get_by_role('button', name='Check recharge', exact=True), interact=False)).to_be_disabled()
        turn(spider); open_all(mobile, spider, True)
        ready(web.get_by_label('Physical recharge die', exact=True)).fill('5')
        save(mobile, web.get_by_role('button', name='Check recharge', exact=True))
        expect(ready(web.get_by_test_id('form-recharge'), interact=False)).to_contain_text('Ready')
        overflow(mobile); ready(mc).scroll_into_view_if_needed()
        mobile.screenshot(path=str(artifacts / 'druid-mobile-en.png'), full_page=True)
        focused = mn.get_by_label('Form attack target', exact=True)
        ready(focused).focus(); expect(focused).to_be_focused()
        focus_box = focused.bounding_box(); tab_box = mobile.get_by_test_id('character-tab-combat').bounding_box()
        assert focus_box['y'] >= tab_box['y'] + tab_box['height'], 'Focused form target is hidden behind the sticky tabs'
        mobile.screenshot(path=str(artifacts / 'druid-mobile-actions-en.png'))
        ready(mobile.get_by_test_id('venom-results')).scroll_into_view_if_needed()
        mobile.screenshot(path=str(artifacts / 'druid-mobile-venom-en.png'))
        assert not errors, errors
        browser.close()
    print('Druid UI passed: direct transform/dedup, active HP, spell gate, Multiattack critical/miss/reload, Moon healing, form Hit Dice/body long rest, independent venom, Web recharge, Chinese/English and 390px layout')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
