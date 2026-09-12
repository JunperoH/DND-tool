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
        errors=[]
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(f'{UI}/characters/{character_id}',wait_until='networkidle')
        expect(page.get_by_test_id('combat-board')).to_be_visible()
        page.get_by_test_id('character-tab-combat').focus()
        page.keyboard.press('ArrowRight')
        expect(page.get_by_test_id('character-tab-abilities')).to_be_focused()
        page.keyboard.press('Home')
        expect(page.get_by_test_id('combat-board')).to_be_visible()
        expect(page.get_by_test_id('combat-action-spell:eldritch-blast')).to_contain_text('2 束')
        expect(page.get_by_test_id('combat-action-spell:fire-bolt').get_by_test_id('quick-cast-cantrip')).to_be_visible()
        page.screenshot(path=str(artifacts / 'desktop.png'), full_page=True)
        # Built-in spell attacks use their cast and per-beam target records.
        blast_row=page.get_by_test_id('combat-action-spell:eldritch-blast')
        blast_row.get_by_test_id('quick-cast-cantrip').click()
        first=blast_row.get_by_test_id('spell-roll-instance-0')
        second=blast_row.get_by_test_id('spell-roll-instance-1')
        first.get_by_label('录入实体骰',exact=True).check()
        first.get_by_role('textbox',name='攻击目标',exact=True).fill('Enemy A')
        first.get_by_role('textbox',name='命中原始骰点',exact=True).fill('20')
        first.get_by_test_id('spell-roll-attack').dblclick()
        expect(first).to_contain_text('暴击：伤害骰加倍')
        expect(second.get_by_test_id('spell-roll-attack')).to_be_visible()
        first.get_by_role('textbox',name='伤害原始骰点',exact=True).fill('5,8')
        first.get_by_test_id('spell-roll-damage').dblclick()
        expect(first.get_by_test_id('spell-damage-total')).to_have_text('17')
        state=json.loads(api(f'/characters/{character_id}')['combat_state_json'])
        assert state['history'][0]['critical'] and len(state['history'][0]['rows'])==1
        assert state['history'][0]['rows'][0]['dice']==[5,8], 'known but uncast Hex adds no damage'
        assert len([h for h in state['history'] if h['kind']=='damage'])==1
        expect(page.get_by_role('dialog')).to_have_count(0)
        # Reload and opening details preserve the exact cast and independent targets.
        page.reload(wait_until='networkidle')
        page.get_by_role('button',name='全部',exact=True).click()
        blast_row.get_by_test_id('action-details').click()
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
        expect(page.get_by_test_id('combat-board')).to_contain_text('1d10 +5')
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
        row=page.get_by_test_id(f"combat-action-preset:{preset['id']}")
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
        shield_row=page.get_by_test_id('combat-action-spell:shield')
        expect(shield_row.get_by_test_id('quick-cast')).to_be_disabled()
        before_quick_cast=api(f'/characters/{character_id}')
        shield_row.get_by_test_id('quick-slot').select_option('regular:1')
        shield_row.get_by_test_id('quick-cast').dblclick()
        expect(shield_row.get_by_role('status')).to_contain_text('已施放')
        page.get_by_role('button',name='Switch to English',exact=True).click()
        expect(shield_row.get_by_role('status')).to_contain_text('Cast')
        page.get_by_role('button',name='切换为中文',exact=True).click()
        expect(page.get_by_role('dialog')).to_have_count(0)
        after_quick_cast=api(f'/characters/{character_id}')
        assert json.loads(after_quick_cast['spell_slots_used_json'])[0]==json.loads(before_quick_cast['spell_slots_used_json'])[0]+1
        assert after_quick_cast['pact_slots_used']==before_quick_cast['pact_slots_used']
        page.get_by_test_id('combat-action-spell:shield').get_by_test_id('action-details').click()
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
        shield_row.get_by_test_id('action-details').click()
        before=api(f'/characters/{character_id}')
        dialog=page.get_by_role('dialog')
        dialog.get_by_label('选择法术位').select_option('pact')
        dialog.get_by_test_id('cast-action').dblclick()
        expect(dialog.get_by_test_id('cast-action')).to_be_disabled()
        after=api(f'/characters/{character_id}')
        assert after['pact_slots_used']==before['pact_slots_used']+1
        assert after['spell_slots_used_json']==before['spell_slots_used_json']
        page.keyboard.press('Escape')
        # Mobile UI, dialog fit, tab keyboard behavior and English copy.
        page.set_viewport_size({'width':390,'height':844})
        page.get_by_role('button',name='全部',exact=True).click()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.get_by_test_id('combat-action-spell:fire-bolt').get_by_test_id('action-details').click()
        dialog=page.get_by_role('dialog')
        assert dialog.evaluate('(e)=>e.scrollWidth<=e.clientWidth')
        assert dialog.bounding_box()['width']<=390
        page.screenshot(path=str(artifacts / 'mobile-roller.png'))
        page.keyboard.press('Escape')
        page.get_by_role('button',name='Switch to English',exact=True).click()
        expect(page.get_by_role('heading',name='Actions & dice')).to_be_visible()
        page.get_by_role('button',name='Reaction',exact=True).click()
        expect(page.get_by_test_id('combat-action-spell:shield')).to_contain_text('Shield')
        expect(page.get_by_test_id('combat-action-spell:shield').get_by_test_id('quick-cast')).to_have_text('Cast')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=str(artifacts / 'quick-mobile.png'))
        page.get_by_test_id('combat-action-spell:shield').get_by_test_id('action-details').click()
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
        unavailable=page.get_by_test_id(f"combat-action-preset:{source_preset['id']}")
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
        resource_row=page.get_by_test_id('combat-action-feature:second-wind')
        resource_row.get_by_label('Use physical dice').check()
        resource_row.get_by_label('Raw die result').fill('6')
        resource_row.get_by_test_id('resolve-class-action').dblclick()
        expect(resource_row).to_contain_text('Remaining 0/1')
        expect(resource_row.get_by_test_id('resolve-class-action')).to_be_disabled()
        expect(page.get_by_role('dialog')).to_have_count(0)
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
