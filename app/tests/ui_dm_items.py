"""DM loot acceptance in a disposable database: configure, equip, roll, edit, reload and export."""
import json
import os
import uuid
import urllib.request
import urllib.error
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI

def api(path, method='GET', body=None, status=200):
    data = None if body is None else json.dumps(body).encode()
    try:
        response = urllib.request.urlopen(urllib.request.Request(API + path, data=data, method=method, headers={'Content-Type': 'application/json'}))
    except urllib.error.HTTPError as error:
        if error.code == status:
            return json.load(error)
        raise AssertionError(error.read().decode()) from error
    assert response.status == status, response.status
    return json.load(response)

catalog = api('/equipment?includeMagic=true')
assert any(item['id'] == 'enhanced:longsword:2' for item in catalog)
assert not any(item['id'].startswith('enhanced:') for item in api('/equipment')), 'Starting gear list stays mundane'
assert api('/equipment/enhanced:shield:1')['armor_class'] == 3
api('/equipment/enhanced:backpack:2', status=404)

character = api('/characters', 'POST', {
    'name': 'DM loot acceptance', 'race_id': 'human', 'level': 5, 'max_hp': 45, 'current_hp': 45,
    'ability_scores_json': json.dumps({'str': 16, 'dex': 12, 'con': 14, 'int': 10, 'wis': 10, 'cha': 10}),
    '_classes': [{'class_id': 'fighter', 'level': 5}],
    '_inventory': [{'equipment_id': 'longsword', 'quantity': 1, 'is_equipped': 1}, {'equipment_id': 'shield', 'quantity': 1, 'is_equipped': 1}, {'equipment_id': 'scale-mail', 'quantity': 1, 'is_equipped': 1}, {'equipment_id': 'backpack', 'quantity': 1, 'is_equipped': 0}],
}, status=201)
cid = character['id']
baseline_ac = character['derived']['snapshot']['armorClass']
baseline_weapon = character['derived']['snapshot']['weaponAttacks'][0]
assert not character.get('derived_error')

def action(body, status=200):
    return api(f'/characters/{cid}/actions', 'POST', body, status)

