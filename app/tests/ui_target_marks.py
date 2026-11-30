from combat_navigation import ready, close_cast_record
"""Inline target marking and transfer, using isolated actors in both languages."""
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


from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    request = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method,
                                     headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response:
        return json.load(response)


def create(spell):
    cls, level = ('warlock', 9) if spell == 'hex' else ('ranger', 5)
    record = api('/characters', 'POST', {'name': 'Mark UI acceptance', 'race_id': 'human', 'class_id': cls, 'level': level,
        'max_hp': 60, 'current_hp': 60, 'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":12,"wis":18,"cha":18}',
        '_classes': [{'class_id': cls, 'level': level}], '_features': [],
        '_spells': [{'spell_id': spell, 'spellcasting_source': cls, 'is_prepared': 1}]})
    ids.append(record['id'])
    return record['id']


def record(id):
    return api(f'/characters/{id}')


def combat(id):
    return json.loads(record(id)['combat_state_json'])


def action(id, selection):
    return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()),
               'expectedRevision': record(id)['revision'], 'selection': selection})


def next_turn(id):
    action(id, {'ability': 'next-turn'})
    action(id, {'ability': 'start-own-turn'})


try:
    with sync_playwright() as pw:
        exe = next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),
                                   Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        for lang in ['zh', 'en']:
            zh = lang == 'zh'
            l = lambda cn, en: cn if zh else en
            context = browser.new_context(viewport={'width': 1440 if zh else 390, 'height': 1000 if zh else 844})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            for spell in ['hex', 'hunters-mark']:
                id = create(spell)
                page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
                ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
                row = page.get_by_test_id('combat-action-spell:' + spell)
                if spell == 'hunters-mark':
                    ready(row.get_by_test_id('quick-slot')).select_option('regular:1')
                fields = row.get_by_test_id('mark-cast-fields')
                expect(ready(row.get_by_test_id('quick-cast'), interact=False)).to_be_disabled()
                ready(fields.get_by_label(l('标记目标', 'Marked target'), exact=True)).fill('Guard')
                if spell == 'hex':
                    ready(fields.get_by_label(l('诅咒属性检定', 'Hex ability checks'), exact=True)).select_option('wis')
                ready(fields.get_by_label(l('目标是可见且在本次射程内的生物', 'Target is a visible creature within this spell’s range'), exact=True)).check()
                expect(ready(row.get_by_test_id('quick-cast'), interact=False)).to_be_enabled()
                ready(row.get_by_test_id('quick-cast')).dblclick()
                close_cast_record(page)
                panel = row.get_by_test_id('target-mark-lifecycle')
                expect(ready(panel, interact=False)).to_contain_text('Guard')
                before = record(id)
                mark = combat(id)['classState']['targetMark']
                assert mark['target'] == 'Guard' and mark['state'] == 'active'
                assert mark['remainingSeconds'] == (86400 if spell == 'hex' else 3600)
                assert before['pact_slots_used'] == (1 if spell == 'hex' else 0)
                assert len(combat(id)['classState']['spellCasts']) == 1
                assert page.get_by_role('dialog').count() == 0, 'core flow must stay inline'
                page.reload(wait_until='networkidle')
                ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
                expect(ready(panel, interact=False)).to_contain_text('Guard')
                expect(ready(panel.get_by_role('button', name=l('记录目标归零', 'Record target at zero'), exact=True), interact=False)).to_be_disabled()
                ready(panel.get_by_label(l('确认此目标实际降至 0 生命', 'Confirm this target actually dropped to 0 HP'), exact=True)).check()
                ready(panel.get_by_role('button', name=l('记录目标归零', 'Record target at zero'), exact=True)).click()
                transfer = panel.get_by_test_id('mark-transfer-fields')
                expect(ready(transfer, interact=False)).to_be_visible()
                expect(ready(panel.get_by_role('button', name=l('转移标记', 'Transfer mark'), exact=True), interact=False)).to_be_disabled()
                next_turn(id)
                page.reload(wait_until='networkidle')
                ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
                ready(transfer.get_by_label(l('新标记目标', 'New marked target'), exact=True)).fill('Second guard — East gate')
                ready(transfer.get_by_label(l('目标是可见且在本次射程内的生物', 'Target is a visible creature within this spell’s range'), exact=True)).check()
                button = panel.get_by_role('button', name=l('转移标记', 'Transfer mark'), exact=True)
                expect(ready(button, interact=False)).to_be_enabled()
                ready(button).focus()
                expect(button).to_be_focused()
                expect(button).to_be_visible()
                assert button.bounding_box()['height'] >= (44 if page.viewport_size['width'] < 1024 else 36)
                button.press('Enter')
                expect(panel.get_by_test_id('mark-transfer-fields')).to_have_count(0)
                expect(ready(panel, interact=False)).to_contain_text('Second guard — East gate')
                after = record(id)
                assert after['pact_slots_used'] == before['pact_slots_used']
                assert after['spell_slots_used_json'] == before['spell_slots_used_json']
                mark = combat(id)['classState']['targetMark']
                assert mark['remainingSeconds'] == (86394 if spell == 'hex' else 3594)
                assert mark['hexAbility'] == ('wis' if spell == 'hex' else None)
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
                panel.screenshot(path=str(artifacts / f'mark-{spell}-{lang}.png'))
                ready(panel.get_by_label(l('标记结束原因', 'Reason for ending mark'), exact=True)).select_option('concentration-failed')
                ready(panel.get_by_role('button', name=l('结束标记', 'End mark'), exact=True)).click()
                expect(ready(panel, interact=False)).to_contain_text(l('此标记已结束', 'This mark has ended'))
                assert combat(id)['concentration'] == ''
                assert len(combat(id)['classState']['spellCasts']) == 1
                page.reload(wait_until='networkidle')
                ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
                expect(ready(panel, interact=False)).to_contain_text(l('此标记已结束', 'This mark has ended'))
            assert not errors, errors
            context.close()
        browser.close()
    print('PASS target mark UI: Chinese desktop and English 390px, both spells, direct cast/target/down/transfer/end, exact costs, reload, focus and no overflow')
finally:
    for id in ids:
        api(f'/characters/{id}', 'DELETE')
