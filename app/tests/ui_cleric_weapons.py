from combat_navigation import ready
"""Divine Strike on direct weapon and feature rows, using an isolated database."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

def create(domain, level=8, extra=None):
    features = ['channel-divinity-1-rest', f'{domain}--divine-strike--lvl8', *(extra or [])]
    record = api('/characters', 'POST', {'name': '神圣打击浏览器验收', 'race_id': 'human', 'class_id': 'cleric', 'level': level, 'max_hp': 50, 'current_hp': 50,
        'ability_scores_json': '{"str":14,"dex":12,"con":14,"int":10,"wis":18,"cha":14}',
        '_classes': [{'class_id': 'cleric', 'subclass_id': domain, 'level': level}],
        '_features': [{'feature_id': feature, 'name': feature} for feature in features],
        '_inventory': [{'equipment_id': weapon, 'quantity': 1, 'is_equipped': 1} for weapon in ['rapier', 'longbow']]})
    ids.append(record['id']); return record['id']

def state(id): return json.loads(api(f'/characters/{id}')['combat_state_json'])
def action(id, selection):
    record = api(f'/characters/{id}')
    return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record['revision'], 'selection': selection})
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
    ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
def overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'

try:
    nature = create('nature'); tempest = create('tempest', 14, ['tempest--channel-divinity-destructive-wrath--lvl2']); twilight = create('twilight')
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000}); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
        open_all(page, nature)
        weapon = page.get_by_test_id('combat-action-weapon:rapier')
        expect(weapon.get_by_test_id('quick-settings')).to_have_count(0)
        ready(weapon.get_by_label('加入神圣打击', exact=False)).check()
        ready(weapon.get_by_label('神圣打击伤害类型', exact=True)).select_option('lightning')
        expect(ready(weapon.get_by_test_id('quick-damage'), interact=False)).to_be_disabled()
        ready(weapon.get_by_label('确认本击命中生物', exact=True)).check()
        expect(ready(weapon.get_by_test_id('quick-damage'), interact=False)).to_be_enabled()
        ready(weapon.get_by_test_id('quick-options')).click()
        ready(weapon.get_by_role('button', name='保存组合预设', exact=True)).click()
        dialog = page.get_by_role('dialog')
        expect(ready(dialog.get_by_test_id('preset-source-preview'), interact=False)).to_contain_text('神圣打击（自然）')
        expect(ready(dialog.get_by_test_id('preset-source-preview'), interact=False)).to_contain_text('闪电')
        ready(dialog.get_by_test_id('preset-name')).fill('闪电神圣打击')
        ready(dialog.get_by_test_id('save-dice-preset')).click(); expect(dialog).to_have_count(0)
        preset = state(nature)['presets'][0]
        assert preset['weaponOptions']['divineStrike']['damageType'] == 'lightning'
        page.reload(wait_until='networkidle'); ready(page.get_by_role('button', name='全部', exact=True)).click()
        saved = page.get_by_test_id(f"combat-action-preset:{preset['id']}")
        expect(ready(saved.get_by_label('加入神圣打击', exact=False), interact=False)).to_be_checked()
        ready(saved.get_by_label('确认本击命中生物', exact=True)).check()
        ready(saved.get_by_label('命中情况', exact=True)).select_option('critical')
        ready(saved.get_by_test_id('quick-damage')).dblclick(); expect(ready(saved.get_by_test_id('quick-result'), interact=False)).to_be_visible()
        result = state(nature)['history'][0]
        assert result['critical'] and len(result['rows'][1]['dice']) == 2 and result['rows'][1]['damageType'] == 'lightning'
        assert len(state(nature)['history']) == 1 and 'divine-strike' in state(nature)['classState']['usedThisTurn']
        expect(ready(saved.get_by_test_id('quick-damage'), interact=False)).to_be_disabled()
        expect(ready(weapon.get_by_label('加入神圣打击', exact=False), interact=False)).to_be_disabled()
        ready(saved.get_by_test_id('quick-result').locator('summary')).click()
        ready(saved).scroll_into_view_if_needed(); overflow(page); page.screenshot(path=str(artifacts/'divine-strike-desktop.png'))
        ready(saved.get_by_label('加入神圣打击', exact=False)).uncheck(); expect(ready(saved.get_by_test_id('quick-damage'), interact=False)).to_be_enabled()
        action(nature, {'ability': 'next-turn'}); open_all(page, nature)
        expect(ready(weapon.get_by_label('加入神圣打击', exact=False), interact=False)).to_be_disabled()
        expect(ready(weapon.get_by_test_id('divine-strike-selection'), interact=False)).to_contain_text('仅自己的回合可用')
        action(nature, {'ability': 'start-own-turn', 'sameRound': True}); open_all(page, nature)
        expect(ready(weapon.get_by_label('加入神圣打击', exact=False), interact=False)).to_be_enabled()

        open_all(page, tempest)
        weapon = page.get_by_test_id('combat-action-weapon:rapier')
        ready(weapon.get_by_label('加入神圣打击', exact=False)).check()
        ready(weapon.get_by_label('确认本击命中生物', exact=True)).check()
        ready(weapon.get_by_label('命中情况', exact=True)).select_option('critical')
        ready(weapon.get_by_label('毁灭狂怒', exact=False)).check()
        ready(weapon.get_by_test_id('quick-damage')).click(); expect(ready(weapon.get_by_test_id('quick-result'), interact=False)).to_be_visible()
        result = state(tempest)['history'][0]
        assert result['rows'][1]['total'] == 32 and result['rows'][1]['maximized']
        assert json.loads(api(f'/characters/{tempest}')['feature_resources_json'])['rule:channel-divinity']['used'] == 1

        open_all(page, twilight)
        feature = page.get_by_test_id('combat-action-feature:twilight--divine-strike--lvl8')
        expect(ready(feature, interact=False)).to_contain_text('神圣打击（暮光）'); expect(feature).not_to_contain_text('神圣打击（秩序）')
        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        page.set_viewport_size({'width': 390, 'height': 844})
        expect(ready(feature.get_by_test_id('class-controls-divine-strike'), interact=False)).to_be_visible()
        expect(feature.get_by_test_id('quick-settings')).to_have_count(0)
        ready(feature.get_by_label('Divine Strike weapon', exact=True)).select_option('weapon:longbow')
        ready(feature.get_by_label('Confirm this attack hit a creature', exact=True)).check()
        ready(feature.get_by_test_id('quick-damage')).dblclick(); expect(ready(feature.get_by_test_id('quick-result'), interact=False)).to_be_visible()
        ready(feature.get_by_test_id('quick-result').locator('summary')).click()
        expect(ready(feature.get_by_test_id('quick-result'), interact=False)).to_contain_text('Divine Strike (Twilight)')
        assert state(twilight)['history'][0]['rows'][1]['damageType'] == 'radiant'
        ready(feature).scroll_into_view_if_needed(); overflow(page); page.screenshot(path=str(artifacts/'divine-strike-mobile.png'))
        assert page.get_by_role('dialog').count() == 0
        open_all(page, twilight, True)
        expect(ready(feature.get_by_test_id('divine-strike-selection'), interact=False)).to_contain_text('Used this turn')
        expect(ready(feature.get_by_test_id('quick-damage'), interact=False)).to_be_disabled()
        assert not errors, errors
        browser.close()
    print('Divine Strike UI: direct weapon/feature rows, saved preset, critical, shared turn limit, reload, Tempest maximum, Chinese/English and 390px passed')
finally:
    for id in reversed(ids): api(f'/characters/{id}', 'DELETE')
