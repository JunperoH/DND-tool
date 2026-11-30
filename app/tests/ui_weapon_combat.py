from combat_navigation import ready
"""Acceptance of combined class damage and persistent Barbarian effects."""
import json
import os
import uuid
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API = os.environ['API_BASE_URL']
UI = os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)

from tracked_fixture import action_dice, tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    data = None if body is None else json.dumps(body).encode()
    with urllib.request.urlopen(urllib.request.Request(API + path, data=data, method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

character = api('/characters', 'POST', {
    'name': 'Weapon combination acceptance', 'race_id': 'human', 'class_id': 'barbarian',
    'level': 20, 'max_hp': 100, 'current_hp': 100,
    'ability_scores_json': '{"str":18,"dex":14,"con":14,"int":14,"wis":14,"cha":14}',
    '_classes': [{'class_id': 'barbarian', 'level': 11}, {'class_id': 'rogue', 'level': 5}, {'class_id': 'paladin', 'level': 2}, {'class_id': 'wizard', 'level': 2}],
    '_features': [{'feature_id': id, 'name': id} for id in ['rage', 'reckless-attack', 'relentless-rage', 'brutal-critical-1-die', 'sneak-attack', 'divine-smite']],
    '_inventory': [{'equipment_id': 'rapier', 'quantity': 1, 'is_equipped': 1}],
    '_spells': [{'spell_id': 'hex', 'is_prepared': 1}, {'spell_id': 'shield', 'is_prepared': 1}],
    'spell_slots_total_json': '[4,2]', 'spell_slots_used_json': '[0,0]',
})
id = character['id']

def state():
    return json.loads(api(f'/characters/{id}')['combat_state_json'])

try:
    api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': character['revision'], 'selection': {'ability': 'cast-spell', 'spellId': 'hex', 'pool': 'regular', 'slotLevel': 1}})
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
        ready(page.get_by_role('button', name='收藏 狂暴', exact=True)).click()
        expect(ready(page.get_by_role('button', name='取消收藏 狂暴', exact=True), interact=False)).to_have_attribute('aria-pressed', 'true')
        rage = page.get_by_test_id('class-controls-rage')
        ready(rage.get_by_role('button', name='进入狂暴', exact=True)).dblclick()
        expect(ready(rage, interact=False)).to_contain_text('狂暴中，剩余 10 轮')
        assert state()['concentration'] == ''
        assert json.loads(api(f'/characters/{id}')['feature_resources_json'])['rule:barbarian:rage']['used'] == 1
        expect(ready(page.get_by_test_id('combat-effects'), interact=False)).to_contain_text('不能施法或专注')
        reckless = page.get_by_test_id('class-controls-reckless-attack')
        ready(reckless.get_by_role('checkbox')).check()
        ready(reckless.get_by_test_id('resolve-class-action')).click()
        expect(ready(page.get_by_test_id('combat-effects'), interact=False)).to_contain_text('敌人攻击你有优势')
        weapon = page.get_by_test_id('combat-action-weapon:rapier')
        expect(ready(weapon.get_by_test_id('quick-damage'), interact=False)).to_contain_text('1d8 +7')
        ready(weapon.get_by_test_id('quick-options')).click()
        ready(weapon.get_by_label('加入偷袭（每回合一次）', exact=True)).check()
        ready(weapon.get_by_label('加入至圣斩', exact=True)).check()
        ready(weapon.get_by_label('至圣斩法术位', exact=True)).select_option('regular:2')
        expect(ready(weapon.get_by_test_id('quick-damage'), interact=False)).to_be_disabled()
        ready(weapon.get_by_label('命中情况', exact=True)).select_option('critical')
        expect(ready(weapon.get_by_test_id('quick-damage'), interact=False)).to_contain_text('6d6')
        expect(ready(weapon.get_by_test_id('quick-damage'), interact=False)).to_contain_text('6d8')
        with action_dice(page,[15,5,24,30],field='manual'):
            ready(weapon.get_by_test_id('quick-damage')).dblclick()
        expect(ready(weapon.get_by_test_id('quick-result'), interact=False)).to_contain_text('74')
        assert len(state()['history']) == 1, 'Double click must settle the combined roll once'
        assert [row['bonus'] for row in state()['history'][0]['rows']] == [7, 0, 0, 0]
        assert json.loads(api(f'/characters/{id}')['spell_slots_used_json']) == [1, 1]
        expect(ready(weapon.get_by_test_id('quick-damage'), interact=False)).to_be_disabled()
        ready(weapon.get_by_role('button', name='保存组合预设', exact=True)).click()
        expect(ready(page.get_by_test_id('preset-source-preview'), interact=False)).to_contain_text('1d8 +7')
        expect(ready(page.get_by_test_id('preset-source-preview'), interact=False)).to_contain_text('偷袭 · 3d6')
        expect(ready(page.get_by_test_id('preset-source-preview'), interact=False)).to_contain_text('至圣斩 · 3d8')
        ready(page.get_by_test_id('preset-name')).fill('细剑附伤组合')
        ready(page.get_by_test_id('save-dice-preset')).click()
        expect(page.get_by_role('dialog')).not_to_be_visible()
        assert state()['presets'][0]['weaponOptions']['sneak']
        assert state()['presets'][0]['weaponOptions']['smite']['level'] == 2
        assert not state()['presets'][0]['weaponOptions']['critical'], 'Critical is a per-hit decision'
        expect(ready(rage, interact=False)).to_be_visible()
        expect(ready(weapon, interact=False)).to_be_visible()
        assert 'feature:rage' in state()['favorites'], 'Saving a first preset preserves explicitly favorited actions'
        ready(page.get_by_role('button', name='下一回合', exact=True)).click()
        expect(ready(page.get_by_test_id('combat-effects'), interact=False)).to_contain_text('剩余 10 轮')
        ready(page.get_by_role('button', name='我的回合开始', exact=True)).click()
        expect(ready(page.get_by_test_id('combat-effects'), interact=False)).to_contain_text('剩余 9 轮')
        expect(page.get_by_test_id('combat-effects')).not_to_contain_text('敌人攻击你有优势')
        modifiers = page.get_by_test_id('damage-modifiers')
        ready(modifiers.locator('summary')).click()
        ready(modifiers.get_by_label('伤害类型', exact=True)).select_option('slashing')
        ready(page.get_by_test_id('hp-amount')).fill('11')
        ready(page.get_by_test_id('take-damage')).click()
        expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('95')
        ready(page.get_by_test_id('combat-effects')).scroll_into_view_if_needed()
        page.screenshot(path=str(artifacts / 'barbarian-effects-desktop.png'))
        # Set up a low-HP trigger only on the isolated fixture, then verify its real controls.
        api(f'/characters/{id}', 'PUT', {'current_hp': 2})
        page.reload(wait_until='networkidle')
        ready(modifiers.locator('summary')).click()
        ready(modifiers.get_by_label('伤害类型', exact=True)).select_option('fire')
        ready(page.get_by_test_id('hp-amount')).fill('5')
        with action_dice(page,2,field='relentlessRoll'):
            ready(page.get_by_test_id('take-damage')).click()
        expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('1')
        assert state()['classState']['effects']['relentlessUses'] == 1
        expect(ready(page.get_by_test_id('class-action-log'), interact=False)).to_contain_text('坚韧狂暴 · 检定 10')
        assert any('DC 10' in event['summary'] for event in state()['classState']['events'])
        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        page.set_viewport_size({'width': 390, 'height': 844})
        page.reload(wait_until='networkidle')
        preset = page.get_by_test_id(f"combat-action-preset:{state()['presets'][0]['id']}")
        ready(preset.get_by_test_id('quick-options')).click()
        expect(ready(preset.get_by_label('Add Sneak Attack (once per turn)', exact=True), interact=False)).to_be_checked()
        expect(ready(preset.get_by_label('Add Divine Smite', exact=True), interact=False)).to_be_checked()
        expect(ready(preset.get_by_label('Divine Smite slot', exact=True), interact=False)).to_have_value('regular:2')
        expect(ready(preset.get_by_label('Attack outcome', exact=True), interact=False)).to_have_value('pending')
        ready(preset.get_by_label('Attack mode', exact=True)).select_option('advantage')
        ready(preset.get_by_label('Attack outcome', exact=True)).select_option('hit')
        ready(preset.get_by_test_id('quick-damage')).dblclick()
        expect(ready(preset.get_by_test_id('quick-result'), interact=False)).to_be_visible()
        assert json.loads(api(f'/characters/{id}')['spell_slots_used_json']) == [1, 2]
        expect(ready(preset.get_by_test_id('quick-damage'), interact=False)).to_be_disabled()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        assert page.get_by_role('dialog').count() == 0
        ready(preset.get_by_test_id('quick-attack')).scroll_into_view_if_needed()
        page.screenshot(path=str(artifacts / 'weapon-combination-mobile.png'))
        # An intentionally empty list must survive refresh instead of restoring defaults.
        listed = state()
        listed['favorites'] = [f"preset:{listed['presets'][0]['id']}"]
        api(f'/characters/{id}', 'PUT', {'combat_state_json': json.dumps(listed)})
        page.reload(wait_until='networkidle')
        ready(preset.get_by_role('button', name='Unfavorite 细剑附伤组合', exact=True)).click()
        ready(page.get_by_role('button', name='Favorites', exact=True)).click()
        expect(page.get_by_text('No favorites yet. Star an action to add it here.', exact=True)).to_be_visible()
        page.reload(wait_until='networkidle')
        ready(page.get_by_role('button', name='Favorites', exact=True)).click()
        expect(page.get_by_text('No favorites yet. Star an action to add it here.', exact=True)).to_be_visible()
        assert state()['favorites'] == [] and state()['favoritesConfigured']
        assert not errors, errors
        browser.close()
        print('PASS weapon UI: Rage/concentration, Reckless, combined critical physical dice, one-time costs, saved options, own turns, resistance, Relentless, reload, English and mobile')
finally:
    api(f'/characters/{id}', 'DELETE')
