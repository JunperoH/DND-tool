from combat_navigation import ready, close_reference, show_utility
import json
import os
import uuid
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)
def read(id): return api(f'/characters/{id}')
def state(id): return json.loads(read(id)['combat_state_json'])
def action(id, selection):
    return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': read(id)['revision'], 'selection': selection})
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        for lang in ['zh', 'en']:
            l = lambda cn, en: cn if lang == 'zh' else en
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
            def open_rest(kind):
                section = page.get_by_test_id('rest-controls')
                if section.get_attribute('open') is None: ready(section.locator('summary').first).click()
                ready(page.get_by_test_id(kind + '-rest')).click()

            c = api('/characters', 'POST', {'name': 'Defensive Field UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 5, 'max_hp': 40, 'current_hp': 40,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
                '_classes': [{'class_id': 'artificer', 'subclass_id': 'armorer', 'level': 5}],
                '_features': [{'feature_id': f, 'name': f} for f in ['armorer--arcane-armor--lvl3', 'armorer--tools-of-the-trade--lvl3', 'armorer--armor-model--lvl3']],
                '_inventory': [{'equipment_id': 'plate-armor', 'quantity': 1, 'is_equipped': 1}, {'equipment_id': 'smiths-tools', 'quantity': 1}]})
            id = c['id']; ids.append(id); plate = c['inventory'][0]['instance_id']; smith = c['inventory'][1]['instance_id']
            c = action(id, {'ability': 'arcane-armor', 'itemKey': plate, 'toolKey': smith, 'toolsHeld': True, 'wearingArmor': True})
            armor_id = state(id)['classState']['artificer']['arcaneArmor']['current']['id']
            action(id, {'ability': 'armor-model', 'armorId': armor_id, 'model': 'guardian', 'toolKey': smith, 'toolsHeld': True})
            api(f'/characters/{id}/actions', 'POST', {'type': 'gainTempHp', 'amount': 20})
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            field = page.get_by_test_id('defensive-field-controls'); armor = page.get_by_test_id('arcane-armor-controls')
            ready(page.get_by_role('button', name=l('附赠', 'Bonus'), exact=True)).click()
            expect(ready(field, interact=False)).to_be_visible()
            ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            expect(ready(field.get_by_test_id('defensive-field-uses'), interact=False)).to_contain_text('3/3')
            expect(ready(field.get_by_test_id('defensive-field-use'), interact=False)).to_be_disabled(); ready(field.get_by_test_id('defensive-field-replace')).check()
            before = read(id)['revision']; button = field.get_by_test_id('defensive-field-use'); assert button.bounding_box()['height'] >= 44; ready(button).dblclick()
            expect(ready(page.get_by_test_id('hp-temp'), interact=False)).to_have_text('5'); expect(ready(field.get_by_test_id('defensive-field-uses'), interact=False)).to_contain_text('2/3')
            assert read(id)['revision'] == before + 1; expect(ready(armor.get_by_test_id('arcane-armor-helmet'), interact=False)).to_be_disabled()
            ready(page.get_by_test_id('hp-amount')).fill('2'); ready(page.get_by_test_id('take-damage')).click()
            expect(ready(page.get_by_test_id('hp-temp'), interact=False)).to_have_text('3'); expect(ready(field.get_by_test_id('defensive-field-receipt').first, interact=False)).to_contain_text(l('剩余 3', 'Remaining 3'))
            page.reload(wait_until='networkidle'); expect(ready(page.get_by_test_id('hp-temp'), interact=False)).to_have_text('3')
            ready(armor.get_by_test_id('arcane-armor-voluntary')).check(); ready(armor.get_by_test_id('arcane-armor-wear')).click()
            expect(ready(page.get_by_test_id('hp-temp'), interact=False)).to_have_text('0'); expect(ready(field.get_by_test_id('defensive-field-receipt').first, interact=False)).to_contain_text(l('脱甲结束', 'Ended on doffing'))
            ready(armor.get_by_test_id('arcane-armor-voluntary')).check(); ready(armor.get_by_test_id('arcane-armor-wear')).click()
            # Use real rest controls: short rest resets the turn, but not field uses.
            open_rest('short'); expect(ready(page.get_by_test_id('defensive-field-rest-preview'), interact=False)).to_contain_text(l('短休不恢复次数', 'short rest does not recover uses'))
            ready(page.get_by_test_id('confirm-rest')).click(); expect(page.get_by_test_id('rest-preview')).to_have_count(0)
            expect(ready(field.get_by_test_id('defensive-field-uses'), interact=False)).to_contain_text('2/3')
            ready(field.get_by_test_id('defensive-field-replace')).check(); ready(field.get_by_test_id('defensive-field-use')).click()
            expect(ready(page.get_by_test_id('hp-temp'), interact=False)).to_have_text('5')
            # Equal-value replacement through the existing HP UI is a different source.
            show_utility(page, 'effects')
            page.get_by_label(l('替换现有临时生命值', 'Replace current temporary HP'), exact=True).check()
            close_reference(page)
            amount=page.get_by_test_id('temp-hp-amount')
            if not amount.is_visible():
                page.get_by_role('button',name=l('调整临时生命', 'Adjust temporary HP'),exact=True).click()
            amount.fill('5')
            ready(page.get_by_role('button', name=l('获得临时生命值', 'Gain Temporary HP'), exact=True)).click()
            expect(ready(field.get_by_test_id('defensive-field-receipt').first, interact=False)).to_contain_text(l('被其他临时生命替换', 'Replaced by temporary HP'))
            ready(armor.get_by_test_id('arcane-armor-voluntary')).check(); ready(armor.get_by_test_id('arcane-armor-wear')).click()
            expect(ready(armor.get_by_test_id('arcane-armor-current'), interact=False)).to_contain_text(l('穿着效果未生效', 'worn benefits inactive')); expect(ready(page.get_by_test_id('hp-temp'), interact=False)).to_have_text('5')
            ready(armor.get_by_test_id('arcane-armor-voluntary')).check(); ready(armor.get_by_test_id('arcane-armor-wear')).click()
            ready(page.get_by_role('button', name=l('下一回合', 'Next turn'), exact=True)).click(); ready(page.get_by_role('button', name=l('我的回合开始', 'Start my turn'), exact=True)).click()
            ready(field.get_by_test_id('defensive-field-replace')).check(); ready(field.get_by_test_id('defensive-field-use')).click()
            expect(ready(field.get_by_test_id('defensive-field-uses'), interact=False)).to_contain_text('0/3')
            open_rest('short'); ready(page.get_by_test_id('confirm-rest')).click(); expect(page.get_by_test_id('rest-preview')).to_have_count(0)
            expect(ready(field.get_by_test_id('defensive-field-use'), interact=False)).to_be_disabled(); expect(ready(page.get_by_test_id('hp-temp'), interact=False)).to_have_text('5')
            open_rest('long'); expect(ready(page.get_by_test_id('defensive-field-rest-preview'), interact=False)).to_contain_text(l('恢复至 3 次', 'restoring 3 uses'))
            ready(page.get_by_test_id('confirm-rest')).click(); expect(page.get_by_test_id('rest-preview')).to_have_count(0)
            ready(page.get_by_role('button', name=l('附赠', 'Bonus'), exact=True)).click()
            expect(ready(field, interact=False)).to_be_visible()
            ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            expect(ready(field.get_by_test_id('defensive-field-uses'), interact=False)).to_contain_text('3/3'); expect(ready(page.get_by_test_id('hp-temp'), interact=False)).to_have_text('0')
            page.reload(wait_until='networkidle'); expect(ready(field.get_by_test_id('defensive-field-uses'), interact=False)).to_contain_text('3/3')
            assert not errors, errors; assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            ready(field).scroll_into_view_if_needed(); page.screenshot(path=str(artifacts / f'defensive-field-{lang}.png'))
            context.close()
        browser.close()
    print('PASS Defensive Field UI: zh1440/en390 direct bonus action, mandatory lower replacement, exact-once save, absorption/reload/doff, equal manual replacement isolation, exhaustion and real short/long-rest preview/recovery')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
