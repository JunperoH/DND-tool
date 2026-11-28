from combat_navigation import ready
from combat_navigation import show_action, show_utility, close_reference, show_turns
"""Natural weapons: direct finite strikes and paid opportunity damage after reload."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
features = ['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed', 'moon--combat-wild-shape--lvl2', 'moon--circle-forms--lvl2', 'extra-attack-1']
from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type':'application/json'})) as response: return json.load(response)
def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def act(id, selection): return api(f'/characters/{id}/actions', 'POST', {'type':'resolveClassAction', 'requestId':str(uuid.uuid4()), 'expectedRevision':record(id)['revision'], 'selection':selection})
def save(page, button):
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response: ready(button).click()
    assert response.value.status==200, response.value.text()
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
    show_action(page, ability='wild-shape')
try:
    r=api('/characters','POST',{'name':'天然攻击次数验收','race_id':'human','class_id':'druid','level':11,'max_hp':30,'current_hp':21,
        '_classes':[{'class_id':'druid','level':6},{'class_id':'fighter','level':5}], '_features':[{'feature_id':f,'name':f} for f in features]})
    id=r['id']; ids.append(id); act(id,{'ability':'wild-shape','formId':'brown-bear','timing':'bonus','seen':True,'mergeEquipment':True})
    form=state(id)['classState']['druid']['shape']['form']; bite_id=next(a['id'] for a in form['actions'] if a['nameEn']=='Bite')
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        page=browser.new_page(viewport={'width':1440,'height':1000}); page.add_init_script("localStorage.setItem('dnd-language','zh')")
        errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
        open_all(page,id); natural=page.get_by_test_id('natural-actions'); bite=page.get_by_test_id('natural-'+bite_id)
        ready(natural.get_by_label('形态攻击目标',exact=True)).fill('守卫甲'); ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('20')
        save(page,bite.get_by_role('button',name='命中 +5',exact=True))
        assert state(id)['classState']['attacks']['normalUsed']
        open_all(page,id); expect(page.get_by_test_id('sequence-natural-strike')).to_have_count(1)
        ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('3, 4'); save(page,bite.get_by_role('button',name='暴击伤害',exact=True))
        expect(ready(natural.get_by_test_id('natural-action-economy'), interact=False)).to_contain_text('1/2')
        ready(natural.get_by_label('形态攻击目标',exact=True)).fill('守卫乙'); ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('4')
        save(page,bite.get_by_role('button',name='命中伤害',exact=True))
        expect(ready(bite.get_by_role('button',name='命中伤害',exact=True), interact=False)).to_be_disabled()
        expect(ready(natural.get_by_role('button',name='开始多重攻击',exact=True), interact=False)).to_be_disabled()
        assert len([s for s in state(id)['classState']['attacks']['action']['strikes'] if s['damageId']])==2
        act(id, {'ability':'haste-receive', 'caster':'Scene caster', 'remainingSeconds':60, 'willingSelfAndSpellResolved':True, 'concentrationMaintained':True})
        open_all(page, id)
        ready(natural.get_by_label('形态攻击目标',exact=True)).fill('加速攻击目标')
        ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('4')
        ready(natural.get_by_label('形态攻击来源',exact=True)).select_option('haste')
        expect(ready(bite.get_by_role('button',name='命中伤害',exact=True), interact=False)).to_be_disabled()
        ready(natural.get_by_label('已确认该额外动作本回合可用',exact=True)).check(); save(page,bite.get_by_role('button',name='命中伤害',exact=True))
        assert len(state(id)['classState']['attacks']['action']['strikes'])==1
        expect(ready(bite.get_by_role('button',name='命中伤害',exact=True), interact=False)).to_be_disabled()
        act(id,{'ability':'next-turn'}); open_all(page,id)
        ready(page.get_by_role('button',name='反应',exact=True)).click(); expect(natural).to_have_count(1)
        ready(natural.get_by_label('形态攻击来源',exact=True)).select_option('reaction')
        ready(natural.get_by_label('形态攻击目标',exact=True)).fill('逃离的守卫'); ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('20')
        expect(ready(bite.get_by_role('button',name='命中 +5',exact=True), interact=False)).to_be_disabled()
        ready(natural.get_by_label('已确认可见敌人离开触及，且满足机会攻击触发条件',exact=True)).check()
        ready(natural.get_by_label('目标是生物',exact=True)).uncheck(); expect(ready(bite.get_by_role('button',name='命中 +5',exact=True), interact=False)).to_be_disabled()
        ready(natural.get_by_label('目标是生物',exact=True)).check()
        save(page,bite.get_by_role('button',name='命中 +5',exact=True)); assert state(id)['classState']['reactionUsed']
        # A new context loses all local checkboxes but the paid reaction hit remains available.
        en=browser.new_context(viewport={'width':390,'height':844}); en.add_init_script("localStorage.setItem('dnd-language','en')")
        mobile=en.new_page(); mobile.on('pageerror',lambda e:errors.append(str(e))); open_all(mobile,id,True)
        mn=mobile.get_by_test_id('natural-actions'); mb=mobile.get_by_test_id('natural-'+bite_id)
        expect(ready(mb, interact=False)).to_contain_text('d20 = 20'); ready(mn.get_by_label('Physical form attack dice',exact=True)).fill('2, 4')
        damage=mb.get_by_role('button',name='Critical damage',exact=True); expect(ready(damage, interact=False)).to_be_enabled()
        ready(damage).focus(); expect(damage).to_be_focused()
        top=mobile.get_by_test_id('character-tab-combat').bounding_box(); box=damage.bounding_box()
        assert box['y'] >= top['y']+top['height'] and box['height']>=44
        assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Mobile overflow'
        mobile.screenshot(path=str(artifacts/'druid-opportunity-mobile-en.png'))
        save(mobile,damage); assert state(id)['history'][0]['total']==10 and state(id)['history'][0]['critical']
        ready(mn.get_by_label('Form attack source',exact=True)).select_option('reaction')
        ready(mn.get_by_label('Form attack target',exact=True)).fill('Another guard')
        ready(mn.get_by_label('Physical form attack dice',exact=True)).fill('12')
        ready(mn.get_by_label('Confirmed a visible enemy is leaving reach and an opportunity attack is triggered',exact=True)).check()
        expect(ready(mb.get_by_role('button',name='Attack +5',exact=True), interact=False)).to_be_disabled()
        assert record(id)['current_hp']==21 and not errors, errors
        browser.close()
    print('Druid economy UI passed: direct shared Extra Attack/critical/reload, exhausted buttons, Haste single-strike, Reaction tab and confirmation, frozen opportunity damage in English 390px with visible focus')
finally:
    for id in ids: api(f'/characters/{id}','DELETE')
