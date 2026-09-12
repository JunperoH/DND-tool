"""Legal wizard 18 / sorcerer 2: support spell sources and a mastered attack preset."""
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
    request = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response:
        return json.load(response)


def record(id): return api(f'/characters/{id}')
def combat(id): return json.loads(record(id)['combat_state_json'])
def last(id): return combat(id)['classState']['spellCasts'][0]
def action(id, selection): return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})


def create():
    r = api('/characters', 'POST', {'name': 'Wizard source UI acceptance', 'race_id': 'human', 'class_id': 'wizard', 'level': 20,
        'max_hp': 80, 'current_hp': 80, 'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":18,"wis":14,"cha":16}',
        'spell_slots_total_json': '[4,3,3,3,3,2,2,1,1]', 'spell_slots_used_json': '[0,0,0,0,0,0,0,0,0]',
        '_classes': [{'class_id': 'wizard', 'level': 18}, {'class_id': 'sorcerer', 'level': 2}],
        '_features': [{'feature_id': 'spell-mastery', 'name': 'Spell Mastery'}],
        '_spells': [{'spell_id': spell, 'spellcasting_source': None, 'is_prepared': 1} for spell in ['mage-armor', 'shield', 'scorching-ray', 'mage-hand']]})
    id = r['id']; ids.append(id)
    action(id, {'ability': 'configure-wizard-spells', 'mode': 'mastery', 'spells': ['shield', 'scorching-ray'], 'inSpellbook': True})
    action(id, {'ability': 'prepare-wizard-spells', 'spells': ['shield', 'scorching-ray'], 'expectedRest': 0, 'studied': True})
    state = combat(id)
    state['presets'] = [{'id': 'mastered-ray', 'name': 'Mastered ray combo', 'sourceType': 'spell', 'sourceId': 'scorching-ray', 'category': 'action',
        'attack': False, 'attackAbility': 'none', 'attackProficiency': False, 'attackBonus': 0,
        'parts': [{'id': 'cold', 'name': 'Declared cold', 'count': 1, 'die': 6, 'bonus': 1, 'ability': 'int', 'damageType': 'cold', 'optional': True, 'enabled': True, 'critical': True, 'condition': 'This hit qualifies'}]}]
    api(f'/characters/{id}', 'PUT', {'combat_state_json': json.dumps(state)})
    return id


