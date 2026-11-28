from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Save a real level-up replacement and reject a second one through the editor."""
import json
import os
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import ui_creation_matrix as wizard

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
PREFIX = 'tcoe2020--artificer-infusion-'
CORE = 'artificer--infuse-item--lvl2'
CHOICE = 'choice--class-feature--artificer-infuse-item-lvl2--2--1'


def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)


try:
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            wizard.UI_LANGUAGE = lang
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            known = [PREFIX + name for name in ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener']]
            c = api('/characters', 'POST', {'name': 'Infusion upgrade UI', 'race_id': 'human', 'background_id': 'sage', 'class_id': 'artificer', 'level': 2, 'max_hp': 30, 'current_hp': 30,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":16,"wis":13,"cha":10}',
                '_classes': [{'class_id': 'artificer', 'level': 2}], '_features': [{'feature_id': id, 'name': id} for id in [CORE, *known]],
                '_rule_choices': [{'choice_id': CHOICE, 'owner_type': 'class_feature', 'owner_id': CORE, 'option_type': 'class_feature', 'option_id': id, 'class_id': 'artificer', 'level': 2, 'name': id} for id in known],
                '_inventory': [{'equipment_id': 'shield', 'quantity': 1, 'is_equipped': 1}]})
            id = c['id']; ids.append(id)
            api(f'/characters/{id}', 'PUT', {'level': 3, 'subclass_id': 'alchemist', '_classes': [{'class_id': 'artificer', 'subclass_id': 'alchemist', 'level': 3}]})
            for attempt, (remove, learn) in enumerate([('enhanced-defense', 'repeating-shot'), ('enhanced-weapon', 'enhanced-arcane-focus')]):
                page.goto(f'{UI}/characters/{id}/edit', wait_until='networkidle')
                if lang == 'zh': ready(page.locator('nav').get_by_role('button', name='7 特性', exact=True)).click()
                else: ready(page.locator('#wizard-step-select')).select_option('6')
                group = page.get_by_test_id('feature-choice-' + CHOICE)
                old = group.get_by_test_id('feature-option-' + PREFIX + remove)
                expect(old).to_have_attribute('aria-pressed', 'true'); ready(old).click()
                new = group.get_by_test_id('feature-option-' + PREFIX + learn); ready(new).click()
                expect(new).to_have_attribute('aria-pressed', 'true')
                assert new.bounding_box()['height'] >= 44
                tools = page.get_by_test_id('feature-choice-choice--class-feature--alchemist-tool-proficiency-lvl3--3--1')
                if tools.locator('button[aria-pressed="true"]').count() == 0:
                    ready(tools.locator('button[aria-pressed="false"]:not([disabled])').first).click()
                next_button = page.get_by_role('button', name='下一步' if lang == 'zh' else 'Next', exact=True)
                if not next_button.is_enabled():
                    print('Feature validation:', page.locator('[role="status"]').all_text_contents())
                    print('Choice counts:', page.locator('[data-testid^="feature-choice-"] [data-slot="card-header"]').all_text_contents())
                expect(ready(next_button, interact=False)).to_be_enabled(); ready(next_button).click()  # Feats
                expect(ready(next_button, interact=False)).to_be_enabled(); ready(next_button).click()  # Spells
                wizard.select_spells(page)
                ready(next_button).click()  # Equipment, live inventory preserved
                expect(ready(next_button, interact=False)).to_be_enabled(); ready(next_button).click()  # Review
                for row in page.get_by_test_id('confirm-ability-score').all():
                    boxes = [span.bounding_box() for span in row.locator(':scope > span').all()]
                    for left, right in zip(boxes, boxes[1:]):
                        assert right['y'] >= left['y'] + left['height'] - 1 or right['x'] >= left['x'] + left['width'] - 1, 'Ability text overlaps'
                before = api(f'/characters/{id}')
                with page.expect_response(lambda response: response.url.endswith(f'/api/characters/{id}') and response.request.method == 'PUT') as pending:
                    ready(page.get_by_role('button', name='保存角色' if lang == 'zh' else 'Save character', exact=True)).click()
                assert pending.value.status == (200 if attempt == 0 else 400), pending.value.text()
                if attempt == 0:
                    page.wait_for_url(f'{UI}/characters/{id}')
                    page.reload(wait_until='networkidle')
                    saved = api(f'/characters/{id}')
                    assert json.loads(saved['combat_state_json'])['classState']['artificer']['infusions']['learning']['replacedLevels'] == [3]
                    assert any(row['option_id'] == PREFIX + learn for row in saved['ruleChoices'])
                else:
                    expect(ready(page.get_by_role('alert'), interact=False)).to_contain_text('没有可用的注法学习或升级替换机会' if lang == 'zh' else 'No infusion learning or replacement opportunity remains')
                    after = api(f'/characters/{id}')
                    for field in ['revision', 'build_revision', 'combat_state_json', 'input_json', 'ruleChoices', 'features']:
                        assert after[field] == before[field], field
                    ready(page.get_by_role('alert')).scroll_into_view_if_needed()
                    artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
                    page.screenshot(path=str(artifacts / f'infusion-advancement-{lang}.png'))
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                assert not errors, errors
            context.close()
        browser.close()
    print('PASS infusion advancement UI: zh1440/en390 actual edit/select/save, one replacement persisted and reloaded, second replacement localized rejection with no saved changes')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
