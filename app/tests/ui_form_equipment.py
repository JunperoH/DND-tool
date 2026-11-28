from combat_navigation import ready
from combat_navigation import show_action, show_utility, close_reference, show_turns
"""Form equipment choices, real inventory updates and bilingual mobile handling."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids=[]
artifacts=Path(os.environ.get('TEMP','.'))/'dnd-combat-acceptance'; artifacts.mkdir(parents=True,exist_ok=True)
from tracked_fixture import tracked_creation_body

def api(path,method='GET',body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Content-Type':'application/json'})) as response:return json.load(response)
def record(id):return api(f'/characters/{id}')
def state(id):return json.loads(record(id)['combat_state_json'])
def act(id,selection):return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':record(id)['revision'],'selection':selection})
def save(page,button):
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
    assert response.value.status==200,response.value.text()
def open_all(page,id,en=False):
    page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click()
    show_action(page, ability='wild-shape')
def no_overflow(page):assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
try:
    features=['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed','moon--combat-wild-shape--lvl2','moon--circle-forms--lvl2','martial-arts','monk-unarmored-defense','unarmored-movement-1','barbarian-unarmored-defense','fast-movement']
    created=api('/characters','POST',{'name':'形态装备验收','race_id':'human','class_id':'druid','level':17,'max_hp':30,'current_hp':21,'ability_scores_json':'{"str":8,"dex":10,"con":14,"int":12,"wis":18,"cha":10}',
        '_classes':[{'class_id':'druid','level':10},{'class_id':'monk','level':2},{'class_id':'barbarian','level':5}], '_features':[{'feature_id':f,'name':f} for f in features],
        '_inventory':[{'equipment_id':'quarterstaff','quantity':1,'is_equipped':1},{'equipment_id':'quarterstaff','quantity':1,'is_equipped':0},{'equipment_id':'shield','quantity':1,'is_equipped':1},{'equipment_id':'leather-armor','quantity':1,'is_equipped':1}]})
    id=created['id'];ids.append(id); first,second,shield,leather=[i['instance_id'] for i in record(id)['inventory']]
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe);ctx=browser.new_context(viewport={'width':1440,'height':1000});ctx.add_init_script("localStorage.setItem('dnd-language','zh')")
        page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda message: errors.append(message.text) if message.type=='error' else None);open_all(page,id)
        form=page.get_by_test_id('druid-controls');ready(form.get_by_label('荒野形态选择',exact=True)).select_option('wolf');ready(form.get_by_label('角色曾经见过这种野兽',exact=True)).check()
        pick=page.get_by_test_id('form-equipment-picker');one=pick.get_by_test_id('form-equipment-choice-'+first)
        ready(one.get_by_label('装备处理',exact=True)).select_option('retained');expect(ready(form.get_by_test_id('assume-wild-shape'), interact=False)).to_be_disabled()
        ready(one.get_by_role('checkbox')).check();ready(pick.get_by_test_id('form-equipment-choice-'+second).get_by_role('combobox')).select_option('dropped')
        shield_choice=pick.get_by_test_id('form-equipment-choice-'+shield);ready(shield_choice.get_by_role('combobox')).select_option('retained');ready(shield_choice.get_by_role('checkbox')).check()
        ready(pick).scroll_into_view_if_needed();no_overflow(page);page.screenshot(path=str(artifacts/'form-equipment-picker-zh.png'))
        save(page,form.get_by_test_id('assume-wild-shape'));expect(ready(page.get_by_test_id('form-banner'), interact=False)).to_contain_text('狼');expect(ready(page.get_by_test_id('stat-armorClass'), interact=False)).to_contain_text('15')
        assert state(id)['classState']['druid']['droppedEquipment']==[second]
        open_all(page,id);weapon=page.get_by_test_id('combat-action-weapon:quarterstaff')
        show_action(page, 'weapon:quarterstaff'); assert weapon.count()==1,'Two same-name inventory stacks must produce one available weapon row'
        ready(weapon.get_by_label('本次攻击目标',exact=True)).fill('守卫甲');save(page,weapon.get_by_test_id('quick-attack'))
        hit=state(id)['classState']['druid']['weaponHits'][0]
        if hit['natural']==1:
            save(page,weapon.get_by_role('button',name='记录未命中',exact=True));ready(weapon.get_by_label('本次攻击目标',exact=True)).fill('守卫乙')
        ready(weapon.get_by_label('命中情况',exact=True)).select_option('critical' if hit['natural']==20 else 'hit');save(page,weapon.get_by_test_id('quick-damage'))
        assert state(id)['history'][0]['total']>0
        ground=page.get_by_test_id('form-equipment-record-'+first);ready(ground.get_by_role('checkbox')).check();save(page,ground.get_by_test_id('drop-form-equipment'))
        assert record(id)['inventory'][0]['is_equipped']==0;expect(page.get_by_test_id('combat-action-weapon:quarterstaff')).to_have_count(0)
        ready(page.get_by_test_id('character-tab-equipment')).click();merged=page.get_by_test_id('inventory-row-'+str(record(id)['inventory'][3]['id']))
        expect(ready(merged, interact=False)).to_contain_text('已融入形态');expect(ready(merged.get_by_test_id('toggle-equipment-leather-armor'), interact=False)).to_be_disabled()
        act(id,{'ability':'next-turn'});act(id,{'ability':'start-own-turn'});open_all(page,id);save(page,page.get_by_test_id('end-wild-shape'))
        assert state(id)['classState']['druid']['shape'] is None;assert set(state(id)['classState']['druid']['droppedEquipment'])=={first,second}
        mobile_ctx=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True);mobile_ctx.add_init_script("localStorage.setItem('dnd-language','en')")
        mobile=mobile_ctx.new_page();mobile.on('pageerror',lambda e:errors.append(str(e)));mobile.on('console',lambda message: errors.append(message.text) if message.type=='error' else None);open_all(mobile,id,True)
        receipt=mobile.get_by_test_id('form-equipment-record-'+first);button=receipt.get_by_test_id('recover-form-equipment');expect(ready(button, interact=False)).to_be_disabled();ready(receipt.get_by_role('checkbox')).check()
        ready(button).focus();ready(button).scroll_into_view_if_needed();box=button.bounding_box();assert box and box['height']>=44 and box['y']>=120;no_overflow(mobile)
        mobile.screenshot(path=str(artifacts/'form-equipment-retrieve-mobile-en.png'));save(mobile,button)
        assert state(id)['classState']['druid']['droppedEquipment']==[second];assert record(id)['inventory'][0]['is_equipped']==0
        ready(mobile.get_by_test_id('character-tab-equipment')).click();rows=record(id)['inventory'];first_row=mobile.get_by_test_id('inventory-row-'+str(rows[0]['id']))
        save(mobile,first_row.get_by_role('button',name='Equip',exact=True));assert record(id)['inventory'][0]['is_equipped']==1
        second_row=mobile.get_by_test_id('inventory-row-'+str(rows[1]['id']));expect(ready(second_row.get_by_role('button',name='Equip',exact=True), interact=False)).to_be_disabled();no_overflow(mobile)
        assert not errors,errors
        browser.close()
    print('Form equipment UI passed: direct per-stack choices/DM fit, shield AC and retained staff damage, persistent drops/reload/reversion, inventory gates, English 390px retrieval and explicit re-equipping')
finally:
    for id in reversed(ids):api(f'/characters/{id}','DELETE')
