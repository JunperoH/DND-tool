from combat_navigation import ready, show_spell_management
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
def latest(id): return state(id)['classState']['artificer']['rituals'][0]

try:
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            l = lambda cn, en: cn if lang == 'zh' else en
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
            c = api('/characters', 'POST', {'name': 'Artificer ritual UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 5, 'max_hp': 40, 'current_hp': 40,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
                '_classes': [{'class_id': 'artificer', 'level': 5}],
                '_features': [{'feature_id': 'artificer--spellcasting--lvl1', 'name': 'Spellcasting'}],
                '_spells': [{'spell_id': spell, 'spellcasting_source': 'artificer', 'is_prepared': 1} for spell in ['detect-magic', 'identify', 'magic-mouth']],
                '_inventory': [{'equipment_id': 'thieves-tools', 'quantity': 1}, {'custom_name': '100 gp pearl and owl feather', 'quantity': 1}, {'custom_name': '10 gp jade dust and honeycomb', 'quantity': 1}]})
            id = c['id']; ids.append(id); tool = c['inventory'][0]['instance_id']; dust = c['inventory'][2]['instance_id']
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page)
            panel = page.get_by_test_id('artificer-ritual-controls')

            def begin(spell, material_index=None):
                ready(panel.get_by_test_id('artificer-ritual-spell')).select_option(spell)
                expect(ready(panel.get_by_test_id('artificer-ritual-start'), interact=False)).to_be_disabled()
                ready(panel.get_by_test_id('artificer-focus-item')).select_option(tool)
                ready(panel.get_by_test_id('artificer-focus-held')).check()
                if material_index is not None:
                    ready(panel.get_by_test_id('focus-material-select').nth(material_index)).check()
                    ready(panel.get_by_test_id('focus-material-confirm')).check()
                ready(panel.get_by_test_id('artificer-ritual-ready')).check()
                button = panel.get_by_test_id('artificer-ritual-start'); assert button.bounding_box()['height'] >= (36 if lang=='zh' else 44)
                before = read(id)['revision']; ready(button).dblclick()
                expect(ready(panel.get_by_test_id('artificer-ritual-progress'), interact=False)).to_be_visible()
                assert read(id)['revision'] == before + 1

            begin('detect-magic')
            expect(ready(panel.get_by_test_id('artificer-ritual-finish'), interact=False)).to_be_disabled()
            ready(panel.get_by_test_id('artificer-ritual-maintained')).check(); ready(panel.get_by_test_id('artificer-ritual-advance')).click()
            expect(ready(panel.get_by_test_id('artificer-ritual-progress'), interact=False)).to_contain_text(l('9 分 6 秒', '9 min 6 sec'))
            assert latest(id)['elapsed'] == 60 and not state(id)['classState']['spellCasts']
            page.reload(wait_until='networkidle'); ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page)
            expect(panel.get_by_test_id('artificer-ritual-maintained')).not_to_be_checked()
            ready(panel.get_by_test_id('artificer-ritual-maintained')).check(); ready(panel.get_by_test_id('artificer-ritual-finish')).click()
            expect(ready(panel.get_by_test_id('artificer-ritual-result'), interact=False)).to_contain_text(l('仪式已完成，未消耗法术位', 'Ritual complete, no spell slot spent'))
            assert latest(id)['elapsed'] == 606
            assert state(id)['classState']['spellCasts'][0]['pool'] is None
            ready(panel.get_by_test_id('artificer-ritual-target')).fill(l('上锁的箱子', 'Locked chest'))
            ready(panel.get_by_test_id('artificer-ritual-effect')).fill(l('DM 确认存在防护系灵光', 'DM confirmed an abjuration aura'))
            expect(ready(panel.get_by_test_id('artificer-ritual-record'), interact=False)).to_be_disabled()
            ready(panel.get_by_test_id('artificer-ritual-applied')).check(); ready(panel.get_by_test_id('artificer-ritual-record')).click()
            expect(ready(panel.get_by_test_id('artificer-ritual-result'), interact=False)).to_contain_text(l('防护系灵光', 'abjuration aura'))
            page.reload(wait_until='networkidle'); ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page)
            expect(ready(panel.get_by_test_id('artificer-ritual-result'), interact=False)).to_contain_text(l('防护系灵光', 'abjuration aura'))
            begin('identify', 1)
            ready(panel.get_by_test_id('artificer-ritual-maintained')).check(); ready(panel.get_by_test_id('artificer-ritual-finish')).click()
            expect(ready(panel.get_by_test_id('artificer-ritual-result'), interact=False)).to_contain_text(l('11 分 0 秒', '11 min 0 sec'))
            assert read(id)['inventory'][1]['quantity'] == 1
            begin('magic-mouth', 2)
            ready(panel.get_by_test_id('artificer-ritual-material-used')).check(); ready(panel.get_by_test_id('artificer-ritual-material-consume')).click()
            expect(ready(panel.get_by_test_id('artificer-ritual-materials'), interact=False)).to_contain_text(l('请勿再次手动扣除', 'do not deduct them again'))
            assert not any(i['instance_id'] == dust for i in read(id)['inventory'])
            ready(panel.get_by_test_id('artificer-ritual-maintained')).check(); ready(panel.get_by_test_id('artificer-ritual-finish')).click()
            expect(ready(panel.get_by_test_id('artificer-ritual-result'), interact=False)).to_contain_text(l('仪式已完成', 'Ritual complete'))
            assert latest(id)['consumedBy'] is not None
            begin('detect-magic')
            ready(panel.get_by_test_id('artificer-ritual-cancel')).click()
            expect(ready(panel.get_by_test_id('artificer-ritual-interrupted'), interact=False)).to_be_visible()
            assert not errors, errors
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            panel.evaluate("el => el.scrollIntoView({block: 'start'})"); page.screenshot(path=str(artifacts / f'artificer-rituals-{lang}.png'))
            # The combat action row exposes ritual controls without opening its Details.
            ready(page.get_by_test_id('character-tab-combat')).click(); ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            row = page.get_by_test_id('combat-action-spell:detect-magic')
            expect(ready(row.get_by_test_id('artificer-ritual-controls'), interact=False)).to_be_visible()
            context.close()
        browser.close()
    print('PASS artificer ritual UI: zh1440/en390 direct controls, focus/material gates, progress/reload, completion/outcome, retained/consumed materials, cancellation and touch size')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
