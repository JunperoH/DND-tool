from combat_navigation import ready
from tracked_fixture import action_dice, tracked_creation_body
"""Actual damage -> persisted CON save -> Genius rescue / end, in both layouts."""
import json
import os
import uuid
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)


def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)


def record(id): return api(f'/characters/{id}')
def combat(id): return json.loads(record(id)['combat_state_json'])
def action(id, selection): return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})


try:
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            zh = lang == 'zh'
            l = lambda cn, en: cn if zh else en
            context = browser.new_context(viewport={'width': 1440 if zh else 390, 'height': 1000 if zh else 844})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            r = api('/characters', 'POST', {'name': 'Concentration UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 9, 'max_hp': 120, 'current_hp': 120, 'temp_hp': 10,
                'ability_scores_json': '{"str":10,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
                '_classes': [{'class_id': 'artificer', 'level': 7}, {'class_id': 'warlock', 'level': 2}],
                '_features': [{'feature_id': 'artificer--flash-of-genius--lvl7', 'name': 'Flash of Genius'}],
                '_spells': [{'spell_id': 'hex', 'spellcasting_source': 'warlock'}]})
            id = r['id']; ids.append(id)
            action(id, {'ability': 'cast-spell', 'spellId': 'hex', 'castingClass': 'warlock', 'pool': 'pact', 'slotLevel': 1, 'targetMark': {'target': 'Guard', 'eligibleCreature': True, 'hexAbility': 'wis'}})
            cast_id = combat(id)['concentrationCastId']
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
            ready(page.get_by_test_id('hp-amount')).fill('30')
            ready(page.get_by_test_id('take-damage')).click()
            panel = page.get_by_test_id('concentration-check')
            expect(ready(panel, interact=False)).to_contain_text('DC 15')
            expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('100')
            page.reload(wait_until='networkidle')
            before=record(id)
            with action_dice(page,[5,20]), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:
                ready(panel.get_by_test_id('roll-concentration-save')).click()
            assert response.value.status==400,response.value.text()
            assert record(id)['revision']==before['revision']
            with action_dice(page,[5]):
                ready(panel.get_by_test_id('roll-concentration-save')).click()
            expect(ready(panel, interact=False)).to_contain_text(l('失败，待处理', 'Failed, awaiting decision'))
            expect(ready(panel.get_by_test_id('concentration-result'), interact=False)).to_contain_text('11')
            assert combat(id)['classState']['targetMark']['state'] == 'active'
            expect(ready(panel.get_by_test_id('concentration-assist'), interact=False)).to_be_disabled()
            ready(panel.get_by_test_id('concentration-assist-confirm')).check()
            assert panel.get_by_test_id('concentration-assist').bounding_box()['height'] >= (36 if zh else 44)
            ready(panel.get_by_test_id('concentration-assist')).dblclick()
            expect(ready(panel, interact=False)).to_contain_text(l('专注保持', 'Concentration maintained'))
            assert combat(id)['classState']['artificer']['geniusUsed'] == 1
            assert combat(id)['concentrationCastId'] == cast_id
            page.reload(wait_until='networkidle')
            expect(ready(panel.get_by_test_id('concentration-result'), interact=False)).to_contain_text('15')
            ready(panel).scroll_into_view_if_needed()
            assert not errors, errors
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.screenshot(path=str(artifacts / f'concentration-checks-{lang}.png'))
            ready(page.get_by_test_id('hp-amount')).fill('30'); ready(page.get_by_test_id('take-damage')).click()
            expect(ready(panel.get_by_test_id('concentration-genius-before'), interact=False)).to_be_disabled()
            ready(panel.get_by_test_id('concentration-end-confirm')).check()
            ready(panel.get_by_test_id('concentration-end')).click()
            expect(ready(panel, interact=False)).to_contain_text(l('专注已结束', 'Concentration ended'))
            assert combat(id)['classState']['targetMark']['state'] == 'ended'
            assert record(id)['pact_slots_used'] == 1
            context.close()
        browser.close()
    print('PASS concentration UI: actual damage and temp HP, reload, raw dice validation, failed decision, Genius exact-once rescue, spent reaction, linked Hex ending, zh1440/en390')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
