"""Resolve attack, save, and ongoing spell damage in the V4 cast drawer."""
import json
import os
import urllib.request
import uuid
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


API = os.environ['API_BASE_URL']
UI = os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI and ':5174' not in UI


def api(path, body=None):
    request = urllib.request.Request(
        API + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers={'Content-Type': 'application/json'},
    )
    with urllib.request.urlopen(request) as response:
        return json.load(response)


def caster(class_id, spells):
    return api('/characters', {
        'name': f'V4 spell damage regression ({class_id})', 'race_id': 'human', 'class_id': class_id,
        'level': 5, 'max_hp': 35, 'current_hp': 35,
        'ability_scores_json': '{"str":10,"dex":14,"con":14,"int":10,"wis":16,"cha":16}',
        '_classes': [{'class_id': class_id, 'level': 5}],
        '_spells': [{'spell_id': spell, 'spellcasting_source': class_id, 'is_prepared': 1} for spell in spells],
    })['id']


def cast(page, spell_id, slot=None, damage_dice=None):
    def pin_rolls(route):
        payload = route.request.post_data_json
        selection = payload.get('selection', {})
        if selection.get('ability') == 'spell-roll-attack':
            assert 'rolls' not in selection
            selection['rolls'] = [12]
        elif selection.get('ability') == 'spell-roll-damage':
            assert 'rolls' not in selection
            selection['rolls'] = [damage_dice]
        route.continue_(post_data=json.dumps(payload))

    page.unroute('**/api/characters/*/actions')
    if damage_dice:
        page.route('**/api/characters/*/actions', pin_rolls)

    page.get_by_role('textbox', name='搜索行动与法术').fill(spell_id.replace('-', ' '))
    page.get_by_test_id(f'open-spell-spell:{spell_id}').click()
    row = page.get_by_test_id(f'combat-action-spell:{spell_id}')
    if slot:
        row.get_by_test_id('quick-slot').select_option(f'regular:{slot}' if isinstance(slot, int) else slot)
        row.get_by_test_id('quick-cast').click()
    else:
        row.get_by_test_id('quick-cast-cantrip').click()
    return page.get_by_test_id('spell-cast-dialog').get_by_test_id('exact-cast-record')


def attack(record, index, total):
    instance = record.get_by_test_id(f'spell-roll-instance-{index}')
    instance.get_by_test_id('spell-roll-attack').click()
    instance.get_by_test_id('spell-outcome-hit').click()
    instance.get_by_test_id('spell-roll-damage').click()
    expect(instance.get_by_test_id('spell-damage-total')).to_have_text(str(total))


def apply_save_damage(target, base, total, source_name='本次第 1 组伤害'):
    expect(target.get_by_test_id('spell-save-open-damage')).to_be_visible(timeout=2000)
    target.get_by_test_id('spell-save-open-damage').click()
    damage = target.get_by_test_id('spell-save-damage-input')
    source = damage.get_by_role('combobox', name='伤害来源', exact=True)
    expect(source.locator('option:checked')).to_have_text(f'{source_name} · {base}')
    damage.get_by_role('checkbox', name='确认伤害属于本次豁免，输入方式符合目标规则').check()
    damage.get_by_test_id('spell-save-record-damage').click()
    expect(target.get_by_test_id('spell-target-damage').locator('strong')).to_have_text(str(total))


def roll_phase(record, index, formula, stage=None):
    instance = record.get_by_test_id(f'spell-stage-instance-{index}')
    if stage:
        instance.get_by_test_id('spell-damage-stage').select_option(stage)
    expect(instance.get_by_test_id('spell-stage-formula')).to_have_text(formula)
    expect(instance.get_by_test_id('spell-stage-roll')).to_be_disabled()
    instance.get_by_test_id('spell-stage-confirm').check()
    instance.get_by_test_id('spell-stage-roll').click()
    total = instance.get_by_test_id('spell-damage-total')
    expect(total).to_be_visible()
    return int(total.inner_text())


