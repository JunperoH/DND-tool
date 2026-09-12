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
    data = None if body is None else json.dumps(body).encode()
    with urllib.request.urlopen(urllib.request.Request(API + path, data=data, method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

character = api('/characters', 'POST', {
    'name': '武僧验收', 'race_id': 'human', 'class_id': 'monk', 'level': 20, 'max_hp': 100, 'current_hp': 100,
    'ability_scores_json': '{"str":14,"dex":18,"con":14,"int":10,"wis":16,"cha":10}',
    '_classes': [{'class_id': 'monk', 'level': 20}],
    '_features': [{'feature_id': id, 'name': id} for id in ['martial-arts', 'ki', 'flurry-of-blows', 'patient-defense', 'step-of-the-wind', 'stunning-strike', 'diamond-soul', 'empty-body', 'perfect-self']],
    '_inventory': [{'equipment_id': 'quarterstaff', 'quantity': 1, 'is_equipped': 1}],
})
id = character['id']

def state():
    return json.loads(api(f'/characters/{id}')['combat_state_json'])

try:
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
        expect(page.get_by_test_id('weapon-attack-unarmed-strike')).to_have_text('+10')
        expect(page.get_by_test_id('weapon-damage-quarterstaff')).to_have_text('1d10 +4')
        flurry = page.get_by_test_id('class-controls-flurry-of-blows')
        expect(flurry.get_by_test_id('resolve-class-action')).to_be_disabled()
        flurry.get_by_role('checkbox').check()
        flurry.get_by_test_id('resolve-class-action').dblclick()
        expect(flurry).to_contain_text('气 19/20')
        first, second = flurry.get_by_test_id('monk-strike-0'), flurry.get_by_test_id('monk-strike-1')
        first.get_by_test_id('quick-attack').dblclick()
        expect(first.get_by_test_id('quick-attack')).to_be_disabled()
        page.reload(wait_until='networkidle')
        expect(first.get_by_test_id('quick-attack')).to_be_disabled()
        first.get_by_label('本击命中情况', exact=True).select_option('critical')
        first.get_by_test_id('quick-options').click()
        first.get_by_label('实体骰录入', exact=True).check()
        first.get_by_role('spinbutton').fill('15')
        first.get_by_role('button', name='记录并结算', exact=True).dblclick()
        expect(first).to_contain_text('已结算')
        expect(first.get_by_test_id('quick-result')).to_contain_text('15')
        second.get_by_label('本击命中情况', exact=True).select_option('miss')
        second.get_by_role('button', name='记录未命中', exact=True).click()
        expect(second).to_contain_text('已结算')
        page.reload(wait_until='networkidle')
        expect(first.get_by_label('本击命中情况', exact=True)).to_have_value('critical')
        expect(second.get_by_label('本击命中情况', exact=True)).to_have_value('miss')
        assert len(state()['history']) == 2
        assert json.loads(api(f'/characters/{id}')['feature_resources_json'])['rule:monk:ki']['used'] == 1
        expect(page.get_by_test_id('class-controls-patient-defense').get_by_test_id('resolve-class-action')).to_be_disabled()
        first.get_by_test_id('quick-attack').scroll_into_view_if_needed()
        page.screenshot(path=str(artifacts / 'monk-flurry-desktop.png'))
        page.get_by_role('button', name='下一回合', exact=True).click()
        expect(first).not_to_be_visible()
        page.get_by_role('button', name='我的回合开始', exact=True).click()
        dodge = page.get_by_test_id('class-controls-patient-defense')
        dodge.get_by_test_id('resolve-class-action').click()
        expect(page.get_by_test_id('monk-effects')).to_contain_text('闪避')
        page.get_by_role('button', name='下一回合', exact=True).click()
        expect(page.get_by_test_id('monk-effects')).to_contain_text('闪避')
        page.get_by_role('button', name='我的回合开始', exact=True).click()
        expect(page.get_by_test_id('monk-effects')).not_to_be_visible()
        weapon = page.get_by_test_id('combat-action-weapon:quarterstaff')
        weapon.get_by_test_id('quick-options').click()
        weapon.get_by_label('本击加入震慑拳（1 气）', exact=True).check()
        expect(weapon.get_by_test_id('quick-damage')).to_be_disabled()
        weapon.get_by_label('本击震慑目标', exact=True).fill('豺狼人')
        weapon.get_by_label('命中情况', exact=True).select_option('hit')
        weapon.get_by_label('实体骰录入', exact=True).check()
        weapon.get_by_role('spinbutton').fill('10')
        weapon.get_by_role('button', name='记录并结算', exact=True).dblclick()
        expect(weapon.get_by_test_id('quick-result')).to_contain_text('10')
        expect(page.get_by_test_id('monk-effects')).to_contain_text('DC 17')
        page.get_by_test_id('monk-effects').get_by_role('button', name='目标豁免失败', exact=True).click()
        expect(page.get_by_test_id('monk-effects')).not_to_contain_text('待豁免')
        page.get_by_test_id('class-controls-empty-body').get_by_test_id('resolve-class-action').click()
        modifiers = page.get_by_test_id('damage-modifiers')
        modifiers.locator('summary').click()
        modifiers.get_by_label('伤害类型', exact=True).select_option('fire')
        page.get_by_test_id('hp-amount').fill('11')
        page.get_by_test_id('take-damage').click()
        expect(page.get_by_test_id('hp-current')).to_have_text('95')
        page.get_by_role('button', name='Switch to English', exact=True).click()
        page.set_viewport_size({'width': 390, 'height': 844})
        page.reload(wait_until='networkidle')
        diamond = page.get_by_test_id('class-controls-diamond-soul')
        diamond.get_by_label('Diamond Soul save', exact=True).select_option('cha')
        diamond.get_by_label('Use physical dice', exact=True).check()
        diamond.get_by_label('Raw d20 result', exact=True).fill('2')
        diamond.get_by_label('This save failed; its failure is not recorded yet; use the reroll', exact=True).check()
        diamond.get_by_test_id('resolve-class-action').click()
        expect(diamond.get_by_role('status')).to_contain_text('rerolled: 8')
        diamond.get_by_test_id('resolve-class-action').scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        assert page.get_by_role('dialog').count() == 0
        page.screenshot(path=str(artifacts / 'monk-high-level-mobile.png'))
        resources = json.loads(api(f'/characters/{id}')['feature_resources_json'])
        resources['rule:monk:ki']['used'] = 20
        api(f'/characters/{id}', 'PUT', {'feature_resources_json': json.dumps(resources)})
        page.reload(wait_until='networkidle')
        expect(dodge.get_by_test_id('resolve-class-action')).to_be_disabled()
        perfect = page.get_by_test_id('class-controls-perfect-self')
        perfect.get_by_label('Rolling initiative now with no ki remaining', exact=True).check()
        perfect.get_by_test_id('resolve-class-action').dblclick()
        expect(perfect).to_contain_text('Ki 4/20')
        expect(perfect.get_by_test_id('resolve-class-action')).to_be_disabled()
        assert not errors, errors
        browser.close()
        print('PASS monk UI: unarmed/weapon dice, separate Flurry, physical crit, miss, one ki, persisted strikes, effects, target saves, resistance, high-level features, exhaustion, English and mobile')
finally:
    api(f'/characters/{id}', 'DELETE')
