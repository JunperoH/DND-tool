from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Resource spending survives capacity edits; zero remaining and inactive UI."""
import json
import os
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)


def api(path, method='GET', body=None, revision=None):
    body = tracked_creation_body(path, method, body)
    headers = {'Content-Type': 'application/json'}
    if revision is not None: headers['If-Match'] = str(revision)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers=headers)) as response:
        return json.load(response)


def record(id): return api(f'/characters/{id}')
def put(id, body): return api(f'/characters/{id}', 'PUT', body, record(id)['revision'])
def resize(id, level):
    return put(id, {'level': level, '_classes': [{'class_id': 'fighter', 'level': level}], '_features': [] if level < 9 else [{'feature_id': 'indomitable-3-uses' if level >= 17 else 'indomitable-1-use', 'name': 'Indomitable'}]})


try:
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            zh = lang == 'zh'; l = lambda cn, en: cn if zh else en
            context = browser.new_context(viewport={'width': 1440 if zh else 390, 'height': 1000 if zh else 844})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            r = api('/characters', 'POST', {'name': 'Resource continuity UI', 'race_id': 'human', 'class_id': 'fighter', 'level': 17, 'max_hp': 100, 'current_hp': 100,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":14,"wis":14,"cha":18}', '_classes': [{'class_id': 'fighter', 'level': 17}],
                '_features': [{'feature_id': 'indomitable-3-uses', 'name': 'Indomitable'}]})
            id = r['id']; ids.append(id)
            api(f'/characters/{id}/actions', 'POST', {'type': 'useFeatureResource', 'resourceId': 'rule:fighter:indomitable', 'amount': 3})
            resize(id, 9)
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
            row = page.get_by_test_id('resource-rule:fighter:indomitable')
            expect(ready(row, interact=False)).to_contain_text('0 / 1')
            expect(ready(row, interact=False)).to_contain_text(l('已用 3', '3 spent'))
            # The first button is the row's existing use action, preceding Return.
            expect(ready(row.get_by_role('button').nth(0), interact=False)).to_be_disabled()
            ready(row.get_by_test_id('return-rule:fighter:indomitable')).click()
            expect(ready(row, interact=False)).to_contain_text(l('已用 2', '2 spent'))
            resize(id, 8); page.reload(wait_until='networkidle')
            expect(ready(row, interact=False)).to_contain_text(l('当前不可用，保留已用次数', 'Unavailable; spending retained'))
            expect(ready(row, interact=False)).to_contain_text('0 / 0')
            expect(ready(row.get_by_role('button').nth(0), interact=False)).to_be_disabled()
            ready(row).scroll_into_view_if_needed()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert not errors, errors
            page.screenshot(path=str(artifacts / f'resource-continuity-{lang}.png'))
            resize(id, 17); page.reload(wait_until='networkidle')
            expect(ready(row, interact=False)).to_contain_text('1 / 3')
            expect(ready(row.get_by_role('button').nth(0), interact=False)).to_be_enabled()
            ready(row.get_by_role('button').nth(0)).click()
            expect(ready(row, interact=False)).to_contain_text('0 / 3')
            api(f'/characters/{id}/actions', 'POST', {'type': 'longRest'})
            page.reload(wait_until='networkidle'); expect(ready(row, interact=False)).to_contain_text('3 / 3')
            context.close()
        browser.close()
    print('PASS resource continuity UI: capacity debt shown with zero remaining, exact explicit return, inactive source, restore without refund, spend gate, long-rest recovery and zh1440/en390')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
