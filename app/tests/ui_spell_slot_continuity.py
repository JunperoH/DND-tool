from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Derived spell slots, retained spending and current-capacity recovery choices."""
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
def action(id, body): return api(f'/characters/{id}/actions', 'POST', body)
def build(wizard, warlock): return {'class_id': 'wizard', 'level': wizard + warlock, '_classes': [{'class_id': 'wizard', 'level': wizard}, {'class_id': 'warlock', 'level': warlock}], '_features': [{'feature_id': 'arcane-recovery', 'name': 'Arcane Recovery'}]}
def resize(id, wizard, warlock): return api(f'/characters/{id}', 'PUT', build(wizard, warlock), record(id)['revision'])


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
            r = api('/characters', 'POST', {'name': 'Spell slot continuity UI', 'race_id': 'human', 'max_hp': 100, 'current_hp': 100,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":14}', **build(3, 2)})
            id = r['id']; ids.append(id)
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
            ready(page.get_by_test_id('spend-regular-1')).click(); expect(ready(page.get_by_test_id('regular-remaining-1'), interact=False)).to_have_text('3 / 4')
            ready(page.get_by_test_id('spend-pact')).click(); expect(ready(page.get_by_test_id('pact-remaining'), interact=False)).to_have_text('1 / 2')
            for _ in range(3): action(id, {'type': 'spendSpellSlot', 'pool': 'regular', 'level': 1})
            for _ in range(2): action(id, {'type': 'spendSpellSlot', 'pool': 'regular', 'level': 2})
            action(id, {'type': 'spendSpellSlot', 'pool': 'pact'})
            resize(id, 1, 1); page.reload(wait_until='networkidle')
            notice = page.get_by_test_id('spell-slot-spending-retained')
            expect(ready(notice, interact=False)).to_contain_text(l('普通 2 环：已用 2，当前上限 0', 'Regular level 2: 2 spent, current capacity 0'))
            expect(ready(notice, interact=False)).to_contain_text(l('契约法术位：已用 2，当前上限 1', 'Pact slots: 2 spent, current capacity 1'))
            expect(ready(page.get_by_test_id('spend-regular-1'), interact=False)).to_be_disabled(); expect(ready(page.get_by_test_id('spend-pact'), interact=False)).to_be_disabled()
            ready(notice).scroll_into_view_if_needed(); assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.screenshot(path=str(artifacts / f'spell-slot-continuity-{lang}.png'))
            ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            recovery = page.get_by_test_id('arcane-recovery-controls')
            ready(recovery.get_by_label(l('本次短休使用奥术回想', 'Use Arcane Recovery at this short rest'), exact=True)).check()
            expect(recovery.get_by_test_id('arcane-slots-regular:2')).to_have_count(0)
            ready(recovery.get_by_test_id('arcane-slots-regular:1')).fill('1')
            ready(recovery.get_by_label(l('我在本次短休研读了法术书', 'I studied my spellbook during this short rest'), exact=True)).check()
            ready(recovery.get_by_test_id('arcane-recovery-submit')).dblclick()
            expect(ready(recovery.get_by_test_id('arcane-recovery-receipt'), interact=False)).to_contain_text('1 × 1')
            after = record(id); assert json.loads(after['spell_slots_used_json'])[:2] == [3, 2]; assert after['pact_slots_used'] == 0
            resize(id, 3, 2); page.reload(wait_until='networkidle')
            expect(ready(page.get_by_test_id('regular-remaining-1'), interact=False)).to_have_text('1 / 4')
            expect(ready(page.get_by_test_id('regular-remaining-2'), interact=False)).to_have_text('0 / 2')
            expect(ready(page.get_by_test_id('pact-remaining'), interact=False)).to_have_text('2 / 2')
            expect(notice).to_have_count(0)
            assert not errors, errors
            context.close()
        browser.close()
    print('PASS spell slot continuity UI: no-snapshot regular/pact use, reduced-capacity spending notice, invalid recovery level hidden, exact-once Arcane Recovery, restore without refund and zh1440/en390')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
