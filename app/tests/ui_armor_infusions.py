from combat_navigation import ready
from tracked_fixture import tracked_creation_body
import json
import os
import uuid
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
            features = ['armorer--arcane-armor--lvl3', 'armorer--tools-of-the-trade--lvl3', 'armorer--armor-model--lvl3', 'armorer--armor-modifications--lvl9', 'artificer--infuse-item--lvl2', *['tcoe2020--artificer-infusion-' + k for k in ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener']]]
            c = api('/characters', 'POST', {'name': 'Armor Infusions UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 9, 'max_hp': 40, 'current_hp': 40,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
                '_classes': [{'class_id': 'artificer', 'subclass_id': 'armorer', 'level': 9}], '_features': [{'feature_id': f, 'name': f} for f in features],
                '_inventory': [{'equipment_id': f, 'quantity': 1, 'is_equipped': int(i == 0)} for i, f in enumerate(['plate-armor', 'smiths-tools', 'shield', 'longsword', 'handaxe', 'robes'])]})
            id = c['id']; ids.append(id); plate = c['inventory'][0]['instance_id']; smith = c['inventory'][1]['instance_id']
            action(id, {'ability': 'arcane-armor', 'itemKey': plate, 'toolKey': smith, 'toolsHeld': True, 'wearingArmor': True})
            armor_id = state(id)['classState']['artificer']['arcaneArmor']['current']['id']
            action(id, {'ability': 'armor-model', 'armorId': armor_id, 'model': 'guardian', 'toolKey': smith, 'toolsHeld': True})
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            panel = page.get_by_test_id('infusion-controls')
            expect(ready(panel.get_by_test_id('armor-infusion-capacity'), interact=False)).to_contain_text(l('普通物品最多 3', 'at most 3 ordinary'))
            ready(panel.get_by_role('button', name=l('前往休息与生命骰', 'Open Rest & Hit Dice'), exact=True)).click()
            ready(page.get_by_test_id('long-rest')).click(); ready(page.get_by_test_id('confirm-rest')).click(); expect(page.get_by_test_id('rest-preview')).to_have_count(0)
            apply = panel.get_by_role('button', name=l('为此物品注法', 'Infuse this item'), exact=True)
            for kind, component in [('enhanced-defense', 'chest'), ('enhanced-weapon', 'weapon')]:
                ready(panel.get_by_label(l('已知注法', 'Known infusion'), exact=True)).select_option(kind)
                ready(panel.get_by_label(l('目标物品', 'Target item'), exact=True)).select_option(plate + '#' + component)
                ready(panel.get_by_role('checkbox')).check(); before = read(id)['revision']; assert apply.bounding_box()['height'] >= 44
                ready(apply).dblclick(); expect(ready(panel.get_by_test_id('infusion-' + kind), interact=False)).to_be_visible(); assert read(id)['revision'] == before + 1
            expect(ready(page.get_by_test_id('stat-armorClass'), interact=False)).to_have_text('19')
            weapon = page.get_by_test_id('combat-action-weapon:armorer:thunder-gauntlets')
            ready(weapon.get_by_label(l('本击目标', 'Attack target'), exact=True)).fill('Ogre'); ready(weapon.get_by_test_id('armor-gauntlet-free')).check()
            expect(ready(weapon.get_by_test_id('quick-attack'), interact=False)).to_contain_text('+9')
            ready(weapon.get_by_test_id('quick-options')).click(); ready(weapon.get_by_label(l('实体骰录入', 'Physical dice'), exact=True)).check()
            ready(weapon.get_by_label(l('实体骰类型', 'Physical roll kind'), exact=True)).select_option('attack')
            ready(weapon.get_by_label(l('命中合计', 'Attack total') + ' · ' + l('包含加值的合计', 'Total including modifiers'), exact=True)).fill('19')
            ready(weapon.get_by_role('button', name=l('记录并结算', 'Record & resolve'), exact=True)).click(); expect(ready(weapon.get_by_test_id('quick-result'), interact=False)).to_be_visible()
            ready(weapon.get_by_label(l('命中情况', 'Attack outcome'), exact=True)).select_option('hit'); ready(weapon.get_by_test_id('quick-damage')).click()
            page.wait_for_function("id => fetch('/api/characters/' + id).then(r=>r.json()).then(c=>JSON.parse(c.combat_state_json).history[0].kind === 'damage')", arg=id)
            assert state(id)['history'][0]['rows'][0]['bonus'] == 5
            before_bindings = state(id)['classState']['artificer']['infusions']['items']
            rest = page.get_by_test_id('rest-controls')
            if rest.get_attribute('open') is None: ready(rest.locator('summary').first).click()
            ready(page.get_by_test_id('short-rest')).click(); ready(page.get_by_test_id('confirm-rest')).click(); expect(page.get_by_test_id('rest-preview')).to_have_count(0)
            model = page.get_by_test_id('armor-model-controls'); ready(model.get_by_test_id('armor-model-choice')).select_option('infiltrator')
            ready(model.get_by_test_id('armor-model-tools')).select_option(smith); ready(model.get_by_test_id('armor-model-held')).check(); ready(model.get_by_test_id('armor-model-save')).click()
            expect(ready(model.get_by_test_id('armor-model-current'), interact=False)).to_contain_text(l('渗透者', 'Infiltrator'))
            assert state(id)['classState']['artificer']['infusions']['items'] == before_bindings
            page.reload(wait_until='networkidle'); expect(ready(panel.get_by_test_id('infusion-enhanced-weapon'), interact=False)).to_contain_text(l('专属武器', 'Special weapon'))
            launcher = page.get_by_test_id('combat-action-weapon:armorer:lightning-launcher')
            ready(launcher.get_by_label(l('本击目标', 'Attack target'), exact=True)).fill('Troll'); expect(ready(launcher.get_by_test_id('quick-attack'), interact=False)).to_contain_text('+9')
            ready(launcher.get_by_label(l('命中情况', 'Attack outcome'), exact=True)).select_option('hit'); ready(launcher.get_by_test_id('quick-damage')).click()
            expect(ready(launcher.get_by_test_id('quick-result'), interact=False)).to_be_visible(); assert state(id)['history'][0]['rows'][0]['bonus'] == 5
            assert not errors, errors; assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            ready(panel).scroll_into_view_if_needed(); page.screenshot(path=str(artifacts / f'armor-infusions-{lang}.png'))
            context.close()
        browser.close()
    print('PASS Armor Infusions UI: zh1440/en390 component choice, restricted slots explanation, actual long/short rest, duplicate click once, AC and weapon bonus/damage, model transfer, reload, 44px and no overflow')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
