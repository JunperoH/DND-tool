from combat_navigation import ready
from tracked_fixture import tracked_creation_body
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
def objects(id): return json.loads(read(id)['combat_state_json'])['classState']['artificer']['tinkering']['objects']
try:
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
            c = api('/characters', 'POST', {'name': 'Magical Tinkering UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 1, 'max_hp': 20, 'current_hp': 20,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":14,"wis":13,"cha":13}', '_classes': [{'class_id': 'artificer', 'level': 1}],
                '_features': [{'feature_id': 'artificer--magical-tinkering--lvl1', 'name': 'Magical Tinkering'}],
                '_inventory': [{'equipment_id': 'dagger', 'quantity': 3}, {'equipment_id': 'thieves-tools', 'quantity': 1}]})
            id = c['id']; ids.append(id)
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
            controls = page.get_by_test_id('tinkering-controls'); expect(ready(controls, interact=False)).to_be_visible()
            ready(controls.get_by_test_id('tinkering-target')).select_option(c['inventory'][0]['instance_id'])
            ready(controls.get_by_test_id('tinkering-tools')).select_option(c['inventory'][1]['instance_id'])
            submit = controls.get_by_test_id('tinkering-submit'); expect(ready(submit, interact=False)).to_be_disabled()
            ready(controls.get_by_test_id('tinkering-confirm')).check(); assert submit.bounding_box()['height'] >= (36 if lang=='zh' else 44)
            before = read(id); ready(submit).dblclick()
            records = page.get_by_test_id('tinkering-objects'); rows = records.get_by_test_id('tinkering-object')
            expect(ready(rows, interact=False)).to_have_count(1)
            after = read(id); assert after['revision'] == before['revision'] + 1
            assert len(after['inventory']) == 3 and objects(id)[0]['itemKey'] != c['inventory'][0]['instance_id']
            ready(controls.get_by_test_id('tinkering-target')).select_option('external'); ready(controls.get_by_test_id('tinkering-external')).fill('Blue pebble')
            ready(controls.get_by_test_id('tinkering-kind')).select_option('message'); ready(controls.get_by_test_id('tinkering-content')).fill('Look behind the door')
            ready(controls.get_by_test_id('tinkering-seconds')).fill('7'); ready(controls.get_by_test_id('tinkering-confirm')).check(); expect(ready(submit, interact=False)).to_be_disabled()
            ready(controls.get_by_test_id('tinkering-seconds')).fill('6'); ready(submit).click(); expect(rows).to_have_count(2)
            ready(records.get_by_test_id('tinkering-actor')).fill('Companion'); ready(records.get_by_test_id('tinkering-tap')).click()
            expect(ready(page.get_by_test_id('class-action-log').get_by_text('Companion' + (' 轻触 Blue pebble' if lang == 'zh' else ' tapped Blue pebble'), exact=False), interact=False)).to_be_visible()
            ready(controls.get_by_test_id('tinkering-target')).select_option('external'); ready(controls.get_by_test_id('tinkering-external')).fill('Signet')
            ready(controls.get_by_test_id('tinkering-kind')).select_option('visual'); ready(controls.get_by_test_id('tinkering-content')).fill('A star and a warning')
            ready(controls.get_by_test_id('tinkering-words')).fill('26'); ready(controls.get_by_test_id('tinkering-confirm')).check(); expect(ready(submit, interact=False)).to_be_disabled()
            expect(ready(controls.get_by_test_id('tinkering-replacements'), interact=False)).to_be_visible()
            ready(controls.get_by_test_id('tinkering-words')).fill('25'); ready(submit).click(); expect(rows.filter(has_text='Signet')).to_have_count(1)
            assert [o['name'] for o in objects(id)] == ['Blue pebble', 'Signet']
            ready(controls.get_by_test_id('tinkering-target')).select_option('external'); ready(controls.get_by_test_id('tinkering-external')).fill('Fragrant seed')
            ready(controls.get_by_test_id('tinkering-kind')).select_option('sensory'); ready(controls.get_by_test_id('tinkering-content')).fill('Pine')
            ready(controls.get_by_test_id('tinkering-confirm')).check(); ready(submit).click(); expect(rows.filter(has_text='Fragrant seed')).to_have_count(1)
            assert [o['name'] for o in objects(id)] == ['Signet', 'Fragrant seed']
            page.reload(wait_until='networkidle'); ready(rows.first, interact=False); expect(rows).to_have_count(2)
            signet = rows.filter(has_text='Signet'); expect(ready(signet.get_by_test_id('tinkering-end'), interact=False)).to_be_disabled()
            ready(signet.get_by_test_id('tinkering-touch')).check(); ready(signet.get_by_test_id('tinkering-end')).dblclick(); expect(ready(rows, interact=False)).to_have_count(1)
            saved = objects(id); api(f'/characters/{id}/actions', 'POST', {'type': 'longRest'}); assert objects(id) == saved
            page.reload(wait_until='networkidle'); expect(ready(rows, interact=False)).to_contain_text('Fragrant seed')
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert not errors, errors
            records.evaluate("el => el.scrollIntoView({block: 'center'})")
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            page.screenshot(path=str(artifacts / f'magical-tinkering-{lang}.png'))
            api(f'/characters/{id}', 'PUT', {'class_id': 'fighter', '_classes': [{'class_id': 'fighter', 'level': 1}], '_features': []})
            page.reload(wait_until='networkidle'); expect(controls).to_have_count(0); expect(ready(rows, interact=False)).to_contain_text('Fragrant seed'); expect(ready(rows.get_by_test_id('tinkering-end'), interact=False)).to_be_disabled()
            context.close()
        browser.close()
    print('PASS Magical Tinkering UI: zh1440/en390, four direct properties, single-item split/double click, message playback, duration/word boundaries, oldest replacement, touch/end, reload/rest/class-loss persistence and no overflow')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
