from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Actual Hit Dice controls, retained class spending, history and uncertain-response retry."""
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


def api(path, method='GET', body=None, revision=None):
    body = tracked_creation_body(path, method, body)
    headers = {'Content-Type': 'application/json'}
    if revision is not None: headers['If-Match'] = str(revision)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers=headers)) as response:
        return json.load(response)


def record(id): return api(f'/characters/{id}')
def put(id, body): return api(f'/characters/{id}', 'PUT', body, record(id)['revision'])
def classes(*rows): return {'class_id': rows[0][0], 'level': sum(n for _, n in rows), '_classes': [{'class_id': c, 'level': n} for c, n in rows]}


try:
    with sync_playwright() as p:
        executable = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = p.chromium.launch(headless=True, executable_path=executable)
        for lang in ['zh', 'en']:
            zh = lang == 'zh'; l = lambda cn, en: cn if zh else en
            context = browser.new_context(viewport={'width': 1440 if zh else 390, 'height': 1000 if zh else 844})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            r = api('/characters', 'POST', {'name': 'Hit Dice continuity UI', 'race_id': 'human', **classes(('fighter', 17)), 'max_hp': 100, 'current_hp': 10,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":14,"wis":14,"cha":14}', 'hit_dice_used': 15})
            id = r['id']; ids.append(id)
            put(id, classes(('fighter', 1), ('wizard', 2)))
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
            section = page.get_by_test_id('rest-controls'); ready(section.locator('summary')).click()
            fighter, wizard = page.get_by_test_id('hit-dice-fighter'), page.get_by_test_id('hit-dice-wizard')
            expect(ready(fighter, interact=False)).to_contain_text('0/1'); expect(ready(fighter, interact=False)).to_contain_text(l('已用 15', '15 spent'))
            expect(ready(fighter.get_by_role('button'), interact=False)).to_be_disabled()
            put(id, classes(('wizard', 2))); page.reload(wait_until='networkidle'); ready(section.locator('summary')).click()
            expect(ready(fighter, interact=False)).to_contain_text('0/0'); expect(ready(fighter, interact=False)).to_contain_text(l('战士', 'Fighter'))
            expect(ready(fighter, interact=False)).to_contain_text(l('当前职业不可用', 'class unavailable'))
            expect(page.get_by_test_id('hit-dice-allocation')).to_have_count(0)
            with page.expect_response(lambda response: response.request.method=='POST' and response.request.post_data_json.get('type')=='spendHitDie') as spent:
                wizard.get_by_role('button').evaluate("el => { el.dispatchEvent(new MouseEvent('click', {bubbles:true,detail:1})); el.dispatchEvent(new MouseEvent('click', {bubbles:true,detail:2})); }")
            roll=spent.value.request.post_data_json['roll']
            assert 1<=roll<=6
            expect(ready(wizard, interact=False)).to_contain_text('1/2')
            paid = record(id); assert paid['hit_dice_used'] == 16 and paid['current_hp'] == 12 + roll
            history = json.loads(paid['combat_state_json'])['history'][0]
            assert history['formula'] == '1d6 + 2' and history['total'] == roll + 2
            # Commit the first rest but replace its response with an error. The same preview must retry exactly once.
            requests = []
            def uncertain(route):
                body = route.request.post_data_json
                if body.get('type') != 'longRest': return route.continue_()
                requests.append(body)
                response = route.fetch()
                if len(requests) == 1: route.fulfill(status=503, content_type='application/json', body='{"error":"Simulated lost response after commit"}')
                else: route.fulfill(response=response)
            page.route(f'**/characters/{id}/actions', uncertain)
            ready(page.get_by_test_id('long-rest')).click()
            expect(ready(page.get_by_test_id('recover-hit-dice-fighter'), interact=False)).to_have_value('1')
            confirm = page.get_by_test_id('confirm-rest')
            with page.expect_response(lambda response: response.url.endswith(f'/characters/{id}/actions') and response.status == 503): ready(confirm).click()
            expect(ready(confirm, interact=False)).to_be_enabled()
            recovered = record(id); assert recovered['hit_dice_used'] == 15
            ready(confirm).click(); expect(page.get_by_test_id('rest-preview')).to_have_count(0)
            assert len(requests) == 2 and requests[0]['requestId'] == requests[1]['requestId']
            assert record(id)['revision'] == recovered['revision']
            page.reload(wait_until='networkidle'); ready(section.locator('summary')).click()
            expect(ready(fighter, interact=False)).to_contain_text(l('已用 14', '14 spent')); expect(ready(wizard, interact=False)).to_contain_text('1/2')
            ready(fighter).scroll_into_view_if_needed()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert not errors, errors
            page.screenshot(path=str(artifacts / f'hit-dice-continuity-{lang}.png'))
            put(id, classes(('fighter', 17), ('wizard', 2))); page.reload(wait_until='networkidle'); ready(section.locator('summary')).click()
            expect(ready(fighter, interact=False)).to_contain_text('3/17'); expect(ready(wizard, interact=False)).to_contain_text('1/2')
            context.close()
        browser.close()
    print('PASS Hit Dice UI: retained spending/class labels, active independent pool, double click once, committed-response retry once, exact recovery, reload/build restoration and zh1440/en390')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
