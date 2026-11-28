from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Infuse specific objects and use their actual combat controls, on an isolated stack."""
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
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as r:
        return json.load(r)


def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])['classState']['artificer']['infusions']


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
            r = api('/characters', 'POST', {'name': 'Infusion UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 2, 'max_hp': 40, 'current_hp': 40,
                'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":16,"wis":13,"cha":10}', '_classes': [{'class_id': 'artificer', 'level': 2}],
                '_features': [{'feature_id': key, 'name': key} for key in ['artificer--infuse-item--lvl2', *['tcoe2020--artificer-infusion-' + k for k in ['enhanced-defense', 'enhanced-weapon', 'returning-weapon']]]],
                '_inventory': [{'equipment_id': 'longsword', 'quantity': 2, 'is_equipped': 1}, {'equipment_id': 'shield', 'quantity': 1, 'is_equipped': 1}, {'equipment_id': 'handaxe', 'quantity': 1, 'is_equipped': 0}]})
            id = r['id']; ids.append(id); original = record(id)
            keys = {i['equipment_id']: i['instance_id'] for i in original['inventory']}
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
            ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            panel = page.get_by_test_id('infusion-controls'); expect(ready(panel, interact=False)).to_be_visible()
            apply = panel.get_by_role('button', name=l('为此物品注法', 'Infuse this item'), exact=True)
            expect(ready(apply, interact=False)).to_be_disabled()
            ready(panel.get_by_role('button', name=l('前往休息与生命骰', 'Open Rest & Hit Dice'), exact=True)).click()
            ready(page.get_by_test_id('long-rest')).click(); ready(page.get_by_test_id('confirm-rest')).click()
            expect(page.get_by_test_id('rest-preview')).to_have_count(0)
            for kind, item in [('enhanced-defense', 'shield'), ('enhanced-weapon', 'longsword'), ('returning-weapon', 'handaxe')]:
                ready(panel.get_by_label(l('已知注法', 'Known infusion'), exact=True)).select_option(kind)
                ready(panel.get_by_label(l('目标物品', 'Target item'), exact=True)).select_option(keys[item])
                if kind == 'enhanced-weapon': expect(ready(panel, interact=False)).to_contain_text(l('拆出 1 件', 'One item will be split'))
                if kind == 'returning-weapon': expect(ready(panel.get_by_test_id('infusion-replacement'), interact=False)).to_contain_text(l('盾牌', 'Shield'))
                ready(panel.get_by_role('checkbox')).check()
                before = record(id)
                apply.evaluate("el => { el.dispatchEvent(new MouseEvent('click', {bubbles:true,detail:1})); el.dispatchEvent(new MouseEvent('click', {bubbles:true,detail:2})); }")
                expect(ready(panel.get_by_test_id('infusion-' + kind), interact=False)).to_be_visible()
                assert record(id)['revision'] == before['revision'] + 1
                if kind == 'enhanced-defense': expect(ready(page.get_by_test_id('stat-armorClass'), interact=False)).to_have_text(str(original['derived']['snapshot']['armorClass'] + 1))
            expect(panel.get_by_test_id('infusion-enhanced-defense')).to_have_count(0)
            expect(ready(page.get_by_test_id('stat-armorClass'), interact=False)).to_have_text(str(original['derived']['snapshot']['armorClass']))
            page.reload(wait_until='networkidle'); expect(ready(panel.get_by_test_id('infusion-enhanced-weapon'), interact=False)).to_be_visible()
            infused = next(i for i in state(id)['items'] if i['kind'] == 'enhanced-weapon')
            weapon = page.get_by_test_id('combat-action-weapon:longsword')
            chooser = weapon.get_by_label(l('使用哪一件武器', 'Physical weapon'), exact=True)
            expect(ready(chooser, interact=False)).to_be_visible()
            ready(chooser).select_option(keys['longsword']); ordinary = weapon.get_by_test_id('weapon-attack-longsword').inner_text()
            ready(chooser).select_option(infused['itemKey']); enhanced = weapon.get_by_test_id('weapon-attack-longsword').inner_text()
            assert int(enhanced) == int(ordinary) + 1
            ready(weapon.get_by_test_id('quick-attack')).click(); expect(ready(weapon.get_by_test_id('quick-result'), interact=False)).to_be_visible()
            roll = json.loads(record(id)['combat_state_json'])['history'][0]
            assert roll['magicalAttack'] and roll['markAttack']['weaponInfusion']['itemKey'] == infused['itemKey']
            # A natural 1 has no damage. Other results use the bound item and resolve the actual damage button.
            natural = roll['rows'][0]['dice'][0]
            if natural != 1:
                ready(weapon.get_by_label(l('命中情况', 'Attack outcome'), exact=True)).select_option('critical' if natural == 20 else 'hit')
                ready(weapon.get_by_test_id('quick-damage')).click()
                expect(ready(weapon.get_by_test_id('quick-result'), interact=False)).to_be_visible()
                page.wait_for_function("id => fetch('/api/characters/' + id).then(r=>r.json()).then(c=>JSON.parse(c.combat_state_json).history[0].kind === 'damage')", arg=id)
                damage = json.loads(record(id)['combat_state_json'])['history'][0]
                assert damage['markAttack']['weaponInfusion']['itemKey'] == infused['itemKey'] and damage['weaponDamageOf'] == roll['id']
            ready(panel).scroll_into_view_if_needed()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert not errors, errors
            page.screenshot(path=str(artifacts / f'artificer-infusions-{lang}.png'))
            context.close()
        browser.close()
    print('PASS infusion UI: zh1440/en390 inline long-rest flow, stack split, replacement preview, AC, duplicate click once, reload and physical weapon attack/damage')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
