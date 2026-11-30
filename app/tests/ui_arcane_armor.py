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
            c = api('/characters', 'POST', {'name': 'Arcane Armor UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 3, 'max_hp': 30, 'current_hp': 30,
                'ability_scores_json': '{"str":8,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
                '_classes': [{'class_id': 'artificer', 'subclass_id': 'armorer', 'level': 3}],
                '_features': [{'feature_id': f, 'name': f} for f in ['armorer--arcane-armor--lvl3', 'armorer--tools-of-the-trade--lvl3', 'artificer--spellcasting--lvl1']],
                '_spells': [{'spell_id': 'fire-bolt', 'spellcasting_source': 'artificer', 'is_prepared': 1}],
                '_inventory': [{'equipment_id': 'plate-armor', 'quantity': 1, 'is_equipped': 1}, {'equipment_id': 'smiths-tools', 'quantity': 1}, {'equipment_id': 'leather-armor', 'quantity': 1}]})
            id = c['id']; ids.append(id); plate = c['inventory'][0]['instance_id']; smith = c['inventory'][1]['instance_id']
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            panel = page.get_by_test_id('arcane-armor-controls')
            ready(panel.get_by_test_id('arcane-armor-item')).select_option(plate); ready(panel.get_by_test_id('arcane-armor-tools')).select_option(smith)
            expect(ready(panel.get_by_test_id('arcane-armor-create'), interact=False)).to_be_disabled()
            ready(panel.get_by_test_id('arcane-armor-confirm')).check()
            before = read(id)['revision']; button = panel.get_by_test_id('arcane-armor-create'); assert button.bounding_box()['height'] >= 44; ready(button).dblclick()
            expect(ready(panel.get_by_test_id('arcane-armor-current'), interact=False)).to_contain_text(l('已穿着', 'Worn;'))
            assert read(id)['revision'] == before + 1; assert read(id)['derived']['snapshot']['speed'] == 30
            armor_id = state(id)['classState']['artificer']['arcaneArmor']['current']['id']
            bolt = page.get_by_test_id('combat-action-spell:fire-bolt')
            ready(bolt.get_by_test_id('artificer-focus-item')).select_option(plate); ready(bolt.get_by_test_id('artificer-focus-held')).check()
            expect(ready(bolt.get_by_test_id('artificer-focus'), interact=False)).to_contain_text(l('我正穿着', 'I wear this'))
            ready(bolt.get_by_test_id('quick-cast-cantrip')).click()
            cast = page.get_by_test_id('spell-cast-dialog')
            expect(cast.get_by_test_id('artificer-focus-receipt')).to_contain_text(l('本次穿戴法器', 'Focus worn for this cast'))
            assert state(id)['classState']['spellCasts'][0]['artificerFocus']['armorId'] == armor_id
            cast.get_by_role('button', name=l('关闭施法结算', 'Close cast resolution'), exact=True).click()
            ready(panel.get_by_test_id('arcane-armor-helmet')).click()
            expect(ready(panel.get_by_test_id('arcane-armor-helmet'), interact=False)).to_be_disabled()
            assert state(id)['classState']['artificer']['arcaneArmor']['current']['helmet'] is False
            ready(panel.get_by_test_id('arcane-armor-voluntary')).check(); ready(panel.get_by_test_id('arcane-armor-wear')).click()
            expect(ready(panel.get_by_test_id('arcane-armor-current'), interact=False)).to_contain_text(l('当前穿着效果未生效', 'worn benefits inactive'))
            assert state(id)['classState']['artificer']['arcaneArmor']['current']['id'] == armor_id
            ready(panel.get_by_test_id('arcane-armor-voluntary')).check(); ready(panel.get_by_test_id('arcane-armor-wear')).click()
            expect(ready(panel.get_by_test_id('arcane-armor-current'), interact=False)).to_contain_text(l('已穿着', 'Worn;'))
            page.reload(wait_until='networkidle'); expect(ready(panel.get_by_test_id('arcane-armor-current'), interact=False)).to_contain_text(l('已穿着', 'Worn;'))
            assert not errors, errors
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            ready(panel.get_by_test_id('arcane-armor-current')).scroll_into_view_if_needed(); page.screenshot(path=str(artifacts / f'arcane-armor-{lang}.png'))
            context.close()
        browser.close()
    print('PASS Arcane Armor UI: zh1440/en390 direct transformation, smith-tool confirmation, single save, worn spell focus, helmet bonus action, voluntary don/doff and reload')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
