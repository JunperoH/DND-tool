from combat_navigation import ready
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

from tracked_fixture import tracked_creation_body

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
        '_spells': [{'spell_id':name,'is_prepared':1} for name in ['light','fireball','mage-armor']],
    })
    ids.append(character['id'])
    return character['id']


glamour = create('bard',14,['bardic-inspiration-d10','glamour--mantle-of-inspiration--lvl3','glamour--enthralling-performance--lvl3','glamour--mantle-of-majesty--lvl6','glamour--unbreakable-majesty--lvl14'])
def state(): return json.loads(api(f'/characters/{glamour}')['combat_state_json'])
def used(key): return json.loads(api(f'/characters/{glamour}')['feature_resources_json'])[f'rule:bard:{key}']['used']
try:
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        page=browser.new_page(viewport={'width':1440,'height':1000})
        errors=[]; page.on('pageerror',lambda error:errors.append(str(error)))
        api(f'/characters/{glamour}/actions','POST',{'type':'gainTempHp','amount':20})
        page.goto(f'{UI}/characters/{glamour}',wait_until='networkidle')
        grant=page.get_by_test_id('class-controls-mantle-of-inspiration')
        ready(grant.get_by_label('包括自己（现有临时生命 20）',exact=True)).check()
        ready(grant.get_by_label('其他目标（逗号分隔）',exact=True)).fill('队友')
        ready(grant.get_by_label('目标均在 60 尺内，我能看见它们，它们也能看见我',exact=True)).check()
        ready(grant.get_by_role('button',name='授予临时生命',exact=True)).dblclick()
        expect(ready(grant.get_by_role('status'), interact=False)).to_contain_text('11 临时生命')
        assert api(f'/characters/{glamour}')['temp_hp']==11 and used('bardic-inspiration')==1
        ally=page.get_by_test_id('glamour-move-target').filter(has_text='队友')
        ready(ally.get_by_role('checkbox')).check()
        ready(ally.get_by_role('button',name='立即用目标反应移动',exact=True)).click()
        expect(ally).to_have_count(0)
        assert state()['classState']['reactionUsed']==False
        myself=page.get_by_test_id('glamour-move-target').filter(has_text='状态验收')
        ready(myself.get_by_role('checkbox')).check()
        ready(myself.get_by_role('button',name='立即用目标反应移动',exact=True)).dblclick()
        expect(myself).to_have_count(0)
        assert state()['classState']['reactionUsed']
        page.reload(wait_until='networkidle')
        performance=page.get_by_test_id('class-controls-enthralling-performance')
        ready(performance.get_by_label('观众名单（逗号分隔）',exact=True)).fill('守卫，贵族')
        ready(performance.get_by_label('这些类人生物在 60 尺内，完整观看并听完至少 1 分钟表演',exact=True)).check()
        ready(performance.get_by_role('button',name='完成醉人表演',exact=True)).click()
        cards=page.get_by_test_id('enthralled-target')
        expect(cards).to_have_count(2)
        page.reload(wait_until='networkidle')
        ready(cards.filter(has_text='守卫').get_by_role('button',name='豁免失败',exact=True)).click()
        ready(cards.filter(has_text='贵族').get_by_role('button',name='豁免成功',exact=True)).click()
        expect(cards).to_have_count(1)
        presence=page.get_by_test_id('class-controls-unbreakable-majesty')
        ready(presence.get_by_role('button',name='开启绝对统御',exact=True)).click()
        ready(page.get_by_role('button',name='下一回合',exact=True)).click()
        ready(page.get_by_role('button',name='我的回合开始',exact=True)).click()
        command=page.get_by_test_id('class-controls-mantle-of-majesty')
        ready(command.get_by_label('命令目标',exact=True)).fill('守卫')
        ready(command.get_by_label('命令词',exact=True)).select_option('drop')
        expect(ready(command, interact=False)).to_contain_text('自动豁免失败')
        ready(command.get_by_label('目标可见且在 60 尺内；能提供言语成分；本回合尚未用附赠动作，也没有施放除单动作戏法外的其他法术',exact=True)).check()
        ready(command.get_by_role('button',name='开启统御光环并施放命令术',exact=True)).dblclick()
        effect=page.get_by_test_id('majesty-command')
        expect(ready(effect, interact=False)).to_contain_text('自动豁免失败')
        expect(ready(page.get_by_label('专注追踪',exact=True), interact=False)).to_have_value('feature:bard:mantle-of-majesty')
        assert used('mantle-of-majesty')==1
        assert json.loads(api(f'/characters/{glamour}')['spell_slots_used_json'])==[0,0,0]
        ready(page.get_by_role('button',name='全部',exact=True)).click()
        fireball=page.get_by_test_id('combat-action-spell:fireball')
        ready(fireball.get_by_test_id('quick-slot')).select_option('regular:3')
        expect(ready(fireball.get_by_test_id('quick-cast'), interact=False)).to_be_disabled()
        expect(ready(fireball, interact=False)).to_contain_text('本回合附赠动作施法')
        ready(command).scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts/'glamour-command-desktop.png'))
        page.reload(wait_until='networkidle')
        expect(ready(page.get_by_label('专注追踪',exact=True), interact=False)).to_have_value('feature:bard:mantle-of-majesty')
        ready(page.get_by_role('button',name='结束统御光环专注',exact=True)).click()
        expect(effect).to_have_count(1)
        expect(ready(page.get_by_label('专注追踪',exact=True), interact=False)).to_have_value('')
        ready(effect.get_by_role('button',name='目标已执行命令',exact=True)).click()
        expect(effect).to_have_count(0)
        ready(page.get_by_role('button',name='下一回合',exact=True)).click()
        ready(page.get_by_role('button',name='Switch to English',exact=True)).click()
        page.set_viewport_size({'width':390,'height':844})
        ward=page.get_by_test_id('unbreakable-effect')
        ready(ward.get_by_label('Creature trying to attack me',exact=True)).fill('Ogre')
        ready(ward.get_by_role('checkbox')).check()
        ready(ward.get_by_role('button',name='Record first attack · CHA save',exact=True)).click()
        attacker=page.get_by_test_id('unbreakable-attacker')
        ready(attacker.get_by_role('button',name='Save passed',exact=True)).click()
        expect(ready(attacker, interact=False)).to_contain_text('May attack you this turn')
        ready(page.get_by_role('button',name='Start my turn',exact=True)).click()
        target_save=page.get_by_test_id('glamour-target-save')
        ready(target_save.get_by_label('Target save modifier',exact=True)).fill('2')
        ready(target_save.get_by_label('Enter target physical dice',exact=True)).check()
        ready(target_save.get_by_label('First d20',exact=True)).fill('19')
        ready(target_save.get_by_label('Second d20',exact=True)).fill('3')
        ready(target_save.get_by_label('This is a save against my spell',exact=True)).check()
        ready(target_save.get_by_role('button',name='Resolve target save',exact=True)).click()
        expect(ready(target_save.get_by_role('status'), interact=False)).to_contain_text('5; disadvantage')
        ready(target_save).scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts/'glamour-save-mobile.png'))
        page.reload(wait_until='networkidle')
        expect(ready(target_save, interact=False)).to_be_visible()
        ready(page.get_by_role('button',name='Next turn',exact=True)).click()
        expect(target_save).to_have_count(0)
        assert not errors,errors
        browser.close()
    print('Glamour UI: inline temporary HP/target reactions, performance, automatic Command, concentration, spell gates, turn-based attacker saves and physical penalties in Chinese and English mobile passed')
finally:
    for id in ids: api(f'/characters/{id}','DELETE')
