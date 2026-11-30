from combat_navigation import ready, close_cast_record, close_reference, show_cast_record
from tracked_fixture import action_dice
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
try:
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            l = lambda cn, en: cn if lang == 'zh' else en
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
            c = api('/characters', 'POST', {'name': 'Artificer focus UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 8, 'max_hp': 40, 'current_hp': 40,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}', '_classes': [{'class_id': 'artificer', 'level': 5}, {'class_id': 'sorcerer', 'level': 3}],
                '_features': [{'feature_id': f, 'name': f} for f in ['artificer--spellcasting--lvl1', 'font-of-magic', 'metamagic-1', 'metamagic-subtle-spell']],
                '_rule_choices': [{'choice_id': 'choice--core--metamagic--3', 'option_type': 'class_feature', 'option_id': 'metamagic-subtle-spell', 'owner_type': 'class_feature', 'owner_id': 'metamagic-1', 'class_id': 'sorcerer', 'level': 3}],
                '_spells': [{'spell_id': s, 'spellcasting_source': 'artificer', 'is_prepared': 1} for s in ['fire-bolt', 'arcane-lock', 'identify']],
                '_inventory': [{'equipment_id': 'thieves-tools', 'quantity': 1}, {'custom_name': 'Gold dust 25 gp', 'quantity': 1}, {'custom_name': 'Pearl and feather', 'quantity': 1}]})
            id = c['id']; ids.append(id); tool = c['inventory'][0]['instance_id']
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            fire = page.get_by_test_id('combat-action-spell:fire-bolt'); expect(ready(fire.get_by_test_id('quick-cast-cantrip'), interact=False)).to_be_disabled()
            ready(fire.get_by_test_id('cast-metamagic')).select_option('subtle')
            expect(ready(fire.get_by_test_id('metamagic-preview'), interact=False)).to_contain_text(l('材料', 'ComponentsM'))
            ready(fire.get_by_test_id('artificer-focus-item')).select_option(tool); ready(fire.get_by_test_id('artificer-focus-held')).check()
            button = ready(fire.get_by_test_id('quick-cast-cantrip'))
            expect(button).to_be_visible()
            assert button.bounding_box()['height'] >= (44 if page.viewport_size['width'] < 1024 else 36)
            before = read(id)
            button.dblclick()
            cast = page.get_by_test_id('spell-cast-dialog').get_by_test_id('exact-cast-record').filter(visible=True)
            expect(cast.get_by_test_id('artificer-focus-receipt')).to_be_visible()
            assert read(id)['revision'] == before['revision'] + 1
            assert state(id)['classState']['spellCasts'][0]['effective']['components'] == '["M"]'
            instance = cast.get_by_test_id('spell-roll-instance-0')
            ready(instance.get_by_label(l('攻击目标', 'Attack target'),exact=True)).fill('Goblin')
            with action_dice(page, [12]):
                ready(instance.get_by_test_id('spell-roll-attack')).click()
            ready(instance.get_by_test_id('spell-outcome-hit')).click()
            with action_dice(page, [[4, 5]]):
                ready(instance.get_by_test_id('spell-roll-damage')).click()
            expect(ready(instance.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('9')
            close_cast_record(page)
            lock = page.get_by_test_id('combat-action-spell:arcane-lock'); ready(lock.get_by_test_id('quick-slot')).select_option('regular:2')
            ready(lock.get_by_test_id('artificer-focus-item')).select_option(tool); ready(lock.get_by_test_id('artificer-focus-held')).check(); expect(ready(lock.get_by_test_id('quick-cast'), interact=False)).to_be_disabled()
            materials = lock.get_by_test_id('artificer-materials'); expect(ready(materials, interact=False)).to_contain_text(l('金粉', 'gold dust'))
            ready(materials.get_by_test_id('focus-material-select').nth(1)).check(); ready(materials.get_by_test_id('focus-material-quantity')).fill('2'); ready(materials.get_by_test_id('focus-material-confirm')).check()
            expect(ready(lock.get_by_test_id('quick-cast'), interact=False)).to_be_disabled(); ready(materials.get_by_test_id('focus-material-quantity')).fill('1'); ready(lock.get_by_test_id('quick-cast')).dblclick()
            expect(cast.get_by_test_id('artificer-focus-receipt')).to_contain_text(l('本次已消耗', 'Consumed for this cast'))
            assert not any(i['instance_id'] == c['inventory'][1]['instance_id'] for i in read(id)['inventory'])
            close_cast_record(page)
            identify = page.get_by_test_id('combat-action-spell:identify'); ready(identify.get_by_test_id('quick-slot')).select_option('regular:1')
            # Normal casting precedes the separate ritual panel on this action row.
            normal_focus = identify.get_by_test_id('artificer-focus').first
            ready(normal_focus.get_by_test_id('artificer-focus-item')).select_option(tool); ready(normal_focus.get_by_test_id('artificer-focus-held')).check()
            mats = normal_focus.get_by_test_id('artificer-materials'); ready(mats.get_by_test_id('focus-material-select').nth(1)).check(); ready(mats.get_by_test_id('focus-material-confirm')).check(); ready(identify.get_by_test_id('quick-cast')).click()
            expect(cast.get_by_test_id('artificer-focus-receipt')).to_contain_text(l('材料保留', 'materials retained'))
            assert read(id)['inventory'][1]['quantity'] == 1
            page.reload(wait_until='networkidle'); ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            spell_names = {entry['spellId']: entry[l('name','nameEn')] for entry in state(id)['classState']['spellCasts']}
            show_cast_record(page, spell_names['arcane-lock'])
            expect(cast.get_by_test_id('artificer-focus-receipt')).to_contain_text('Gold dust 25 gp')
            close_cast_record(page)
            show_cast_record(page, spell_names['fire-bolt'])
            expect(cast.get_by_test_id('spell-damage-total')).to_have_text('9')
            close_cast_record(page)
            expect(ready(fire.get_by_test_id('artificer-focus-held'))).not_to_be_checked()
            close_reference(page)
            show_cast_record(page, spell_names['arcane-lock'])
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth') and not errors, errors
            cast.get_by_test_id('artificer-focus-receipt').scroll_into_view_if_needed()
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            page.screenshot(path=str(artifacts / f'artificer-focus-{lang}.png'))
            context.close()
        browser.close()
    print('PASS artificer focus UI: zh1440/en390 explicit focus, cantrip target and damage, material quantity validation and atomic single payment, retained valuables, receipts/reload and no overflow')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
