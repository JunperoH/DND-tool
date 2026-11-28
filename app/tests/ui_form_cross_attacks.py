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
features = ['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed', 'moon--combat-wild-shape--lvl2', 'moon--circle-forms--lvl2', 'moon--elemental-wild-shape--lvl10', 'beast-spells', 'archdruid']

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type':'application/json'})) as response: return json.load(response)

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def shape(id): return state(id)['classState']['druid']['shape']
def act(id, selection): return api(f'/characters/{id}/actions', 'POST', {'type':'resolveClassAction', 'requestId':str(uuid.uuid4()), 'expectedRevision':record(id)['revision'], 'selection':selection})
def create(form):
    r = api('/characters', 'POST', {'name':'形态战斗特性验收', 'race_id':'human', 'class_id':'druid', 'level':20, 'max_hp':30, 'current_hp':21,
        '_spells':[{'spell_id':s,'spellcasting_source':'druid','is_prepared':1} for s in ['fire-bolt','primal-savagery','shatter']], '_classes':[{'class_id':'druid','level':20}], '_features':[{'feature_id':f,'name':f} for f in features]})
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


def cast(id, spell, level=0):
    act(id, {'ability':'cast-spell','spellId':spell, **({'pool':'regular','slotLevel':level} if level else {})})
def session(id): return state(id)['classState']['spellRolls'][-1]
try:
    wolf, earth, area, hyena = [create(f) for f in ['wolf','earth-elemental','earth-elemental','giant-hyena']]
    cast(earth,'fire-bolt'); cast(area,'shatter',2); cast(hyena,'primal-savagery')
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        context=browser.new_context(viewport={'width':1440,'height':1000}); context.add_init_script("localStorage.setItem('dnd-language','zh')")
        page=context.new_page(); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
        open_all(page,wolf); show_action(page, 'weapon:unarmed-strike'); weapon=page.get_by_test_id('combat-action-weapon:unarmed-strike')
        expect(weapon.get_by_role('alert')).to_have_count(0); expect(ready(weapon.get_by_test_id('quick-attack'), interact=False)).to_be_disabled()
        target=weapon.get_by_test_id('form-attack-conditions'); ready(target.get_by_label('本次攻击目标',exact=True)).fill('守卫甲')
        ready(target.get_by_label('集群战术：目标旁 5 尺内有未失能盟友',exact=True)).check()
        expect(weapon.get_by_test_id('quick-settings')).to_have_count(0)
        save(page,weapon.get_by_test_id('quick-attack')); assert state(wolf)['history'][0]['mode']=='advantage'
        hit=state(wolf)['classState']['druid']['weaponHits'][0]
        open_all(page,wolf); expect(ready(target.get_by_label('本次攻击目标',exact=True), interact=False)).to_have_value('守卫甲'); expect(ready(target.get_by_label('本次攻击目标',exact=True), interact=False)).to_be_disabled()
        if hit['natural']==1:
            save(page,weapon.get_by_role('button',name='记录未命中',exact=True))
            ready(target.get_by_label('本次攻击目标',exact=True)).fill('守卫乙')
        ready(weapon.get_by_label('命中情况',exact=True)).select_option('critical' if hit['natural']==20 else 'hit')
        save(page,weapon.get_by_test_id('quick-damage')); assert state(wolf)['history'][0]['total']==2
        assert state(wolf)['history'][0]['target'] in ['守卫甲','守卫乙']
        assert not state(wolf)['classState']['druid']['weaponHits']

        open_all(page,earth); spell=page.get_by_test_id('combat-action-spell:fire-bolt'); instance=spell.get_by_test_id('spell-roll-instance-0')
        ready(instance.get_by_label('攻击目标',exact=True)).fill('城门'); ready(instance.get_by_label('目标是生物',exact=True)).uncheck()
        ready(instance.get_by_label('录入实体骰',exact=True)).check(); ready(instance.get_by_label('命中原始骰点',exact=True)).fill('20')
        expect(ready(instance.get_by_test_id('spell-roll-attack'), interact=False)).to_be_disabled()
        ready(instance.get_by_label('此物件符合本法术的攻击目标条件',exact=True)).check(); save(page,instance.get_by_test_id('spell-roll-attack'))
        open_all(page,earth); ready(instance.get_by_label('录入实体骰',exact=True)).check(); ready(instance.get_by_label('伤害原始骰点',exact=True)).fill('1,2,3,4,5,6,7,8')
        save(page,instance.get_by_test_id('spell-roll-damage')); expect(ready(instance.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('72')
        expect(ready(instance, interact=False)).to_contain_text('已计入攻城'); ready(instance).scroll_into_view_if_needed(); page.screenshot(path=str(artifacts/'form-spell-siege-desktop-zh.png'))

        open_all(page,area); spell=page.get_by_test_id('combat-action-spell:shatter'); instance=spell.get_by_test_id('spell-roll-instance-0')
        ready(instance.get_by_label('录入实体骰',exact=True)).check(); ready(instance.get_by_label('伤害原始骰点',exact=True)).fill('3,4,5'); save(page,instance.get_by_test_id('spell-roll-damage'))
        objects=instance.get_by_test_id('spell-object-damage'); ready(objects.get_by_label('物件目标',exact=True)).fill('木门')
        expect(ready(objects.get_by_role('button',name='记录物件伤害',exact=True), interact=False)).to_be_disabled()
        ready(objects.get_by_label('此物件符合本法术目标条件，确实受到本次伤害',exact=True)).check(); ready(objects.get_by_label('抗性',exact=True)).check()
        save(page,objects.get_by_role('button',name='记录物件伤害',exact=True)); expect(ready(instance.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('12')
        expect(ready(objects.get_by_test_id('spell-object-result'), interact=False)).to_contain_text('24 → 12')
        en=browser.new_context(viewport={'width':390,'height':844}); en.add_init_script("localStorage.setItem('dnd-language','en')")
        mobile=en.new_page(); mobile.on('pageerror',lambda e:errors.append(str(e))); open_all(mobile,area,True)
        result=mobile.get_by_test_id('spell-object-result'); applied=result.get_by_role('button',name='Object HP updated',exact=True)
        ready(applied).focus(); expect(ready(applied, interact=False)).to_be_focused(); box=applied.bounding_box(); top=mobile.get_by_test_id('character-tab-combat').bounding_box()
        assert box['height']>=44 and box['y']>=top['y']+top['height']
        assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth')
        mobile.screenshot(path=str(artifacts/'form-spell-object-mobile-en.png')); save(mobile,applied); expect(ready(result, interact=False)).to_contain_text('Object damage applied')

        open_all(page,hyena); spell=page.get_by_test_id('combat-action-spell:primal-savagery'); instance=spell.get_by_test_id('spell-roll-instance-0')
        ready(instance.get_by_label('攻击目标',exact=True)).fill('守卫甲'); ready(instance.get_by_label('录入实体骰',exact=True)).check(); ready(instance.get_by_label('命中原始骰点',exact=True)).fill('20')
        save(page,instance.get_by_test_id('spell-roll-attack')); ready(instance.get_by_label('伤害原始骰点',exact=True)).fill('1,1,1,1,1,1,1,1'); save(page,instance.get_by_test_id('spell-roll-damage'))
        rampage=page.get_by_test_id('druid-rampage'); ready(rampage.get_by_label('已落实此伤害，并由此次近战攻击将该生物降至 0',exact=True)).check()
        ready(rampage.get_by_label('狂暴冲杀移动距离',exact=True)).fill('10'); save(page,rampage.get_by_role('button',name='发动狂暴冲杀',exact=True))
        assert session(hyena)['instances'][0]['damage']['locked'] and session(hyena)['instances'][0]['damage']['applied']
        expect(ready(rampage, interact=False)).to_contain_text('附赠动作已支付'); assert not errors, errors
        browser.close()
    print('Form cross attacks UI passed: direct unarmed Pack Tactics/frozen target/reload, object spell eligibility/Siege critical, separate typed area receipts in English 390px, and melee spell Rampage with shared bonus')
finally:
    for id in ids: api(f'/characters/{id}','DELETE')
