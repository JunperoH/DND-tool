import json
import os
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
def api(path, method='GET', body=None):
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
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); page.get_by_test_id('character-tab-spells').click()
            panel = page.get_by_test_id('artificer-cantrips'); panel.locator('summary').click()
            panel.get_by_test_id('artificer-cantrip-slot-0').select_option('fire-bolt'); panel.get_by_test_id('artificer-cantrip-confirm').check()
            expect(panel.get_by_test_id('artificer-cantrip-save')).to_be_disabled()
            panel.get_by_test_id('artificer-cantrip-slot-1').select_option('mage-hand'); expect(panel.get_by_test_id('artificer-cantrip-confirm')).not_to_be_checked()
            panel.get_by_test_id('artificer-cantrip-confirm').check(); button = panel.get_by_test_id('artificer-cantrip-save'); assert button.bounding_box()['height'] >= 44
            before = read(id)['revision']; button.dblclick(); expect(panel.get_by_test_id('artificer-cantrip-receipt')).to_have_count(1); panel.locator('summary').click(); expect(panel.get_by_test_id('artificer-cantrip-receipt')).to_be_visible(); assert read(id)['revision'] == before + 1
            page.get_by_test_id('character-tab-combat').click(); page.get_by_role('button', name=l('全部', 'All'), exact=True).click()
            fire = page.get_by_test_id('combat-action-spell:fire-bolt'); fire.get_by_test_id('artificer-focus-item').select_option(tool); fire.get_by_test_id('artificer-focus-held').check(); fire.get_by_test_id('quick-cast-cantrip').click(); expect(fire.get_by_test_id('spell-roll-session')).to_be_visible()
            api(f'/characters/{id}', 'PUT', {'level': 10, '_classes': [{'class_id': 'artificer', 'level': 10}]})
            page.reload(wait_until='networkidle'); page.get_by_test_id('character-tab-spells').click(); panel.locator('summary').click()
            expect(panel.get_by_test_id('artificer-cantrip-opportunities')).to_contain_text(l('升级替换 1 次', 'replacements: 1'))
            panel.get_by_test_id('artificer-cantrip-slot-0').select_option('ray-of-frost'); panel.get_by_test_id('artificer-cantrip-slot-2').select_option('guidance')
            panel.get_by_test_id('artificer-cantrip-confirm').check(); panel.get_by_test_id('artificer-cantrip-save').click()
            page.get_by_test_id('character-tab-combat').click(); page.get_by_role('button', name=l('全部', 'All'), exact=True).click()
            expect(fire.get_by_test_id('quick-cast-cantrip')).to_be_disabled()
            instance = fire.get_by_test_id('spell-roll-instance-0'); instance.get_by_label(l('录入实体骰', 'Enter physical dice'), exact=True).check()
            instance.get_by_role('textbox', name=l('攻击目标', 'Attack target'), exact=True).fill('Goblin'); instance.get_by_role('textbox', name=l('命中原始骰点', 'Raw attack dice'), exact=True).fill('12'); instance.get_by_test_id('spell-roll-attack').click()
            instance.get_by_test_id('spell-outcome-hit').click(); instance.get_by_role('textbox', name=l('伤害原始骰点', 'Raw damage dice'), exact=True).fill('4, 5'); instance.get_by_test_id('spell-roll-damage').click(); expect(instance.get_by_test_id('spell-damage-total')).to_have_text('9')
            fire.get_by_role('button', name=l('关闭本次掷骰记录', 'Close spell roll record'), exact=True).click(); expect(fire).to_have_count(0)
            page.get_by_test_id('character-tab-spells').click(); panel.locator('summary').click(); panel.get_by_test_id('artificer-cantrip-slot-0').select_option('mending'); panel.get_by_test_id('artificer-cantrip-confirm').check(); expect(panel.get_by_test_id('artificer-cantrip-save')).to_be_disabled()
            page.reload(wait_until='networkidle'); page.get_by_test_id('character-tab-spells').click(); panel.locator('summary').click(); expect(panel.get_by_test_id('artificer-cantrip-slot-0')).to_have_value('ray-of-frost')
            expect(panel.get_by_test_id('artificer-cantrip-receipt')).to_contain_text(l('使用 1 次', 'used 1'))
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            panel.evaluate("el => el.scrollIntoView({block: 'start'})"); page.screenshot(path=str(artifacts / f'artificer-cantrips-{lang}.png'))
            legacy = create(1, ['fire-bolt', 'mage-hand', 'light']); legacy_id = legacy['id']
            page.goto(f'{UI}/characters/{legacy_id}', wait_until='networkidle'); page.get_by_test_id('character-tab-spells').click(); panel.locator('summary').click(); expect(panel.get_by_test_id('artificer-cantrip-review')).to_be_visible()
            panel.get_by_test_id('artificer-cantrip-slot-0').select_option('ray-of-frost'); panel.get_by_test_id('artificer-cantrip-confirm').check(); expect(panel.get_by_test_id('artificer-cantrip-save')).to_be_disabled()
            panel.get_by_test_id('artificer-cantrip-slot-0').select_option('fire-bolt'); panel.get_by_test_id('artificer-cantrip-confirm').check(); panel.get_by_test_id('artificer-cantrip-save').click()
            expect(panel.get_by_test_id('artificer-cantrip-review')).to_have_count(0)
            assert state(legacy_id)['classState']['artificer']['cantrips']['review'] is None
            assert not errors, errors
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            context.close()
        browser.close()
    print('PASS artificer cantrips UI: zh1440/en390 initial learning, explicit 10th-level slot/replacement, once-only save, prior-cast completion, unavailable old source, reload and legacy review')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
