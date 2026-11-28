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

character = api('/characters', 'POST', {
    'name': '防御联动验收', 'race_id': 'human', 'class_id': 'monk', 'level': 10, 'max_hp': 100, 'current_hp': 100,
    'ability_scores_json': '{"str":14,"dex":18,"con":14,"int":10,"wis":16,"cha":10}',
    '_classes': [{'class_id': 'monk', 'level': 10}],
    '_features': [{'feature_id': feature, 'name': feature} for feature in ['martial-arts', 'ki', 'deflect-missiles', 'slow-fall', 'monk-evasion', 'purity-of-body']],
})
id = character['id']
try:
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
        deflect = page.get_by_test_id('class-controls-deflect-missiles')
        ready(deflect.get_by_label('减免前伤害（尚未扣血）', exact=True)).fill('20')
        ready(deflect.get_by_label('拨挡 d10（留空自动掷骰）', exact=True)).fill('6')
        ready(deflect.get_by_label('飞弹能单手接住，且我有一只空手；减至 0 时接住', exact=True)).check()
        ready(deflect.get_by_label('本次被远程武器攻击命中，反应可用', exact=True)).check()
        ready(deflect.get_by_test_id('resolve-class-action')).dblclick()
        returned = deflect.get_by_test_id('return-missile')
        expect(ready(returned, interact=False)).to_contain_text('气 10/10')
        expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('100')
        expect(ready(deflect.get_by_test_id('resolve-class-action'), interact=False)).to_be_disabled()
        ready(returned.get_by_label('接住的投掷武器／弹药来源', exact=True)).select_option('dart')
        ready(returned.get_by_test_id('quick-attack')).dblclick()
        expect(ready(returned, interact=False)).to_contain_text('气 9/10')
        expect(ready(returned.get_by_test_id('quick-attack'), interact=False)).to_be_disabled()
        page.reload(wait_until='networkidle')
        expect(ready(returned.get_by_test_id('quick-attack'), interact=False)).to_be_disabled()
        ready(returned.get_by_label('本击命中情况', exact=True)).select_option('critical')
        ready(returned.get_by_test_id('quick-options')).click()
        ready(returned.get_by_label('实体骰录入', exact=True)).check()
        ready(returned.get_by_role('spinbutton')).fill('17')
        ready(returned.get_by_role('button', name='记录并结算', exact=True)).dblclick()
        expect(ready(returned, interact=False)).to_contain_text('反射已结算')
        expect(ready(returned, interact=False)).to_contain_text('气 9/10')
        expect(ready(returned.get_by_test_id('quick-result'), interact=False)).to_contain_text('17')
        expect(ready(returned.get_by_test_id('quick-damage'), interact=False)).to_be_disabled()
        ready(returned).scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts / 'monk-return-desktop.png'))
        ready(page.get_by_role('button', name='下一回合', exact=True)).click()
        expect(returned).not_to_be_visible()
        ready(page.get_by_role('button', name='我的回合开始', exact=True)).click()
        slow = page.get_by_test_id('class-controls-slow-fall')
        ready(slow.get_by_label('减免前伤害（尚未扣血）', exact=True)).fill('59')
        ready(slow.get_by_label('本次是坠落伤害，反应可用', exact=True)).check()
        ready(slow.get_by_test_id('resolve-class-action')).click()
        expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('91')
        evasion = page.get_by_test_id('class-controls-monk-evasion')
        ready(evasion.get_by_label('减免前伤害（尚未扣血）', exact=True)).fill('11')
        ready(evasion.get_by_label('本次效果是敏捷豁免成功时伤害减半', exact=True)).check()
        ready(evasion.get_by_test_id('resolve-class-action')).click()
        expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('86')
        modifiers = page.get_by_test_id('damage-modifiers')
        ready(modifiers.locator('summary')).click()
        ready(modifiers.get_by_label('伤害类型', exact=True)).select_option('poison')
        ready(page.get_by_test_id('hp-amount')).fill('100')
        ready(page.get_by_test_id('take-damage')).click()
        expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('86')
        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        page.set_viewport_size({'width': 390, 'height': 844})
        page.reload(wait_until='networkidle')
        ready(evasion.get_by_label('Damage before reductions (not yet applied)', exact=True)).fill('100')
        ready(evasion.get_by_label('DEX save result', exact=True)).select_option('passed')
        ready(evasion.get_by_label('This effect allows a DEX save for half damage', exact=True)).check()
        ready(evasion.get_by_test_id('resolve-class-action')).dblclick()
        expect(ready(evasion.get_by_role('status'), interact=False)).to_contain_text('100 damage → 0 applied')
        expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('86')
        ready(evasion).scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        assert page.get_by_role('dialog').count() == 0
        page.screenshot(path=str(artifacts / 'monk-evasion-mobile.png'))
        assert not errors, errors
        browser.close()
    print('PASS defensive UI: direct reaction rows, caught missile, one-ki return, independent critical damage, reload, duplicate click, Slow Fall, Evasion, immunity, English 390px and Chinese desktop')
finally:
    api(f'/characters/{id}', 'DELETE')
