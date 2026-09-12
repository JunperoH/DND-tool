"""2014 form traits through real UI; only isolated test characters are mutated."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
features = ['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed', 'moon--combat-wild-shape--lvl2', 'moon--circle-forms--lvl2', 'moon--elemental-wild-shape--lvl10']
def api(path, method='GET', body=None):
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type':'application/json'})) as response: return json.load(response)
def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def shape(id): return state(id)['classState']['druid']['shape']
def act(id, selection): return api(f'/characters/{id}/actions', 'POST', {'type':'resolveClassAction', 'requestId':str(uuid.uuid4()), 'expectedRevision':record(id)['revision'], 'selection':selection})
def turn(id): act(id, {'ability':'next-turn'}); act(id, {'ability':'start-own-turn'})
def create(form):
    r = api('/characters', 'POST', {'name':'形态特性验收', 'race_id':'human', 'class_id':'druid', 'level':10, 'max_hp':30, 'current_hp':21,
        '_classes':[{'class_id':'druid','level':10}], '_features':[{'feature_id':f,'name':f} for f in features]})
    ids.append(r['id']); act(r['id'], {'ability':'wild-shape', 'formId':form, 'timing':'bonus', 'seen':True, 'mergeEquipment':True}); turn(r['id']); return r['id']
def save(page, button):
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method == 'POST') as response: button.click()
    assert response.value.status == 200, response.value.text()
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); page.get_by_role('button',name='All' if en else '全部',exact=True).click()
def apply(page, effect): save(page, effect.get_by_test_id('apply-trait-result'))
try:
    octopus, water, fire, stirge = [create(f) for f in ['giant-octopus','water-elemental','fire-elemental','stirge']]
    with sync_playwright() as pw:
        executable = next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser = pw.chromium.launch(headless=True, executable_path=executable)
        context = browser.new_context(viewport={'width':1440,'height':1000}); context.add_init_script("localStorage.setItem('dnd-language','zh')")
        page = context.new_page(); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
        open_all(page, octopus); page.get_by_role('button',name='动作',exact=True).click()
        page.get_by_label('搜索行动',exact=True).fill('墨云'); ink = page.get_by_test_id('druid-ink-action'); expect(ink).to_have_count(1)
        ink.get_by_label('墨云位置',exact=True).fill('桥北水池'); expect(ink.get_by_role('button',name='释放墨云',exact=True)).to_be_disabled()
        ink.get_by_label('当前在水下',exact=True).check(); save(page, ink.get_by_role('button',name='释放墨云',exact=True))
        result = page.get_by_test_id('druid-ink-result'); expect(result).to_contain_text('半径 20 尺')
        expect(ink.get_by_role('button',name='释放墨云',exact=True)).to_be_disabled()
        apply(page, result); save(page, result.get_by_role('button',name='墨云后附赠疾走',exact=True))
        expect(result.get_by_role('button',name='附赠疾走已用',exact=True)).to_be_disabled()
        open_all(page, octopus); expect(result).to_contain_text('附赠疾走已用')
        result.scroll_into_view_if_needed(); page.screenshot(path=str(artifacts/'druid-ink-desktop-zh.png'))
        turn(octopus); act(octopus, {'ability':'end-wild-shape'}); open_all(page, octopus)
        expect(result).to_contain_text('剩余 54 秒'); result.get_by_label('墨云经过秒数',exact=True).fill('54')
        save(page, result.get_by_role('button',name='推进时间',exact=True)); expect(result).to_contain_text('一分钟时限已到')
        apply(page, result); save(page, result.get_by_role('button',name='关闭墨云记录',exact=True)); expect(result).to_have_count(0)
        act(water, {'ability':'receive-damage','amount':4,'damageType':'cold'}); open_all(page, water)
        expect(page.get_by_test_id('druid-freeze')).to_contain_text('部分冻结')
        expect(page.get_by_test_id('natural-actions')).to_contain_text('受冷冻结')
        assert shape(water)['freeze']['ends'] == 2
        save(page,page.get_by_role('button',name='下一回合',exact=True)); save(page,page.get_by_role('button',name='我的回合开始',exact=True))
        expect(page.get_by_test_id('druid-freeze')).to_contain_text('部分冻结')
        save(page,page.get_by_role('button',name='下一回合',exact=True)); expect(page.get_by_test_id('druid-freeze')).not_to_contain_text('部分冻结')
        api(f'/characters/{fire}/actions','POST',{'type':'takeDamage','amount':100}); open_all(page, fire)
        exposure = page.get_by_test_id('druid-water'); exposure.get_by_label('遇水原因',exact=True).select_option('splashed'); exposure.get_by_label('遇水份数',exact=True).fill('5')
        expect(exposure.get_by_role('button',name='结算遇水伤害',exact=True)).to_be_disabled()
        exposure.get_by_label('上述遇水实际发生，尚未扣除生命',exact=True).check(); save(page,exposure.get_by_role('button',name='结算遇水伤害',exact=True))
        expect(exposure).to_have_count(0); assert record(fire)['current_hp'] == 18 and shape(fire) is None
        open_all(page, stirge); natural = page.get_by_test_id('natural-actions'); natural.get_by_label('形态攻击目标',exact=True).fill('守卫甲')
        natural.get_by_label('形态攻击实体骰',exact=True).fill('20')
        blood_action = next(a for a in shape(stirge)['form']['actions'] if a['nameEn']=='Blood Drain')
        attack = page.get_by_test_id('natural-'+blood_action['id']); save(page, attack.get_by_role('button',name='命中 +5',exact=True))
        natural.get_by_label('形态攻击实体骰',exact=True).fill('3, 4'); save(page,attack.get_by_role('button',name='暴击伤害',exact=True))
        drain = page.get_by_test_id('druid-drain-result'); expect(drain).to_contain_text('已附着；不能攻击')
        expect(attack.get_by_role('button',name='命中 +5',exact=True)).to_be_disabled(); apply(page,drain)
        turn(stirge); open_all(page,stirge); drain.get_by_label('吸血实体 d4',exact=True).fill('4')
        save(page,drain.get_by_role('button',name='结算回合开始失血',exact=True)); expect(drain.get_by_test_id('drain-hp-loss')).to_contain_text('7 HP'); apply(page,drain)
        turn(stirge); act(stirge, {'ability':'end-wild-shape'})
        en = browser.new_context(viewport={'width':390,'height':844}); en.add_init_script("localStorage.setItem('dnd-language','en')"); mobile=en.new_page(); mobile.on('pageerror',lambda e:errors.append(str(e)))
        open_all(mobile,stirge,True); loss=mobile.get_by_test_id('druid-drain-result'); expect(loss).to_contain_text('Form ended; attachment ended')
        apply(mobile,loss); loss.get_by_label('Physical Blood Drain d4',exact=True).fill('3'); save(mobile,loss.get_by_role('button',name='Resolve turn-start blood loss',exact=True)); apply(mobile,loss)
        expect(loss).to_contain_text('Ongoing blood loss: 13 HP'); expect(loss.get_by_test_id('drain-hp-loss')).to_contain_text('already applied')
        loss.scroll_into_view_if_needed(); mobile.screenshot(path=str(artifacts/'druid-drain-mobile-en.png'))
        assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Mobile overflow'
        close=loss.get_by_role('button',name='Close Blood Drain',exact=True); close.focus(); expect(close).to_be_focused()
        top=mobile.get_by_test_id('character-tab-combat').bounding_box(); box=close.bounding_box(); assert box['y'] >= top['y']+top['height'] and box['y']+box['height'] < 780
        save(mobile,close); expect(loss).to_have_count(0); assert record(stirge)['current_hp']==21 and not errors, errors
        browser.close()
    print('Druid trait UI passed: direct Ink Cloud/underwater/bonus/reload/expiry, Freeze own-turn timing, water overflow, attached Blood Drain/HP loss/reversion, English 390px and visible focus')
finally:
    for id in ids: api(f'/characters/{id}','DELETE')
