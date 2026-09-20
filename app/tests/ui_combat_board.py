"""Combat board acceptance on the isolated stack; never modifies user characters."""
import json
import os
import re
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API = os.environ['API_BASE_URL']
UI = os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI

def api(path, method='GET', body=None):
    data = None if body is None else json.dumps(body).encode()
    with urllib.request.urlopen(urllib.request.Request(API + path, data=data, method=method, headers={'Content-Type':'application/json'})) as response:
        return json.load(response)

character = api('/characters','POST', {
    'name':'Battle acceptance', 'race_id':'human', 'level':5, 'max_hp':30, 'current_hp':30,
    'spellcasting_ability_id':'cha', 'proficiency_bonus':3,
    'spell_slots_total_json':'[4,2]', 'spell_slots_used_json':'[0,0]',
    'computed_snapshot_json':json.dumps({'pactSlots':2,'pactLevel':1,'spellSlots':[4,2]}),
    'ability_scores_json':json.dumps({'str':10,'dex':14,'con':14,'int':10,'wis':10,'cha':18}),
    '_classes':[{'class_id':'warlock','level':2,'spellcasting_ability':'cha'}, {'class_id':'sorcerer','level':3,'spellcasting_ability':'cha'}],
    '_features':[{'feature_id':'eldritch-invocation-agonizing-blast','name':'苦痛魔爆','source_type':'class:warlock'}],
    '_spells':[{'spell_id':id,'is_prepared':1} for id in ['eldritch-blast','fire-bolt','shield','hex']],
    '_inventory':[{'equipment_id':'longsword','quantity':1,'is_equipped':1}],
})
character_id = character['id']
feature_character_id = None
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
try:
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width':1440,'height':1000})
        def open_action(action_id):
            trigger = page.get_by_test_id(f'open-spell-{action_id}')
            if not trigger.count():
                trigger = page.get_by_test_id(f'open-action-{action_id}')
            row = page.get_by_test_id(f'combat-action-{action_id}')
            if trigger.count() and not row.is_visible():
                trigger.click()
                expect(row).to_be_visible()
            return row

        errors=[]
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(f'{UI}/characters/{character_id}',wait_until='networkidle')
        expect(page.get_by_test_id('combat-board')).to_be_visible()
        expect(page.get_by_test_id('combat-overview')).to_contain_text('30')
        # All sheet tabs share the same header and overview geometry.
        overview = page.get_by_test_id('combat-overview')
        header = page.get_by_test_id('character-sheet-header')
        initial_revision = api(f'/characters/{character_id}')['revision']
        baseline = overview.bounding_box()
        for tab in ['abilities', 'features', 'spells', 'equipment', 'combat']:
            page.get_by_test_id(f'character-tab-{tab}').click()
            page.evaluate('window.scrollTo(0, 0)')
            expect(header).to_be_visible()
            expect(page.get_by_test_id('character-profile')).to_be_hidden()
            expect(overview).to_be_visible()
            expect(page.get_by_test_id('stat-armorClass')).to_have_count(1)
            bounds = overview.bounding_box()
            assert all(abs(bounds[key] - baseline[key]) < 2 for key in ['x', 'y', 'width', 'height']), (tab, bounds, baseline)
        page.get_by_test_id('character-tab-abilities').click()
        header.get_by_role('button', name='角色档案与管理').click()
        expect(page.get_by_test_id('character-profile')).to_be_visible()
        page.get_by_test_id('character-tab-spells').click()
        expect(page.get_by_test_id('character-profile')).to_be_visible()
        header.get_by_role('button', name='收起角色档案').click()
        page.evaluate('window.scrollTo(0, 0)')
        page.screenshot(path=str(artifacts / 'unified-spells-desktop.png'))
        for target in ['health', 'resources', 'concentration']:
            page.get_by_test_id('character-tab-abilities').click()
            overview.locator(f'a[href="#combat-{target}"]').first.click()
            expect(page.get_by_test_id('character-tab-combat')).to_have_attribute('aria-selected', 'true')
            expect(page.locator(f'#combat-{target}')).to_be_focused()
        assert api(f'/characters/{character_id}')['revision'] == initial_revision
        page.evaluate('window.scrollTo(0, 0)')
        expect(page.get_by_role('button', name='推荐', exact=True)).to_have_attribute('aria-pressed', 'true')
        assert page.get_by_test_id('combat-board').locator('article').count() <= 8
        # Suggestions do not silently write favorites. A star saves only the chosen action.
        assert not json.loads(api(f'/characters/{character_id}')['combat_state_json'] or '{}').get('favorites', [])
        blast = page.get_by_test_id('combat-spell-card-spell:eldritch-blast')
        blast.get_by_role('button', name=re.compile('^收藏 ')).click()
        page.get_by_role('button', name='我的收藏', exact=True).click()
        expect(page.get_by_test_id('combat-board').locator('article')).to_have_count(1)
        page.reload(wait_until='networkidle')
        expect(page.get_by_role('button', name='我的收藏', exact=True)).to_have_attribute('aria-pressed', 'true')
        page.get_by_role('button', name='推荐', exact=True).click()
        page.get_by_test_id('character-tab-combat').focus()
        page.keyboard.press('ArrowRight')
        expect(page.get_by_test_id('character-tab-abilities')).to_be_focused()
        page.keyboard.press('Home')
        expect(page.get_by_test_id('combat-board')).to_be_visible()
        page.get_by_role('button', name='推荐', exact=True).click()
        expect(page.get_by_test_id('combat-spell-card-spell:fire-bolt')).to_be_visible()
        blast_card = page.get_by_test_id('combat-spell-card-spell:eldritch-blast')
        fire_card = page.get_by_test_id('combat-spell-card-spell:fire-bolt')
        assert abs(blast_card.bounding_box()['y'] - fire_card.bounding_box()['y']) < 2
        assert blast_card.bounding_box()['height'] < 160
        weapon_card=page.get_by_test_id('combat-action-card-weapon:longsword')
        unarmed_card=page.get_by_test_id('combat-action-card-weapon:unarmed-strike')
        expect(weapon_card).to_be_visible()
        assert abs(weapon_card.bounding_box()['y']-unarmed_card.bounding_box()['y']) < 2
        assert weapon_card.bounding_box()['height'] < 160
        before_weapon=api(f'/characters/{character_id}')
        weapon_row=open_action('weapon:longsword')
        expect(weapon_row.get_by_test_id('quick-attack')).to_be_enabled()
        weapon_row.get_by_test_id('quick-options').click()
        expect(weapon_row.get_by_test_id('quick-settings')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.get_by_test_id('open-action-weapon:longsword')).to_be_focused()
        expect(open_action('weapon:longsword').get_by_test_id('quick-settings')).to_be_visible()
        page.keyboard.press('Escape')
        assert api(f'/characters/{character_id}')['revision']==before_weapon['revision']
        blast_card.scroll_into_view_if_needed()
        page.screenshot(path=str(artifacts / 'spell-cards-desktop.png'))
        page.screenshot(path=str(artifacts / 'desktop-overview.png'))
        page.screenshot(path=str(artifacts / 'desktop.png'), full_page=True)
        # Built-in spell attacks use their cast and per-beam target records.
        blast_row=open_action('spell:eldritch-blast')
        expect(blast_row).to_contain_text('2 束')
        blast_row.get_by_test_id('quick-cast-cantrip').click()
        first=blast_row.get_by_test_id('spell-roll-instance-0')
        second=blast_row.get_by_test_id('spell-roll-instance-1')
        first.get_by_label('录入实体骰',exact=True).check()
        expect(first.get_by_role('textbox',name='攻击目标',exact=True)).not_to_be_visible()
        first.get_by_role('textbox',name='命中原始骰点',exact=True).fill('20')
        expect(first.get_by_test_id('spell-roll-attack')).to_be_enabled()
        first.get_by_test_id('spell-roll-attack').dblclick()
        expect(first).to_contain_text('暴击：伤害骰加倍')
        expect(second.get_by_test_id('spell-roll-attack')).to_be_visible()
        first.get_by_role('textbox',name='伤害原始骰点',exact=True).fill('5,8')
        first.get_by_test_id('spell-roll-damage').dblclick()
        expect(first.get_by_test_id('spell-damage-total')).to_have_text('17')
        expect(page.get_by_test_id('combat-latest')).to_contain_text('17')
        page.get_by_test_id('combat-latest').locator('summary').click()
        expect(page.get_by_test_id('combat-latest').get_by_role('link', name='查看完整记录')).to_be_visible()
        page.get_by_test_id('combat-latest').locator('summary').click()
        state=json.loads(api(f'/characters/{character_id}')['combat_state_json'])
        assert state['history'][0]['critical'] and len(state['history'][0]['rows'])==1
        assert state['history'][0]['target']=='', 'unnamed attack resolves damage without inventing a target'
        assert state['history'][0]['rows'][0]['dice']==[5,8], 'known but uncast Hex adds no damage'
        assert len([h for h in state['history'] if h['kind']=='damage'])==1
        expect(page.get_by_role('dialog')).to_have_count(0)
        # Reload and opening details preserve the exact cast and independent targets.
        page.reload(wait_until='networkidle')
        page.get_by_role('button',name='全部',exact=True).click()
        open_action('spell:eldritch-blast').get_by_test_id('action-details').click()
        dialog=page.get_by_role('dialog')
        expect(dialog.get_by_test_id('spell-roll-instance-0')).to_contain_text('17')
        expect(dialog.get_by_test_id('spell-roll-instance-1').get_by_test_id('spell-roll-attack')).to_be_visible()
        dialog.get_by_role('button',name='保存为预设',exact=True).click()
        page.get_by_test_id('preset-name').fill('魔能爆组合验收')
        page.get_by_test_id('save-dice-preset').click()
        expect(page.get_by_role('dialog')).not_to_be_visible()
        page.reload(wait_until='networkidle')
        expect(page.get_by_test_id('combat-board')).to_contain_text('魔能爆组合验收')
        state=json.loads(api(f'/characters/{character_id}')['combat_state_json'])
        assert state['presets'][0]['enabledParts']==[]
        assert state['history'][0]['total']==17 and state['history'][0]['rows'][0]['bonus']==4
        scores={'str':10,'dex':14,'con':14,'int':10,'wis':10,'cha':20}
        api(f'/characters/{character_id}','PUT',{'ability_scores_json':json.dumps(scores)})
        page.reload(wait_until='networkidle')
        expect(open_action(f"preset:{state['presets'][0]['id']}")).to_contain_text('1d10 +5')
        page.keyboard.press('Escape')
        assert json.loads(api(f'/characters/{character_id}')['combat_state_json'])['history'][0]['rows'][0]['bonus']==4
        # Custom two-component preset, persisted via the actual editor.
        page.get_by_test_id('new-dice-preset').click()
        dialog=page.get_by_role('dialog')
        dialog.get_by_test_id('preset-name').fill('混合伤害验收')
        dialog.get_by_label('骰组名称',exact=True).fill('主伤害')
        dialog.get_by_label('骰数',exact=True).fill('2')
        dialog.get_by_label('固定加值',exact=True).fill('3')
        dialog.get_by_role('button',name='添加骰组',exact=True).click()
        dialog.get_by_label('骰组名称',exact=True).nth(1).fill('火焰附伤')
        dialog.get_by_label('面数',exact=True).nth(1).select_option('8')
        dialog.get_by_label('伤害类型',exact=True).nth(1).select_option('fire')
        dialog.get_by_test_id('save-dice-preset').click()
        expect(page.get_by_role('dialog')).not_to_be_visible()
        preset=json.loads(api(f'/characters/{character_id}')['combat_state_json'])['presets'][-1]
        row=open_action(f"preset:{preset['id']}")
        expect(row).to_contain_text('2d6 +3 + 1d8')
        row.get_by_test_id('action-details').click()
        dialog=page.get_by_role('dialog')
        dialog.get_by_role('checkbox',name='暴击',exact=True).check()
        expect(dialog).to_contain_text('4d6 +3')
        expect(dialog).to_contain_text('2d8')
        dialog.get_by_test_id('roll-action').click()
        expect(dialog.get_by_test_id('roll-result')).to_be_visible()
        page.keyboard.press('Escape')
        # Reaction entry and independent slot pool consumption, protected from double-click.
        page.get_by_role('button',name='反应',exact=True).click()
        shield_row=open_action('spell:shield')
        expect(shield_row.get_by_test_id('quick-cast')).to_be_disabled()
        before_quick_cast=api(f'/characters/{character_id}')
        shield_row.get_by_test_id('quick-slot').select_option('regular:1')
        shield_row.get_by_test_id('quick-cast').dblclick()
        expect(shield_row.get_by_role('status')).to_contain_text('已施放')
        page.get_by_role('button',name='Switch to English',exact=True).click()
        expect(open_action('spell:shield').get_by_role('status')).to_contain_text('Cast')
        page.get_by_role('button',name='切换为中文',exact=True).click()
        expect(page.get_by_role('dialog')).to_have_count(0)
        after_quick_cast=api(f'/characters/{character_id}')
        assert json.loads(after_quick_cast['spell_slots_used_json'])[0]==json.loads(before_quick_cast['spell_slots_used_json'])[0]+1
        assert after_quick_cast['pact_slots_used']==before_quick_cast['pact_slots_used']
        # DM-led mode permits a second reaction without advancing turns.
        expect(page.get_by_role('button',name='下一回合',exact=True)).to_have_count(0)
        shield_row=open_action('spell:shield')
        expect(shield_row.get_by_test_id('quick-cast')).to_be_enabled()
        shield_row.get_by_test_id('quick-cast').click()
        expect(shield_row.get_by_role('status')).to_contain_text('已施放')
        page.keyboard.press('Escape')
        manual_cast=api(f'/characters/{character_id}')
        assert json.loads(manual_cast['spell_slots_used_json'])[0]==json.loads(after_quick_cast['spell_slots_used_json'])[0]+1
        assert json.loads(manual_cast['combat_state_json'])['classState']['turn']==json.loads(after_quick_cast['combat_state_json'])['classState']['turn']
        settings=page.get_by_test_id('combat-mode-settings')
        settings.locator('summary').click()
        settings.get_by_label('启用回合与行动次数限制').click()
        expect(settings.locator('summary')).to_have_text('回合追踪已开启')
        open_action('spell:shield').get_by_test_id('action-details').click()
        before=api(f'/characters/{character_id}')
        dialog=page.get_by_role('dialog')
        dialog.get_by_label('选择法术位').select_option('pact')
        expect(dialog.get_by_test_id('cast-action')).to_be_disabled()
        expect(dialog).to_contain_text('反应已使用')
        blocked=api(f'/characters/{character_id}')
        assert blocked['pact_slots_used']==before['pact_slots_used']
        assert blocked['spell_slots_used_json']==before['spell_slots_used_json']
        assert json.loads(blocked['combat_state_json'])['classState']['reactionUsed']
        page.keyboard.press('Escape')
        page.get_by_role('button',name='下一回合',exact=True).click()
        expect(shield_row.get_by_test_id('quick-cast')).to_be_disabled()
        page.get_by_role('button',name='我的回合开始',exact=True).click()
        expect(shield_row.get_by_test_id('quick-cast')).to_be_enabled()
        open_action('spell:shield').get_by_test_id('action-details').click()
        before=api(f'/characters/{character_id}')
        dialog=page.get_by_role('dialog')
        dialog.get_by_label('选择法术位').select_option('pact')
        dialog.get_by_test_id('cast-action').dblclick()
        expect(dialog.get_by_test_id('cast-action')).to_be_disabled()
        after=api(f'/characters/{character_id}')
        assert after['pact_slots_used']==before['pact_slots_used']+1
        assert after['spell_slots_used_json']==before['spell_slots_used_json']
        page.keyboard.press('Escape')
        settings.get_by_label('启用回合与行动次数限制').click()
        expect(settings.locator('summary')).to_have_text('手动记录 · DM 裁定')
        settings.locator('summary').click()
        page.reload(wait_until='networkidle')
        expect(page.get_by_test_id('combat-mode-settings').locator('summary')).to_have_text('手动记录 · DM 裁定')
        expect(page.get_by_role('button',name='下一回合',exact=True)).to_have_count(0)
        page.get_by_role('button',name='反应',exact=True).click()
        # Mobile UI, dialog fit, tab keyboard behavior and English copy.
        page.set_viewport_size({'width':390,'height':844})
        overview = page.get_by_test_id('combat-overview')
        overview.scroll_into_view_if_needed()
        expect(overview).to_be_visible()
        assert overview.bounding_box()['y'] < page.get_by_test_id('combat-spell-card-spell:shield').bounding_box()['y']
        overview.get_by_role('link', name=re.compile('管理资源')).click()
        expect(page.locator('#combat-resources')).to_be_focused()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        overview.scroll_into_view_if_needed()
        page.screenshot(path=str(artifacts / 'overview-mobile.png'))
        page.get_by_role('button',name='全部',exact=True).click()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        fire_card = page.get_by_test_id('combat-spell-card-spell:fire-bolt')
        blast_card = page.get_by_test_id('combat-spell-card-spell:eldritch-blast')
        assert fire_card.bounding_box()['y'] > blast_card.bounding_box()['y']
        before_open = api(f'/characters/{character_id}')
        fire_row = open_action('spell:fire-bolt')
        bubble = page.get_by_test_id('combat-spell-popover').filter(visible=True)
        assert bubble.evaluate('(e)=>e.scrollWidth<=e.clientWidth')
        bounds=bubble.bounding_box()
        assert bounds['x'] >= 0 and bounds['x'] + bounds['width'] <= 390
        assert bounds['y'] >= 0 and bounds['y'] + bounds['height'] <= 844
        page.screenshot(path=str(artifacts / 'spell-popup-mobile.png'))
        page.keyboard.press('Escape')
        expect(page.get_by_test_id('open-spell-spell:fire-bolt')).to_be_focused()
        assert api(f'/characters/{character_id}')['revision'] == before_open['revision'], 'opening and dismissing does not spend resources'
        open_action('spell:fire-bolt').get_by_test_id('action-details').click()
        dialog=page.get_by_role('dialog')
        assert dialog.evaluate('(e)=>e.scrollWidth<=e.clientWidth')
        assert dialog.bounding_box()['width']<=390
        page.screenshot(path=str(artifacts / 'mobile-roller.png'))
        page.keyboard.press('Escape')
        page.get_by_role('button',name='Switch to English',exact=True).click()
        expect(page.get_by_role('heading',name='Actions & dice')).to_be_visible()
        page.get_by_role('button',name='Reaction',exact=True).click()
        expect(open_action('spell:shield')).to_contain_text('Shield')
        expect(page.get_by_test_id('combat-action-spell:shield').get_by_test_id('quick-cast')).to_have_text('Cast')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=str(artifacts / 'quick-mobile.png'))
        open_action('spell:shield').get_by_test_id('action-details').click()
        expect(page.get_by_role('dialog')).to_contain_text('Casting cost')
        page.keyboard.press('Escape')
        page.get_by_test_id('new-dice-preset').click()
        expect(page.get_by_role('textbox',name='Group name',exact=True)).to_have_value('Damage')
        page.screenshot(path=str(artifacts / 'mobile-editor.png'))
        page.keyboard.press('Escape')
        # Removed sources cannot roll, but their saved preset can still be deleted.
        saved_state=json.loads(api(f'/characters/{character_id}')['combat_state_json'])
        source_preset=saved_state['presets'][0]
        api(f'/characters/{character_id}','PUT',{'_spells':[]})
        page.reload(wait_until='networkidle')
        unavailable=open_action(f"preset:{source_preset['id']}")
        expect(unavailable).to_contain_text('Source unavailable')
        unavailable.get_by_test_id('action-details').click()
        page.get_by_role('button',name='Edit preset',exact=True).click()
        page.get_by_role('button',name='Delete preset',exact=True).click()
        page.get_by_role('button',name='Confirm delete',exact=True).click()
        expect(page.get_by_role('dialog')).not_to_be_visible()
        expect(unavailable).to_have_count(0)
        # Second Wind resolves its roll, resource and healing in one row action.
        feature_character=api('/characters','POST',{'name':'Quick resource acceptance','race_id':'human','class_id':'fighter','level':2,'max_hp':20,'current_hp':5,
            '_classes':[{'class_id':'fighter','level':2}], '_features':[{'feature_id':'second-wind','name':'Second Wind','source_type':'class:fighter'}]})
        feature_character_id=feature_character['id']
        page.goto(f'{UI}/characters/{feature_character_id}',wait_until='networkidle')
        page.get_by_role('button',name='Bonus',exact=True).click()
        resource_row=open_action('feature:second-wind')
        bubble=page.get_by_test_id('combat-action-popover').filter(visible=True)
        assert bubble.evaluate('(e)=>e.scrollWidth<=e.clientWidth')
        resource_row.get_by_label('Use physical dice').check()
        resource_row.get_by_label('Raw die result').fill('6')
        resource_row.get_by_test_id('resolve-class-action').dblclick()
        expect(resource_row).to_contain_text('Remaining 0/1')
        expect(resource_row.get_by_test_id('resolve-class-action')).to_be_disabled()
        expect(bubble).to_be_visible()
        expect(page.locator('dialog')).to_have_count(0)
        resolved_feature = api(f'/characters/{feature_character_id}')
        assert resolved_feature['current_hp']==13
        assert len(json.loads(resolved_feature['combat_state_json'])['history'])==1
        expect(resource_row).to_contain_text('Restored 8 HP')
        page.reload(wait_until='networkidle')
        expect(page.get_by_test_id('class-action-log')).to_contain_text('Restored 8 HP')
        assert not errors, errors
        browser.close()
        print(f'Visual acceptance captures: {artifacts}')
        print('PASS combat UI: persisted presets, criticals, typed manual results, beam selection, current attributes, immutable history, custom groups, slot pools, mobile, Escape and English')
finally:
    api(f'/characters/{character_id}','DELETE')
    if feature_character_id:
        api(f'/characters/{feature_character_id}','DELETE')
