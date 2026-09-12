import json
import os
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
def read(path):
    with urllib.request.urlopen(API + path) as response: return json.load(response)

with sync_playwright() as p:
    executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
    browser = p.chromium.launch(headless=True, executable_path=executable)
    for lang in ['zh', 'en']:
        character = next(row for row in read('/characters') if row['name'] == 'review-' + lang)
        id = character['id']; before = read(f'/characters/{id}')
        context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
        context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
        page = context.new_page(); errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
        review = page.get_by_test_id('infusion-review'); expect(review).to_be_visible()
        preview = review.get_by_role('button', name='预览修复结果' if lang == 'zh' else 'Preview repair', exact=True)
        expect(preview).to_be_disabled()
        defense = review.get_by_test_id('retain-tcoe2020--artificer-infusion-enhanced-defense')
        defense.uncheck(); expect(preview).to_be_enabled()
        review.get_by_test_id('retain-tcoe2020--artificer-infusion-returning-weapon').uncheck()  # allow an incomplete, legal build
        preview.click()
        result = review.get_by_test_id('infusion-repair-preview'); expect(result).to_be_visible()
        expect(result).to_contain_text('盾牌' if lang == 'zh' else 'Shield')
        save = review.get_by_role('button', name='确认修复注法记录' if lang == 'zh' else 'Confirm infusion repair', exact=True)
        expect(save).to_be_disabled()
        result.get_by_role('checkbox').check()
        assert save.bounding_box()['height'] >= 44
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
        result.evaluate("el => el.scrollIntoView({block: 'center'})")
        page.screenshot(path=str(artifacts / f'infusion-review-{lang}.png'))
        with page.expect_response(lambda response: response.url.endswith('/infusion-review/confirm') and response.request.method == 'POST') as response:
            save.dblclick()
        assert response.value.status == 200, response.value.text()
        expect(review).to_have_count(0)
        page.reload(wait_until='networkidle'); expect(page.get_by_test_id('infusion-review')).to_have_count(0)
        saved = read(f'/characters/{id}')
        assert saved['revision'] == before['revision'] + 1
        assert saved['derived']['snapshot']['armorClass'] == before['derived']['snapshot']['armorClass'] - 1
        combat = json.loads(saved['combat_state_json'])
        assert len([row for row in combat['classState']['events'] if row['nameEn'] == 'Infusion record repaired']) == 1
        assert not combat['classState']['artificer']['infusions']['items']
        assert len(saved['ruleChoices']) == 3
        assert len([slot for slot in combat['classState']['artificer']['infusions']['learning']['slots'] if slot['knowledge']]) == 4, 'Removed legal knowledge must not create free picks'
        assert not errors, errors
        context.close()
    browser.close()
print('PASS infusion repair UI: zh1440/en390 legacy warning, excess/invalid selection, underfilled build, affected shield preview, explicit confirmation, double click once, AC/history and reload')
