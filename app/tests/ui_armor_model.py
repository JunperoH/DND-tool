from combat_navigation import ready
import json
import os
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
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        for lang in ['zh', 'en']:
            l = lambda cn, en: cn if lang == 'zh' else en
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
            c = api('/characters', 'POST', {'name': 'Armor Model UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 5, 'max_hp': 40, 'current_hp': 40,
                'ability_scores_json': '{"str":8,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
                '_classes': [{'class_id': 'artificer', 'subclass_id': 'armorer', 'level': 5}],
                '_features': [{'feature_id': f, 'name': f} for f in ['armorer--arcane-armor--lvl3', 'armorer--tools-of-the-trade--lvl3', 'armorer--armor-model--lvl3', 'armorer--extra-attack--lvl5']],
                '_inventory': [{'equipment_id': 'plate-armor', 'quantity': 1, 'is_equipped': 1}, {'equipment_id': 'smiths-tools', 'quantity': 1}]})
            id = c['id']; ids.append(id); plate = c['inventory'][0]['instance_id']; smith = c['inventory'][1]['instance_id']
            import uuid
            api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': c['revision'], 'selection': {'ability': 'arcane-armor', 'itemKey': plate, 'toolKey': smith, 'toolsHeld': True, 'wearingArmor': True}})
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            panel = page.get_by_test_id('armor-model-controls')
            ready(panel.get_by_test_id('armor-model-tools')).select_option(smith); expect(ready(panel.get_by_test_id('armor-model-save'), interact=False)).to_be_disabled()
            ready(panel.get_by_test_id('armor-model-held')).check(); before = read(id)['revision']; button = panel.get_by_test_id('armor-model-save')
            assert button.bounding_box()['height'] >= 44; ready(button).dblclick()
            expect(ready(panel.get_by_test_id('armor-model-current'), interact=False)).to_contain_text(l('守护者', 'Guardian')); assert read(id)['revision'] == before + 1
            weapon = page.get_by_test_id('combat-action-weapon:armorer:thunder-gauntlets')
            expect(ready(weapon.get_by_test_id('quick-attack'), interact=False)).to_be_disabled()
            ready(weapon.get_by_label(l('本击目标', 'Attack target'), exact=True)).fill('Ogre')
            ready(weapon.get_by_test_id('armor-gauntlet-free')).check(); expect(ready(weapon.get_by_test_id('quick-attack'), interact=False)).to_contain_text('+7')
            ready(weapon.get_by_test_id('quick-options')).click(); ready(weapon.get_by_label(l('实体骰录入', 'Physical dice'), exact=True)).check()
            ready(weapon.get_by_label(l('实体骰类型', 'Physical roll kind'), exact=True)).select_option('attack')
            ready(weapon.get_by_label(l('命中合计', 'Attack total') + ' · ' + l('包含加值的合计', 'Total including modifiers'), exact=True)).fill('17')
            ready(weapon.get_by_role('button', name=l('记录并结算', 'Record & resolve'), exact=True)).click()
            expect(ready(weapon.get_by_test_id('quick-result'), interact=False)).to_be_visible()
            ready(weapon.get_by_label(l('命中情况', 'Attack outcome'), exact=True)).select_option('hit')
            with page.expect_response(lambda r: '/actions' in r.url and r.request.method == 'POST') as saved:
                ready(weapon.get_by_test_id('quick-damage')).click()
            assert saved.value.status == 200, saved.value.text()
            expect(ready(panel.get_by_test_id('armor-thunder-effect'), interact=False)).to_contain_text('Ogre')
            assert state(id)['history'][0]['rows'][0]['damageType'] == 'thunder'
            ready(panel.get_by_test_id('armor-thunder-apply')).click(); expect(ready(panel.get_by_test_id('armor-thunder-apply'), interact=False)).to_be_disabled()
            page.reload(wait_until='networkidle'); expect(ready(panel.get_by_test_id('armor-thunder-apply'), interact=False)).to_be_disabled()
            ready(page.get_by_role('button', name=l('下一回合', 'Next turn'), exact=True)).click()
            expect(ready(panel.get_by_test_id('armor-thunder-effect'), interact=False)).to_be_visible()
            ready(page.get_by_role('button', name=l('我的回合开始', 'Start my turn'), exact=True)).click()
            expect(panel.get_by_test_id('armor-thunder-effect')).to_have_count(0)
            api(f'/characters/{id}/actions', 'POST', {'type': 'shortRest'})
            page.reload(wait_until='networkidle'); ready(panel.get_by_test_id('armor-model-choice')).select_option('infiltrator')
            ready(panel.get_by_test_id('armor-launcher-location')).select_option('fist'); ready(panel.get_by_test_id('armor-model-tools')).select_option(smith)
            ready(panel.get_by_test_id('armor-model-held')).check(); ready(panel.get_by_test_id('armor-model-save')).click()
            expect(ready(panel.get_by_test_id('armor-model-current'), interact=False)).to_contain_text(l('渗透者', 'Infiltrator')); assert read(id)['derived']['snapshot']['speed'] == 35
            launcher = page.get_by_test_id('combat-action-weapon:armorer:lightning-launcher')
            ready(launcher.get_by_label(l('本击目标', 'Attack target'), exact=True)).fill('Troll')
            ready(launcher.get_by_test_id('armor-launcher-extra')).check()
            ready(launcher.get_by_label(l('命中情况', 'Attack outcome'), exact=True)).select_option('hit')
            ready(launcher.get_by_test_id('quick-damage')).dblclick()
            expect(ready(launcher.get_by_test_id('armor-launcher-extra'), interact=False)).to_be_disabled()
            assert len(state(id)['history'][0]['rows']) == 2; assert state(id)['history'][0]['target'] == 'Troll'
            page.reload(wait_until='networkidle'); expect(ready(launcher.get_by_test_id('armor-launcher-extra'), interact=False)).to_be_disabled()
            assert not errors, errors; assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            ready(launcher).scroll_into_view_if_needed(); page.screenshot(path=str(artifacts / f'armor-model-{lang}.png'))
            context.close()
        browser.close()
    print('PASS Armor Model UI: zh1440/en390 direct model choice, gauntlet conditions/INT attack/damage, target effect/reload/expiry, rest change, launcher extra-damage cost and persisted turn limit, 44px/no overflow')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