try:
    with sync_playwright() as pw:
        exe = next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        for lang in ['zh', 'en']:
            zh = lang == 'zh'; l = lambda cn, en: cn if zh else en
            context = browser.new_context(viewport={'width': 1440 if zh else 390, 'height': 1000 if zh else 844})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
            id = create(); page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
            page.get_by_role('button', name=l('全部', 'All'), exact=True).click()
            source = l('本次施法职业', 'Casting class for this spell')
            armor = page.get_by_test_id('combat-action-spell:mage-armor')
            armor.get_by_test_id('quick-slot').select_option('regular:1')
            expect(armor.get_by_test_id('quick-cast')).to_be_disabled()
            armor.get_by_label(source, exact=True).select_option('wizard'); expect(armor.get_by_test_id('quick-cast')).to_be_disabled()
            armor.get_by_label(source, exact=True).select_option('sorcerer'); armor.get_by_test_id('quick-cast').dblclick()
            expect(armor.get_by_test_id('quick-cast')).to_be_enabled(); assert last(id)['castingClass'] == 'sorcerer'
            assert json.loads(record(id)['spell_slots_used_json'])[0] == 1

            armor.get_by_test_id('action-details').click(); dialog = page.get_by_role('dialog')
            dialog.get_by_label(l('选择法术位', 'Choose spell slot'), exact=True).select_option('regular:1')
            expect(dialog.get_by_test_id('cast-action')).to_be_disabled()
            dialog.get_by_label(source, exact=True).select_option('wizard'); expect(dialog.get_by_test_id('cast-action')).to_be_disabled()
            dialog.get_by_label(source, exact=True).select_option('sorcerer'); dialog.get_by_test_id('cast-action').dblclick()
            expect(dialog.get_by_test_id('cast-action')).to_have_text(l('本次已扣除法术位', 'Slot spent for this cast'))
            assert last(id)['castingClass'] == 'sorcerer'; assert json.loads(record(id)['spell_slots_used_json'])[0] == 2
            page.keyboard.press('Escape')

            shield = page.get_by_test_id('combat-action-spell:shield')
            shield.get_by_test_id('quick-slot').select_option('wizard:mastery')
            expect(shield.get_by_label(source, exact=True)).to_have_value('wizard'); expect(shield.get_by_label(source, exact=True)).to_be_disabled()
            before = record(id); shield.get_by_test_id('quick-cast').dblclick(); expect(shield.get_by_test_id('wizard-cast-receipt')).to_be_visible()
            assert record(id)['revision'] == before['revision'] + 1; assert record(id)['spell_slots_used_json'] == before['spell_slots_used_json']
            assert last(id)['castingClass'] == 'wizard'; expect(shield.get_by_test_id('quick-cast')).to_be_disabled()

            row = page.get_by_test_id('combat-action-preset:mastered-ray')
            row.get_by_test_id('quick-slot').select_option('wizard:mastery'); before = record(id)
            row.get_by_test_id('quick-cast').dblclick(); expect(row.get_by_test_id('spell-roll-session')).to_be_visible()
            assert record(id)['revision'] == before['revision'] + 1; assert record(id)['spell_slots_used_json'] == before['spell_slots_used_json']
            cast = last(id); assert cast['wizardCasting']['mode'] == 'mastery' and cast['preset']['id'] == 'mastered-ray'
            expect(row.get_by_test_id('spell-roll-instance-2')).to_be_visible()
            first = row.get_by_test_id('spell-roll-instance-0')
            first.get_by_label(l('录入实体骰', 'Enter physical dice'), exact=True).check()
            first.get_by_role('textbox', name=l('攻击目标', 'Attack target'), exact=True).fill('Guard')
            first.get_by_role('textbox', name=l('命中原始骰点', 'Raw attack dice'), exact=True).fill('20')
            first.get_by_test_id('spell-roll-attack').click()
            first.get_by_role('textbox', name=l('伤害原始骰点', 'Raw damage dice'), exact=True).fill('1,2,3,4')
            first.get_by_role('textbox', name=l('预设原始骰点', 'Raw preset dice') + ' · Declared cold', exact=True).fill('2,3')
            expect(first.get_by_test_id('spell-roll-damage')).to_be_disabled()
            first.get_by_label(l('本次所选条件成立，独立资源已按规则处理', 'Selected conditions apply and separate resources have been handled'), exact=True).check()
            first.get_by_test_id('spell-roll-damage').dblclick(); expect(first.get_by_test_id('spell-damage-total')).to_have_text('20')
            first.get_by_test_id('spell-roll-applied').click(); expect(first.get_by_test_id('spell-roll-applied')).to_have_count(0)
            page.reload(wait_until='networkidle'); page.get_by_role('button', name=l('全部', 'All'), exact=True).click()
            expect(first.get_by_test_id('spell-damage-total')).to_have_text('20')
            saved = next(s for s in combat(id)['classState']['spellRolls'] if s['cast']['id'] == cast['id'])
            assert saved['instances'][0]['target'] == 'Guard' and saved['instances'][0]['damage']['applied']
            assert saved['cast']['preset']['parts'][0]['resolvedBonus'] == 5
            first.scroll_into_view_if_needed(); assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'); assert not errors, errors
            page.screenshot(path=str(artifacts / f'wizard-sources-{lang}.png')); context.close()
        browser.close()
    print('PASS Wizard sources UI: non-damage quick/advanced source selection, wizard preparation isolation, free reaction source, mastered preset critical damage, target application, replay/reload, zh desktop/en mobile')
finally:
    for id in ids[::-1]: api(f'/characters/{id}', 'DELETE')
