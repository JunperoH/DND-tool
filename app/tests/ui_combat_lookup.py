"""Laptop lookup and draft continuity acceptance; all characters live in the isolated test database."""
import json
import os
import re
import urllib.request
import urllib.error
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API = os.environ['API_BASE_URL']
UI = os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI

def api(path, method='GET', body=None):
    data = None if body is None else json.dumps(body).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(API + path, data=data, method=method, headers={'Content-Type': 'application/json'})) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise AssertionError(error.read().decode()) from error

character = api('/characters', 'POST', {
    'name': 'Laptop lookup acceptance', 'race_id': 'human', 'level': 5,
    'max_hp': 30, 'current_hp': 30, 'spellcasting_ability_id': 'cha', 'proficiency_bonus': 3,
    'spell_slots_total_json': '[4,2]', 'spell_slots_used_json': '[0,0]',
    'computed_snapshot_json': json.dumps({'pactSlots': 2, 'pactLevel': 1, 'spellSlots': [4,2]}),
    'ability_scores_json': json.dumps({'str': 10, 'dex': 14, 'con': 14, 'int': 10, 'wis': 10, 'cha': 18}),
    '_classes': [{'class_id': 'warlock', 'level': 2, 'spellcasting_ability': 'cha'}, {'class_id': 'sorcerer', 'level': 3, 'spellcasting_ability': 'cha'}],
    '_features': [{'feature_id': 'eldritch-invocation-agonizing-blast', 'name': '苦痛魔爆', 'source_type': 'class:warlock'}],
    '_spells': [{'spell_id': id, 'is_prepared': 1} for id in ['eldritch-blast', 'fire-bolt', 'shield', 'hex', 'mind-sliver']],
    '_inventory': [{'equipment_id': 'longsword', 'quantity': 1, 'is_equipped': 1}],
})
cid = character['id']
extra_ids = []
artifacts = Path(os.environ.get('COMBAT_LOOKUP_OUTPUT', Path(os.environ.get('TEMP', '.')) / 'dnd-combat-lookup'))
artifacts.mkdir(parents=True, exist_ok=True)
try:
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1366, 'height': 768})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(f'{UI}/characters/{cid}', wait_until='networkidle')
        board = page.get_by_test_id('combat-board')
        overview = page.get_by_test_id('combat-overview')
        inspector = page.get_by_test_id('combat-inspector')
        search = page.get_by_role('textbox', name='搜索行动', exact=True)
        page.get_by_role('button', name='全部', exact=True).click()
        page.get_by_test_id('combat-spell-card-spell:mind-sliver').get_by_role('button', name=re.compile('^收藏 ')).click()
        page.get_by_role('button', name='我的收藏', exact=True).click()
        page.reload(wait_until='networkidle')
        revision = api(f'/characters/{cid}')['revision']
        expect(page.get_by_role('button', name='推荐', exact=True)).to_have_attribute('aria-pressed', 'true')
        expect(page.get_by_test_id('combat-spell-card-spell:mind-sliver')).to_be_visible()
        page.get_by_role('button', name='我的收藏', exact=True).click()
        expect(page.get_by_role('button', name='我的收藏', exact=True)).to_have_attribute('aria-pressed', 'true')
        page.screenshot(path=str(artifacts / '01-laptop-first-screen.png'))
        first_action = board.locator('article').first.bounding_box()
        assert first_action['y'] < 650, first_action

        # Name lookup crosses favorites and reveals complete reaction rules without spending.
        search.fill('护盾')
        shield = page.get_by_test_id('combat-spell-card-spell:shield')
        expect(shield).to_be_visible()
        page.get_by_role('button', name='反应', exact=True).click()
        expect(search).to_have_value('护盾')
        expect(shield).to_be_visible()
        page.get_by_role('button', name='全部', exact=True).click()
        shield.get_by_test_id('inspect-action-spell:shield').click()
        expect(inspector).to_contain_text('反应')
        expect(inspector).to_contain_text('时机 / 触发')
        expect(inspector).to_contain_text('命中')
        assert api(f'/characters/{cid}')['revision'] == revision
        search.fill('专注')
        expect(page.get_by_test_id('combat-spell-card-spell:hex')).to_be_visible()
        search.fill('eldritch blast')
        blast_card = page.get_by_test_id('combat-spell-card-spell:eldritch-blast')
        expect(blast_card).to_contain_text('命中 +7')
        expect(blast_card).to_contain_text('2 × 1d10 +4')
        blast_card.get_by_test_id('inspect-action-spell:eldritch-blast').click()
        inspector.get_by_test_id('pin-combat-rule').click()
        search.fill('火焰箭')
        page.get_by_test_id('inspect-action-spell:fire-bolt').click()
        inspector.get_by_test_id('pin-combat-rule').click()
        expect(inspector.get_by_test_id('combat-rule-pins')).to_contain_text('魔能爆')
        expect(inspector.get_by_test_id('combat-rule-pins')).to_contain_text('火焰箭')
        assert api(f'/characters/{cid}')['revision'] == revision
        page.screenshot(path=str(artifacts / '02-rule-comparison.png'))

        # Changing a query never erases it through an empty-state navigation button.
        search.fill('unlikely-no-matches')
        expect(search).to_have_value('unlikely-no-matches')
        page.get_by_role('button', name='清除搜索', exact=True).click()
        expect(page.get_by_role('button', name='我的收藏', exact=True)).to_have_attribute('aria-pressed', 'true')
        search.fill('魔能爆')
        page.get_by_test_id('open-spell-spell:eldritch-blast').click()
        row = page.get_by_test_id('combat-action-spell:eldritch-blast')
        row.get_by_test_id('quick-cast-cantrip').click()
        cast_dialog = page.get_by_test_id('spell-cast-dialog')
        close_cast = cast_dialog.get_by_role('button', name='关闭施法结算', exact=True)
        record = cast_dialog.get_by_test_id('exact-cast-record').filter(visible=True)
        timeline = page.get_by_test_id('combat-history')
        reopen_blast = timeline.get_by_role('button', name='施法记录 · 魔能爆', exact=True)
        beam0 = record.get_by_test_id('spell-roll-instance-0')
        beam1 = record.get_by_test_id('spell-roll-instance-1')
        expect(page.get_by_test_id('combat-dice-preference')).to_have_attribute('aria-pressed', 'true')
        beam0.get_by_label('命中原始骰点', exact=True).fill('12')
        expect(beam1.get_by_label('命中原始骰点', exact=True)).to_be_visible()
        after_cast = api(f'/characters/{cid}')
        paid_revision = after_cast['revision']
        close_cast.click()
        search.fill('护盾')
        page.get_by_test_id('inspect-action-spell:shield').click()
        page.get_by_test_id('character-tab-spells').click()
        page.get_by_test_id('character-tab-combat').click()
        expect(search).to_have_value('护盾')
        expect(inspector).to_contain_text('护盾')
        # Casting from a pinned spell opens the middle workspace even if it was filtered out.
        inspector.get_by_test_id('combat-rule-pins').get_by_role('button', name='魔能爆', exact=True).click()
        expect(inspector.get_by_role('button', name='施放', exact=True)).to_be_visible()
        inspector.get_by_test_id('inspector-use').click()
        expect(inspector.get_by_test_id('combat-action-spell:eldritch-blast')).to_be_visible()
        expect(board.get_by_test_id('combat-sidebar-focus')).to_be_visible()
        reopen_blast.click()
        expect(beam0.get_by_label('命中原始骰点', exact=True)).to_have_value('12')
        assert api(f'/characters/{cid}')['revision'] == paid_revision
        beam0.get_by_test_id('spell-roll-attack').click()
        expect(beam0.get_by_test_id('spell-attack-result')).to_contain_text('19')

        # Timeline save options keep a draft when changing filters or using the skill card.
        beam1.get_by_label('命中原始骰点', exact=True).fill('8')
        close_cast.click()
        timeline.get_by_test_id('toggle-combat-history').click()
        timeline.get_by_role('button', name='豁免', exact=True).click()
        page.get_by_test_id('saving-throw-strip').get_by_role('button', name='更多豁免选项', exact=True).click()
        saves = page.get_by_test_id('saving-throws')
        expect(saves).to_be_visible()
        expect(saves.get_by_label('录入实体豁免骰', exact=True)).to_be_checked()
        saves.get_by_label('豁免来源', exact=True).fill('火球术')
        timeline.get_by_role('button', name='全部记录', exact=True).click()
        expect(page.get_by_test_id('ability-checks')).to_be_visible()
        timeline.get_by_role('button', name='豁免', exact=True).click()
        expect(saves.get_by_label('豁免来源', exact=True)).to_have_value('火球术')
        page.locator('#combat-saves > summary').click()
        timeline.get_by_role('button', name='施法', exact=True).click()
        reopen_blast.click()
        expect(beam1.get_by_label('命中原始骰点', exact=True)).to_have_value('8')
        close_cast.click()
        overview.locator('a[href="#combat-effects"]').first.click()
        effects = page.get_by_test_id('self-effects')
        expect(effects).to_be_visible()
        effects.get_by_role('button', name='记录详细效果', exact=True).click()
        effects.get_by_label('效果／来源名称', exact=True).fill('正在核对的效果')
        inspector.get_by_role('button', name='关闭查阅栏', exact=True).click()
        overview.locator('a[href="#combat-effects"]').first.click()
        expect(effects.get_by_label('效果／来源名称', exact=True)).to_have_value('正在核对的效果')
        page.screenshot(path=str(artifacts / '03-retained-dice-draft.png'))

        # Navigation preserves the combat page position, and status remains above the workspace.
        search.fill('')
        page.get_by_role('button', name='全部', exact=True).click()
        page.evaluate('window.scrollTo(0, 500)')
        scroll_before = page.evaluate('window.scrollY')
        assert overview.bounding_box()['y'] >= 70 and overview.bounding_box()['y'] < 170
        assert inspector.bounding_box()['y'] >= overview.bounding_box()['y'] + overview.bounding_box()['height']
        page.get_by_test_id('character-tab-spells').click()
        page.get_by_test_id('character-tab-combat').click()
        assert abs(page.evaluate('window.scrollY') - scroll_before) < 3

        # Concentration damage is explicit and remains accessible in the fixed status bar.
        overview.locator('a[href="#combat-concentration"]').click()
        page.get_by_role('combobox', name='专注追踪', exact=True).select_option('hex')
        page.get_by_test_id('hp-amount').fill('2')
        page.get_by_test_id('take-damage').click()
        page.get_by_test_id('pending-concentration-badge').click()
        expect(page.get_by_test_id('combat-sidebar-focus')).to_be_focused()
        expect(page.get_by_test_id('concentration-check')).to_be_visible()
        page.screenshot(path=str(artifacts / '04-pending-concentration.png'))

        # English rendering, keyboard close and a narrow fallback remain functional.
        page.keyboard.press('Escape')
        page.get_by_test_id('character-tab-combat').click()
        search.fill('shield')
        page.get_by_test_id('inspect-action-spell:shield').click()
        page.set_viewport_size({'width': 390, 'height': 844})
        expect(inspector).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        bounds = inspector.bounding_box()
        assert bounds['y'] >= 0 and bounds['y'] + bounds['height'] <= 844
        page.get_by_role('button', name='Switch to English', exact=True).click()
        expect(inspector).to_contain_text('Shield')
        expect(inspector).to_contain_text('Timing / trigger')
        inspector.get_by_role('button', name='Close reference', exact=True).click()
        expect(inspector).to_be_hidden()
        page.screenshot(path=str(artifacts / '05-mobile-list.png'))
        page.reload(wait_until='networkidle')
        expect(page.get_by_test_id('combat-dice-preference')).to_have_attribute('aria-pressed', 'true')
        page.set_viewport_size({'width': 1366, 'height': 768})
        wizard = api('/characters', 'POST', {
            'name': 'Unprepared reference acceptance', 'race_id': 'human', 'level': 5,
            'max_hp': 24, 'current_hp': 24, 'spellcasting_ability_id': 'int',
            'ability_scores_json': json.dumps({'str': 10, 'dex': 14, 'con': 14, 'int': 18, 'wis': 10, 'cha': 8}),
            '_classes': [{'class_id': 'wizard', 'level': 5, 'spellcasting_ability': 'int'}],
            '_spells': [{'spell_id': 'scorching-ray', 'spellcasting_source': 'wizard', 'is_prepared': 0}],
        })
        extra_ids.append(wizard['id'])
        page.goto(f"{UI}/characters/{wizard['id']}", wait_until='networkidle')
        page.get_by_role('textbox', name='Search actions', exact=True).fill('scorching ray')
        ray = page.get_by_test_id('combat-spell-card-spell:scorching-ray')
        expect(ray).to_contain_text('Not prepared')
        expect(ray).to_contain_text('Attack +7')
        expect(ray).to_contain_text('3 × 2d6')
        ray.get_by_test_id('inspect-action-spell:scorching-ray').click()
        expect(inspector).to_contain_text('At higher levels')
        before_read = api(f"/characters/{wizard['id']}")
        inspector.get_by_test_id('inspector-use').click()
        expect(page.get_by_test_id('combat-action-spell:scorching-ray').get_by_test_id('quick-cast')).to_be_disabled()
        assert api(f"/characters/{wizard['id']}")['revision'] == before_read['revision']
        assert not errors, errors
        browser.close()
        print('PASS: lookup, comparison, drafts, shared dice preference and reload, fixed status, concentration, mobile, English and unprepared source-aware preview')
finally:
    api(f'/characters/{cid}', 'DELETE')
    for id in extra_ids:
        api(f'/characters/{id}', 'DELETE')
