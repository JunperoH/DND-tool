from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Real rules API and edit wizard reflect the corrected infusion milestone."""
import json
import os
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []


def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)


try:
    feature = next(row for row in api('/classes/artificer/features?level=18') if row['id'] == 'artificer--infuse-item--lvl2')
    learning = [choice for choice in feature['choices'] if choice['name_en'].startswith('Artificer Infusion (Level ')]
    assert sorted((choice['level'], choice['choose_count']) for choice in learning) == [(2, 4), (6, 2), (10, 2), (14, 2), (18, 2)]
    final = next(choice for choice in learning if choice['level'] == 18)
    assert final['name_zh'] == '奇械师注法（18 级）' and final['options']
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 950})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('console', lambda msg: print('Browser:', msg.text) if msg.type == 'error' else None)
            page.on('response', lambda response: print('HTTP:', response.status, response.url) if response.status >= 400 else None)
            for level in [16, 18]:
                saved = api('/characters', 'POST', {'name': 'Infusion learning boundary', 'race_id': 'human', 'class_id': 'artificer', 'level': level,
                    'ability_scores_json': '{"str":13,"dex":13,"con":14,"int":16,"wis":13,"cha":10}',
                    '_classes': [{'class_id': 'artificer', 'level': level}], '_features': [{'feature_id': 'artificer--infuse-item--lvl2', 'name': 'Infuse Item'}]})
                id = saved['id']; ids.append(id)
                page.goto(f'{UI}/characters/{id}/edit', wait_until='networkidle')
                if lang == 'zh':
                    ready(page.locator('nav').get_by_role('button', name='7 特性', exact=True)).click()
                else:
                    ready(page.locator('#wizard-step-select')).select_option('6')
                title = '奇械师注法（18 级）' if lang == 'zh' else 'Artificer Infusion (Level 18)'
                try:
                    expect(ready(page.get_by_text('数据库规则选择' if lang == 'zh' else 'Feature choices', exact=True), interact=False)).to_be_visible(timeout=15000)
                except AssertionError:
                    print(page.locator('body').inner_text())
                    raise
                expect(page.get_by_text(title, exact=True)).to_have_count(1 if level == 18 else 0)
                expect(page.get_by_text('Artificer Infusion (Level 16)', exact=True)).to_have_count(0)
                if level == 18:
                    card = page.get_by_text(title, exact=True).locator('xpath=ancestor::*[@data-slot="card"]')
                    expect(ready(card, interact=False)).to_contain_text('Lv.18'); expect(ready(card, interact=False)).to_contain_text('0/2')
                    ready(page.get_by_text(title, exact=True)).scroll_into_view_if_needed()
                    artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
                    page.screenshot(path=str(artifacts / f'artificer-learning-{lang}.png'))
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                # Return through Rules so the unfilled Features step does not
                # pretend to have passed validation merely to inspect ASIs.
                if lang == 'zh':
                    ready(page.locator('nav').get_by_role('button', name='规则设定', exact=True)).click()
                    ready(page.locator('nav').get_by_role('button', name='8 专长', exact=True)).click()
                else:
                    ready(page.locator('#wizard-step-select')).select_option('0')
                    ready(page.locator('#wizard-step-select')).select_option('7')
                titles = page.locator('[data-slot="card-title"]').filter(has_text='奇械师 属性值提升' if lang == 'zh' else 'Artificer Ability Score Improvement')
                expect(titles).to_have_count(4)
                for index, asi_level in enumerate([4, 8, 12, 16]):
                    expect(ready(titles.nth(index), interact=False)).to_contain_text(f'Lv.{asi_level}')
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                assert not errors, errors
            context.close()
        browser.close()
    print('PASS infusion learning API/UI: actual choice data, zh1440/en390 edit wizard hides final picks at 16 and shows two at 18; four ASI choices at 4/8/12/16')
finally:
    for id in ids:
        api(f'/characters/{id}', 'DELETE')
