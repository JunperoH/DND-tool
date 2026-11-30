from combat_navigation import ready, show_spell_management, close_cast_record, show_cast_record
from tracked_fixture import action_dice, tracked_creation_body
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
def create(level=9, spells=None):
    c = api('/characters', 'POST', {'name': 'Artificer cantrip UI', 'race_id': 'human', 'class_id': 'artificer', 'level': level, 'max_hp': 40, 'current_hp': 40,
        'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":16,"wis":13,"cha":13}', '_classes': [{'class_id': 'artificer', 'level': level}],
        '_features': [{'feature_id': 'artificer--spellcasting--lvl1', 'name': 'Spellcasting'}],
        '_spells': [{'spell_id': s, 'spellcasting_source': 'artificer'} for s in (spells or [])], '_inventory': [{'equipment_id': 'thieves-tools', 'quantity': 1}]})
    ids.append(c['id']); return c
try:
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            l = lambda cn, en: cn if lang == 'zh' else en
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
            c = create(); id = c['id']; tool = c['inventory'][0]['instance_id']
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page)
            panel = page.get_by_test_id('artificer-cantrips'); ready(panel.locator('summary')).click()
            ready(panel.get_by_test_id('artificer-cantrip-slot-0')).select_option('fire-bolt'); ready(panel.get_by_test_id('artificer-cantrip-confirm')).check()
            expect(ready(panel.get_by_test_id('artificer-cantrip-save'), interact=False)).to_be_disabled()
            ready(panel.get_by_test_id('artificer-cantrip-slot-1')).select_option('mage-hand'); expect(panel.get_by_test_id('artificer-cantrip-confirm')).not_to_be_checked()
            ready(panel.get_by_test_id('artificer-cantrip-confirm')).check(); button = panel.get_by_test_id('artificer-cantrip-save'); assert button.bounding_box()['height'] >= (36 if lang=='zh' else 44)
            before = read(id)['revision']; ready(button).dblclick(); expect(panel.get_by_test_id('artificer-cantrip-receipt')).to_have_count(1); ready(panel.locator('summary')).click(); expect(ready(panel.get_by_test_id('artificer-cantrip-receipt'), interact=False)).to_be_visible(); assert read(id)['revision'] == before + 1
            ready(page.get_by_test_id('character-tab-combat')).click(); ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            fire = page.get_by_test_id('combat-action-spell:fire-bolt'); ready(fire.get_by_test_id('artificer-focus-item')).select_option(tool); ready(fire.get_by_test_id('artificer-focus-held')).check(); ready(fire.get_by_test_id('quick-cast-cantrip')).click(); expect(page.get_by_test_id('spell-cast-dialog').get_by_test_id('spell-roll-session')).to_be_visible();close_cast_record(page)
            api(f'/characters/{id}', 'PUT', {'level': 10, '_classes': [{'class_id': 'artificer', 'level': 10}]})
            page.reload(wait_until='networkidle'); ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page); ready(panel.locator('summary')).click()
            expect(ready(panel.get_by_test_id('artificer-cantrip-opportunities'), interact=False)).to_contain_text(l('升级替换 1 次', 'replacements: 1'))
            ready(panel.get_by_test_id('artificer-cantrip-slot-0')).select_option('ray-of-frost'); ready(panel.get_by_test_id('artificer-cantrip-slot-2')).select_option('guidance')
            ready(panel.get_by_test_id('artificer-cantrip-confirm')).check(); ready(panel.get_by_test_id('artificer-cantrip-save')).click()
            ready(page.get_by_test_id('character-tab-combat')).click(); ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            expect(ready(fire.get_by_test_id('quick-cast-cantrip'), interact=False)).to_be_disabled()
            instance=show_cast_record(page).get_by_test_id('spell-roll-instance-0')
            ready(instance.get_by_label(l('攻击目标', 'Attack target'),exact=True)).fill('Goblin')
            with action_dice(page,[12]):
                instance.get_by_test_id('spell-roll-attack').click()
            ready(instance.get_by_test_id('spell-outcome-hit')).click()
            with action_dice(page,[[4,5]]):
                instance.get_by_test_id('spell-roll-damage').click()
            expect(instance.get_by_test_id('spell-damage-total')).to_have_text('9')
            workspace=page.get_by_test_id('spell-cast-dialog')
            workspace.get_by_role('button', name=l('关闭本次掷骰记录', 'Close spell roll record'), exact=True).click()
            if workspace.is_visible(): close_cast_record(page)
            expect(fire).to_have_count(0)
            ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page); ready(panel.locator('summary')).click(); ready(panel.get_by_test_id('artificer-cantrip-slot-0')).select_option('mending'); ready(panel.get_by_test_id('artificer-cantrip-confirm')).check(); expect(ready(panel.get_by_test_id('artificer-cantrip-save'), interact=False)).to_be_disabled()
            page.reload(wait_until='networkidle'); ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page); ready(panel.locator('summary')).click(); expect(ready(panel.get_by_test_id('artificer-cantrip-slot-0'), interact=False)).to_have_value('ray-of-frost')
            expect(ready(panel.get_by_test_id('artificer-cantrip-receipt'), interact=False)).to_contain_text(l('使用 1 次', 'used 1'))
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            panel.evaluate("el => el.scrollIntoView({block: 'start'})"); page.screenshot(path=str(artifacts / f'artificer-cantrips-{lang}.png'))
            legacy = create(1, ['fire-bolt', 'mage-hand', 'light']); legacy_id = legacy['id']
            page.goto(f'{UI}/characters/{legacy_id}', wait_until='networkidle'); ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page); ready(panel.locator('summary')).click(); expect(ready(panel.get_by_test_id('artificer-cantrip-review'), interact=False)).to_be_visible()
            ready(panel.get_by_test_id('artificer-cantrip-slot-0')).select_option('ray-of-frost'); ready(panel.get_by_test_id('artificer-cantrip-confirm')).check(); expect(ready(panel.get_by_test_id('artificer-cantrip-save'), interact=False)).to_be_disabled()
            ready(panel.get_by_test_id('artificer-cantrip-slot-0')).select_option('fire-bolt'); ready(panel.get_by_test_id('artificer-cantrip-confirm')).check(); ready(panel.get_by_test_id('artificer-cantrip-save')).click()
            expect(panel.get_by_test_id('artificer-cantrip-review')).to_have_count(0)
            assert state(legacy_id)['classState']['artificer']['cantrips']['review'] is None
            assert not errors, errors
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            context.close()
        browser.close()
    print('PASS artificer cantrips UI: zh1440/en390 initial learning, explicit 10th-level slot/replacement, once-only save, prior-cast completion, unavailable old source, reload and legacy review')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
