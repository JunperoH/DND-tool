"""Exercise V4 self saves with situational modifiers and offline ruling."""
import json
import os
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


API = os.environ['API_BASE_URL']
UI = os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5174' not in UI

fixture = {
    'name': 'V4 save modifier regression', 'race_id': 'human', 'class_id': 'warlock',
    'level': 1, 'max_hp': 8, 'current_hp': 8,
    'ability_scores_json': '{"str":10,"dex":14,"con":12,"int":10,"wis":10,"cha":14}',
    '_classes': [{'class_id': 'warlock', 'level': 1}],
}
request = urllib.request.Request(f'{API}/characters', data=json.dumps(fixture).encode(),
                                 headers={'Content-Type': 'application/json'})
with urllib.request.urlopen(request) as response:
    cid = json.load(response)['id']


def roll(page, trigger, modifier, mode='normal'):
    endpoint = f'{UI}/api/characters/{cid}/actions'
    with page.expect_response(lambda r: r.url == endpoint and r.request.method == 'POST') as result:
        trigger()
    response = result.value
    assert response.ok, response.text()
    selection = response.request.post_data_json['selection']
    assert selection['ability'] == 'roll-saving-throw' and selection['save'] == 'dex'
    assert selection['otherModifier'] == modifier
    assert 'dc' not in selection and 'rolls' not in selection
    state = json.loads(response.json()['combat_state_json'])
    history = state['history'][0]
    row = history['rows'][0]
    assert history['mode'] == mode and history['geniusSaveWindow']['dc'] is None
    assert len(row['dice']) == (1 if mode == 'normal' else 2)
    assert all(1 <= die <= 20 for die in row['dice'])
    assert row['bonus'] == 2 + modifier and history['total'] == max(row['dice']) + row['bonus']
    event = next(event for event in state['classState']['events'] if event['id'] == history['id'])
    assert event['summary'] == f'敏捷豁免 {history["total"]}'
    return history['total']


with sync_playwright() as pw:
    executable = next((str(path) for path in [
        Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),
        Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe'),
    ] if path.exists()), None)
    browser = pw.chromium.launch(headless=True, executable_path=executable)
    page = browser.new_page(viewport={'width': 1440, 'height': 1000})
    page.set_default_navigation_timeout(20000)
    page.set_default_timeout(6000)
    page.add_init_script("localStorage.setItem('dnd-language', 'zh')")
    page.goto(f'{UI}/characters/{cid}#tab=combat', wait_until='networkidle')

    popup = page.get_by_test_id('v3-save-popover')
    details = page.get_by_role('button', name='敏捷 豁免明细', exact=True)
    details.click()
    expect(popup).not_to_contain_text('DC')
    modifier = popup.get_by_role('textbox', name='其他调整', exact=True)
    submit = popup.get_by_role('button', name='掷骰', exact=True)
    modifier.fill('1.5')
    expect(submit).to_be_disabled()
    modifier.fill('-101')
    expect(submit).to_be_disabled()
    modifier.fill('+3')
    expect(popup.get_by_text('敏捷豁免 +5', exact=True)).to_be_visible()
    total = roll(page, submit.click, 3)
    expect(popup).to_be_hidden()
    expect(page.get_by_role('region', name='Notifications').get_by_text(f'敏捷豁免 · {total}', exact=True).first).to_be_visible()
    roll(page, lambda: page.keyboard.press('r'), 3)

    details.click()
    expect(modifier).to_have_value('')
    modifier.fill('-4')
    roll(page, lambda: modifier.press('Enter'), -4)
    expect(popup).to_be_hidden()
    roll(page, lambda: page.keyboard.press('2'), 0)

    page.get_by_role('button', name='高级豁免', exact=True).click()
    advanced = page.get_by_test_id('saving-throws')
    expect(advanced.get_by_text('已知 DC（可留空）', exact=True)).to_have_count(0)
    advanced.get_by_test_id('save-options').get_by_role('combobox').first.select_option('advantage')
    advanced_modifier = advanced.get_by_role('textbox', name='其他调整', exact=True)
    advanced_modifier.fill('-2')
    roll(page, advanced.get_by_test_id('roll-saving-throw').click, -2, 'advantage')
    expect(advanced_modifier).to_have_value('')
    browser.close()

print('PASS V4 saving throw modifiers, shortcuts, and offline ruling')