def roll(kind, options, values=None):
    current = api(f'/characters/{cid}')
    return action({'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': current['revision'],
        'selection': {'ability': 'weapon-roll', 'weaponId': 'enhanced:longsword:2', 'kind': kind, 'hit': True, 'options': options,
            **(({'rolls': values} if kind == 'attack' else {'manual': values}) if values is not None else {})}})

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe', headless=True)
    page = browser.new_page(viewport={'width': 1366, 'height': 900})
    page.goto(f'{UI}/characters/{cid}', wait_until='networkidle')
    page.locator('#character-tab-equipment').click()
    ordinary = page.get_by_test_id(f"inventory-row-{character['inventory'][0]['id']}")
    expect(ordinary.get_by_test_id('equipment-summary')).to_contain_text('角色基础命中')
    expect(ordinary.get_by_test_id('item-calculation-status')).to_contain_text('当前魔法加值为 0')
    expect(ordinary.get_by_test_id('item-full-details')).not_to_be_visible()
    ordinary.get_by_test_id('item-details-toggle').click()
    expect(ordinary.get_by_test_id('item-full-details')).to_be_visible()
    expect(ordinary).to_contain_text('基础伤害')
    expect(ordinary).to_contain_text('1d8 挥砍')
    expect(ordinary).to_contain_text('1d10 挥砍')
    expect(ordinary).to_contain_text('命中与伤害各 +0')
    ordinary.get_by_test_id('item-details-toggle').click()
    armor = page.get_by_test_id(f"inventory-row-{character['inventory'][2]['id']}")
    expect(armor.get_by_test_id('equipment-summary')).to_contain_text('14 + 敏捷调整值（至多 +2）')
    armor.get_by_test_id('item-details-toggle').click()
    expect(armor).to_contain_text('你的护甲 AC（不含盾牌）')
    expect(armor).to_contain_text('劣势')
    armor.get_by_test_id('item-details-toggle').click()
    page.get_by_test_id('open-add-inventory').click()
    page.get_by_test_id('inventory-add-advanced').click()
    page.get_by_label('基础装备（可选）', exact=True).select_option('longsword')
    page.get_by_test_id('inventory-enhancement').fill('2')
    expect(page.get_by_test_id('inventory-draft-preview')).to_contain_text('尚未保存')
    expect(page.get_by_test_id('inventory-draft-preview')).to_contain_text('命中与伤害各 +2')
    page.get_by_test_id('inventory-notes').fill('DM 奖励；魔法长剑，命中与伤害各 +2。')
    page.get_by_test_id('add-inventory').click()
    sword = next(item for item in api(f'/characters/{cid}')['inventory'] if item['equipment_id'] == 'enhanced:longsword:2')
    row = page.get_by_test_id(f"inventory-row-{sword['id']}")
    expect(page.get_by_role('status').filter(has_text='物品已保存')).to_contain_text('魔法加值 +2')
    expect(row).to_contain_text('命中与伤害各 +2')
    expect(row.get_by_test_id('inventory-saved-effects')).to_contain_text('DM 奖励')
    expect(row.get_by_test_id('item-calculation-status')).to_contain_text('未装备')
    row.get_by_test_id('toggle-equipment-enhanced:longsword:2').click()
    profiles = api(f'/characters/{cid}')['derived']['snapshot']['weaponAttacks']
    enhanced = next(item for item in profiles if item['equipmentId'] == 'enhanced:longsword:2')
    mundane = next(item for item in profiles if item['equipmentId'] == 'longsword')
    assert enhanced['attackBonus'] == mundane['attackBonus'] + 2
    assert enhanced['damageBonus'] == mundane['damageBonus'] + 2
    expect(row.get_by_test_id('item-calculation-status')).to_contain_text('魔法加值已计入')

    page.get_by_test_id('open-add-inventory').click()
    page.get_by_test_id('inventory-add-advanced').click()
    page.get_by_label('基础装备（可选）', exact=True).select_option('shield')
    page.get_by_test_id('inventory-name').fill('绿盾')
    page.get_by_test_id('inventory-enhancement').fill('1')
    expect(page.get_by_test_id('inventory-draft-preview')).to_contain_text('提供 AC +3')
    page.get_by_test_id('inventory-notes').fill('比普通盾牌多 1 AC。')
    page.get_by_test_id('add-inventory').click()
    green = next(item for item in api(f'/characters/{cid}')['inventory'] if item['custom_name'] == '绿盾')
    row = page.get_by_test_id(f"inventory-row-{green['id']}")
    expect(row).to_contain_text('基础装备：盾牌')
    expect(row).to_contain_text('提供 AC +3')
    expect(row.get_by_test_id('inventory-saved-effects')).to_contain_text('多 1 AC')
    expect(row.get_by_test_id('item-calculation-status')).to_contain_text('当前不计入角色 AC')
    row.get_by_test_id('toggle-equipment-enhanced:shield:1').click()
    current = api(f'/characters/{cid}')
    assert current['derived']['snapshot']['armorClass'] == baseline_ac + 1
    assert sum(item['is_equipped'] for item in current['inventory'] if (item.get('subcategory') or '').lower() == 'shield') == 1
    expect(row.get_by_test_id('item-calculation-status')).to_contain_text('额外 AC 已计入')
    page.reload(wait_until='networkidle')
    page.locator('#character-tab-equipment').click()
    page.get_by_role('textbox', name='搜索背包', exact=True).fill('绿盾')
    expect(page.get_by_test_id(f"inventory-row-{green['id']}")).to_contain_text('提供 AC +3')
    expect(page.get_by_test_id(f"inventory-row-{sword['id']}")).not_to_be_visible()
    page.get_by_role('textbox', name='搜索背包', exact=True).fill('')
    page.get_by_test_id(f"inventory-row-{green['id']}").get_by_role('button', name='修改', exact=True).click()
    edit = page.get_by_test_id(f"inventory-row-{green['id']}")
    edit.get_by_test_id('inventory-enhancement').fill('2')
    edit.get_by_test_id('inventory-name').fill('绿盾未保存草稿')
    page.locator('#character-tab-combat').click()
    expect(page.get_by_test_id('combat-overview').get_by_role('link', name='物品', exact=True)).to_have_count(0)
    assert next(item for item in api(f'/characters/{cid}')['inventory'] if item['id'] == green['id'])['custom_name'] == '绿盾'
    page.locator('#character-tab-equipment').click()
    expect(edit.get_by_test_id('inventory-name')).to_have_value('绿盾未保存草稿')
    expect(edit.get_by_test_id('inventory-enhancement')).to_have_value('2')
    edit.get_by_test_id('inventory-name').fill('绿盾')
    edit.get_by_test_id('save-inventory').click()
    expect(edit).to_contain_text('提供 AC +4')
    assert api(f'/characters/{cid}')['derived']['snapshot']['armorClass'] == baseline_ac + 2
    action({'type': 'updateInventory', 'itemId': green['id'], 'equipmentId': 'enhanced:shield:1'})
    action({'type': 'setOverride', 'key': 'armorClass', 'value': 99})
    page.reload(wait_until='networkidle')
    page.locator('#character-tab-equipment').click()
    expect(page.get_by_test_id('inventory-current-ac')).to_contain_text('99')
    expect(page.get_by_test_id(f"inventory-row-{green['id']}").get_by_test_id('item-calculation-status')).to_contain_text('AC 已手动固定')
    action({'type': 'resetOverride', 'key': 'armorClass'})
    page.reload(wait_until='networkidle')
    page.locator('#character-tab-equipment').click()
    expect(page.get_by_test_id(f"inventory-row-{green['id']}").get_by_test_id('item-calculation-status')).to_contain_text('额外 AC 已计入')

    # A freeform DM item keeps charges and reference text, without needing a catalog rule.
    page.get_by_test_id('open-add-inventory').click()
    page.get_by_test_id('inventory-add-advanced').click()
    page.get_by_test_id('inventory-name').fill('林间护符')
    charm_notes = '消耗 1 次充能让藤蔓发光，黎明恢复 1d4 次。\n' + '额外效果与触发条件由 DM 当场裁定。' * 12 + '\n完整规则的末尾也需要保留。'
    page.get_by_test_id('inventory-notes').fill(charm_notes)
    page.get_by_text('魔法属性、同调与充能', exact=True).last.click()
    page.get_by_test_id('inventory-charge-max').fill('4')
    page.get_by_test_id('inventory-charge-current').fill('3')
    page.get_by_test_id('add-inventory').click()
    charm = next(item for item in api(f'/characters/{cid}')['inventory'] if item['custom_name'] == '林间护符')
    row = page.get_by_test_id(f"inventory-row-{charm['id']}")
    expect(row).to_contain_text('自定义物品 · 无基础装备')
    expect(row.get_by_test_id('inventory-saved-effects')).to_contain_text('藤蔓发光')
    row.get_by_role('button', name='使用 1 次', exact=True).click()
    expect(row.get_by_test_id(f"item-charges-{charm['id']}")).to_contain_text('2 / 4')
    page.reload(wait_until='networkidle')
    page.locator('#character-tab-equipment').click()
    expect(page.get_by_test_id(f"inventory-row-{charm['id']}").get_by_test_id(f"item-charges-{charm['id']}")).to_contain_text('2 / 4')
    # Filter and tab changes preserve expanded references and unsaved add drafts.
    green_row = page.get_by_test_id(f"inventory-row-{green['id']}")
    green_row.get_by_test_id('item-details-toggle').click()
    page.get_by_role('textbox', name='搜索背包', exact=True).fill('林间护符')
    expect(green_row).not_to_be_visible()
    page.get_by_role('textbox', name='搜索背包', exact=True).fill('')
    expect(green_row.get_by_test_id('item-full-details')).to_be_visible()
    green_row.get_by_test_id('item-details-toggle').click()
    page.get_by_role('group', name='背包筛选').get_by_role('button', name='特殊物品', exact=True).click()
    expect(page.get_by_test_id(f"inventory-row-{character['inventory'][0]['id']}")).not_to_be_visible()
    page.get_by_role('group', name='背包筛选').get_by_role('button', name='全部', exact=True).click()
    page.get_by_test_id('open-add-inventory').click()
    page.get_by_test_id('inventory-name').fill('尚未添加的物品')
    page.get_by_test_id('open-add-inventory').click()
    page.get_by_test_id('open-add-inventory').click()
    expect(page.get_by_test_id('inventory-name')).to_have_value('尚未添加的物品')
    page.get_by_test_id('open-add-inventory').click()
    artifacts = Path(os.environ.get('DM_ITEM_OUTPUT', Path(os.environ.get('TEMP', '.')) / 'dnd-dm-items'))
    artifacts.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(artifacts / 'equipment-saved-data.png'), full_page=True)
    page.get_by_role('button', name='Switch to English', exact=True).click()
    expect(page.get_by_test_id(f"inventory-row-{sword['id']}").get_by_test_id('equipment-summary')).to_contain_text('Character base damage')
    page.get_by_role('button', name='切换为中文', exact=True).click()
    page.set_viewport_size({'width': 390, 'height': 844})
    expect(page.get_by_test_id(f"inventory-row-{green['id']}")).to_contain_text('提供 AC +3')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Inventory overflows narrow screens'
    page.set_viewport_size({'width': 1366, 'height': 900})
    # DM notes, equipment bonuses and charge controls live on the Inventory tab.
    charm_row = page.get_by_test_id(f"inventory-row-{charm['id']}")
    before_reference = api(f'/characters/{cid}')['revision']
    if not charm_row.get_by_test_id('item-full-details').is_visible():
        charm_row.get_by_test_id('item-details-toggle').click()
    expect(charm_row).to_contain_text('黎明恢复 1d4 次')
    expect(charm_row.get_by_test_id('inventory-full-effects').locator('p').last).to_have_text(charm_notes)
    sword_row = page.get_by_test_id(f"inventory-row-{sword['id']}")
    expect(sword_row.get_by_test_id('equipment-summary')).to_contain_text('命中与伤害各 +2')
    backpack = next(item for item in character['inventory'] if item['equipment_id'] == 'backpack')
    inventory_search = page.get_by_role('textbox', name='搜索背包', exact=True)
    inventory_search.fill('backpack')
    expect(page.get_by_test_id(f"inventory-row-{backpack['id']}")).to_be_visible()
    inventory_search.fill('林间')
    page.locator('#character-tab-combat').click()
    page.locator('#character-tab-equipment').click()
    expect(inventory_search).to_have_value('林间')
    expect(charm_row.get_by_test_id('item-full-details')).to_be_visible()
    inventory_search.fill('')
    assert api(f'/characters/{cid}')['revision'] == before_reference, 'Reading items must not mutate the character'
    charm_row.get_by_role('button', name='使用 1 次', exact=True).click()
    expect(charm_row).to_contain_text('1 / 4')
    charm_row.get_by_role('button', name='使用 1 次', exact=True).click()
    expect(charm_row).to_contain_text('充能已用完')
    expect(charm_row.get_by_role('button', name='使用 1 次', exact=True)).to_be_disabled()
    charm_row.get_by_role('button', name='恢复 1 次', exact=True).click()
    expect(charm_row).to_contain_text('1 / 4')
    page.screenshot(path=str(artifacts / 'dm-items.png'), full_page=True)

    # Existing DM notes only become numeric modifiers after the player fills the field.
    caster = api('/characters', 'POST', {
        'name': 'Dragon orb acceptance', 'race_id': 'human', 'level': 6,
        'ability_scores_json': json.dumps({'str': 8, 'dex': 14, 'con': 16, 'int': 12, 'wis': 16, 'cha': 20}),
        '_classes': [{'class_id': 'sorcerer', 'level': 4}, {'class_id': 'warlock', 'level': 2}],
        '_inventory': [{'equipment_id': None, 'custom_name': '龙珠碎片', 'quantity': 1, 'is_equipped': 1,
                        'notes': '法术豁免DC+1', 'item_details_json': json.dumps({'requiresAttunement': True, 'attuned': True})}],
    }, status=201)
    caster_id = caster['id']
    fragment_id = caster['inventory'][0]['id']
    page.goto(f'{UI}/characters/{caster_id}', wait_until='networkidle')
    stats = page.get_by_test_id('ability-spell-stats-cha')
    page.locator('#character-tab-abilities').click()
    expect(stats).to_contain_text('法术攻击 +8 · 法术豁免 DC 16')
    page.locator('#character-tab-equipment').click()
    fragment = page.get_by_test_id(f'inventory-row-{fragment_id}')
    fragment.get_by_role('button', name='修改', exact=True).click()
    fragment.get_by_test_id('inventory-spell-save-dc').fill('1')
    fragment.get_by_test_id('save-inventory').click()
    expect(fragment.get_by_test_id('item-spell-save-dc')).to_contain_text('+1 · 已计入')
    expect(fragment.get_by_test_id('inventory-saved-effects')).to_contain_text('法术豁免DC+1')
    page.locator('#character-tab-abilities').click()
    expect(stats).to_contain_text('法术攻击 +8 · 法术豁免 DC 17')
    page.locator('#character-tab-equipment').click()
    fragment.get_by_test_id(f'toggle-equipment-{fragment_id}').click()
    expect(fragment.get_by_test_id('item-spell-save-dc')).to_contain_text('未装备，未计入')
    page.locator('#character-tab-abilities').click()
    expect(stats).to_contain_text('法术豁免 DC 16')
    page.locator('#character-tab-equipment').click()
    fragment.get_by_test_id(f'toggle-equipment-{fragment_id}').click()
    expect(fragment.get_by_test_id('item-spell-save-dc')).to_contain_text('+1 · 已计入')
    page.reload(wait_until='networkidle')
    page.locator('#character-tab-abilities').click()
    expect(stats).to_contain_text('法术豁免 DC 17')
    assert [s['saveDC'] for s in api(f'/characters/{caster_id}')['derived']['snapshot']['spellcastingStats']] == [17, 17]
    exported_caster = api(f'/characters/{caster_id}/export')
    for saved in [api('/characters/import', 'POST', exported_caster, status=201), api(f'/characters/{caster_id}/copy', 'POST', {}, status=201)]:
        assert json.loads(saved['inventory'][0]['item_details_json'])['spellSaveDcBonus'] == 1
    browser.close()

