from combat_navigation import ready
"""Cleric direct actions, target receipts and game-time cooldown acceptance."""
import json, os, re, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI
artifacts=Path(os.environ.get('TEMP','.'))/'dnd-combat-acceptance';artifacts.mkdir(parents=True,exist_ok=True)
ids=[]
FEATURES={'turn':'channel-divinity-turn-undead','life':'channel-divinity-preserve-life','light':'light--channel-divinity-radiance-of-the-dawn--lvl2','nature':'nature--channel-divinity-charm-animals-and-plants--lvl2','order':'order--channel-divinity-order-demand--lvl2','peace':'peace--channel-divinity-balm-of-peace--lvl2','divine':'divine-intervention'}
from tracked_fixture import tracked_creation_body

def api(path,method='GET',body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Content-Type':'application/json'})) as r:return json.load(r)
def create(level,subclass,features):
    c=api('/characters','POST',{'name':'牧师浏览器验收','race_id':'human','class_id':'cleric','level':level,'max_hp':40,'current_hp':10,
        'ability_scores_json':'{"str":14,"dex":12,"con":14,"int":10,"wis":18,"cha":14}',
        '_classes':[{'class_id':'cleric','subclass_id':subclass,'level':level}],
        '_features':[{'feature_id':f,'name':f} for f in ['channel-divinity-1-rest',*[FEATURES[k] for k in features],*(['destroy-undead-cr-1-2-or-below'] if level>=5 else [])]]})
    ids.append(c['id']);return c['id']
def combat(id):return json.loads(api(f'/characters/{id}')['combat_state_json'])
def state(id):return combat(id)['classState']['cleric']
def command(id,ability):
    c=api(f'/characters/{id}');return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':c['revision'],'selection':{'ability':ability}})
def next_turn(id):command(id,'next-turn');command(id,'start-own-turn')
def row(page,key):return page.get_by_test_id('combat-action-feature:'+FEATURES[key])
def form(control,index):return control.get_by_test_id('channel-input-target-'+str(index))
def target(control,index):return control.get_by_test_id('channel-target-'+str(index))
try:
    life=create(6,'life',['life','turn']);light=create(2,'light',['light']);nature=create(2,'nature',['nature'])
    order=create(2,'order',['order']);peace=create(2,'peace',['peace']);divine=create(10,'life',['divine']);high=create(20,'life',['divine'])
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        page=browser.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(f'{UI}/characters/{life}',wait_until='networkidle')
        healing=row(page,'life');ready(form(healing,0).get_by_label('治疗自身',exact=True)).check()
        ready(form(healing,0).get_by_label('分配治疗 HP',exact=True)).fill('11')
        ready(healing.get_by_label(re.compile('圣徽已展示'))).check();expect(ready(healing.get_by_test_id('resolve-cleric-action'), interact=False)).to_be_disabled()
        ready(form(healing,0).get_by_label('分配治疗 HP',exact=True)).fill('10');ready(healing.get_by_role('button',name='添加目标',exact=True)).click()
        ready(form(healing,1).get_by_label('目标名称',exact=True)).fill('受伤队友');ready(form(healing,1).get_by_label('目标当前 HP',exact=True)).fill('1')
        ready(form(healing,1).get_by_label('目标最大 HP',exact=True)).fill('20');ready(form(healing,1).get_by_label('分配治疗 HP',exact=True)).fill('9')
        ready(healing.get_by_test_id('resolve-cleric-action')).dblclick();expect(ready(healing.get_by_test_id('channel-healing-result'), interact=False)).to_be_visible()
        assert api(f'/characters/{life}')['current_hp']==20
        assert json.loads(api(f'/characters/{life}')['feature_resources_json'])['rule:channel-divinity']['used']==1
        page.reload(wait_until='networkidle');expect(ready(healing.get_by_test_id('channel-healing-result'), interact=False)).to_contain_text('受伤队友 · +9 HP')
        ready(healing.get_by_role('button',name='标记目标已治疗',exact=True)).click();expect(healing.get_by_test_id('channel-healing-result')).not_to_be_visible()
        next_turn(life);page.reload(wait_until='networkidle')
        turning=row(page,'turn');ready(form(turning,0).get_by_label('目标名称',exact=True)).fill('骷髅');ready(form(turning,0).get_by_label('挑战等级（未知可留空）',exact=True)).fill('0.25')
        ready(turning.get_by_role('button',name='添加目标',exact=True)).click();ready(form(turning,1).get_by_label('目标名称',exact=True)).fill('强大亡灵');ready(form(turning,1).get_by_label('挑战等级（未知可留空）',exact=True)).fill('1')
        ready(turning.get_by_role('button',name='添加目标',exact=True)).click();ready(form(turning,2).get_by_label('目标名称',exact=True)).fill('未知亡灵')
        ready(turning.get_by_label(re.compile('已展示圣徽并祈祷'))).check();ready(turning.get_by_test_id('resolve-cleric-action')).dblclick()
        expect(ready(turning.get_by_test_id('channel-area-result'), interact=False)).to_be_visible();assert len(state(life)['areas'])==1
        ready(target(turning,0).get_by_label('目标豁免方式',exact=True)).select_option('failed');ready(target(turning,0).get_by_role('button',name='结算目标豁免',exact=True)).click()
        expect(ready(target(turning,0), interact=False)).to_contain_text('骷髅 · 摧毁')
        pending=target(turning,1);ready(pending.get_by_label('目标豁免方式',exact=True)).select_option('roll');ready(pending.get_by_label('目标当前豁免加值',exact=True)).fill('3')
        ready(pending.get_by_label('录入实体 d20',exact=True)).check();ready(pending.get_by_label('原始 d20（1 颗，空格分隔）',exact=True)).fill('10')
        ready(pending.get_by_role('button',name='结算目标豁免',exact=True)).dblclick();expect(ready(pending, interact=False)).to_contain_text('强大亡灵 · 被驱散')
        page.reload(wait_until='networkidle');expect(ready(pending, interact=False)).to_contain_text('豁免合计: 13')
        ready(pending.get_by_role('button',name='目标受伤，效果结束',exact=True)).click();expect(ready(pending, interact=False)).to_contain_text('效果已结束')
        unknown=target(turning,2);ready(unknown.get_by_label('目标豁免方式',exact=True)).select_option('failed');ready(unknown.get_by_role('button',name='结算目标豁免',exact=True)).click()
        ready(unknown.get_by_role('button',name='标记目标卡已处理',exact=True)).click();expect(ready(unknown.get_by_role('button',name='已在目标卡落实',exact=True), interact=False)).to_be_disabled()
        ready(unknown.get_by_label('DM 确认的挑战等级',exact=True)).fill('0.5');ready(unknown.get_by_role('button',name='确认 CR',exact=True)).click()
        expect(ready(unknown, interact=False)).to_contain_text('未知亡灵 · 摧毁');expect(ready(unknown.get_by_role('button',name='标记目标卡已处理',exact=True), interact=False)).to_be_enabled()
        ready(page.get_by_role('button',name='全部',exact=True)).click()
        passive=page.get_by_test_id('combat-action-feature:destroy-undead-cr-1-2-or-below');expect(ready(passive.get_by_test_id('cleric-passive-summary'), interact=False)).to_contain_text('0.5')
        expect(passive.get_by_role('button',name='配置骰组',exact=True)).not_to_be_visible()
        assert page.get_by_role('dialog').count()==0

        page.goto(f'{UI}/characters/{light}',wait_until='networkidle');dawn=row(page,'light')
        ready(form(dawn,0).get_by_label('目标名称',exact=True)).fill('抵抗光耀的敌人');ready(dawn.get_by_role('button',name='添加目标',exact=True)).click();ready(form(dawn,1).get_by_label('目标名称',exact=True)).fill('另一敌人')
        ready(dawn.get_by_label(re.compile('目标均为 30 尺内的敌对'))).check();ready(dawn.get_by_label('录入实体骰',exact=True)).check();ready(dawn.get_by_label('实体 2d10（两颗，空格分隔）',exact=True)).fill('10 9')
        ready(dawn.get_by_test_id('resolve-cleric-action')).dblclick();expect(ready(dawn.get_by_test_id('channel-area-result'), interact=False)).to_contain_text('本次伤害 21')
        victim=target(dawn,0);ready(victim.get_by_label('目标豁免方式',exact=True)).select_option('passed');ready(victim.get_by_label('目标光耀伤害修正',exact=True)).select_option('resistant');ready(victim.get_by_role('button',name='结算目标豁免',exact=True)).click()
        expect(ready(victim, interact=False)).to_contain_text('光耀伤害 5');ready(target(dawn,1).get_by_label('目标豁免方式',exact=True)).select_option('failed');ready(target(dawn,1).get_by_role('button',name='结算目标豁免',exact=True)).click()
        expect(ready(target(dawn,1), interact=False)).to_contain_text('光耀伤害 21');assert len(combat(light)['history'])==1
        dawn.get_by_test_id('channel-area-result').evaluate("el=>el.scrollIntoView({block:'center'})");page.screenshot(path=str(artifacts/'cleric-targets-desktop.png'))

        page.goto(f'{UI}/characters/{nature}',wait_until='networkidle');plants=row(page,'nature')
        ready(form(plants,0).get_by_label('目标名称',exact=True)).fill('树人');ready(form(plants,0).get_by_label('目标生物类型',exact=True)).select_option('plant')
        ready(plants.get_by_label('额外指定的友善对象（逗号分隔，可留空）',exact=True)).fill('战士, 游侠')
        ready(plants.get_by_label(re.compile('已展示圣徽并呼唤神名'))).check();ready(plants.get_by_test_id('resolve-cleric-action')).click();expect(ready(plants.get_by_test_id('channel-area-result'), interact=False)).to_be_visible()
        ready(target(plants,0).get_by_label('目标豁免方式',exact=True)).select_option('failed');ready(target(plants,0).get_by_role('button',name='结算目标豁免',exact=True)).click()
        page.reload(wait_until='networkidle');expect(ready(plants.get_by_test_id('channel-area-result'), interact=False)).to_contain_text('战士, 游侠');expect(ready(target(plants,0), interact=False)).to_contain_text('被魅惑')
        ready(page.get_by_test_id('cleric-effects').get_by_role('button',name='推进游戏时间',exact=True)).click();expect(ready(target(plants,0), interact=False)).to_contain_text('效果已结束')

        ready(page.get_by_role('button',name='Switch to English',exact=True)).click();page.set_viewport_size({'width':390,'height':844})
        page.goto(f'{UI}/characters/{order}',wait_until='networkidle');demand=row(page,'order')
        ready(form(demand,0).get_by_label('Target name',exact=True)).fill('Palace guard')
        ready(demand.get_by_label(re.compile('Holy symbol presented; chosen targets'))).check();ready(demand.get_by_test_id('resolve-cleric-action')).click();expect(ready(target(demand,0), interact=False)).to_be_visible()
        guard=target(demand,0);ready(guard.get_by_label('Target save resolution',exact=True)).select_option('failed');ready(guard.get_by_label('Drop held items on a failed save',exact=True)).check()
        ready(guard.get_by_role('button',name='Resolve target save',exact=True)).dblclick();expect(ready(guard, interact=False)).to_contain_text('Charmed');expect(ready(guard, interact=False)).to_contain_text('must drop its held items')
        guard.evaluate("el=>el.scrollIntoView({block:'center'})");page.screenshot(path=str(artifacts/'cleric-order-mobile.png'));assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        next_turn(order);page.reload(wait_until='networkidle');expect(ready(guard, interact=False)).to_contain_text('Charmed')
        command(order,'next-turn');page.reload(wait_until='networkidle');expect(ready(guard, interact=False)).to_contain_text('Effect ended')
        page.goto(f'{UI}/characters/{peace}',wait_until='networkidle');balm=row(page,'peace')
        ready(form(balm,0).get_by_label('Target name',exact=True)).fill('Ally A');ready(balm.get_by_role('button',name='Add target',exact=True)).click();ready(form(balm,1).get_by_label('Target name',exact=True)).fill('Ally B')
        ready(balm.get_by_label('Enter physical dice',exact=True)).check()
        ready(form(balm,0).get_by_label('Physical 2d6 (two dice, space separated)',exact=True)).fill('1 2');ready(form(balm,1).get_by_label('Physical 2d6 (two dice, space separated)',exact=True)).fill('6 6')
        ready(balm.get_by_label(re.compile('Move up to current speed'))).check();ready(balm.get_by_test_id('resolve-cleric-action')).dblclick()
        expect(ready(balm.get_by_test_id('channel-healing-result'), interact=False)).to_contain_text('Ally A · +7 HP');expect(ready(balm.get_by_test_id('channel-healing-result'), interact=False)).to_contain_text('Ally B · +16 HP')
        assert api(f'/characters/{peace}')['current_hp']==10;assert len(combat(peace)['history'][0]['rows'])==2

        page.goto(f'{UI}/characters/{divine}',wait_until='networkidle');prayer=row(page,'divine')
        ready(prayer.get_by_label('Aid requested from your deity',exact=True)).fill('Protect the village')
        ready(prayer.get_by_label('Enter physical dice',exact=True)).check();ready(prayer.get_by_label('d100 result (1–100)',exact=True)).fill('100')
        ready(prayer.get_by_test_id('resolve-cleric-action')).dblclick();expect(ready(prayer.get_by_test_id('intervention-result'), interact=False)).to_contain_text('Request failed')
        expect(ready(prayer.get_by_test_id('resolve-cleric-action'), interact=False)).to_be_disabled()
        api(f'/characters/{divine}/actions','POST',{'type':'shortRest'});page.reload(wait_until='networkidle');expect(ready(prayer, interact=False)).to_contain_text('Retry after a long rest')
        api(f'/characters/{divine}/actions','POST',{'type':'longRest'});page.reload(wait_until='networkidle')
        ready(prayer.get_by_label('Aid requested from your deity',exact=True)).fill('Lift the curse');ready(prayer.get_by_label('Enter physical dice',exact=True)).check();ready(prayer.get_by_label('d100 result (1–100)',exact=True)).fill('1')
        ready(prayer.get_by_test_id('resolve-cleric-action')).click();expect(ready(prayer.get_by_test_id('intervention-result'), interact=False)).to_contain_text('Successful request')
        ready(prayer.get_by_label('Aid decided by the DM',exact=True)).fill('The curse ends');ready(prayer.get_by_role('button',name='Record DM ruling',exact=True)).click();expect(ready(prayer, interact=False)).to_contain_text('DM ruling: The curse ends')
        time=page.get_by_test_id('cleric-effects');ready(time.get_by_label('Minutes elapsed outside combat',exact=True)).fill('10079');ready(time.get_by_role('button',name='Advance game time',exact=True)).click()
        expect(ready(time, interact=False)).to_contain_text('1 min remaining');assert state(divine)['intervention']['secondsLeft']==60
        expect(ready(prayer.get_by_test_id('resolve-cleric-action'), interact=False)).to_be_disabled()
        ready(time.get_by_label('Minutes elapsed outside combat',exact=True)).fill('1');ready(time.get_by_role('button',name='Advance game time',exact=True)).click();expect(ready(prayer.get_by_test_id('resolve-cleric-action'), interact=False)).to_be_enabled()
        page.goto(f'{UI}/characters/{high}',wait_until='networkidle');prayer=row(page,'divine')
        expect(prayer.get_by_label('Enter physical dice',exact=True)).not_to_be_visible();ready(prayer.get_by_label('Aid requested from your deity',exact=True)).fill('Aid the party')
        ready(prayer.get_by_test_id('resolve-cleric-action')).click();expect(ready(prayer.get_by_test_id('intervention-result'), interact=False)).to_contain_text('Level 20 automatic success')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errors,errors
        browser.close()
    print('Cleric UI: direct allocation, per-target saves/destruction, persistent receipts, five domains, intervention/rest/time, duplicate clicks and bilingual mobile passed')
finally:
    for id in ids:api(f'/characters/{id}','DELETE')
