from combat_navigation import ready
from tracked_fixture import action_dice, tracked_creation_body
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
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response: return json.load(response)
def read(id): return api(f'/characters/{id}')
def state(id): return json.loads(read(id)['combat_state_json'])
def action(id, selection): return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': read(id)['revision'], 'selection': selection})
try:
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            l = lambda cn, en: cn if lang == 'zh' else en
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
            c = api('/characters', 'POST', {'name': 'Mind Sharpener UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 3, 'max_hp': 80, 'current_hp': 80,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":16,"wis":13,"cha":13}', '_classes': [{'class_id': 'artificer', 'level': 2}, {'class_id': 'warlock', 'level': 1}],
                '_features': [{'feature_id': id, 'name': id} for id in ['artificer--infuse-item--lvl2', 'tcoe2020--artificer-infusion-mind-sharpener']],
                '_spells': [{'spell_id': 'hex', 'spellcasting_source': 'warlock'}], '_inventory': [{'equipment_id': 'robes', 'quantity': 1, 'is_equipped': 1}]})
            id = c['id']; ids.append(id)
            api(f'/characters/{id}/actions', 'POST', {'type': 'longRest'})
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
            infusion = page.get_by_test_id('infusion-controls')
            ready(infusion.get_by_role('combobox', name=l('已知注法', 'Known infusion'), exact=True)).select_option('mind-sharpener')
            ready(infusion.get_by_role('combobox', name=l('目标物品', 'Target item'), exact=True)).select_option(c['inventory'][0]['instance_id'])
            ready(infusion.get_by_role('checkbox', name=l('我在本次长休结束时触摸此非魔法物品，并确认上述替换。', 'I touch this nonmagical object at the end of this long rest and confirm the replacements above.'))).check()
            ready(infusion.get_by_role('button', name=l('为此物品注法', 'Infuse this item'), exact=True)).click()
            expect(ready(infusion.get_by_test_id('infusion-mind-sharpener'), interact=False)).to_contain_text('4/4')
            action(id, {'ability': 'cast-spell', 'spellId': 'hex', 'castingClass': 'warlock', 'pool': 'pact', 'slotLevel': 1, 'targetMark': {'target': 'Guard', 'eligibleCreature': True, 'hexAbility': 'wis'}})
            action(id, {'ability': 'receive-damage', 'amount': 24})
            page.reload(wait_until='networkidle')
            check = page.get_by_test_id('concentration-check')
            with action_dice(page,[1]):
                ready(check.get_by_test_id('roll-concentration-save')).click()
            button = check.get_by_test_id('use-mind-sharpener'); expect(ready(button, interact=False)).to_be_enabled(); assert button.bounding_box()['height'] >= (36 if lang == 'zh' else 44)
            before = read(id); ready(button).dblclick()
            expect(ready(check.get_by_test_id('mind-sharpener-result'), interact=False)).to_contain_text('3/4')
            after = read(id); combat = json.loads(after['combat_state_json'])
            assert after['revision'] == before['revision'] + 1
            assert combat['classState']['targetMark']['state'] == 'active'
            saved_check = combat['classState']['concentrationChecks'][-1]
            assert saved_check['result']['total'] < saved_check['dc'] and saved_check['status'] == 'passed'
            page.reload(wait_until='networkidle'); expect(ready(check.get_by_test_id('mind-sharpener-result'), interact=False)).to_contain_text('3/4')
            dawn = page.get_by_test_id('infusion-dawn')
            infusion_id=state(id)['classState']['artificer']['infusions']['items'][0]['id']
            ready(dawn.get_by_test_id('dawn-confirm')).check()
            before=read(id)
            with action_dice(page,[{'infusionId':infusion_id,'roll':5}]), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:
                ready(dawn.get_by_test_id('dawn-submit')).click()
            assert response.value.status==400,response.value.text()
            assert read(id)['revision']==before['revision']
            with action_dice(page,[{'infusionId':infusion_id,'roll':1}]):
                ready(dawn.get_by_test_id('dawn-submit')).dblclick()
            expect(ready(infusion.get_by_test_id('infusion-mind-sharpener'), interact=False)).to_contain_text('4/4')
            assert state(id)['classState']['artificer']['infusions']['dawn'] == 2
            page.reload(wait_until='networkidle'); expect(ready(infusion.get_by_test_id('infusion-mind-sharpener'), interact=False)).to_contain_text('4/4')
            expect(dawn.get_by_test_id('dawn-confirm')).not_to_be_checked()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert not errors, errors
            check.evaluate("el => el.scrollIntoView({block: 'center'})")
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            page.screenshot(path=str(artifacts / f'mind-sharpener-{lang}.png'))
            context.close()
        browser.close()
    print('PASS Mind Sharpener UI: zh1440/en390 direct robe infusion, failed dice rescue, reaction/charge once, Hex and reload, invalid d4 disabled and explicit dawn recovery')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
