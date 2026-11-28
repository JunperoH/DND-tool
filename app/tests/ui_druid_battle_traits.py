from combat_navigation import ready
from combat_navigation import show_action, show_utility, close_reference, show_turns
"""Form battle traits: direct controls, saved damage continuation and mobile focus."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
features = ['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed', 'moon--combat-wild-shape--lvl2', 'moon--circle-forms--lvl2', 'moon--elemental-wild-shape--lvl10']

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type':'application/json'})) as response: return json.load(response)

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def shape(id): return state(id)['classState']['druid']['shape']
def act(id, selection): return api(f'/characters/{id}/actions', 'POST', {'type':'resolveClassAction', 'requestId':str(uuid.uuid4()), 'expectedRevision':record(id)['revision'], 'selection':selection})
def create(form):
    r = api('/characters', 'POST', {'name':'形态战斗特性验收', 'race_id':'human', 'class_id':'druid', 'level':10, 'max_hp':30, 'current_hp':21,
        '_classes':[{'class_id':'druid','level':10}], '_features':[{'feature_id':f,'name':f} for f in features]})
    id=r['id']; ids.append(id); act(id, {'ability':'wild-shape', 'formId':form, 'timing':'bonus', 'seen':True, 'mergeEquipment':True})
    act(id, {'ability':'next-turn'}); act(id, {'ability':'start-own-turn'}); return id
def save(page, button):
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response: ready(button).click()
    assert response.value.status==200, response.value.text()
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
    show_action(page, ability='wild-shape')
def natural_row(page, id, name='Bite'):
    action=next(a for a in shape(id)['form']['actions'] if a['nameEn']==name)
    return page.get_by_test_id('natural-'+action['id']), action['attackBonus']

try:
    wolf, shark, earth, boar, hyena = [create(f) for f in ['wolf','hunter-shark','earth-elemental','boar','giant-hyena']]
    api(f'/characters/{boar}/actions','POST',{'type':'takeDamage','amount':10})
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        context=browser.new_context(viewport={'width':1440,'height':1000}); context.add_init_script("localStorage.setItem('dnd-language','zh')")
        page=context.new_page(); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
        open_all(page,wolf); natural=page.get_by_test_id('natural-actions'); bite, bonus=natural_row(page,wolf)
        ready(natural.get_by_label('形态攻击目标',exact=True)).fill('守卫甲')
        ready(natural.get_by_label('集群战术：该生物旁 5 尺内有未失能盟友',exact=True)).check()
        ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('16')
        expect(ready(bite.get_by_role('button',name=f'命中 +{bonus}',exact=True), interact=False)).to_be_disabled()
        ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('2, 16'); save(page,bite.get_by_role('button',name=f'命中 +{bonus}',exact=True))
        assert state(wolf)['history'][0]['mode']=='advantage'
        open_all(page,wolf); ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('2, 3')
        save(page,bite.get_by_role('button',name='命中伤害',exact=True))
        assert state(wolf)['history'][0]['total']==7
        assert state(wolf)['classState']['druid']['singleAttacks'][0]['hitOptions']['packTactics']

        open_all(page,shark); bite, bonus=natural_row(page,shark)
        ready(natural.get_by_label('形态攻击目标',exact=True)).fill('受伤守卫')
        ready(natural.get_by_label('嗜血：该生物当前未满生命，近战命中取优势',exact=True)).check()
        ready(natural.get_by_label('形态攻击模式',exact=True)).select_option('disadvantage')
        ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('9'); save(page,bite.get_by_role('button',name=f'命中 +{bonus}',exact=True))
        assert state(shark)['history'][0]['mode']=='normal'

        open_all(page,earth); slam, bonus=natural_row(page,earth,'Slam')
        ready(natural.get_by_label('形态攻击目标',exact=True)).fill('城门'); ready(natural.get_by_label('目标是生物',exact=True)).uncheck()
        ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('20'); save(page,slam.get_by_role('button',name=f'命中 +{bonus}',exact=True))
        open_all(page,earth); ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('1, 2, 3, 4')
        save(page,slam.get_by_role('button',name='暴击伤害',exact=True))
        result=state(earth)['history'][0]; assert result['total']==30 and result['formula']=='2 × (4d8+5)' and result['rows'][0]['dice']==[1,2,3,4]
        expect(ready(natural, interact=False)).to_contain_text('攻城')

        open_all(page,boar); expect(ready(page.get_by_test_id('druid-relentless'), interact=False)).to_contain_text('可用')
        ready(page.get_by_test_id('hp-amount')).fill('7'); save(page,page.get_by_test_id('take-damage'))
        expect(ready(page.get_by_test_id('hp-current'), interact=False)).to_have_text('1'); expect(ready(page.get_by_test_id('druid-relentless'), interact=False)).to_contain_text('已用')
        assert record(boar)['current_hp']==21 and shape(boar)['relentlessUsed']
        open_all(page,boar); expect(ready(page.get_by_test_id('druid-relentless'), interact=False)).to_contain_text('短休或长休恢复')

        open_all(page,hyena); bite, bonus=natural_row(page,hyena)
        ready(natural.get_by_label('形态攻击目标',exact=True)).fill('守卫甲'); ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('3, 4')
        save(page,bite.get_by_role('button',name='命中伤害',exact=True))
        rampage=page.get_by_test_id('druid-rampage'); activate=rampage.get_by_role('button',name='发动狂暴冲杀',exact=True)
        expect(ready(activate, interact=False)).to_be_disabled(); ready(rampage.get_by_label('已落实此伤害，并由此次近战攻击将该生物降至 0',exact=True)).check()
        ready(rampage.get_by_label('狂暴冲杀移动距离',exact=True)).fill('26'); expect(ready(activate, interact=False)).to_be_disabled()
        ready(rampage.get_by_label('狂暴冲杀移动距离',exact=True)).fill('20'); save(page,activate)
        expect(ready(rampage.get_by_test_id('rampage-status'), interact=False)).to_contain_text('20/25 ft')
        assert state(hyena)['classState']['attacks']['bonusUsed']
        ready(rampage).scroll_into_view_if_needed(); page.screenshot(path=str(artifacts/'druid-rampage-desktop-zh.png'))
        ready(natural.get_by_label('形态攻击目标',exact=True)).fill('守卫乙'); ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('20')
        save(page,bite.get_by_role('button',name=f'命中 +{bonus}',exact=True))
        en=browser.new_context(viewport={'width':390,'height':844}); en.add_init_script("localStorage.setItem('dnd-language','en')")
        mobile=en.new_page(); mobile.on('pageerror',lambda e:errors.append(str(e))); open_all(mobile,hyena,True)
        mn=mobile.get_by_test_id('natural-actions'); mb,_=natural_row(mobile,hyena)
        expect(ready(mb, interact=False)).to_contain_text('Rampage bonus action already spent')
        ready(mn.get_by_label('Physical form attack dice',exact=True)).fill('1, 2, 3, 4')
        damage=mb.get_by_role('button',name='Critical damage',exact=True); expect(ready(damage, interact=False)).to_be_enabled(); ready(damage).focus(); expect(ready(damage, interact=False)).to_be_focused()
        top=mobile.get_by_test_id('character-tab-combat').bounding_box(); box=damage.bounding_box()
        assert box['y']>=top['y']+top['height'] and box['height']>=44
        assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Mobile overflow'
        mobile.screenshot(path=str(artifacts/'druid-rampage-mobile-en.png'))
        save(mobile,damage); assert state(hyena)['history'][0]['total']==13 and state(hyena)['history'][0]['critical']
        expect(ready(mb.get_by_role('button',name='Hit damage',exact=True), interact=False)).to_be_disabled()
        assert not errors, errors
        browser.close()
    print('Form battle traits UI passed: direct Pack/Blood advantage and cancellation, frozen Siege critical after reload, Relentless HP entry, paid Rampage movement/critical continuation, Chinese desktop and English 390px focus')
finally:
    for id in ids: api(f'/characters/{id}','DELETE')
