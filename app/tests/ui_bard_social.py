from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Bard speech and disguise actions resolve inline, on isolated characters."""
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
        'spell_slots_total_json': '[4,3,3]', 'spell_slots_used_json': '[0,0,0]',
        '_classes': [{'class_id': class_id, 'level': level}], '_features': [{'feature_id': feature, 'name': feature} for feature in features],
        '_inventory': [{'equipment_id': 'quarterstaff', 'quantity': 1}],
    })
    ids.append(character['id'])
    return character['id']


eloquence = create('bard', 6, ['eloquence--silver-tongue--lvl3', 'eloquence--universal-speech--lvl6', 'jack-of-all-trades'])
whispers = create('bard', 14, ['whispers--words-of-terror--lvl3', 'whispers--mantle-of-whispers--lvl6', 'whispers--shadow-lore--lvl14'])
def social(id): return json.loads(api(f'/characters/{id}')['combat_state_json'])['classState']['bard']['social']
def used(id, key): return json.loads(api(f'/characters/{id}')['feature_resources_json'])[f'rule:bard:{key}']['used']

try:
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width':1440,'height':1000})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(f'{UI}/characters/{eloquence}', wait_until='networkidle')
        check = page.get_by_test_id('class-controls-silver-tongue')
        ready(check.get_by_label('录入实体 d20', exact=True)).check()
        ready(check.get_by_label('第一颗 d20', exact=True)).fill('2')
        ready(check.get_by_role('button', name='结算检定', exact=True)).click()
        expect(ready(check.get_by_role('status'), interact=False)).to_contain_text('2 → 10')
        speech = page.get_by_test_id('class-controls-universal-speech')
        ready(speech.get_by_label('目标名单（逗号分隔）', exact=True)).fill('巨人，妖精')
        ready(speech.get_by_role('checkbox')).check()
        ready(speech.get_by_role('button', name='使用统一言说', exact=True)).dblclick()
        expect(ready(speech.get_by_role('status'), interact=False)).to_contain_text('每日免费')
        assert used(eloquence, 'universal-speech') == 1
        effects = page.get_by_test_id('bard-social-effects')
        expect(ready(effects, interact=False)).to_contain_text('巨人, 妖精')
        page.reload(wait_until='networkidle')
        ready(speech.get_by_label('目标名单（逗号分隔）', exact=True)).fill('幽灵')
        ready(speech.get_by_label('使用次数或法术位', exact=True)).select_option('regular:1')
        ready(speech.get_by_role('checkbox')).check()
        ready(speech.get_by_role('button', name='使用统一言说', exact=True)).click()
        expect(ready(effects, interact=False)).to_contain_text('幽灵')
        assert json.loads(api(f'/characters/{eloquence}')['spell_slots_used_json'])[0] == 1
        assert len(social(eloquence)['speech']) == 2
        ready(speech).scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts / 'bard-speech-desktop.png'))
        page.goto(f'{UI}/characters/{whispers}', wait_until='networkidle')
        terror = page.get_by_test_id('class-controls-words-of-terror')
        ready(terror.get_by_label('目标名称', exact=True)).fill('守卫')
        ready(terror.get_by_label('恐惧来源生物', exact=True)).fill('红龙')
        ready(terror.get_by_role('checkbox')).check()
        ready(terror.get_by_role('button', name='结束交谈并施加恐惧', exact=True)).click()
        fear = page.get_by_test_id('bard-influence-terror')
        expect(ready(fear, interact=False)).to_contain_text('待感知豁免')
        page.reload(wait_until='networkidle')
        ready(fear.get_by_role('button', name='豁免失败', exact=True)).click()
        expect(ready(fear, interact=False)).to_contain_text('已生效')
        ready(fear.get_by_role('button', name='目击盟友被攻击或受伤 · 结束', exact=True)).click()
        expect(fear).to_have_count(0)
        capture = page.get_by_test_id('class-controls-mantle-of-whispers')
        ready(capture.get_by_label('死者姓名', exact=True)).fill('队长')
        ready(capture.get_by_role('checkbox')).check()
        ready(capture.get_by_role('button', name='以反应捕获影子', exact=True)).dblclick()
        expect(ready(effects, interact=False)).to_contain_text('保留的影子')
        assert used(whispers, 'mantle-of-whispers') == 1 and len(social(whispers)['shadows']) == 1
        api(f'/characters/{whispers}/actions', 'POST', {'type':'shortRest'})
        page.reload(wait_until='networkidle')
        expect(ready(effects, interact=False)).to_contain_text('队长')
        expect(ready(capture, interact=False)).to_contain_text('捕获次数 1/1')
        ready(effects.get_by_role('button', name='以动作化身 · 队长', exact=True)).dblclick()
        disguise = page.get_by_test_id('whisper-disguise')
        expect(ready(disguise, interact=False)).to_contain_text('当前伪装')
        assert not social(whispers)['shadows']
        page.reload(wait_until='networkidle')
        ready(disguise.get_by_label('录入实体 d20', exact=True)).check()
        ready(disguise.get_by_label('第一颗 d20', exact=True)).fill('4')
        ready(disguise.get_by_label('观察者洞察合计（可稍后比较）', exact=True)).fill('1')
        ready(disguise.get_by_role('button', name='结算检定', exact=True)).click()
        expect(ready(disguise.get_by_role('status'), interact=False)).to_contain_text('含伪装 +5')
        expect(ready(disguise.get_by_role('status'), interact=False)).to_contain_text('未看穿')
        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        page.set_viewport_size({'width':390,'height':844})
        lore = page.get_by_test_id('class-controls-shadow-lore')
        ready(lore.get_by_label('Target name', exact=True)).fill('King')
        ready(lore.get_by_label('Target is within 30 ft', exact=True)).check()
        ready(lore.get_by_role('button', name='Use Shadow Lore', exact=True)).click()
        charm = page.get_by_test_id('bard-influence-lore')
        expect(ready(charm, interact=False)).to_contain_text('WIS save pending')
        page.reload(wait_until='networkidle')
        ready(charm.get_by_role('button', name='Save failed', exact=True)).click()
        expect(ready(charm, interact=False)).to_contain_text('effect active')
        ready(effects).scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts / 'bard-whispers-mobile.png'))
        api(f'/characters/{whispers}/actions', 'POST', {'type':'shortRest'})
        page.reload(wait_until='networkidle')
        expect(disguise).to_have_count(0)
        expect(ready(charm, interact=False)).to_contain_text('420 min')
        expect(ready(lore, interact=False)).to_contain_text('Uses 0/1')
        ready(charm.get_by_role('button', name='Our party attacked, harmed or forced a save · end', exact=True)).click()
        expect(charm).to_have_count(0)
        assert not errors, errors
        browser.close()
    print('Bard social UI: inline checks, free/paid speech, target saves, capture/rest/disguise, physical contest, persistent charm, Chinese desktop and English mobile passed')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')

