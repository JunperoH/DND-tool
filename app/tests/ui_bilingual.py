"""Use both languages to create the same build, then compare persisted rules."""
import json
import os
import re
from playwright.sync_api import expect, sync_playwright
import ui_creation_matrix as matrix

ids = []
case = next(item for item in matrix.CASES if item.class_id == 'fighter')
try:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, executable_path=matrix.browser_executable())
        if not os.environ.get('BILINGUAL_MIXED_ONLY'):
            zh = browser.new_page(viewport={'width': 1440, 'height': 1100})
            matrix.run_case(zh, case, ids)
            print('PASS Chinese reference build')
            zh.get_by_test_id('character-tab-abilities').click()
            for label in ['轻甲', '中甲', '重甲', '盾牌', '简易武器', '军用武器', '种族：半兽人', '黑暗视觉']:
                expect(zh.get_by_text(label, exact=True).filter(visible=True)).to_be_visible()
            for label in ['Light', 'Medium', 'Heavy', 'Shields', 'Simple Weapons', 'Martial Weapons', 'Race Half Orc', 'Darkvision']:
                expect(zh.get_by_text(label, exact=True)).to_have_count(0)
            zh.get_by_role('button', name='Switch to English', exact=True).click()
            for label in ['Light Armor', 'Medium Armor', 'Heavy Armor', 'Shields', 'Simple Weapons', 'Martial Weapons', 'Race: Half-Orc', 'Darkvision']:
                expect(zh.get_by_text(label, exact=True).filter(visible=True)).to_be_visible()
            zh.get_by_role('button', name='切换为中文', exact=True).click()
            expect(zh.get_by_text('种族：半兽人', exact=True)).to_be_visible()
            print('PASS ability proficiency and race tags switch between Chinese and English')
            expected = matrix.request_json(f'/characters/{ids[0]}')
            matrix.UI_LANGUAGE = 'en'
            en = browser.new_page(viewport={'width': 390, 'height': 844})
            en.add_init_script("localStorage.setItem('dnd-language', 'en')")
            en.goto(f'{matrix.UI_BASE_URL}/characters/new', wait_until='networkidle')
            matrix.go_next(en, '种族')
            matrix.select_race(en, case)
            matrix.go_next(en, '职业')
            matrix.select_class(en, case)
            matrix.go_next(en, '背景')
            matrix.select_background(en, case)
            matrix.go_next(en, '属性')
            matrix.select_standard_array(en)
            matrix.go_next(en, '技能')
            matrix.select_skills(en)
            matrix.go_next(en, '特性')
            matrix.select_features(en, case)
            print('PASS English first seven steps at 390 px')
            selected = matrix.current_content(en).locator('button.ring-primary').count()
            en.get_by_role('button', name='切换为中文', exact=True).click()
            expect(en.locator('nav button[aria-current="step"]')).to_contain_text('特性')
            assert matrix.current_content(en).locator('button.ring-primary').count() == selected
            en.get_by_role('button', name='Switch to English', exact=True).click()
            matrix.go_next(en, '专长')
            matrix.select_feats(en, case)
            matrix.go_next(en, '法术')
            matrix.select_spells(en)
            matrix.go_next(en, '装备')
            matrix.choose_equipment_package(en)
            matrix.go_next(en, '确认')
            content = matrix.current_content(en)
            content.locator('#character-name').fill('不翻译的中文姓名')
            en.route('**/api/characters', lambda route: route.abort() if route.request.method == 'POST' else route.continue_())
            content.get_by_role('button', name='Save character', exact=True).click()
            expect(en.get_by_text('Could not save the character. Check your connection and retry.', exact=True)).to_be_visible()
            en.get_by_role('button', name='切换为中文', exact=True).click()
            expect(en.get_by_text('保存角色失败，请检查连接后重试。', exact=True)).to_be_visible()
            expect(content.locator('#character-name')).to_have_value('不翻译的中文姓名')
            en.get_by_role('button', name='Switch to English', exact=True).click()
            en.unroute('**/api/characters')
            content.get_by_role('button', name='Save character', exact=True).click()
            en.wait_for_url(re.compile(r'/characters/\d+$'), timeout=30_000)
            id = int(en.url.rsplit('/', 1)[1]); ids.append(id)
            actual = matrix.request_json(f'/characters/{id}')
            assert actual['name'] == '不翻译的中文姓名'
            for field in ['race_id', 'class_id', 'subclass_id', 'level', 'background_id', 'ability_scores_json', 'skill_prof_json', 'tool_prof_json', 'language_json', 'max_hp', 'proficiency_bonus']:
                assert actual[field] == expected[field], field
            left, right = json.loads(expected['input_json']), json.loads(actual['input_json'])
            for field in ['classes', 'featureChoices', 'inventory', 'selectedSpells', 'levelChoices', 'gold', 'silver', 'copper']:
                assert left[field] == right[field], (field, left[field], right[field])
            en.reload(wait_until='networkidle')
            en.get_by_test_id('character-tab-combat').click()
            expect(en.get_by_role('button', name='Take Damage', exact=True)).to_be_visible()
            assert en.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
            en.get_by_test_id('hp-amount').fill('1')
            en.get_by_role('button', name='Take Damage', exact=True).click()
            expect(en.get_by_test_id('hp-current')).to_have_text(str(actual['max_hp'] - 1))
            en.get_by_test_id('character-tab-abilities').click()
            en.get_by_test_id('character-overrides').locator(':scope > summary').click()
            en.get_by_test_id('override-proficiencyBonus').fill('4')
            en.get_by_test_id('save-override-proficiencyBonus').click()
            expect(en.get_by_test_id('save-str')).to_contain_text(f"+{(json.loads(actual['ability_scores_json'])['str'] - 10) // 2 + 4}")
            en.get_by_test_id('reset-override-proficiencyBonus').click()
            expect(en.get_by_test_id('save-str')).to_contain_text(f"+{(json.loads(actual['ability_scores_json'])['str'] - 10) // 2 + actual['proficiency_bonus']}")
            en.goto(f'{matrix.UI_BASE_URL}/characters/invalid/edit', wait_until='networkidle')
            expect(en.get_by_text('Invalid character ID.', exact=True)).to_be_visible()
            print('PASS bilingual creation equivalence, language/input preservation, translated failure, narrow screen, runtime overrides and reload')

        else:
            matrix.UI_LANGUAGE = 'en'
            en = browser.new_page(viewport={'width': 390, 'height': 844})
            en.add_init_script("localStorage.setItem('dnd-language', 'en')")

        # Build a real multiclass caster through the English UI, including both
        # subclass selectors, spell budgets and independent runtime pools.
        caster = matrix.CreationCase('wizard', 'Wizard', 'evocation', 'Human', 'human', 'Charlatan', 'charlatan')
        en.goto(f'{matrix.UI_BASE_URL}/characters/new', wait_until='networkidle')
        matrix.go_next(en, '种族'); matrix.select_race(en, caster)
        matrix.go_next(en, '职业'); matrix.select_class(en, caster)
        content = matrix.current_content(en)
        warlock = content.locator('[role="button"]').filter(has_text=re.compile('Warlock', re.I)).first
        warlock.click(); warlock.locator('select').select_option('3')
        matrix.go_next(en, '背景'); matrix.select_background(en, caster)
        matrix.go_next(en, '属性')
        content.get_by_role('tab', name='Manual entry', exact=True).click()
        for field, value in zip(content.get_by_role('spinbutton').all(), [8, 12, 13, 14, 10, 15]):
            field.fill(str(value))
        matrix.go_next(en, '技能'); matrix.select_skills(en)
        matrix.go_next(en, '特性')
        expect(content.locator('select')).to_have_count(2, timeout=15_000)
        for select in content.locator('select').all():
            options = select.locator('option').evaluate_all('(options) => options.map(option => option.value)')
            select.select_option('evocation' if 'evocation' in options else 'fiend')
        matrix.complete_until_next(en, ('button[data-testid^="feature-option-"][aria-pressed="false"]:not([disabled])',))
        matrix.go_next(en, '专长'); matrix.select_feats(en, caster)
        matrix.go_next(en, '法术'); matrix.select_spells(en)
        matrix.go_next(en, '装备'); matrix.choose_equipment_package(en)
        matrix.go_next(en, '确认')
        content.locator('#character-name').fill('English mixed caster')
        content.get_by_role('button', name='Save character', exact=True).click()
        en.wait_for_url(re.compile(r'/characters/\d+$'), timeout=30_000)
        mixed_id = int(en.url.rsplit('/', 1)[1]); ids.append(mixed_id)
        expect(en.get_by_test_id('regular-remaining-1')).to_have_text('4 / 4')
        expect(en.get_by_test_id('pact-remaining')).to_have_text('2 / 2')
        en.get_by_test_id('character-tab-abilities').click()
        expect(en.get_by_test_id('ability-spell-stats-int')).to_be_visible()
        expect(en.get_by_test_id('ability-spell-stats-cha')).to_be_visible()
        en.get_by_test_id('character-tab-combat').click()
        en.get_by_test_id('toggle-combat-resources').click()
        en.get_by_test_id('spend-regular-1').click()
        expect(en.get_by_test_id('regular-remaining-1')).to_have_text('3 / 4')
        en.get_by_test_id('spend-pact').click()
        expect(en.get_by_test_id('pact-remaining')).to_have_text('1 / 2')
        en.get_by_test_id('toggle-combat-resources').click()
        en.get_by_test_id('rest-controls').locator('summary').first.click()
        en.get_by_test_id('short-rest').click(); en.get_by_test_id('confirm-rest').click()
        expect(en.get_by_test_id('regular-remaining-1')).to_have_text('3 / 4')
        expect(en.get_by_test_id('pact-remaining')).to_have_text('2 / 2')
        en.reload(wait_until='networkidle')
        expect(en.get_by_test_id('regular-remaining-1')).to_have_text('3 / 4')
        assert en.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        print('PASS English wizard/warlock creation, per-class casting stats, separate slots, short rest and reload')
        browser.close()
finally:
    for id in ids:
        matrix.delete_character(id)
