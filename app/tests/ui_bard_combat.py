"""Monk actions resolve without opening the rules dialog, on isolated characters."""
import json
import os
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)

def api(path, method='GET', body=None):
    data = None if body is None else json.dumps(body).encode()
    with urllib.request.urlopen(urllib.request.Request(API + path, data=data, method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

ids = []
def create(class_id, level, features):
    character = api('/characters', 'POST', {
        'name': '状态验收', 'race_id': 'human', 'class_id': class_id, 'level': level, 'max_hp': 100, 'current_hp': 100,
        'ability_scores_json': '{"str":14,"dex":18,"con":14,"int":10,"wis":16,"cha":18}',
        '_classes': [{'class_id': class_id, 'level': level}], '_features': [{'feature_id': feature, 'name': feature} for feature in features],
        '_inventory': [{'equipment_id': 'quarterstaff', 'quantity': 1}],
    })
    ids.append(character['id'])
    return character['id']

bard = create('bard', 6, ['bardic-inspiration-d8', 'font-of-inspiration', 'song-of-rest-d6', 'countercharm'])
lore = create('bard', 14, ['bardic-inspiration-d10', 'cutting-words', 'peerless-skill'])
eloquence = create('bard', 6, ['bardic-inspiration-d8', 'eloquence--unfailing-inspiration--lvl6'])
valor = create('bard', 5, ['bardic-inspiration-d8', 'valor--combat-inspiration--lvl3'])
def state(id):
    return json.loads(api(f'/characters/{id}')['combat_state_json'])
def used(id):
    return json.loads(api(f'/characters/{id}')['feature_resources_json'])['rule:bard:bardic-inspiration']['used']
try:
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(f'{UI}/characters/{bard}', wait_until='networkidle')
        give = page.get_by_test_id('class-controls-bardic-inspiration')
        give.get_by_label('目标名称', exact=True).fill('战士队友')
        give.get_by_role('checkbox').check()
        give.get_by_test_id('resolve-class-action').dblclick()
        card = page.get_by_test_id('inspiration-target')
        expect(card).to_have_count(1)
        assert used(bard) == 1 and not state(bard)['history']
        page.reload(wait_until='networkidle')
        card.get_by_label('激励用途', exact=True).select_option('attack')
        card.get_by_label('原掷骰／治疗合计', exact=True).fill('12')
        card.get_by_label('使用实体激励骰', exact=True).check()
        card.get_by_label('激励骰点', exact=True).fill('7')
        card.get_by_label('目标选择现在使用，尚未宣布成败', exact=True).check()
        card.get_by_role('button', name='使用这颗激励骰', exact=True).dblclick()
        expect(card).to_have_count(0)
        expect(page.get_by_test_id('bard-effects').get_by_role('status')).to_contain_text('19')
        assert used(bard) == 1
        counter = page.get_by_test_id('class-controls-countercharm')
        counter.get_by_role('checkbox').check()
        counter.get_by_test_id('resolve-class-action').click()
        effect = page.get_by_test_id('countercharm-effect')
        expect(effect).to_be_visible()
        effect.get_by_role('button', name='掷自身豁免', exact=True).click()
        expect(page.get_by_test_id('bard-effects').get_by_role('status')).to_contain_text('反迷惑优势')
        assert state(bard)['history'][0]['mode'] == 'advantage'
        effect.get_by_label('同时具有劣势', exact=True).check()
        effect.get_by_role('button', name='掷自身豁免', exact=True).click()
        expect(page.get_by_test_id('bard-effects').get_by_role('status')).to_contain_text('抵消')
        effect.get_by_role('button', name='被噤声 · 结束', exact=True).click()
        expect(effect).not_to_be_visible()
        api(f'/characters/{bard}/actions', 'POST', {'type':'takeDamage', 'amount':30})
        page.reload(wait_until='networkidle')
        page.get_by_test_id('class-controls-song-of-rest').get_by_role('link', name='自身治疗在短休中结算', exact=True).click()
        hd = page.get_by_test_id('hit-dice-bard')
        hd.get_by_role('spinbutton').fill('4')
        hd.get_by_role('button').click()
        expect(hd).to_contain_text('5/6')
        page.get_by_test_id('short-rest').click()
        song = page.get_by_test_id('song-of-rest-self')
        song.get_by_role('checkbox').check()
        song.get_by_role('spinbutton').fill('6')
        page.get_by_test_id('confirm-rest').dblclick()
        expect(page.get_by_test_id('rest-preview')).not_to_be_visible()
        assert api(f'/characters/{bard}')['current_hp'] == 82 and used(bard) == 0
        ally_song = page.get_by_test_id('class-controls-song-of-rest')
        ally_song.get_by_label('友方目标名称', exact=True).fill('牧师队友')
        ally_song.get_by_role('spinbutton').fill('3')
        ally_song.get_by_role('checkbox').check()
        ally_song.get_by_role('button').click()
        expect(ally_song.get_by_role('status')).to_contain_text('额外恢复 3 HP')
        assert api(f'/characters/{bard}')['current_hp'] == 82
        page.get_by_test_id('class-controls-bardic-inspiration').scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts / 'bard-actions-desktop.png'))
        page.goto(f'{UI}/characters/{lore}', wait_until='networkidle')
        cutting = page.get_by_test_id('class-controls-cutting-words')
        cutting.get_by_label('目标名称', exact=True).fill('兽人')
        cutting.get_by_label('原掷骰合计', exact=True).fill('18')
        cutting.get_by_label('使用实体激励骰', exact=True).check()
        cutting.get_by_label('激励骰点', exact=True).fill('8')
        cutting.get_by_label('已掷原骰，但尚未宣布成败或造成伤害', exact=True).check()
        cutting.get_by_label('60 尺内可见目标能听见我，且不免疫魅惑', exact=True).check()
        cutting.get_by_test_id('resolve-class-action').click()
        expect(cutting.get_by_role('status')).to_contain_text('18 − 8 = 10')
        expect(cutting.get_by_test_id('resolve-class-action')).to_be_disabled()
        assert state(lore)['classState']['reactionUsed']
        page.get_by_role('button', name='Switch to English', exact=True).click()
        page.set_viewport_size({'width':390,'height':844})
        page.goto(f'{UI}/characters/{eloquence}', wait_until='networkidle')
        give = page.get_by_test_id('class-controls-bardic-inspiration')
        give.get_by_label('Target name', exact=True).fill('Ally')
        give.get_by_role('checkbox').check()
        give.get_by_test_id('resolve-class-action').click()
        card = page.get_by_test_id('inspiration-target')
        expect(card).to_have_count(1)
        card.get_by_label('Original roll / healing total', exact=True).fill('10')
        card.get_by_label('Use physical inspiration die', exact=True).check()
        card.get_by_label('Inspiration die result', exact=True).fill('2')
        card.get_by_label('Target chooses to use it before success/failure is announced', exact=True).check()
        card.get_by_role('button', name='Use this inspiration die', exact=True).click()
        expect(card.get_by_role('status')).to_contain_text('total 12')
        page.reload(wait_until='networkidle')
        expect(card.get_by_role('status')).to_contain_text('total 12')
        card.scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts / 'bard-inspiration-mobile.png'))
        card.get_by_role('button', name='Failure · keep die', exact=True).click()
        expect(card.get_by_role('button', name='Use this inspiration die', exact=True)).to_be_visible()
        assert state(eloquence)['classState']['bard']['grants'][0]['pending'] is None and used(eloquence) == 1
        page.goto(f'{UI}/characters/{valor}', wait_until='networkidle')
        give = page.get_by_test_id('class-controls-bardic-inspiration')
        give.get_by_label('Target name', exact=True).fill('Ally')
        give.get_by_role('checkbox').check()
        give.get_by_test_id('resolve-class-action').click()
        card = page.get_by_test_id('inspiration-target')
        card.get_by_label('Inspiration use', exact=True).select_option('ac')
        card.get_by_label('Target current AC', exact=True).fill('16')
        card.get_by_label('Attack roll seen; hit/miss not determined yet', exact=True).check()
        expect(card.get_by_role('button', name='Use this inspiration die', exact=True)).to_be_disabled()
        card.get_by_label('Target spends its own reaction', exact=True).check()
        card.get_by_role('button', name='Use this inspiration die', exact=True).click()
        expect(card).to_have_count(0)
        assert not state(valor)['classState']['reactionUsed']
        assert not errors, errors
        assert page.get_by_role('dialog').count() == 0
        browser.close()
    print('Bard browser: direct grant/use, refresh, double-click, Countercharm, rest healing, Lore, Eloquence and Valor in Chinese/English passed')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
