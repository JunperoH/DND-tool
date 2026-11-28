"""Player journeys for the compact tabletop sheet and versioned builder drafts."""
import json
import os
import re
import urllib.request
from uuid import uuid4
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

UI, API = os.environ['UI_BASE_URL'], os.environ['API_BASE_URL']


def api(path, method='GET', data=None):
    body = json.dumps(data).encode() if data is not None else None
    request = urllib.request.Request(API + path, data=body, method=method, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response:
        return json.load(response)


fixture = api('/characters', 'POST', {
    'name': '雾港术士', 'player_name': '小林', 'race_id': 'human', 'class_id': 'sorcerer',
    'level': 3, 'max_hp': 22, 'current_hp': 16,
    'ability_scores_json': '{"str":10,"dex":14,"con":14,"int":10,"wis":10,"cha":16}',
    'spell_slots_total_json': '[4,2]',
    '_classes': [{'class_id': 'sorcerer', 'level': 3, 'spellcasting_ability': 'cha'}],
    '_spells': [{'spell_id': name, 'spellcasting_source': 'sorcerer', 'is_prepared': 1}
                for name in ('fire-bolt', 'burning-hands', 'magic-missile')],
    '_features': [{'feature_id': 'font-of-magic', 'name': 'Font of Magic', 'source_type': 'class:sorcerer'}],
    '_inventory': [{'equipment_id': 'dagger', 'quantity': 1, 'is_equipped': 1}],
})
cid = fixture['id']
route = f'/characters/{cid}'
preview = os.environ.get('TABLETOP_PREVIEW_DIR')


def capture(page, name):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), name
    if preview:
        page.screenshot(path=Path(preview) / f'tabletop-{name}.png')


def choose_race(page):
    page.get_by_role('button', name='下一步', exact=True).click()
    choices = page.locator('main [data-slot=select-trigger]').first
    choices.click()
    page.get_by_role('option').filter(has_text='半兽人').first.click()


def check_ability_progression(page):
    base = {'str': 18, 'dex': 12, 'con': 13, 'int': 10, 'wis': 10, 'cha': 15}
    choices = [
        {'classId': 'sorcerer', 'level': 4, 'type': 'asi', 'abilityIncreases': {'str': 2}},
        {'classId': 'sorcerer', 'level': 8, 'type': 'feat', 'featId': 'actor'},
        {'classId': 'sorcerer', 'level': 12, 'type': 'asi', 'abilityIncreases': {'cha': 2}},
    ]
    character = api('/characters', 'POST', {
        'name': '属性成长测试', 'race_id': 'human', 'class_id': 'sorcerer', 'level': 12, 'max_hp': 52,
        'ability_scores_json': json.dumps(dict.fromkeys(base, 11) | {'str': 20, 'dex': 13, 'con': 14, 'cha': 19}),
        'custom_ability_scores_json': '{"cha":21}',
        'input_json': json.dumps({
            'version': 2, 'raceId': 'human', 'subraceId': '', 'backgroundId': 'acolyte',
            'classes': [{'classId': 'sorcerer', 'level': 12}], 'featureChoices': {},
            'abilityScoresAreFinal': False, 'baseAbilityScores': base,
            'racialBonusMode': 'default', 'customRacialBonuses': [], 'selectedSpells': [],
            'skillProficiencies': [], 'levelChoices': choices,
        }),
        '_classes': [{'class_id': 'sorcerer', 'level': 12}],
        '_level_choices': [
            {'class_id': 'sorcerer', 'level': choice['level'], 'choice_type': choice['type'],
             'ability_scores_json': json.dumps(choice['abilityIncreases']) if 'abilityIncreases' in choice else None,
             'feat_id': choice.get('featId')}
            for choice in choices
        ],
    })
    character_route = f"/characters/{character['id']}"
    try:
        page.set_viewport_size({'width': 320, 'height': 844})
        page.goto(UI + character_route + '#tab=abilities', wait_until='networkidle')
        page.get_by_test_id('profile-ability-cha').press('Enter')
        breakdown = page.get_by_test_id('ability-score-breakdown')

        def score(label):
            return breakdown.get_by_text(label, exact=True).locator('..').locator('dd')

        expect(score('初始分配')).to_have_text('15')
        expect(score('种族加值')).to_have_text('+1')
        expect(score('术士 8 级 · 演员')).to_have_text('+1')
        expect(score('术士 12 级 · 属性值提升')).to_have_text('+2')
        expect(score('自定义属性值')).to_have_text('21')
        expect(score('当前属性值')).to_have_text('21')
        expect(breakdown.get_by_text('其他存档调整')).to_have_count(0)
        assert page.url == UI + character_route + '#tab=abilities'
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.get_by_test_id('profile-ability-str').click()
        expect(score('初始分配')).to_have_text('18')
        expect(score('术士 4 级 · 属性值提升')).to_have_text('+1')
        expect(score('当前属性值')).to_have_text('20')
    finally:
        api(character_route, 'DELETE')


try:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))

        page.goto(UI, wait_until='networkidle')
        expect(page.get_by_role('link', name='继续使用角色', exact=False)).to_contain_text('雾港术士')
        capture(page, 'home-mobile')
        page.get_by_role('link', name='打开角色列表', exact=True).click()
        library = page.locator('main')
        expect(library.get_by_role('link', name='雾港术士', exact=False)).to_contain_text('16 / 22')
        expect(library.get_by_role('link', name='雾港术士', exact=False)).to_contain_text('人类 · 术士')
        library.get_by_role('searchbox').fill('Sorcerer')
        expect(library.get_by_role('link', name='雾港术士', exact=False)).to_be_visible()
        library.get_by_role('searchbox').fill('小林')
        expect(library.get_by_role('link', name='雾港术士', exact=False)).to_be_visible()
        library.get_by_role('searchbox').fill('其他冒险者')
        expect(library.get_by_role('status')).to_have_text('没有匹配的角色。')
        library.get_by_role('searchbox').clear()
        capture(page, 'library-mobile')

        library.get_by_role('link', name='雾港术士', exact=False).click()
        page.wait_for_url(UI + route)
        expect(page.get_by_test_id('combat-board')).to_be_visible(timeout=20_000)
        capture(page, 'battle-mobile')
        temp = page.get_by_role('button', name='调整临时生命', exact=True)
        expect(page.get_by_test_id('temp-hp-amount')).to_be_hidden()
        temp.click()
        expect(page.get_by_test_id('temp-hp-amount')).to_be_visible()
        temp.click()
        page.get_by_test_id('open-initiative').click()
        initiative = page.get_by_role('dialog', name='先攻', exact=True)
        initiative.get_by_label('原始 d20 点数（1 颗）').fill('14')
        initiative.get_by_test_id('quick-initiative-roll').click()
        expect(initiative.get_by_role('status')).to_contain_text('16')
        tracked = json.loads(api(route)['combat_state_json'])
        assert not (tracked.get('initiative') or {}).get('active')
        page.keyboard.press('Escape')
        expect(page.get_by_test_id('combat-history')).to_contain_text('先攻')
        action_search = page.get_by_role('textbox', name='搜索行动', exact=True)
        action_search.fill('先攻')
        page.get_by_test_id('open-action-feature:combat:initiative').click()
        expect(initiative.get_by_test_id('quick-initiative-roll')).to_be_visible()
        page.keyboard.press('Escape')
        action_search.clear()

        page.get_by_test_id('character-tab-abilities').click()
        profile_url = page.url
        dexterity = page.get_by_test_id('profile-ability-dex')
        dexterity.click()
        breakdown = page.get_by_test_id('ability-score-breakdown')
        expect(dexterity).to_have_attribute('aria-expanded', 'true')
        expect(breakdown).to_contain_text('未记录')
        expect(breakdown).to_contain_text('14')
        expect(page.get_by_test_id('character-tab-abilities')).to_have_attribute('aria-selected', 'true')
        assert page.url == profile_url
        dexterity.click()
        expect(breakdown).to_be_hidden()
        page.get_by_test_id('character-tab-combat').click()
        page.get_by_test_id('ability-checks').get_by_label('检定项目', exact=True).select_option('dex')
        raw = page.get_by_test_id('check-raw-dice')
        raw.fill('12')
        page.get_by_test_id('roll-ability-check').click()
        expect(page.get_by_test_id('ability-checks').get_by_role('status')).to_contain_text('14')
        page.get_by_test_id('saving-throw-strip').get_by_role('button', name='更多豁免选项', exact=True).click()
        expect(page.get_by_test_id('saving-throws')).to_be_visible()
        page.locator('#combat-saves > summary').click()
        page.get_by_test_id('character-sheet-header').get_by_role('button', name='休息', exact=True).click()
        expect(page.locator('#combat-rest')).to_be_focused()

        page.goto(UI + route + '?tab=spells', wait_until='networkidle')
        expect(page.get_by_test_id('character-tab-spells')).to_have_attribute('aria-selected', 'true')
        page.get_by_test_id('spellbook-use-fire-bolt').click()
        expect(page.get_by_test_id('character-tab-combat')).to_have_attribute('aria-selected', 'true')
        expect(page.get_by_test_id('combat-action-spell:fire-bolt')).to_be_visible()
        page.get_by_test_id('character-tab-equipment').click()
        expect(page.get_by_test_id('currency-summary')).to_be_visible()
        expect(page.get_by_test_id('currency-gold')).to_be_hidden()
        page.get_by_test_id('character-tab-features').click()
        expect(page.locator('#character-panel-features')).to_be_visible()

        page.get_by_test_id('character-tab-abilities').click()
        page.get_by_test_id('character-profile').get_by_role('link', name='编辑 / 升级').click()
        expect(page.locator('#wizard-step-select')).to_have_value('2', timeout=20_000)
        page.locator('#wizard-step-select').select_option('10')
        name = page.locator('#character-name')
        name.fill('只在升级草稿中')
        expect(page.get_by_text('草稿已保存在此浏览器')).to_be_visible()
        page.reload(wait_until='networkidle')
        expect(name).to_have_value('只在升级草稿中')
        assert api(route)['name'] == '雾港术士'
        page.get_by_role('link', name='返回角色卡').click()
        expect(page.get_by_test_id('character-profile')).to_be_visible()
        edited_elsewhere = api(route, 'PUT', {'name': '另一处已保存的角色', 'race_id': 'human'})
        assert edited_elsewhere['build_revision'] > fixture['build_revision']
        page.get_by_test_id('character-profile').get_by_role('link', name='编辑 / 升级').click()
        expect(page.get_by_text('存档已更新。已载入最新角色，旧草稿未套用。')).to_be_visible()
        expect(page.locator('#wizard-step-select')).to_have_value('2')
        page.locator('#wizard-step-select').select_option('10')
        expect(name).to_have_value('另一处已保存的角色')

        page.goto(UI + '/characters/new', wait_until='networkidle')
        expect(page.locator('#wizard-step-select')).to_have_value('0')
        choose_race(page)
        expect(page.get_by_text('草稿已保存在此浏览器')).to_be_visible()
        page.reload(wait_until='networkidle')
        expect(page.locator('#wizard-step-select')).to_have_value('1')
        expect(page.locator('main [data-slot=select-trigger]').first).to_contain_text('半兽人')
        capture(page, 'draft-mobile')
        page.get_by_role('button', name='丢弃草稿', exact=True).click()
        page.get_by_role('dialog', name='丢弃草稿').get_by_role('button', name='丢弃草稿', exact=True).click()
        expect(page.locator('#wizard-step-select')).to_have_value('0')
        page.reload(wait_until='networkidle')
        expect(page.locator('#wizard-step-select')).to_have_value('0')

        guarded = browser.new_page(viewport={'width': 390, 'height': 844})
        guarded.add_init_script("""
            const store = Storage.prototype.setItem;
            Storage.prototype.setItem = function(key, value) {
                if (key.startsWith('dnd-sheets:wizard-draft:')) throw new Error('storage unavailable for test');
                return store.call(this, key, value);
            };
        """)
        guarded.goto(UI + '/characters/new', wait_until='networkidle')
        choose_race(guarded)
        expect(guarded.get_by_text('此浏览器无法保存草稿')).to_be_visible()
        guarded.get_by_role('navigation', name='移动端主导航').get_by_role('link', name='角色列表').click()
        guard = guarded.get_by_role('dialog')
        expect(guard).to_be_visible()
        guard.get_by_role('button', name='取消').click()
        expect(guard).to_be_hidden()
        expect(guarded.locator('#wizard-step-select')).to_have_value('1')
        guarded.get_by_role('navigation', name='移动端主导航').get_by_role('link', name='角色列表').click()
        guard.get_by_role('button', name='离开页面').click()
        expect(guarded.get_by_role('heading', name='角色列表')).to_be_visible()
        guarded.close()

        page.set_viewport_size({'width': 1366, 'height': 850})
        page.goto(UI + route, wait_until='networkidle')
        capture(page, 'battle-desktop')
        legacy = json.loads(api(route)['combat_state_json'])
        legacy['turnMode'] = 'tracked'
        latest = api(route, 'PUT', {'combat_state_json': json.dumps(legacy)})
        api(route + '/actions', 'POST', {'type': 'resolveClassAction',
            'expectedRevision': latest['revision'], 'requestId': str(uuid4()),
            'selection': {'ability': 'roll-initiative', 'newCombat': True, 'surprised': True, 'rolls': [7]}})
        legacy = json.loads(api(route)['combat_state_json'])
        assert legacy['initiative']['active']
        page.reload(wait_until='networkidle')
        page.get_by_test_id('use-tabletop-resolution').click()
        expect(page.get_by_test_id('use-tabletop-resolution')).to_have_count(0)
        migrated = json.loads(api(route)['combat_state_json'])
        assert migrated['turnMode'] == 'manual'
        assert migrated['history'] == legacy['history']
        assert migrated['initiative']['active'] is None
        assert migrated['initiative']['encounters'][0]['surprise'] == 'ended'
        assert migrated['classState']['reactionUsed'] == legacy['initiative']['encounters'][0]['reactionWasUsed']
        page.get_by_test_id('character-tab-abilities').click()
        capture(page, 'profile-desktop')

        profile = page.get_by_test_id('character-profile')
        profile.get_by_text('角色管理', exact=True).click()
        with page.expect_download() as exported:
            profile.get_by_role('button', name=re.compile('导出')).click()
        archive = exported.value.path()
        page.goto(UI + '/characters', wait_until='networkidle')
        page.locator('main input[type=file]').set_input_files({
            'name': 'character.dnd5e.json', 'mimeType': 'application/json', 'buffer': archive.read_bytes(),
        })
        page.wait_for_url(re.compile(r'/characters/[0-9]+$'))
        imported_id = page.url.rsplit('/', 1)[-1]
        assert imported_id != str(cid)
        expect(page.get_by_test_id('character-sheet-header')).to_contain_text('另一处已保存的角色')
        page.get_by_test_id('character-tab-abilities').click()
        profile.get_by_text('角色管理', exact=True).click()
        profile.get_by_role('button', name='删除', exact=True).click()
        page.get_by_role('dialog').get_by_role('button', name='删除', exact=True).click()
        page.wait_for_url(UI + '/characters')
        library.get_by_role('link', name='另一处已保存的角色', exact=False).click()
        page.get_by_test_id('character-tab-abilities').click()
        profile.get_by_text('角色管理', exact=True).click()
        before_copy = {entry['id'] for entry in api('/characters')}
        profile.get_by_role('button', name='复制', exact=True).dblclick()
        page.wait_for_url(lambda url: re.search(r'/characters/[0-9]+$', url) and not url.endswith(route))
        copy_id = int(page.url.rsplit('/', 1)[-1])
        assert {entry['id'] for entry in api('/characters')} - before_copy == {copy_id}
        assert api(f'/characters/{copy_id}')['race_id'] == api(route)['race_id']
        page.get_by_test_id('character-tab-abilities').click()
        profile.get_by_text('角色管理', exact=True).click()
        profile.get_by_role('button', name='删除', exact=True).click()
        page.get_by_role('dialog').get_by_role('button', name='删除', exact=True).click()
        page.wait_for_url(UI + '/characters')
        assert api(route)['name'] == '另一处已保存的角色'
        check_ability_progression(page)
        assert not errors, errors
        browser.close()
    print('PASS library, legacy tabs and initiative, profile score breakdowns, checks, cast and rest shortcuts, drafts and character management')
finally:
    api(route, 'DELETE')
