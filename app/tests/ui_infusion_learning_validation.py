from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Localized rejection and retry of actual infusion character imports."""
import copy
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
    core = 'artificer--infuse-item--lvl2'
    prefix = 'tcoe2020--artificer-infusion-'
    features = [{'feature_id': feature_id, 'name': feature_id} for feature_id in [core, *[prefix + suffix for suffix in ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener']]]]
    original = api('/characters', 'POST', {'name': 'Learning import UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 2,
        '_classes': [{'class_id': 'artificer', 'level': 2}], '_features': features})
    ids.append(original['id'])
    exported = api(f"/characters/{original['id']}/export")
    invalid = copy.deepcopy(exported)
    invalid['character']['_features'].append({'feature_id': prefix + 'repeating-shot', 'name': 'Repeating Shot'})
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 950})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(UI + '/characters', wait_until='networkidle')
            before = api('/characters')
            for _ in range(2):
                with page.expect_response(lambda response: response.url.endswith('/api/characters/import')) as pending:
                    page.locator('input[type="file"]').set_input_files({'name': 'invalid-infusions.json', 'mimeType': 'application/json', 'buffer': json.dumps(invalid).encode()})
                assert pending.value.status == 400
                expect(ready(page.get_by_role('alert'), interact=False)).to_contain_text('已知注法超出奇械师等级上限：5/4' if lang == 'zh' else 'Too many known infusions for artificer level: 5/4')
                expect(page.get_by_role('alert')).not_to_contain_text('Too many known' if lang == 'zh' else '已知注法')
                assert api('/characters') == before
                expect(ready(page.locator('input[type="file"]'), interact=False)).to_have_value('')
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            card=page.locator(f"a[href='/characters/{original['id']}']")
            expect(card.locator('.sigil span')).to_have_text('2')
            expect(card).to_contain_text('奇械师' if lang == 'zh' else 'Artificer')
            if lang == 'en': expect(card).not_to_contain_text('奇械师')
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            page.screenshot(path=str(artifacts / f'infusion-learning-validation-{lang}.png'))
            with page.expect_response(lambda response: response.url.endswith('/api/characters/import')) as pending:
                page.locator('input[type="file"]').set_input_files({'name': 'valid-infusions.json', 'mimeType': 'application/json', 'buffer': json.dumps(exported).encode()})
            assert pending.value.status == 201
            created = pending.value.json(); ids.append(created['id'])
            page.wait_for_url(f"{UI}/characters/{created['id']}")
            page.reload(wait_until='networkidle')
            assert len(api(f"/characters/{created['id']}")['features']) == 5
            assert not errors, errors
            context.close()
        browser.close()
    print('PASS infusion validation UI: zh1440/en390 localized reason, repeated invalid import unchanged, corrected import succeeds and survives reload')
finally:
    for id in ids:
        api(f'/characters/{id}', 'DELETE')
