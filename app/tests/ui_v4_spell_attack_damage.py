"""Resolve three Eldritch Blast beams from the V4 cast drawer."""
import json
import os
import urllib.request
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


character = api('/characters', {
    'name': 'V4 Eldritch Blast regression', 'race_id': 'human', 'class_id': 'warlock', 'level': 11,
    'max_hp': 55, 'current_hp': 55,
    'ability_scores_json': '{"str":10,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',
    '_classes': [{'class_id': 'warlock', 'level': 11}],
    '_spells': [{'spell_id': 'eldritch-blast', 'spellcasting_source': 'warlock', 'is_prepared': 1}],
})
cid = character['id']


def fix_test_rolls(route):
    payload = route.request.post_data_json
    selection = payload.get('selection', {})
    # Pin the test dice after verifying that the browser asked the server to roll them.
    if selection.get('ability') == 'spell-roll-attack':
        assert 'rolls' not in selection
        selection['rolls'] = [[12], [1], [20]][selection['index']]
    elif selection.get('ability') == 'spell-roll-damage':
        assert 'rolls' not in selection
        selection['rolls'] = {0: [[6]], 2: [[3, 7]]}[selection['index']]
    route.continue_(post_data=json.dumps(payload))


with sync_playwright() as pw:
    executable = next((str(path) for path in [
        Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),
        Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe'),
    ] if path.exists()), None)
    browser = pw.chromium.launch(headless=True, executable_path=executable)
    page = browser.new_page(viewport={'width': 1440, 'height': 1000})
    page.set_default_timeout(6000)
    page.route(f'**/api/characters/{cid}/actions', fix_test_rolls)
    page.goto(f'{UI}/characters/{cid}#tab=combat', wait_until='networkidle')
    page.get_by_test_id('open-spell-spell:eldritch-blast').click()
    page.get_by_test_id('quick-cast-cantrip').click()

    record = page.get_by_test_id('spell-cast-dialog').get_by_test_id('exact-cast-record')
    beams = [record.get_by_test_id(f'spell-roll-instance-{index}') for index in range(3)]
    expect(record.get_by_test_id('spell-roll-damage')).to_have_count(0)

    beams[0].get_by_test_id('spell-roll-attack').click()
    beams[0].get_by_test_id('spell-outcome-hit').click()
    expect(beams[0].get_by_test_id('spell-roll-damage')).to_be_enabled(timeout=2000)
    expect(beams[0].get_by_test_id('spell-roll-damage')).to_have_text('掷第 1 击伤害')
    expect(record.get_by_test_id('spell-roll-damage')).to_have_count(1)
    beams[0].get_by_test_id('spell-roll-damage').click()
    expect(beams[0].get_by_test_id('spell-damage-total')).to_have_text('6')

    beams[1].get_by_test_id('spell-roll-attack').click()
    expect(beams[1]).to_contain_text('未命中')
    expect(beams[1].get_by_test_id('spell-roll-damage')).to_have_count(0)

    beams[2].get_by_test_id('spell-roll-attack').click()
    expect(beams[2]).to_contain_text('暴击')
    expect(beams[2].get_by_test_id('spell-roll-damage')).to_be_enabled()
    expect(beams[2].get_by_test_id('spell-roll-damage')).to_have_text('掷第 3 击伤害')
    beams[2].get_by_test_id('spell-roll-damage').click()
    expect(beams[2].get_by_test_id('spell-damage-total')).to_have_text('10')
    expect(beams[0].get_by_test_id('spell-damage-total')).to_have_text('6')

    state = json.loads(api(f'/characters/{cid}')['combat_state_json'])['classState']
    assert len(state['spellCasts']) == 1
    instances = state['spellRolls'][0]['instances']
    assert [instance['outcome'] for instance in instances] == ['hit', 'miss', 'critical']
    assert [instance['damage']['total'] if instance['damage'] else None for instance in instances] == [6, None, 10]

    page.reload(wait_until='networkidle')
    page.get_by_role('tab', name='战报', exact=True).click()
    page.get_by_test_id('toggle-combat-history').click()
    page.get_by_test_id('combat-history').get_by_role('button', name='施法', exact=True).click()
    page.get_by_role('button', name='施法记录 · 魔能爆', exact=True).click()
    expect(beams[0].get_by_test_id('spell-damage-total')).to_have_text('6')
    expect(beams[1].get_by_test_id('spell-damage-total')).to_have_count(0)
    expect(beams[2].get_by_test_id('spell-damage-total')).to_have_text('10')
    browser.close()

print('PASS V4 Eldritch Blast damage appears for each hit in its own beam')
