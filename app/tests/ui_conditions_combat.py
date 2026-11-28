from combat_navigation import ready
from tracked_fixture import tracked_creation_body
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
monk = create('monk', 7, ['ki', 'stillness-of-mind', 'patient-defense', 'martial-arts'])
paladin = create('paladin', 14, ['lay-on-hands', 'cleansing-touch', 'divine-health'])

def state(id):
    return json.loads(api(f'/characters/{id}')['combat_state_json'])

try:
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(f'{UI}/characters/{monk}', wait_until='networkidle')
        panel = page.get_by_test_id('self-effects')
        def add(name, kind, conditions, english=''):
            ready(panel.get_by_role('button', name='记录详细效果', exact=True)).click()
            editor = panel.get_by_test_id('self-effect-editor')
            ready(editor.get_by_label('效果／来源名称', exact=True)).fill(name)
            ready(editor.get_by_label('英文名称（可选）', exact=True)).fill(english)
            ready(editor.get_by_label('效果类型', exact=True)).select_option(kind)
            for condition in conditions:
                ready(editor.get_by_label(condition, exact=True)).check()
            ready(editor.get_by_role('button', name='记录到自身', exact=True)).dblclick()
            expect(editor).not_to_be_visible()
        selector = ready(panel.get_by_role('combobox', name='添加状态', exact=True))
        record = panel.get_by_role('button', name='记录', exact=True)
        expect(panel.get_by_test_id('self-effect-editor')).not_to_be_visible()
        expect(record).to_be_disabled()
        selector.select_option(label='倒地')
        record.click()
        expect(panel.get_by_test_id('self-effect')).to_have_count(1)
        expect(selector).to_have_value('')
        effect = state(monk)['selfEffects'][0]
        assert (effect['name'], effect['nameEn'], effect['conditions'], effect['expiry']) == ('倒地', 'Prone', ['prone'], None)
        page.reload(wait_until='networkidle')
        ready(panel.get_by_role('button', name='结束 倒地', exact=True)).click()
        expect(panel.get_by_test_id('self-effect')).to_have_count(0)
        add('魅惑甲', 'spell', ['魅惑', '目盲'], 'Charm A')
        add('魅惑乙', 'other', ['魅惑'], 'Charm B')
        stillness = page.get_by_test_id('class-controls-stillness-of-mind')
        expect(ready(stillness.get_by_test_id('resolve-class-action'), interact=False)).to_be_disabled()
        weapon = page.get_by_test_id('combat-action-weapon:quarterstaff')
        expect(ready(weapon.get_by_test_id('quick-attack'), interact=False)).to_be_disabled()
        ready(weapon.get_by_label('本次目标不是任何魅惑我的生物', exact=True)).check()
        ready(weapon.get_by_test_id('quick-attack')).click()
        expect(ready(weapon.get_by_test_id('quick-result'), interact=False)).to_be_visible()
        assert state(monk)['history'][0]['mode'] == 'disadvantage'
        first = next(effect['id'] for effect in state(monk)['selfEffects'] if effect['name'] == '魅惑甲')
        ready(stillness.get_by_label('要解除的自身效果', exact=True)).select_option(first)
        ready(stillness.get_by_test_id('resolve-class-action')).dblclick()
        expect(ready(stillness.get_by_role('status'), interact=False)).to_contain_text('以动作结束魅惑甲')
        expect(panel.get_by_test_id('self-effect')).to_have_count(1)
        assert json.loads(api(f'/characters/{monk}')['feature_resources_json'])['rule:monk:ki']['used'] == 0
        page.reload(wait_until='networkidle')
        expect(panel.get_by_test_id('self-effect')).to_have_count(1)
        ready(stillness.get_by_test_id('resolve-class-action')).click()
        expect(panel.get_by_test_id('self-effect')).to_have_count(0)
        ready(page.get_by_test_id('class-controls-patient-defense').get_by_test_id('resolve-class-action')).click()
        expect(ready(page.get_by_test_id('monk-effects'), interact=False)).to_be_visible()
        add('催眠图纹', 'spell', ['魅惑', '失能'], 'Hypnotic Pattern')
        expect(ready(stillness.get_by_test_id('resolve-class-action'), interact=False)).to_be_disabled()
        expect(ready(weapon.get_by_test_id('quick-attack'), interact=False)).to_be_disabled()
        expect(page.get_by_test_id('monk-effects')).not_to_be_visible()
        expect(ready(page.get_by_label('专注追踪', exact=True), interact=False)).to_be_disabled()
        ready(panel.get_by_role('button', name='结束 催眠图纹', exact=True)).click()
        expect(panel.get_by_test_id('self-effect')).to_have_count(0)
        add('毒素甲', 'poison', ['中毒'], 'Poison A')
        ready(weapon.get_by_test_id('quick-attack')).click()
        expect(ready(weapon.get_by_test_id('quick-result'), interact=False)).to_be_visible()
        assert state(monk)['history'][0]['mode'] == 'disadvantage'
        ready(panel).scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts / 'self-effects-desktop.png'))
        page.goto(f'{UI}/characters/{paladin}', wait_until='networkidle')
        add('疾病甲', 'disease', [], 'Disease A')
        expect(ready(panel.get_by_role('status'), interact=False)).to_contain_text('未生效')
        expect(panel.get_by_test_id('self-effect')).to_have_count(0)
        add('毒素甲', 'poison', ['中毒'], 'Poison A')
        add('毒素乙', 'poison', ['中毒'], 'Poison B')
        hands = page.get_by_test_id('class-controls-lay-on-hands')
        ready(hands.get_by_label('圣疗用途', exact=True)).select_option('cure-self')
        ready(hands.get_by_label('毒素甲 · 5', exact=True)).check()
        ready(hands.get_by_label('毒素乙 · 5', exact=True)).check()
        ready(hands.get_by_role('checkbox').last).check()
        ready(hands.get_by_test_id('resolve-class-action')).dblclick()
        expect(panel.get_by_test_id('self-effect')).to_have_count(0)
        assert json.loads(api(f'/characters/{paladin}')['feature_resources_json'])['rule:paladin:lay-on-hands']['used'] == 10
        add('致盲术', 'spell', ['目盲'], 'Blindness')
        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        page.set_viewport_size({'width': 390, 'height': 844})
        page.reload(wait_until='networkidle')
        cleanse = page.get_by_test_id('class-controls-cleansing-touch')
        expect(ready(cleanse, interact=False)).to_contain_text('Cleansing Touch 4/4')
        ready(cleanse.get_by_test_id('resolve-class-action')).dblclick()
        expect(ready(cleanse, interact=False)).to_contain_text('Cleansing Touch 3/4')
        expect(panel.get_by_test_id('self-effect')).to_have_count(0)
        ready(cleanse.get_by_label('Cleansing Touch target', exact=True)).select_option('other')
        ready(cleanse.get_by_label('Target name', exact=True)).fill('Ally')
        ready(cleanse.get_by_label('Spell to end', exact=True)).fill('Hold Person')
        ready(cleanse.get_by_label('Target is willing and I am touching it', exact=True)).check()
        ready(cleanse.get_by_test_id('resolve-class-action')).dblclick()
        expect(ready(cleanse, interact=False)).to_contain_text('Cleansing Touch 2/4')
        expect(ready(cleanse.get_by_role('status'), interact=False)).to_contain_text('apply on the target sheet')
        ready(cleanse).scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        assert page.get_by_role('dialog').count() == 0
        page.screenshot(path=str(artifacts / 'cleansing-touch-mobile.png'))
        assert not errors, errors
        browser.close()
    print('PASS conditions UI: separate sources, inline Stillness/cure/cleanse, charm target gate, poison roll, incapacity, lost Dodge/concentration, immunity, exact costs, reload, English 390px and Chinese desktop')
finally:
    for id in ids:
        api(f'/characters/{id}', 'DELETE')
