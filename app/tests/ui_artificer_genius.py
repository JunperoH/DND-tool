from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Flash of Genius at roll time, isolated bilingual character acceptance."""
import json
import os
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
    request = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response:
        return json.load(response)


def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])


def create():
    r = api('/characters', 'POST', {'name': 'Genius UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 7, 'max_hp': 40, 'current_hp': 40,
        'ability_scores_json': '{"str":10,"dex":14,"con":14,"int":14,"wis":13,"cha":13}',
        '_classes': [{'class_id': 'artificer', 'level': 7}], '_features': [{'feature_id': 'artificer--flash-of-genius--lvl7', 'name': 'Flash of Genius'}]})
    ids.append(r['id'])
    return r['id']


try:
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            zh = lang == 'zh'
            context = browser.new_context(viewport={'width': 1440 if zh else 390, 'height': 1000 if zh else 844})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            id = create()
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
            ready(page.get_by_role('button', name='全部' if zh else 'All', exact=True)).click()
            control = page.get_by_test_id('genius-controls')
            expect(ready(control, interact=False)).to_be_visible()
            ready(control.get_by_test_id('genius-subject')).select_option('other')
            ready(control.get_by_test_id('genius-kind')).select_option('save')
            ready(control.get_by_test_id('genius-target')).fill('队友' if zh else 'Ally')
            ready(control.get_by_test_id('genius-context')).fill('感知豁免' if zh else 'Wisdom save')
            ready(control.get_by_test_id('genius-modifier')).fill('3')
            ready(control.get_by_test_id('genius-dc')).fill('20')
            ready(control.get_by_test_id('genius-mode')).select_option('advantage')
            ready(control.get_by_test_id('genius-manual')).check()
            ready(control.get_by_test_id('genius-dice')).fill('8 15')
            ready(control.get_by_test_id('genius-confirm')).check()
            expect(ready(control.get_by_test_id('genius-roll'), interact=False)).to_be_disabled()
            ready(control.get_by_test_id('genius-visible')).check()
            ready(control.get_by_test_id('genius-distance')).fill('31')
            expect(ready(control.get_by_test_id('genius-roll'), interact=False)).to_be_disabled()
            ready(control.get_by_test_id('genius-distance')).fill('30')
            before = record(id)
            ready(control.get_by_test_id('genius-roll')).dblclick()
            expect(ready(control.get_by_test_id('genius-result').get_by_test_id('roll-total'), interact=False)).to_have_text('20')
            assert record(id)['revision'] == before['revision'] + 1
            assert state(id)['classState']['artificer']['geniusUsed'] == 1
            expect(ready(control.get_by_test_id('genius-roll'), interact=False)).to_be_disabled()
            page.reload(wait_until='networkidle')
            expect(ready(control.get_by_test_id('genius-result'), interact=False)).to_contain_text('队友' if zh else 'Ally')
            api(f'/characters/{id}/actions', 'POST', {'type': 'shortRest'})
            page.reload(wait_until='networkidle')
            assert state(id)['classState']['artificer']['geniusUsed'] == 1
            ready(control.get_by_test_id('genius-subject')).select_option('self')
            ready(control.get_by_test_id('genius-kind')).select_option('save')
            ready(control.get_by_test_id('genius-attribute')).select_option('dex')
            ready(control.get_by_test_id('genius-manual')).check()
            ready(control.get_by_test_id('genius-dice')).fill('10')
            ready(control.get_by_test_id('genius-dc')).fill('14')
            ready(control.get_by_test_id('genius-confirm')).check()
            ready(control.get_by_test_id('genius-roll')).click()
            expect(ready(control.get_by_test_id('genius-result').get_by_test_id('roll-total'), interact=False)).to_have_text('14')
            api(f'/characters/{id}/actions', 'POST', {'type': 'shortRest'})
            page.reload(wait_until='networkidle')
            assert state(id)['classState']['artificer']['geniusUsed'] == 2
            ready(control.get_by_test_id('genius-confirm')).check()
            expect(ready(control.get_by_test_id('genius-roll'), interact=False)).to_be_disabled()
            api(f'/characters/{id}/actions', 'POST', {'type': 'longRest'})
            page.reload(wait_until='networkidle')
            assert state(id)['classState']['artificer']['geniusUsed'] == 0
            ready(control.get_by_test_id('genius-manual')).check()
            ready(control.get_by_test_id('genius-dice')).fill('10')
            ready(control.get_by_test_id('genius-confirm')).check()
            ready(control.get_by_test_id('genius-roll')).click()
            expect(ready(control.get_by_test_id('genius-result').get_by_test_id('roll-total'), interact=False)).to_have_text('14')
            if zh:
                expect(control.get_by_test_id('genius-result')).not_to_contain_text('Flash of Genius')
            ready(control.get_by_test_id('genius-result')).scroll_into_view_if_needed()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert control.get_by_test_id('genius-roll').bounding_box()['height'] >= 44
            assert not errors, errors
            page.screenshot(path=str(artifacts / f'artificer-genius-{lang}.png'))
            context.close()
        browser.close()
    print('PASS Artificer Genius UI: direct feature controls, external range/sight, dice and result, self save, double click, reaction/exhaustion, short/long rest, reload, Chinese desktop and English 390px')
finally:
    for id in ids:
        api(f'/characters/{id}', 'DELETE')
