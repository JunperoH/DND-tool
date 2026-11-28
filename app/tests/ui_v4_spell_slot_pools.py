"""Show spent regular and Pact slots separately in the V4 cast selectors."""
import json
import os
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


API = os.environ['API_BASE_URL']
UI = os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5174' not in UI


def api(path, body=None):
    request = urllib.request.Request(API + path, data=json.dumps(body).encode() if body is not None else None,
                                     headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response:
        return json.load(response)


character = api('/characters', {
    'name': 'V4 regular and Pact slot regression', 'race_id': 'human', 'class_id': 'sorcerer',
    'level': 7, 'max_hp': 40, 'current_hp': 40,
    'ability_scores_json': '{"str":10,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',
    '_classes': [{'class_id': 'sorcerer', 'level': 5}, {'class_id': 'warlock', 'level': 2}],
    '_spells': [{'spell_id': 'arms-of-hadar', 'spellcasting_source': 'warlock', 'is_prepared': 1}],
})
cid = character['id']
for _ in range(3):
    api(f'/characters/{cid}/actions', {'type': 'spendSpellSlot', 'pool': 'regular', 'level': 1})


with sync_playwright() as pw:
    executable = next((str(path) for path in [
        Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),
        Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe'),
    ] if path.exists()), None)
    browser = pw.chromium.launch(headless=True, executable_path=executable)
    page = browser.new_page(viewport={'width': 1440, 'height': 1000})
    page.set_default_navigation_timeout(20000)
    page.set_default_timeout(6000)
    page.add_init_script("localStorage.setItem('dnd-language', 'zh')")
    page.goto(f'{UI}/characters/{cid}#tab=combat', wait_until='networkidle')

    page.get_by_role('textbox', name='搜索行动与法术').fill('哈达之臂')
    card = page.get_by_test_id('combat-spell-card-spell:arms-of-hadar')
    picker = card.get_by_role('combobox', name='法术位', exact=True)
    regular = picker.locator('option[value="regular:1"]')
    pact = picker.locator('option[value="pact"]')
    expect(regular).to_have_text('普通 · 1 环 · 1/4')
    expect(pact).to_have_text('契约 · 1 环 · 2/2')
    picker.select_option('pact')
    picker.select_option('regular:1')

    resources = page.get_by_test_id('combat-sidebar-resources')
    expect(resources.get_by_text('普通 1环法术位', exact=True)).to_be_visible()
    resources.get_by_test_id('spend-regular-1').click()
    expect(resources.get_by_test_id('regular-remaining-1')).to_have_text('0 / 4')
    expect(resources.get_by_test_id('pact-remaining')).to_have_text('2 / 2')
    expect(regular).to_have_text('普通 · 1 环 · 0/4（用尽）')
    expect(regular).to_be_disabled()
    expect(picker).to_have_value('regular:1')

    page.get_by_test_id('open-spell-spell:arms-of-hadar').click()
    drawer = page.get_by_test_id('combat-action-spell:arms-of-hadar')
    drawer_picker = drawer.get_by_test_id('quick-slot')
    expect(drawer_picker).to_have_value('regular:1')
    expect(drawer_picker.locator('option[value="regular:1"]')).to_be_disabled()
    expect(drawer.get_by_test_id('quick-cast')).to_be_disabled()
    drawer_picker.select_option('pact')
    drawer.get_by_test_id('quick-cast').click()
    expect(page.get_by_test_id('spell-cast-dialog')).to_be_visible()
    page.get_by_role('button', name='关闭工作区', exact=True).click()
    expect(resources.get_by_test_id('regular-remaining-1')).to_have_text('0 / 4')
    expect(resources.get_by_test_id('pact-remaining')).to_have_text('1 / 2')
    expect(pact).to_have_text('契约 · 1 环 · 1/2')

    resources.get_by_test_id('spend-pact').click()
    expect(pact).to_have_text('契约 · 1 环 · 0/2（用尽）')
    expect(pact).to_be_disabled()
    expect(picker.locator('option[value="regular:2"]')).to_be_enabled()
    resources.get_by_test_id('return-regular-1').click()
    expect(regular).to_have_text('普通 · 1 环 · 1/4')
    expect(regular).to_be_enabled()

    page.reload(wait_until='networkidle')
    page.get_by_role('textbox', name='搜索行动与法术').fill('哈达之臂')
    expect(picker).to_have_value('pact')
    expect(pact).to_be_disabled()
    state = api(f'/characters/{cid}')
    assert json.loads(state['spell_slots_used_json'])[:3] == [3, 0, 0] and state['pact_slots_used'] == 2
    browser.close()

print('PASS V4 regular and Pact slots show independent balances and disabled expended options')
