from combat_navigation import ready
from tracked_fixture import action_dice, tracked_creation_body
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
    body = tracked_creation_body(path, method, body)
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
        ready(give.get_by_label('目标名称', exact=True)).fill('战士队友')
        ready(give.get_by_role('checkbox')).check()
        ready(give.get_by_test_id('resolve-class-action')).dblclick()
        card = page.get_by_test_id('inspiration-target')
        expect(card).to_have_count(1)
        assert used(bard) == 1 and not state(bard)['history']
        page.reload(wait_until='networkidle')
        ready(card.get_by_label('激励用途', exact=True)).select_option('attack')
        ready(card.get_by_label('原掷骰／治疗合计', exact=True)).fill('12')
        ready(card.get_by_label('目标选择现在使用，尚未宣布成败', exact=True)).check()
        with action_dice(page,7,field='roll'):
            ready(card.get_by_role('button', name='使用这颗激励骰', exact=True)).dblclick()
        expect(card).to_have_count(0)
        expect(ready(page.get_by_test_id('bard-effects').get_by_role('status'), interact=False)).to_contain_text('19')
        assert used(bard) == 1
        counter = page.get_by_test_id('class-controls-countercharm')
        ready(counter.get_by_role('checkbox')).check()
        ready(counter.get_by_test_id('resolve-class-action')).click()
        effect = page.get_by_test_id('countercharm-effect')
        expect(ready(effect, interact=False)).to_be_visible()
        ready(effect.get_by_role('button', name='掷自身豁免', exact=True)).click()
        expect(ready(page.get_by_test_id('bard-effects').get_by_role('status'), interact=False)).to_contain_text('反迷惑优势')
        assert state(bard)['history'][0]['mode'] == 'advantage'
        ready(effect.get_by_label('同时具有劣势', exact=True)).check()
        ready(effect.get_by_role('button', name='掷自身豁免', exact=True)).click()
        expect(ready(page.get_by_test_id('bard-effects').get_by_role('status'), interact=False)).to_contain_text('抵消')
        ready(effect.get_by_role('button', name='被噤声 · 结束', exact=True)).click()
        expect(effect).not_to_be_visible()
        api(f'/characters/{bard}/actions', 'POST', {'type':'takeDamage', 'amount':30})
        page.reload(wait_until='networkidle')
        ready(page.get_by_test_id('class-controls-song-of-rest').get_by_role('link', name='自身治疗在短休中结算', exact=True)).click()
        hit_dice=page.get_by_test_id('rest-controls').locator(':scope > details')
        if hit_dice.get_attribute('open') is None:
            hit_dice.locator(':scope > summary').click()
        hd = page.get_by_test_id('hit-dice-bard')
        with page.expect_response(lambda r:r.request.method=='POST' and r.request.post_data_json.get('type')=='spendHitDie') as die_response:
            ready(hd.get_by_role('button')).click()
        hit_die=die_response.value.request.post_data_json['roll']
        assert 1<=hit_die<=8
        expect(ready(hd, interact=False)).to_contain_text('5/6')
        ready(page.get_by_test_id('short-rest')).click()
        song = page.get_by_test_id('song-of-rest-self')
        ready(song.get_by_role('checkbox')).check()
        ready(page.get_by_test_id('confirm-rest')).dblclick()
        expect(page.get_by_test_id('rest-preview')).not_to_be_visible()
        healed_hp=api(f'/characters/{bard}')['current_hp']
        assert 1<=healed_hp-72-hit_die<=6 and used(bard)==0
        ally_song = page.get_by_test_id('class-controls-song-of-rest')
        ready(ally_song.get_by_label('友方目标名称', exact=True)).fill('牧师队友')
        ready(ally_song.get_by_role('checkbox')).check()
        with action_dice(page,3,field='roll'):
            ready(ally_song.get_by_role('button')).click()
        expect(ready(ally_song.get_by_role('status'), interact=False)).to_contain_text('额外恢复 3 HP')
        assert api(f'/characters/{bard}')['current_hp'] == healed_hp
        ready(page.get_by_test_id('class-controls-bardic-inspiration')).scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts / 'bard-actions-desktop.png'))
        page.goto(f'{UI}/characters/{lore}', wait_until='networkidle')
        cutting = page.get_by_test_id('class-controls-cutting-words')
        ready(cutting.get_by_label('目标名称', exact=True)).fill('兽人')
        ready(cutting.get_by_label('原掷骰合计', exact=True)).fill('18')
        ready(cutting.get_by_label('已掷原骰，但尚未宣布成败或造成伤害', exact=True)).check()
        ready(cutting.get_by_label('60 尺内可见目标能听见我，且不免疫魅惑', exact=True)).check()
        with action_dice(page,8,field='roll'):
            ready(cutting.get_by_test_id('resolve-class-action')).click()
        expect(ready(cutting.get_by_role('status'), interact=False)).to_contain_text('18 − 8 = 10')
        expect(ready(cutting.get_by_test_id('resolve-class-action'), interact=False)).to_be_disabled()
        assert state(lore)['classState']['reactionUsed']
        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        page.set_viewport_size({'width':390,'height':844})
        page.goto(f'{UI}/characters/{eloquence}', wait_until='networkidle')
        give = page.get_by_test_id('class-controls-bardic-inspiration')
        ready(give.get_by_label('Target name', exact=True)).fill('Ally')
        ready(give.get_by_role('checkbox')).check()
        ready(give.get_by_test_id('resolve-class-action')).click()
        card = page.get_by_test_id('inspiration-target')
        expect(card).to_have_count(1)
        ready(card.get_by_label('Original roll / healing total', exact=True)).fill('10')
        ready(card.get_by_label('Target chooses to use it before success/failure is announced', exact=True)).check()
        with action_dice(page,2,field='roll'):
            ready(card.get_by_role('button', name='Use this inspiration die', exact=True)).click()
        expect(ready(card.get_by_role('status'), interact=False)).to_contain_text('total 12')
        page.reload(wait_until='networkidle')
        expect(ready(card.get_by_role('status'), interact=False)).to_contain_text('total 12')
        ready(card).scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts / 'bard-inspiration-mobile.png'))
        ready(card.get_by_role('button', name='Failure · keep die', exact=True)).click()
        expect(ready(card.get_by_role('button', name='Use this inspiration die', exact=True), interact=False)).to_be_visible()
        assert state(eloquence)['classState']['bard']['grants'][0]['pending'] is None and used(eloquence) == 1
        page.goto(f'{UI}/characters/{valor}', wait_until='networkidle')
        give = page.get_by_test_id('class-controls-bardic-inspiration')
        ready(give.get_by_label('Target name', exact=True)).fill('Ally')
        ready(give.get_by_role('checkbox')).check()
        ready(give.get_by_test_id('resolve-class-action')).click()
        card = page.get_by_test_id('inspiration-target')
        ready(card.get_by_label('Inspiration use', exact=True)).select_option('ac')
        ready(card.get_by_label('Target current AC', exact=True)).fill('16')
        ready(card.get_by_label('Attack roll seen; hit/miss not determined yet', exact=True)).check()
        expect(ready(card.get_by_role('button', name='Use this inspiration die', exact=True), interact=False)).to_be_disabled()
        ready(card.get_by_label('Target spends its own reaction', exact=True)).check()
        ready(card.get_by_role('button', name='Use this inspiration die', exact=True)).click()
        expect(card).to_have_count(0)
        assert not state(valor)['classState']['reactionUsed']
        assert not errors, errors
        assert page.get_by_role('dialog').count() == 0
        browser.close()
    print('Bard browser: direct grant/use, refresh, double-click, Countercharm, rest healing, Lore, Eloquence and Valor in Chinese/English passed')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
