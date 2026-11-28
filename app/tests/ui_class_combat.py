from combat_navigation import ready
"""Verify linked class actions on isolated characters, in both languages."""
import json
import os
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API = os.environ['API_BASE_URL']
UI = os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI
ids = []
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    data = None if body is None else json.dumps(body).encode()
    with urllib.request.urlopen(urllib.request.Request(API + path, data=data, method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

def actor(cls, level, features, **extra):
    character = api('/characters', 'POST', {
        'name': f'{cls.title()} acceptance', 'race_id': 'human', 'class_id': cls, 'level': level,
        'max_hp': 80, 'current_hp': 30,
        'ability_scores_json': '{"str":16,"dex":16,"con":14,"int":10,"wis":12,"cha":16}',
        '_classes': [{'class_id': cls, 'level': level}],
        '_features': [{'feature_id': feature, 'name': feature, 'source_type': f'class:{cls}'} for feature in features],
        '_inventory': [{'equipment_id': 'rapier', 'quantity': 1, 'is_equipped': 1}], **extra,
    })
    ids.append(character['id'])
    return character['id']

def no_overflow(page):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    assert page.get_by_role('dialog').count() == 0

try:
    rogue = actor('rogue', 5, ['sneak-attack', 'cunning-action', 'uncanny-dodge'])
    paladin = actor('paladin', 5, ['lay-on-hands', 'divine-smite'], spell_slots_total_json='[4,2]', spell_slots_used_json='[0,0]')
    fighter = actor('fighter', 17, ['second-wind', 'action-surge-2-uses', 'indomitable-3-uses'], saving_throw_prof_json='["str","con"]', proficiency_bonus=6)
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(f'{UI}/characters/{rogue}', wait_until='networkidle')
        sneak = page.get_by_test_id('class-controls-sneak-attack')
        expect(ready(sneak, interact=False)).to_be_visible()
        expect(ready(sneak, interact=False)).to_contain_text('3d6')
        expect(ready(sneak.get_by_test_id('resolve-class-action'), interact=False)).to_be_disabled()
        ready(sneak.get_by_label('偷袭命中方式', exact=True)).select_option('advantage')
        ready(sneak.get_by_label('本次武器攻击已命中', exact=True)).check()
        ready(sneak.get_by_label('本次暴击', exact=True)).check()
        expect(ready(sneak, interact=False)).to_contain_text('6d6')
        ready(sneak.get_by_label('使用实体骰', exact=True)).check()
        ready(sneak.get_by_label('附加伤害合计', exact=True)).fill('24')
        ready(sneak.get_by_test_id('resolve-class-action')).dblclick()
        expect(ready(sneak, interact=False)).to_contain_text('附加 24 点伤害')
        expect(ready(sneak.get_by_test_id('resolve-class-action'), interact=False)).to_be_disabled()
        state = json.loads(api(f'/characters/{rogue}')['combat_state_json'])
        assert len(state['history']) == 1 and state['history'][0]['formula'] == '6d6'
        ready(page.get_by_role('button', name='下一回合', exact=True)).click()
        expect(ready(sneak.get_by_test_id('resolve-class-action'), interact=False)).to_be_enabled()
        no_overflow(page)
        page.screenshot(path=str(artifacts / 'class-rogue-desktop.png'), full_page=True)
        page.reload(wait_until='networkidle')
        expect(ready(page.get_by_test_id('class-action-log'), interact=False)).to_contain_text('附加 24 点伤害')

        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        page.set_viewport_size({'width': 390, 'height': 844})
        page.goto(f'{UI}/characters/{paladin}', wait_until='networkidle')
        smite = page.get_by_test_id('class-controls-divine-smite')
        ready(smite.get_by_label('Divine Smite slot', exact=True)).select_option('regular:2')
        ready(smite.get_by_label('Target is undead or a fiend (+1d8)', exact=True)).check()
        ready(smite.get_by_label('Critical hit', exact=True)).check()
        ready(smite.get_by_label('This melee weapon attack hit', exact=True)).check()
        expect(ready(smite, interact=False)).to_contain_text('8d8')
        ready(smite.get_by_test_id('resolve-class-action')).dblclick()
        expect(ready(smite.get_by_role('status'), interact=False)).to_contain_text('8d8')
        resolved = api(f'/characters/{paladin}')
        assert json.loads(resolved['spell_slots_used_json']) == [0, 1]
        assert len(json.loads(resolved['combat_state_json'])['history']) == 1
        ready(smite).scroll_into_view_if_needed()
        no_overflow(page)
        page.screenshot(path=str(artifacts / 'class-paladin-mobile.png'))
        healing = page.get_by_test_id('class-controls-lay-on-hands')
        ready(healing.get_by_label('Lay on Hands points', exact=True)).fill('10')
        ready(healing.get_by_label('Target is neither undead nor a construct', exact=True)).check()
        ready(healing.get_by_test_id('resolve-class-action')).click()
        expect(ready(healing, interact=False)).to_contain_text('Restored 10 HP to self')
        assert api(f'/characters/{paladin}')['current_hp'] == 40
        ready(healing.get_by_label('Lay on Hands use', exact=True)).select_option('heal-other')
        ready(healing.get_by_label('Lay on Hands target', exact=True)).fill('Ally')
        ready(healing.get_by_label('Lay on Hands points', exact=True)).fill('5')
        ready(healing.get_by_label('Target is neither undead nor a construct', exact=True)).check()
        ready(healing.get_by_test_id('resolve-class-action')).click()
        expect(ready(healing, interact=False)).to_contain_text('Ally: heal 5 HP')
        assert api(f'/characters/{paladin}')['current_hp'] == 40
        no_overflow(page)

        page.goto(f'{UI}/characters/{fighter}', wait_until='networkidle')
        surge = page.get_by_test_id('class-controls-action-surge')
        ready(surge.get_by_test_id('resolve-class-action')).click()
        expect(ready(surge, interact=False)).to_contain_text('Used this turn')
        expect(ready(surge.get_by_test_id('resolve-class-action'), interact=False)).to_be_disabled()
        ready(page.get_by_role('button', name='Next turn', exact=True)).click()
        expect(ready(surge.get_by_test_id('resolve-class-action'), interact=False)).to_be_disabled()
        ready(page.get_by_role('button', name='Start my turn', exact=True)).click()
        expect(ready(surge.get_by_test_id('resolve-class-action'), interact=False)).to_be_enabled()
        indomitable = page.get_by_test_id('class-controls-indomitable')
        ready(indomitable.get_by_label('Saving throw ability', exact=True)).select_option('str')
        ready(indomitable.get_by_label('Use physical dice', exact=True)).check()
        ready(indomitable.get_by_label('Raw die result', exact=True)).fill('7')
        ready(indomitable.get_by_label('This save failed; use the new result', exact=True)).check()
        ready(indomitable.get_by_test_id('resolve-class-action')).click()
        expect(ready(indomitable, interact=False)).to_contain_text('save rerolled: 16')
        ready(indomitable).scroll_into_view_if_needed()
        no_overflow(page)
        assert indomitable.get_by_label('This save failed; use the new result', exact=True).bounding_box()['width'] >= 10
        page.screenshot(path=str(artifacts / 'class-fighter-mobile.png'))
        assert not errors, errors
        browser.close()
        print('PASS class combat UI: rogue conditions/turn/critical, paladin slots/target healing, fighter extra action/save, double click, reload, bilingual, mobile')
finally:
    for id in ids:
        api(f'/characters/{id}', 'DELETE')
