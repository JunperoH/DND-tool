"""Exercise the repairs through independent pages of the main UI, using disposable characters only."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from combat_navigation import show_effect_tools

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI

def api(path, method='GET', body=None):
    req = urllib.request.Request(API + path, method=method, data=None if body is None else json.dumps(body).encode(), headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req) as response:
        return json.load(response)

character = api('/characters', 'POST', {
    'name': 'Repair browser acceptance', 'race_id': 'human', 'class_id': 'barbarian', 'background_id': 'soldier', 'level': 2,
    'max_hp': 30, 'current_hp': 30, 'proficiency_bonus': 2,
    'ability_scores_json': json.dumps({'str':16,'dex':10,'con':10,'int':10,'wis':10,'cha':10}),
    '_classes': [{'class_id':'barbarian','level':2}], '_features': [{'feature_id':'reckless-attack','name':'Reckless Attack'}],
    '_inventory': [{'equipment_id':'longsword','quantity':1,'is_equipped':1}, {'equipment_id':'enhanced:shield:3','quantity':1,'is_equipped':1}],
})
cid = character['id']

def action(selection):
    current = api(f'/characters/{cid}')
    return api(f'/characters/{cid}/actions', 'POST', {'type':'resolveClassAction','expectedRevision':current['revision'],'requestId':str(uuid.uuid4()),'selection':selection})

try:
    action({'ability':'reckless-attack','firstAttack':True})
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
        page = browser.new_page(viewport={'width':1366,'height':900})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(f'{UI}/characters/{cid}?tab=combat', wait_until='networkidle')
        page.get_by_role('tab', name='战斗', exact=True).click()
        show_effect_tools(page)
        panel = page.get_by_test_id('manual-effects-controls')
        expect(panel).to_be_visible()
        panel.get_by_role('button', name='本回合结束：停止攻击优势', exact=True).click()
        expect(panel).to_contain_text('自己的攻击优势已结束')
        assert json.loads(api(f'/characters/{cid}')['combat_state_json'])['classState']['effects']['reckless']
        page.reload(wait_until='networkidle')
        page.get_by_role('tab', name='战斗', exact=True).click()
        show_effect_tools(page)
        expect(panel).to_contain_text('自己的攻击优势已结束')
        panel.get_by_role('button', name='确认新回合：结束鲁莽与闪避，准备首次攻击', exact=True).click()
        expect(panel).to_have_count(0)
        assert not json.loads(api(f'/characters/{cid}')['combat_state_json'])['classState']['effects']['reckless']
        page.get_by_test_id('character-tab-equipment').click()
        sword = next(i for i in character['inventory'] if i['equipment_id'] == 'longsword')
        row = page.get_by_test_id(f'inventory-row-{sword["id"]}')
        row.get_by_role('button', name='修改', exact=True).click()
        row.get_by_label('录入方式', exact=True).select_option('custom')
        row.get_by_label('基础装备（可选）', exact=True).select_option('shield')
        row.get_by_test_id('inventory-enhancement').fill('1')
        preview = row.get_by_test_id('inventory-ac-preview')
        expect(preview).to_contain_text('保存后角色 AC：13')
        expect(preview).to_contain_text('将卸下：')
        assert api(f'/characters/{cid}')['derived']['snapshot']['armorClass'] == 15
        row.get_by_test_id('save-inventory').click()
        expect(page.get_by_test_id('inventory-current-ac')).to_contain_text('13')
        page.reload(wait_until='networkidle')
        page.get_by_test_id('character-tab-equipment').click()
        expect(page.get_by_test_id('inventory-current-ac')).to_contain_text('13')
        saved = api(f'/characters/{cid}')
        assert sum(i['is_equipped'] for i in saved['inventory']) == 1
        other = browser.new_page()
        other.goto(f'{os.environ["OTHER_UI_BASE_URL"]}/characters/{cid}', wait_until='networkidle')
        other.get_by_test_id('character-tab-equipment').click()
        expect(other.get_by_test_id('inventory-current-ac')).to_contain_text('13')
        other.get_by_role('tab', name='战斗', exact=True).click()
        show_effect_tools(other)
        expect(other.get_by_test_id('manual-effects-controls')).to_have_count(0)
        other.close()
        page.set_viewport_size({'width':390,'height':844})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        assert not errors, errors
        browser.close()
    print('PASS repairs browser:', os.environ.get('UI_VERSION'), 'manual effects, persisted state, equipment preview/save, narrow layout')
finally:
    api(f'/characters/{cid}', 'DELETE')
