from combat_navigation import ready
from tracked_fixture import action_dice, tracked_creation_body
"""Resource-backed concentration rerolls and linked Hex, zh desktop/en mobile."""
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
            for method in ['indomitable', 'diamond-soul']:
                zh, fighter = lang == 'zh', method == 'indomitable'
                l = lambda cn, en: cn if zh else en
                context = browser.new_context(viewport={'width': 1440 if zh else 390, 'height': 1000 if zh else 844})
                context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
                page = context.new_page(); errors = []
                page.on('pageerror', lambda e: errors.append(str(e)))
                classes = [{'class_id': 'fighter' if fighter else 'monk', 'level': 9 if fighter else 14}, {'class_id': 'warlock', 'level': 1}]
                features = ['indomitable-1-use', 'artificer--flash-of-genius--lvl7'] if fighter else ['diamond-soul', 'ki']
                if fighter: classes.append({'class_id': 'artificer', 'level': 7})
                r = api('/characters', 'POST', {'name': 'Concentration reroll UI', 'race_id': 'human', 'class_id': classes[0]['class_id'], 'level': sum(c['level'] for c in classes),
                    'max_hp': 100, 'current_hp': 100, 'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
                    '_classes': classes, '_features': [{'feature_id': f, 'name': f} for f in features], '_spells': [{'spell_id': 'hex', 'spellcasting_source': 'warlock'}]})
                id = r['id']; ids.append(id)
                action(id, {'ability': 'cast-spell', 'spellId': 'hex', 'castingClass': 'warlock', 'pool': 'pact', 'slotLevel': 1, 'targetMark': {'target': 'Guard', 'eligibleCreature': True, 'hexAbility': 'wis'}})
                action(id, {'ability': 'receive-damage', 'amount': 30})
                pending = combat(id)['classState']['concentrationChecks'][0]
                action(id, {'ability': 'roll-concentration-save', 'checkId': pending['id'], 'mode': 'normal' if fighter else 'advantage', 'rolls': [1] if fighter else [1, 2], 'genius': fighter})
                page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
                panel = page.get_by_test_id('concentration-check')
                expect(ready(panel, interact=False)).to_contain_text(l('失败，待处理', 'Failed, awaiting decision'))
                reroll = panel.get_by_test_id(f'concentration-reroll-{method}')
                expect(ready(reroll.get_by_test_id('reroll-submit'), interact=False)).to_be_disabled()
                if not fighter: ready(reroll.get_by_test_id('reroll-die-index')).select_option('1')
                ready(reroll.get_by_test_id('reroll-confirm')).check()
                before=record(id)
                with action_dice(page,21,field='roll'), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:
                    reroll.get_by_test_id('reroll-submit').click()
                assert response.value.status==400,response.value.text()
                assert record(id)['revision']==before['revision']
                assert reroll.get_by_test_id('reroll-submit').bounding_box()['height'] >= (36 if zh else 44)
                with action_dice(page,3 if fighter else 20,field='roll'):
                    reroll.get_by_test_id('reroll-submit').dblclick()
                expect(ready(panel, interact=False)).to_contain_text(l('专注保持', 'Concentration maintained'))
                state = combat(id)
                resource = 'rule:fighter:indomitable' if fighter else 'rule:monk:ki'
                assert json.loads(record(id)['feature_resources_json'])[resource]['used'] == 1
                assert state['classState']['targetMark']['state'] == 'active'
                assert state['classState']['concentrationChecks'][0]['result']['dice'] == ([3] if fighter else [1, 20])
                if fighter: assert state['classState']['artificer']['geniusUsed'] == 1
                page.reload(wait_until='networkidle')
                expect(ready(panel, interact=False)).to_contain_text(l('本次已使用重掷', 'Rerolls used for this save'))
                ready(panel).scroll_into_view_if_needed()
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                assert not errors, errors
                page.screenshot(path=str(artifacts / f'concentration-reroll-{method}-{lang}.png'))
                context.close()
        browser.close()
    print('PASS concentration reroll UI: fighter/Genius and monk advantage, chosen die, validation, exact-once resource, Hex maintained, reload history and zh1440/en390')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
