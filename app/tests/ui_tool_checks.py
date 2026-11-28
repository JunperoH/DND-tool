from combat_navigation import ready
from tracked_fixture import tracked_creation_body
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
def read(id): return api(f'/characters/{id}')
def state(id): return json.loads(read(id)['combat_state_json'])
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        for lang in ['zh', 'en']:
            l = lambda cn, en: cn if lang == 'zh' else en
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
            c = api('/characters', 'POST', {'name': 'Tool Expertise UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 6, 'max_hp': 40, 'current_hp': 40,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
                '_classes': [{'class_id': 'artificer', 'level': 6}],
                '_features': [{'feature_id': 'artificer--tool-expertise--lvl6', 'name': 'Tool Expertise'}],
                '_inventory': [{'equipment_id': 'thieves-tools', 'quantity': 1}, {'equipment_id': 'lute', 'quantity': 1}]})
            id = c['id']; ids.append(id); tool = c['inventory'][0]['instance_id']; lute = c['inventory'][1]['instance_id']
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
            panel = page.get_by_test_id('ability-checks'); form = panel.get_by_test_id('ability-check-form')
            ready(form.get_by_label(l('检定项目', 'Check to make'), exact=True)).select_option('tool:' + tool)
            ready(form.get_by_test_id('tool-check-ability')).select_option('int')
            expect(ready(form.get_by_test_id('tool-check-preview'), interact=False)).to_contain_text('+6')
            expect(ready(form.get_by_test_id('roll-ability-check'), interact=False)).to_be_disabled()
            ready(form.get_by_test_id('tool-check-usable')).check()
            ready(form.get_by_label(l('录入本次实体骰', 'Enter physical check dice'), exact=True)).check()
            ready(form.get_by_label(l('原始 d20 点数（1 颗）', 'Raw d20 results (1 dice)'), exact=True)).fill('5')
            before = read(id)['revision']; button = form.get_by_test_id('roll-ability-check'); assert button.bounding_box()['height'] >= 40; ready(button).dblclick()
            result = panel.get_by_test_id('ability-check-result').first
            expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('15')
            ready(result.get_by_test_id('check-passed')).click()
            expect(ready(result.get_by_test_id('tool-check-evidence'), interact=False)).to_contain_text(l('贡献', 'Contribution'))
            assert read(id)['revision'] == before + 2
            assert state(id)['classState']['abilityChecks'][-1]['tool']['contribution'] == 6
            # Tool changes reset physical-use confirmation; untrained tools do not gain expertise.
            ready(form.get_by_label(l('检定项目', 'Check to make'), exact=True)).select_option('tool:' + lute)
            expect(form.get_by_test_id('tool-check-usable')).not_to_be_checked()
            expect(ready(form.get_by_test_id('tool-check-preview'), interact=False)).to_contain_text('+0')
            expect(ready(form.get_by_test_id('ability-check-preview'), interact=False)).to_contain_text('+4')
            page.reload(wait_until='networkidle'); expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('15')
            expect(ready(result.get_by_test_id('tool-check-evidence'), interact=False)).to_contain_text('+6')
            assert not errors, errors
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            ready(result).scroll_into_view_if_needed(); page.screenshot(path=str(artifacts / f'tool-checks-{lang}.png'))
            context.close()
        browser.close()
    print('PASS tool checks UI: zh1440/en390 direct tool/ability choice, expertise preview, physical-use gates, one roll, table ruling, untrained tool and reload evidence')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
