from combat_navigation import ready
"""Monk actions resolve without opening the rules dialog, on isolated characters."""
import json
import os
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    data = None if body is None else json.dumps(body).encode()
    with urllib.request.urlopen(urllib.request.Request(API + path, data=data, method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

ids = []
def create(class_id, level, features):
    character = api('/characters', 'POST', {
        'name': '状态验收', 'race_id': 'human', 'class_id': class_id, 'level': level, 'max_hp': 100, 'current_hp': 100,
        'ability_scores_json': '{"str":14,"dex":18,"con":14,"int":10,"wis":16,"cha":18}',
        '_classes': [{'class_id': class_id, 'level': level}], '_features': [{'feature_id': feature, 'name': feature} for feature in features],
        '_inventory': [{'equipment_id': 'quarterstaff', 'quantity': 1}],
    })
    ids.append(character['id'])
    return character['id']


swords = create('bard', 14, ['bardic-inspiration-d10', 'swords--blade-flourish--lvl3', 'swords--master-flourish--lvl14'])
whispers = create('bard', 5, ['bardic-inspiration-d8', 'whispers--psychic-blades--lvl3'])
eloquence = create('bard', 14, ['bardic-inspiration-d10', 'eloquence--unsettling-words--lvl3', 'eloquence--unfailing-inspiration--lvl6', 'eloquence--infectious-inspiration--lvl14'])
def state(id): return json.loads(api(f'/characters/{id}')['combat_state_json'])
def used(id): return json.loads(api(f'/characters/{id}')['feature_resources_json'])['rule:bard:bardic-inspiration']['used']
try:
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width':1440,'height':1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(f'{UI}/characters/{swords}', wait_until='networkidle')
        ac = page.get_by_test_id('stat-armorClass')
        initial_ac = int(ac.inner_text().splitlines()[-1])
        row = page.get_by_test_id('class-controls-blade-flourish')
        ready(row.get_by_role('button', name='开始攻击动作 · 速度 +10 尺', exact=True)).click()
        expect(ready(page.get_by_test_id('bard-college-effects'), interact=False)).to_contain_text('速度 +10 尺')
        ready(row.get_by_label('学院附伤目标', exact=True)).fill('兽人')
        ready(row.get_by_label('这是自己回合攻击动作中的一击', exact=True)).check()
        ready(row.get_by_label('命中情况', exact=True)).select_option('critical')
        ready(row.get_by_label('实体骰录入', exact=True)).check()
        ready(row.get_by_label('实体骰类型', exact=True)).select_option('damage')
        inputs = row.get_by_role('spinbutton')
        expect(inputs).to_have_count(3)
        for index, value in enumerate(['12','3','6']): ready(inputs.nth(index)).fill(value)
        ready(row.get_by_role('button', name='记录并结算', exact=True)).dblclick()
        expect(ready(row.get_by_test_id('quick-result'), interact=False)).to_contain_text('21')
        expect(ready(ac, interact=False)).to_contain_text(str(initial_ac + 3))
        expect(ready(row.get_by_test_id('quick-damage'), interact=False)).to_be_disabled()
        assert used(swords) == 1 and state(swords)['classState']['bard']['flourishAc'] == 3
        page.reload(wait_until='networkidle')
        expect(ready(ac, interact=False)).to_contain_text(str(initial_ac + 3))
        ready(page.get_by_role('button', name='下一回合', exact=True)).click()
        expect(ready(ac, interact=False)).to_contain_text(str(initial_ac + 3))
        ready(page.get_by_role('button', name='我的回合开始', exact=True)).click()
        expect(ready(ac, interact=False)).to_contain_text(str(initial_ac))
        api(f'/characters/{swords}/actions', 'POST', {'type':'useFeatureResource','resourceId':'rule:bard:bardic-inspiration','amount':3})
        page.reload(wait_until='networkidle')
        ready(row.get_by_label('学院附伤目标', exact=True)).fill('兽人')
        ready(row.get_by_label('大师剑舞：使用 d6，不消耗激励', exact=True)).check()
        ready(row.get_by_label('剑舞方式', exact=True)).select_option('mobile')
        ready(row.get_by_label('这是自己回合攻击动作中的一击', exact=True)).check()
        ready(row.get_by_label('立即消耗反应，移动不超过步行速度，至目标 5 尺内的空位', exact=True)).check()
        ready(row.get_by_label('命中情况', exact=True)).select_option('hit')
        ready(row.get_by_test_id('quick-damage')).click()
        expect(ready(page.get_by_test_id('bard-college-effects'), interact=False)).to_contain_text('已消耗反应移动')
        assert used(swords) == 4 and state(swords)['classState']['reactionUsed']
        ready(row).scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts / 'bard-flourish-desktop.png'))
        # The ordinary weapon row saves these college options as a reusable combination.
        weapon = page.get_by_test_id('combat-action-weapon:quarterstaff')
        ready(weapon.get_by_test_id('quick-options')).click()
        ready(weapon.get_by_label('加入剑舞', exact=True)).check()
        ready(weapon.get_by_label('大师剑舞：使用 d6，不消耗激励', exact=True)).check()
        ready(weapon.get_by_role('button', name='保存组合预设', exact=True)).click()
        ready(page.get_by_test_id('preset-name')).fill('大师剑舞组合')
        ready(page.get_by_test_id('save-dice-preset')).click()
        expect(page.get_by_role('dialog')).not_to_be_visible()
        assert state(swords)['presets'][0]['weaponOptions']['flourish']['master']
        page.reload(wait_until='networkidle')
        preset = page.locator('[data-testid^="combat-action-preset:"]')
        expect(ready(preset.get_by_label('学院附伤目标', exact=True), interact=False)).to_have_value('')
        expect(preset.get_by_label('这是自己回合攻击动作中的一击', exact=True)).not_to_be_checked()
        page.goto(f'{UI}/characters/{whispers}', wait_until='networkidle')
        row = page.get_by_test_id('class-controls-psychic-blades')
        ready(row.get_by_label('学院附伤目标', exact=True)).fill('兽人')
        ready(row.get_by_label('命中情况', exact=True)).select_option('critical')
        ready(row.get_by_test_id('quick-damage')).click()
        expect(ready(row.get_by_test_id('quick-result'), interact=False)).to_be_visible()
        assert len(state(whispers)['history'][0]['rows'][1]['dice']) == 6
        ready(page.get_by_role('button', name='下一回合', exact=True)).click()
        ready(page.get_by_label('即将开始的是同轮额外回合（不重置心灵之刃）', exact=True)).check()
        ready(page.get_by_role('button', name='我的回合开始', exact=True)).click()
        expect(ready(row.get_by_test_id('quick-damage'), interact=False)).to_be_disabled()
        ready(page.get_by_role('button', name='下一回合', exact=True)).click()
        ready(page.get_by_role('button', name='我的回合开始', exact=True)).click()
        expect(ready(row.get_by_test_id('quick-damage'), interact=False)).to_be_enabled()
        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        page.set_viewport_size({'width':390,'height':844})
        page.goto(f'{UI}/characters/{eloquence}', wait_until='networkidle')
        unsettle = page.get_by_test_id('class-controls-unsettling-words')
        ready(unsettle.get_by_label('Target name', exact=True)).fill('Orc')
        ready(unsettle.get_by_label('Physical inspiration die (blank to roll)', exact=True)).fill('7')
        ready(unsettle.get_by_role('checkbox')).check()
        ready(unsettle.get_by_role('button', name='Roll & apply Unsettling Words', exact=True)).dblclick()
        effect = page.get_by_test_id('unsettled-target')
        expect(ready(effect, interact=False)).to_contain_text('−7')
        page.reload(wait_until='networkidle')
        ready(effect.get_by_label('Target save total (before penalty)', exact=True)).fill('19')
        ready(effect.get_by_role('button', name='Apply penalty & end', exact=True)).click()
        expect(effect).to_have_count(0)
        expect(ready(page.get_by_test_id('bard-college-effects').get_by_role('status'), interact=False)).to_contain_text('19 − 7 = 12')
        give = page.get_by_test_id('class-controls-bardic-inspiration')
        ready(give.get_by_label('Target name', exact=True)).fill('Ally')
        ready(give.get_by_role('checkbox')).check()
        ready(give.get_by_test_id('resolve-class-action')).click()
        card = page.get_by_test_id('inspiration-target')
        ready(card.get_by_label('Original roll / healing total', exact=True)).fill('15')
        ready(card.get_by_label('Target chooses to use it before success/failure is announced', exact=True)).check()
        ready(card.get_by_role('button', name='Use this inspiration die', exact=True)).click()
        expect(ready(card.get_by_role('status'), interact=False)).to_be_visible()
        ready(card.get_by_role('button', name='Success · consume die', exact=True)).click()
        spread = page.get_by_test_id('class-controls-infectious-inspiration')
        expect(ready(spread, interact=False)).to_contain_text('Ally succeeded')
        page.reload(wait_until='networkidle')
        ready(spread.get_by_label('Target name', exact=True)).fill('Another ally')
        ready(spread.get_by_role('checkbox')).check()
        ready(spread).scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts / 'bard-infectious-mobile.png'))
        before = used(eloquence)
        ready(spread.get_by_role('button', name='Spread inspiration as a reaction', exact=True)).dblclick()
        expect(ready(spread.get_by_role('status'), interact=False)).to_contain_text('no Bardic Inspiration use')
        expect(ready(page.get_by_test_id('inspiration-target'), interact=False)).to_contain_text('Another ally')
        assert used(eloquence) == before
        assert json.loads(api(f'/characters/{eloquence}')['feature_resources_json'])['rule:bard:infectious-inspiration']['used'] == 1
        assert state(eloquence)['classState']['reactionUsed']
        assert not errors, errors
        browser.close()
    print('Bard colleges UI: direct Flourish/critical/AC/Master/mobile reaction, saved options, Psychic extra-turn limit, Unsettling and Infectious in Chinese/English passed')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