with sync_playwright() as pw:
    executable = next((str(path) for path in [
        Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),
        Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe'),
    ] if path.exists()), None)
    browser = pw.chromium.launch(headless=True, executable_path=executable)
    page = browser.new_page(viewport={'width': 1440, 'height': 1000})
    page.set_default_timeout(6000)
    page.set_default_navigation_timeout(20000)
    page.add_init_script("localStorage.setItem('dnd-language', 'zh')")

    cid = caster('warlock', ['arms-of-hadar', 'mage-hand'])
    page.goto(f'{UI}/characters/{cid}#tab=combat', wait_until='networkidle')
    record = cast(page, 'arms-of-hadar', slot='pact', damage_dice=[2, 3, 4, 5])
    target = record.get_by_test_id('spell-save-target-0')
    target.get_by_test_id('quick-target-save-failed').click()
    expect(target.get_by_test_id('spell-target-last-save')).to_contain_text('豁免失败')
    shared = record.locator('[data-testid="spell-save-target-0"] + [data-testid="spell-shared-damage"]')
    expect(shared.get_by_test_id('spell-roll-damage')).to_be_in_viewport(timeout=2000)
    expect(record.get_by_test_id('spell-roll-damage')).to_have_count(1)
    shared.get_by_test_id('spell-roll-damage').click()
    expect(shared.get_by_test_id('spell-damage-total')).to_have_text('14')
    apply_save_damage(target, 14, 14)

    record.get_by_text('添加其他受影响目标', exact=True).click()
    record.get_by_role('textbox', name='新目标姓名').fill('第二个目标')
    record.get_by_role('checkbox', name='目标符合本次法术条件，不追加超魔').check()
    record.get_by_role('button', name='添加目标记录', exact=True).click()
    other = record.get_by_test_id('spell-save-target-1')
    other.get_by_test_id('quick-target-save-passed').click()
    expect(record.get_by_test_id('spell-roll-damage')).to_have_count(0)
    apply_save_damage(other, 14, 7)
    saved = api(f'/characters/{cid}')
    assert saved['pact_slots_used'] == 1
    combat = json.loads(saved['combat_state_json'])['classState']
    assert len(combat['spellCasts']) == 1
    source_id = combat['spellRolls'][0]['instances'][0]['damage']['id']
    assert [entry['saves'][-1]['damage']['sourceRoll']['id'] for entry in combat['spellSaves'][0]['targets']] == [source_id, source_id]
    cast_id = combat['spellCasts'][0]['id']

    # More recent casts can age out the receipt while its damage and targets remain open.
    for _ in range(20):
        saved = api(f'/characters/{cid}/actions', {'type': 'resolveClassAction', 'expectedRevision': saved['revision'],
                    'requestId': str(uuid.uuid4()), 'selection': {'ability': 'cast-spell', 'spellId': 'mage-hand'}})
    assert all(cast['id'] != cast_id for cast in json.loads(saved['combat_state_json'])['classState']['spellCasts'])
    page.reload(wait_until='networkidle')
    page.get_by_role('tab', name='战报', exact=True).click()
    page.get_by_test_id('toggle-combat-history').click()
    page.get_by_test_id('combat-history').get_by_role('button', name='施法', exact=True).click()
    page.get_by_role('button', name='施法记录 · 哈达之臂', exact=True).click()
    expect(record).to_have_attribute('data-cast-id', cast_id)
    expect(record.get_by_test_id('spell-damage-total')).to_have_text('14')
    expect(record.get_by_role('button', name='关闭本次掷骰记录', exact=True)).to_be_enabled()

    cid = caster('sorcerer', ['fire-bolt', 'scorching-ray', 'fireball', 'magic-missile', 'poison-spray'])
    page.goto(f'{UI}/characters/{cid}#tab=combat', wait_until='networkidle')
    record = cast(page, 'fire-bolt', damage_dice=[3, 6])
    attack(record, 0, 9)
    page.get_by_role('button', name='关闭工作区', exact=True).click()
    record = cast(page, 'scorching-ray', slot=2, damage_dice=[3, 4])
    expect(record.get_by_test_id('spell-roll-attack')).to_have_count(3)
    attack(record, 0, 7)
    attack(record, 1, 7)
    page.get_by_role('button', name='关闭工作区', exact=True).click()

    record = cast(page, 'fireball', slot=3, damage_dice=[4] * 8)
    expect(record.get_by_test_id('spell-roll-damage')).to_be_visible(timeout=2000)
    record.get_by_test_id('spell-roll-damage').click()
    expect(record.get_by_test_id('spell-damage-total')).to_have_text('32')
    target = record.get_by_test_id('spell-save-target-0')
    target.get_by_test_id('quick-target-save-passed').click()
    apply_save_damage(target, 32, 16)
    page.get_by_role('button', name='关闭工作区', exact=True).click()

    record = cast(page, 'poison-spray')
    target = record.get_by_test_id('spell-save-target-0')
    target.get_by_test_id('quick-target-save-passed').click()
    expect(target).to_contain_text('目标不受伤害')
    expect(target.get_by_test_id('spell-save-open-damage')).to_have_count(0)
    page.get_by_role('button', name='关闭工作区', exact=True).click()

    record = cast(page, 'magic-missile', slot=1)
    expect(record.get_by_test_id('spell-manual-instance-0')).to_have_count(0)
    record.get_by_test_id('missile-name-0').fill('第一目标')
    record.get_by_test_id('missile-count-0').fill('2')
    record.get_by_test_id('missile-add-target').click()
    record.get_by_test_id('missile-name-1').fill('第二目标')
    record.get_by_test_id('missile-targets-confirm').check()
    record.get_by_test_id('missile-roll').click()
    expect(record.get_by_test_id('missile-die-result')).to_be_visible()
    saved = api(f'/characters/{cid}')
    assert json.loads(saved['spell_slots_used_json'])[:3] == [1, 1, 1]
    missiles = next(roll['surgeMissiles'] for roll in json.loads(saved['combat_state_json'])['classState']['spellRolls']
                    if roll['cast']['spellId'] == 'magic-missile')
    assert not missiles['manual'] and 1 <= missiles['roll'] <= 4
    assert [target['base'] for target in missiles['targets']] == [2 * (missiles['roll'] + 1), missiles['roll'] + 1]

    cid = caster('warlock', ['hunger-of-hadar'])
    page.goto(f'{UI}/characters/{cid}#tab=combat', wait_until='networkidle')
    record = cast(page, 'hunger-of-hadar', slot='pact')
    target = record.get_by_test_id('spell-save-target-0')
    target.get_by_test_id('quick-target-save-failed').click()
    roll_phase(record, 0, '2d6 寒冷', 'start')
    target.get_by_test_id('spell-save-open-damage').click()
    damage = target.get_by_test_id('spell-save-damage-input')
    expect(damage.get_by_test_id('spell-save-damage-source')).to_have_count(0)
    expect(damage).to_contain_text('先在本次施法里掷出对应阶段的伤害')
    record.get_by_test_id('spell-manual-next').click()
    acid = roll_phase(record, 1, '2d6 强酸', 'end')
    source = damage.get_by_test_id('spell-save-damage-source')
    expect(source.locator('option')).to_have_count(2)
    expect(source).not_to_contain_text('寒冷')
    source.select_option(index=1)
    damage.get_by_role('checkbox', name='确认伤害属于本次豁免，输入方式符合目标规则').check()
    damage.get_by_test_id('spell-save-record-damage').click()
    expect(target.get_by_test_id('spell-target-damage').locator('strong')).to_have_text(str(acid))
    assert api(f'/characters/{cid}')['pact_slots_used'] == 1

    cid = caster('druid', ['moonbeam'])
    page.set_viewport_size({'width': 390, 'height': 844})
    page.goto(f'{UI}/characters/{cid}#tab=combat', wait_until='networkidle')
    record = cast(page, 'moonbeam', slot=2)
    target = record.get_by_test_id('spell-save-target-0')
    target.get_by_test_id('quick-target-save-failed').click()
    shared = record.locator('[data-testid="spell-save-target-0"] + [data-testid="spell-shared-damage"]')
    expect(shared.get_by_test_id('spell-stage-instance-0')).to_be_visible()
    first = roll_phase(record, 0, '2d10 光耀')
    apply_save_damage(target, first, first, '进入月华或在其中开始回合')
    record.get_by_test_id('spell-manual-next').click()
    second = roll_phase(record, 1, '2d10 光耀')
    saved = api(f'/characters/{cid}')
    assert json.loads(saved['spell_slots_used_json'])[:2] == [0, 1]
    session = json.loads(saved['combat_state_json'])['classState']['spellRolls'][0]
    assert [instance['damage']['total'] for instance in session['instances']] == [first, second]
    assert all(len(instance['damage']['parts'][0]['dice']) == 2 and not instance['damage']['manual'] for instance in session['instances'])
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    browser.close()

print('PASS V4 attack, shared save damage, split missiles, stage-specific saves and ongoing damage')