attack = roll('attack', {}, [10])['combat_state_json']
assert json.loads(attack)['history'][0]['total'] == 10 + baseline_weapon['attackBonus'] + 2
damage = roll('damage', {})
record = json.loads(damage['combat_state_json'])['history'][0]
assert record['total'] == sum(record['rows'][0]['dice']) + baseline_weapon['damageBonus'] + 2
# Put away the shield before a versatile two-handed attack.
action({'type': 'updateInventory', 'itemId': green['id'], 'isEquipped': False})
damage = roll('damage', {'grip': 'two', 'critical': True})
record = json.loads(damage['combat_state_json'])['history'][0]
assert record['total'] == sum(record['rows'][0]['dice']) + baseline_weapon['damageBonus'] + 2, 'Critical doubles dice, not the enhancement'
assert len(record['rows'][0]['dice']) == 2
assert record['formula'].startswith('2d10')

action({'type': 'addInventory', 'customName': 'Invalid charges', 'quantity': 1, 'itemDetails': {'charges': {'current': 5, 'max': 4}}}, status=400)
exported = api(f'/characters/{cid}/export')
imported = api('/characters/import', 'POST', exported, status=201)
copied = api(f'/characters/{cid}/copy', 'POST', {}, status=201)
for saved in [imported, copied]:
    assert any(item['equipment_id'] == 'enhanced:longsword:2' for item in saved['inventory'])
    saved_charm = next(item for item in saved['inventory'] if item['custom_name'] == '林间护符')
    assert json.loads(saved_charm['item_details_json'])['charges'] == {'current': 1, 'max': 4, 'recharge': ''}
assert api(f'/characters/{cid}')['gold'] == character['gold']
print('PASS: +2 longsword, Green Shield +1, spell save DC bonus, editing, charges, combat rolls, critical/versatile, reload, copy/export/import and unchanged currency')
