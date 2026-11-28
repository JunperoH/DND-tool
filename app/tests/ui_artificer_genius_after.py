from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Inline Genius after actual checks and saves, keeping original rolls."""
import json
import os
import uuid
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)


def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)


def record(id): return api(f'/characters/{id}')
def combat(id): return json.loads(record(id)['combat_state_json'])
def action(id, selection): return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})


def create():
    r = api('/characters', 'POST', {'name': 'Genius follow-up UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 12, 'max_hp': 50, 'current_hp': 50,
        'ability_scores_json': '{"str":10,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
        '_classes': [{'class_id': 'artificer', 'level': 7}, {'class_id': 'sorcerer', 'level': 5}],
        '_features': [{'feature_id': f, 'name': f} for f in ['artificer--flash-of-genius--lvl7', 'font-of-magic', 'tcoe2020--sorcerer-magical-guidance']]})
    ids.append(r['id'])
    return r['id']


try:
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            zh = lang == 'zh'
            l = lambda cn, en: cn if zh else en
            context = browser.new_context(viewport={'width': 1440 if zh else 390, 'height': 1000 if zh else 844})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            id = create()
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
            ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            panel = page.get_by_test_id('ability-checks')
            form = panel.get_by_test_id('ability-check-form')
            ready(form.get_by_label(l('检定项目', 'Check to make'), exact=True)).select_option('int')
            ready(form.get_by_label(l('录入本次实体骰', 'Enter physical check dice'), exact=True)).check()
            ready(form.get_by_label(l('原始 d20 点数（1 颗）', 'Raw d20 results (1 dice)'), exact=True)).fill('1')
            ready(form.get_by_test_id('roll-ability-check')).click()
            result = panel.get_by_test_id('ability-check-result').first
            expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('5')
            after = result.get_by_test_id('genius-after')
            expect(ready(after.get_by_test_id('genius-after-preview'), interact=False)).to_have_text('5 + 4 = 9')
            ready(after.get_by_test_id('genius-after-confirm')).check()
            before = record(id)
            ready(after.get_by_test_id('genius-after-apply')).dblclick()
            expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('9')
            assert record(id)['revision'] == before['revision'] + 1
            assert combat(id)['classState']['abilityChecks'][-1]['original']['total'] == 5
            expect(result.get_by_test_id('genius-after')).to_have_count(0)
            ready(result.get_by_test_id('check-failed')).click()
            ready(result.get_by_label(l('录入魔法指引实体骰', 'Enter physical guidance die'), exact=True)).check()
            ready(result.get_by_label(l('魔法指引的新 d20', 'New guidance d20'), exact=True)).fill('12')
            ready(result.get_by_label(l('仍在结算这次失败检定，并采用新结果', 'Still resolving this failed check; use the new result'), exact=True)).check()
            ready(result.get_by_test_id('use-magical-guidance')).click()
            expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('20')
            ready(result.get_by_test_id('check-passed')).click()
            expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text(l('成功', 'Passed'))
            page.reload(wait_until='networkidle')
            expect(ready(result.get_by_test_id('check-genius-evidence'), interact=False)).to_be_visible()
            assert combat(id)['classState']['artificer']['geniusUsed'] == 1
            # Reset reaction without restoring Genius uses, then roll a real generic save.
            api(f'/characters/{id}/actions', 'POST', {'type': 'shortRest'})
            page.reload(wait_until='networkidle')
            saves = page.get_by_test_id('saving-throws')
            ready(saves.get_by_label(l('豁免属性', 'Saving throw ability'), exact=True)).select_option('dex')
            ready(saves.get_by_label(l('已知 DC（可留空）', 'Known DC (optional)'), exact=True)).fill('16')
            ready(saves.get_by_label(l('录入实体豁免骰', 'Enter physical save dice'), exact=True)).check()
            ready(saves.get_by_label(l('原始 d20（1 颗）', 'Raw d20 (1 dice)'), exact=True)).fill('10')
            ready(saves.get_by_test_id('roll-saving-throw')).click()
            expect(ready(saves.get_by_test_id('roll-total'), interact=False)).to_have_text('12')
            page.reload(wait_until='networkidle')
            after = saves.get_by_test_id('genius-after')
            expect(ready(after, interact=False)).to_be_visible()
            assert after.get_by_test_id('genius-after-apply').bounding_box()['height'] >= 44
            ready(after.get_by_test_id('genius-after-confirm')).check()
            ready(after.get_by_test_id('genius-after-apply')).dblclick()
            expect(ready(saves.get_by_test_id('roll-total'), interact=False)).to_have_text('16')
            expect(ready(saves.get_by_test_id('save-genius-outcome'), interact=False)).to_contain_text(l('成功', 'passed'))
            expect(saves.get_by_test_id('genius-after')).to_have_count(0)
            assert combat(id)['classState']['artificer']['geniusUsed'] == 2
            ready(saves).scroll_into_view_if_needed()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert not errors, errors
            page.screenshot(path=str(artifacts / f'artificer-genius-after-{lang}.png'))
            # An expired pending check cannot be restored by reloading after rest.
            api(f'/characters/{id}/actions', 'POST', {'type': 'longRest'})
            action(id, {'ability': 'roll-ability-check', 'attribute': 'int', 'rolls': [10], 'dc': 18})
            api(f'/characters/{id}/actions', 'POST', {'type': 'shortRest'})
            page.reload(wait_until='networkidle')
            expect(panel.get_by_test_id('genius-after')).to_have_count(0)
            context.close()
        browser.close()
    print('PASS Genius follow-up UI: original check, inline adjustment, Guidance continuation, updated pass/fail, save reload continuation, exact-once reaction/cost, expiry and bilingual 390px')
finally:
    for id in ids:
        api(f'/characters/{id}', 'DELETE')
