"""Creation bard actions and independent companions resolve inline on isolated characters."""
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
        'spell_slots_total_json': '[4,3,3]', 'spell_slots_used_json': '[0,0,0]',
        '_classes': [{'class_id': class_id, 'level': level}], '_features': [{'feature_id': feature, 'name': feature} for feature in features],
        '_inventory': [{'equipment_id': 'quarterstaff', 'quantity': 1}],
        '_spells': [{'spell_id':name,'is_prepared':1} for name in ['light','fireball','mage-armor']],
    })
    ids.append(character['id'])
    return character['id']

bard=create('bard',14,['bardic-inspiration-d10','creation--mote-of-potential--lvl3','creation--performance-of-creation--lvl3','creation--animating-performance--lvl6','creation--creative-crescendo--lvl14'])
def record(): return api(f'/characters/{bard}')
def state(): return json.loads(record()['combat_state_json'])
def creation(): return state()['classState']['bard']['creation']
def used(key): return json.loads(record()['feature_resources_json'])[f'rule:bard:{key}']['used']
try:
    with sync_playwright() as pw:
        executable=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=executable)
        page=browser.new_page(viewport={'width':1440,'height':1000})
        errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
        page.goto(f'{UI}/characters/{bard}',wait_until='networkidle')
        maker=page.get_by_test_id('class-controls-performance-of-creation')
        first=maker.get_by_test_id('creation-item-input').first
        first.get_by_label('物品名称',exact=True).fill('椅子')
        first.get_by_label('价值（gp）',exact=True).fill('1')
        maker.get_by_role('button',name='再加一件',exact=True).click()
        second=maker.get_by_test_id('creation-item-input').nth(1)
        second.get_by_label('物品名称',exact=True).fill('舞台')
        second.get_by_label('体型',exact=True).select_option('huge')
        second.get_by_label('价值（gp）',exact=True).fill('1000000')
        maker.get_by_label('非魔法物品出现在 10 尺内空位，由表面或液体承托',exact=True).check()
        maker.get_by_role('button',name='创造物品',exact=True).dblclick()
        expect(page.get_by_test_id('created-item')).to_have_count(2)
        assert used('performance-of-creation')==1
        source=next(item for item in creation()['items'] if item['name']=='椅子')
        animator=page.get_by_test_id('class-controls-animating-performance')
        animator.get_by_label('物品来源',exact=True).select_option(source['id'])
        animator.get_by_label('非魔法物品在 30 尺内可见，且未被穿戴或携带',exact=True).check()
        animator.get_by_role('button',name='活化物品',exact=True).dblclick()
        item=page.get_by_test_id('dancing-item')
        expect(item).to_contain_text('HP 80/80')
        assert used('animating-performance')==1
        grant=page.get_by_test_id('class-controls-bardic-inspiration')
        grant.get_by_label('目标名称',exact=True).fill('队友')
        grant.get_by_label('另一生物在 60 尺内、能听见我，且没有其他激励骰',exact=True).check()
        grant.get_by_label('同时命令舞空物品（同一附赠动作）',exact=True).check()
        grant.get_by_label('物品命令',exact=True).select_option('slam')
        grant.get_by_role('button',name='授予激励',exact=True).dblclick()
        expect(page.get_by_test_id('inspiration-target')).to_have_count(1)
        assert used('bardic-inspiration')==1 and creation()['dancing']['order']['action']=='slam'
        page.get_by_role('button',name='下一回合',exact=True).click()
        item.get_by_role('button',name='开始物品回合',exact=True).click()
        slam=item.get_by_test_id('dancing-attack')
        slam.get_by_label('猛击目标',exact=True).fill('食人魔')
        slam.get_by_label('目标在 5 尺触及内，诗人能看见它；若为借机攻击，触发条件已满足',exact=True).check()
        slam.get_by_label('使用物品实体骰',exact=True).check()
        slam.get_by_label('命中 d20（两颗用逗号分隔）',exact=True).fill('20')
        slam.get_by_role('button',name='掷物品命中骰',exact=True).dblclick()
        expect(slam).to_contain_text('命中合计 29')
        slam.get_by_label('伤害 d10（暴击两颗，不含加值）',exact=True).fill('10,8')
        slam.get_by_role('button',name='结算本击伤害',exact=True).dblclick()
        expect(slam.get_by_role('button',name='结算本击伤害',exact=True)).to_have_count(0)
        assert state()['history'][0]['total']==23
        page.reload(wait_until='networkidle')
        expect(item).to_contain_text('HP 80/80')
        expect(slam.get_by_role('button',name='掷物品命中骰',exact=True)).to_be_disabled()
        item.get_by_label('物品生命变化',exact=True).fill('99')
        item.get_by_label('物品伤害类型',exact=True).select_option('psychic')
        item.get_by_role('button',name='物品受伤',exact=True).click()
        expect(item.get_by_role('status')).to_contain_text('免疫本次伤害')
        item.get_by_label('物品伤害类型',exact=True).select_option('other')
        item.get_by_label('物品生命变化',exact=True).fill('7')
        item.get_by_role('button',name='物品受伤',exact=True).click()
        expect(item).to_contain_text('HP 73/80');assert record()['current_hp']==100
        item.get_by_role('button',name='结束物品回合',exact=True).click()
        page.get_by_role('button',name='我的回合开始',exact=True).click()
        inspiration=page.get_by_test_id('inspiration-target')
        inspiration.get_by_label('原掷骰／治疗合计',exact=True).fill('10')
        inspiration.get_by_label('使用实体激励骰',exact=True).check()
        inspiration.get_by_label('激励骰点',exact=True).fill('3')
        inspiration.get_by_label('第二颗激励骰',exact=True).fill('9')
        inspiration.get_by_label('选择激励骰',exact=True).select_option('second')
        inspiration.get_by_label('目标选择现在使用，尚未宣布成败',exact=True).check()
        inspiration.get_by_role('button',name='使用这颗激励骰',exact=True).dblclick()
        expect(inspiration).to_have_count(0);assert state()['history'][0]['total']==19
        grant.get_by_label('目标名称',exact=True).fill('弓手')
        grant.get_by_label('另一生物在 60 尺内、能听见我，且没有其他激励骰',exact=True).check()
        grant.get_by_role('button',name='授予激励',exact=True).click()
        inspiration.get_by_label('激励用途',exact=True).select_option('attack')
        inspiration.get_by_label('原掷骰／治疗合计',exact=True).fill('2')
        inspiration.get_by_label('使用实体激励骰',exact=True).check()
        inspiration.get_by_label('激励骰点',exact=True).fill('4')
        inspiration.get_by_label('原攻击的目标',exact=True).fill('地精')
        inspiration.get_by_label('附近其他目标（逗号分隔）',exact=True).fill('地精同伴')
        inspiration.get_by_label('附近所选目标由诗人看见，均在原攻击目标 5 尺内',exact=True).check()
        inspiration.get_by_label('目标选择现在使用，尚未宣布成败',exact=True).check()
        inspiration.get_by_role('button',name='使用这颗激励骰',exact=True).click()
        burst=page.get_by_test_id('mote-burst')
        expect(burst.get_by_test_id('mote-burst-target')).to_have_count(2)
        burst.get_by_test_id('mote-burst-target').first.get_by_role('button',name='豁免成功',exact=True).click()
        burst.get_by_test_id('mote-burst-target').nth(1).get_by_role('button',name='豁免失败',exact=True).click()
        expect(burst.get_by_test_id('mote-burst-target').nth(1)).to_contain_text('4 雷鸣伤害')
        burst.scroll_into_view_if_needed();page.screenshot(path=str(artifacts/'creation-mote-desktop.png'))
        page.get_by_role('button',name='Switch to English',exact=True).click()
        page.set_viewport_size({'width':390,'height':844})
        page.reload(wait_until='networkidle')
        expect(burst).to_contain_text('CON DC 17')
        item.get_by_label('Item condition',exact=True).select_option('stunned')
        item.get_by_role('button',name='Apply item condition',exact=True).click()
        expect(item.get_by_role('status')).to_contain_text('condition updated')
        expect(item.get_by_test_id('dancing-speed').get_by_role('button',name='Apply turn speed',exact=True)).to_be_disabled()
        item.get_by_role('button',name='End item condition',exact=True).click()
        speed=item.get_by_test_id('dancing-speed')
        speed.get_by_label('Whose turn starts',exact=True).select_option('self')
        speed.get_by_label('The creature starts its turn now within 10 ft of the item',exact=True).check()
        speed.get_by_role('button',name='Apply turn speed',exact=True).click()
        expect(item.get_by_role('status')).to_contain_text('+10 ft walking speed')
        item.scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
        page.screenshot(path=str(artifacts/'creation-item-mobile.png'))
        grant.get_by_label('Target name',exact=True).fill('Saver')
        grant.get_by_label('Another creature within 60 ft can hear me and has no inspiration die',exact=True).check()
        grant.get_by_role('button',name='Grant inspiration',exact=True).click()
        inspiration.get_by_label('Inspiration use',exact=True).select_option('save')
        inspiration.get_by_label('Original roll / healing total',exact=True).fill('0')
        inspiration.get_by_label('Use physical inspiration die',exact=True).check()
        inspiration.get_by_label('Inspiration die result',exact=True).fill('3')
        inspiration.get_by_label('Target chooses to use it before success/failure is announced',exact=True).check()
        inspiration.get_by_role('button',name='Use this inspiration die',exact=True).click()
        expect(inspiration).to_have_count(0)
        assert '7 temporary HP' in state()['classState']['events'][0]['summaryEn'] and record()['temp_hp']==0
        first=maker.get_by_test_id('creation-item-input').first
        first.get_by_label('Item name',exact=True).fill('Diamond')
        first.get_by_label('Value (gp)',exact=True).fill('5000')
        maker.get_by_label('Payment',exact=True).select_option('regular:2')
        maker.get_by_label('Nonmagical items appear in unoccupied spaces within 10 ft, supported by a surface or liquid',exact=True).check()
        maker.get_by_role('button',name='Create items',exact=True).click()
        expect(page.get_by_test_id('created-item')).to_have_count(3)
        assert json.loads(record()['spell_slots_used_json'])[1]==1
        api(f'/characters/{bard}/actions','POST',{'type':'shortRest'})
        page.reload(wait_until='networkidle')
        expect(item).to_have_count(0);expect(page.get_by_test_id('created-item')).to_have_count(3)
        assert used('animating-performance')==1 and used('performance-of-creation')==1
        assert not errors,errors
        browser.close()
    print('Creation UI: direct multi-item creation, linked animation, inspiration orders, independent critical/HP, Mote reroll/thunder/temp HP, paid slots, persistence, rest and English mobile passed')
finally:
    for id in ids: api(f'/characters/{id}','DELETE')


