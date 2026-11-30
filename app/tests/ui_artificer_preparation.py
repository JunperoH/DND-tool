from combat_navigation import ready, show_spell_management, close_cast_record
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
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            l = lambda cn, en: cn if lang == 'zh' else en
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
            c = api('/characters', 'POST', {'name': 'Artificer preparation UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 5, 'max_hp': 40, 'current_hp': 40,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":14,"wis":13,"cha":13}',
                '_classes': [{'class_id': 'artificer', 'subclass_id': 'alchemist', 'level': 5}],
                '_features': [{'feature_id': f, 'name': f} for f in ['artificer--spellcasting--lvl1', 'alchemist--alchemist-spells--lvl3']],
                '_inventory': [{'equipment_id': 'thieves-tools', 'quantity': 1}]})
            id = c['id']; ids.append(id); tool = c['inventory'][0]['instance_id']
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page)
            panel = page.get_by_test_id('artificer-preparation'); ready(panel.locator('summary')).click()
            expect(ready(panel.get_by_test_id('artificer-always-prepared'), interact=False)).to_contain_text(l('治愈真言', 'Healing Word'))
            expect(ready(panel.get_by_test_id('artificer-prepare-web'), interact=False)).to_be_visible()
            for spell in ['web', 'cure-wounds', 'alarm', 'identify', 'catapult']:
                ready(panel.get_by_test_id(f'artificer-prepare-{spell}')).check()
            ready(panel.get_by_test_id('artificer-prepare-focus')).select_option(tool); ready(panel.get_by_test_id('artificer-prepare-confirm')).check()
            expect(ready(panel.get_by_test_id('artificer-prepare-save'), interact=False)).to_be_disabled()
            for spell in ['alarm', 'identify', 'catapult']: ready(panel.get_by_test_id(f'artificer-prepare-{spell}')).uncheck()
            expect(panel.get_by_test_id('artificer-prepare-confirm')).not_to_be_checked()
            ready(panel.get_by_test_id('artificer-prepare-confirm')).check(); before = read(id)['revision']
            button = panel.get_by_test_id('artificer-prepare-save'); assert button.bounding_box()['height'] >= (36 if lang=='zh' else 44); ready(button).dblclick()
            # Successful save resets the keyed form, including its details element.
            ready(panel.locator('summary')).click(); expect(ready(panel.get_by_test_id('artificer-prepare-receipt'), interact=False)).to_contain_text(l('3 分钟', '3 minutes'))
            assert read(id)['revision'] == before + 1
            assert state(id)['classState']['artificer']['preparation']['prepared'] == ['web', 'cure-wounds']
            expect(ready(panel.get_by_test_id('artificer-prepare-save'), interact=False)).to_be_disabled()
            ready(page.get_by_test_id('character-tab-combat')).click(); ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            web = page.get_by_test_id('combat-action-spell:web'); expect(ready(web, interact=False)).to_be_visible()
            ready(web.get_by_test_id('quick-slot')).select_option('regular:2'); ready(web.get_by_test_id('artificer-focus-item')).select_option(tool); ready(web.get_by_test_id('artificer-focus-held')).check(); ready(web.get_by_test_id('quick-cast')).click()
            expect(page.get_by_test_id('spell-cast-dialog').get_by_test_id('artificer-focus-receipt')).to_be_visible(); close_cast_record(page); assert state(id)['classState']['spellCasts'][0]['castingClass'] == 'artificer'
            rests = page.get_by_test_id('rest-controls'); ready(rests.locator('summary')).click(); ready(rests.get_by_test_id('long-rest')).click(); ready(rests.get_by_test_id('confirm-rest')).click(); expect(rests.get_by_test_id('rest-preview')).not_to_be_visible()
            ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page); ready(panel.locator('summary')).click(); ready(panel.get_by_test_id('artificer-prepare-web')).uncheck(); ready(panel.get_by_test_id('artificer-prepare-focus')).select_option(tool); ready(panel.get_by_test_id('artificer-prepare-confirm')).check(); ready(panel.get_by_test_id('artificer-prepare-save')).click()
            page.reload(wait_until='networkidle'); ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page); ready(panel.locator('summary')).click()
            expect(ready(panel.get_by_test_id('artificer-prepare-receipt'), interact=False)).to_contain_text(l('1 分钟', '1 minute'))
            expect(panel.get_by_test_id('artificer-prepare-web')).not_to_be_checked()
            assert not errors, errors
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            panel.evaluate("el => el.scrollIntoView({block: 'start'})"); page.screenshot(path=str(artifacts / f'artificer-preparation-{lang}.png'))
            context.close()
        browser.close()
    print('PASS artificer preparation UI: zh1440/en390 full catalog, subclass grants, count/focus/confirmation gates, single save, direct cast, long-rest replacement and reload')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
