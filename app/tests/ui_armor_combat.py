from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Actual armor restrictions, direct saves, and retained reroll dice in both locales."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids=[]
artifacts=Path(os.environ.get('TEMP','.'))/'dnd-combat-acceptance';artifacts.mkdir(parents=True,exist_ok=True)
def api(path,method='GET',body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Content-Type':'application/json'})) as response:return json.load(response)
def record(id):return api(f'/characters/{id}')
def state(id):return json.loads(record(id)['combat_state_json'])
def create(**extra):
    c=api('/characters','POST',{'name':'装备限制验收','race_id':'human','class_id':'wizard','level':10,'max_hp':30,'current_hp':30,
        'ability_scores_json':'{"str":14,"dex":14,"con":14,"int":18,"wis":12,"cha":12}','_classes':[{'class_id':'wizard','level':10}],
        '_inventory':[{'equipment_id':'padded-armor','quantity':1,'is_equipped':1},{'equipment_id':'quarterstaff','quantity':1,'is_equipped':1}],
        '_spells':[{'spell_id':'fire-bolt','spellcasting_source':'wizard','is_prepared':1}],**extra});ids.append(c['id']);return c['id']
def open_all(page,id,en=False):
    page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click()
def save(page,button):
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
    assert response.value.status==200,response.value.text()
def no_overflow(page):assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
try:
    wizard=create()
    fighter=create(_classes=[{'class_id':'wizard','level':1},{'class_id':'fighter','level':9}],_features=[{'feature_id':'indomitable-1-use','name':'Indomitable'}],_inventory=[{'equipment_id':'plate-armor','quantity':1,'is_equipped':1}])
    monk=create(class_id='monk',level=14,_classes=[{'class_id':'monk','level':14}],_features=[{'feature_id':'diamond-soul','name':'Diamond Soul'},{'feature_id':'ki','name':'Ki'},{'feature_id':'patient-defense','name':'Patient Defense'}])
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        errors=[];page=browser.new_page(viewport={'width':1440,'height':1000});page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        open_all(page,wizard);expect(ready(page.get_by_test_id('armor-effects').filter(visible=True), interact=False)).to_contain_text('暂时不能施法')
        spell=page.get_by_test_id('combat-action-spell:fire-bolt');expect(ready(spell.get_by_test_id('quick-cast-cantrip'), interact=False)).to_be_disabled();expect(ready(spell.get_by_test_id('armor-casting-issue'), interact=False)).to_be_visible()
        checks=page.get_by_test_id('ability-checks');ready(checks.get_by_label('检定项目',exact=True)).select_option('stealth');ready(checks.get_by_label('录入本次实体骰',exact=True)).check()
        ready(checks.get_by_label('原始 d20 点数（2 颗）',exact=True)).fill('18 2');save(page,checks.get_by_test_id('roll-ability-check'))
        assert state(wizard)['history'][0]['total']==4
        own=page.get_by_test_id('saving-throws');expect(ready(own.get_by_test_id('effective-save-mode'), interact=False)).to_contain_text('劣势');ready(own.get_by_label('录入实体豁免骰',exact=True)).check()
        ready(own.get_by_label('原始 d20（2 颗）',exact=True)).fill('18');expect(ready(own.get_by_test_id('roll-saving-throw'), interact=False)).to_be_disabled()
        ready(own.get_by_label('原始 d20（2 颗）',exact=True)).fill('18 2');ready(own.get_by_label('已知 DC（可留空）',exact=True)).fill('10');save(page,own.get_by_test_id('roll-saving-throw'))
        expect(ready(own, interact=False)).to_contain_text('DC 10：失败');assert state(wizard)['history'][0]['mode']=='disadvantage'
        ready(own).scroll_into_view_if_needed();no_overflow(page);page.screenshot(path=str(artifacts/'armor-saves-desktop-zh.png'))
        page.reload(wait_until='networkidle');assert state(wizard)['history'][0]['rows'][0]['dice']==[18,2]
        ready(page.get_by_test_id('character-tab-equipment')).click();expect(ready(page.get_by_test_id('armor-effects').filter(visible=True), interact=False)).to_be_visible()
        item=record(wizard)['inventory'][0];save(page,page.get_by_test_id('inventory-row-'+str(item['id'])).get_by_role('button',name='卸下',exact=True))
        ready(page.get_by_test_id('character-tab-combat')).click();expect(page.get_by_test_id('armor-effects').filter(visible=True)).to_have_count(0)
        spell=page.get_by_test_id('combat-action-spell:fire-bolt');expect(ready(spell.get_by_test_id('quick-cast-cantrip'), interact=False)).to_be_enabled();save(page,spell.get_by_test_id('quick-cast-cantrip'))
        assert len(state(wizard)['classState']['spellRolls'])==1
        open_all(page,fighter);reroll=page.get_by_test_id('class-controls-indomitable');expect(ready(reroll.get_by_test_id('effective-save-mode'), interact=False)).to_contain_text('劣势')
        ready(reroll.get_by_label('使用实体骰',exact=True)).check();ready(reroll.get_by_label('原始骰点',exact=True)).fill('20');ready(reroll.get_by_label('本次豁免已失败；采用新结果',exact=True)).check()
        expect(ready(reroll.get_by_test_id('resolve-class-action'), interact=False)).to_be_disabled();ready(reroll.get_by_label('保留的另一颗原始 d20（本次只重掷一颗）',exact=True)).fill('2');save(page,reroll.get_by_test_id('resolve-class-action'))
        assert state(fighter)['history'][0]['rows'][0]['dice']==[20,2]
        mobile=browser.new_page(viewport={'width':390,'height':844});mobile.on('pageerror',lambda e:errors.append(str(e)));mobile.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        mobile.add_init_script("localStorage.setItem('dnd-language','en')");open_all(mobile,monk,True)
        diamond=mobile.get_by_test_id('class-controls-diamond-soul');expect(ready(diamond.get_by_test_id('effective-save-mode'), interact=False)).to_contain_text('Disadvantage')
        ready(diamond.get_by_label('Use physical dice',exact=True)).check();ready(diamond.get_by_label('Raw d20 result',exact=True)).fill('19')
        ready(diamond.get_by_label('Other original d20 to keep (reroll only one die)',exact=True)).fill('3');ready(diamond.get_by_label('This save failed; its failure is not recorded yet; use the reroll',exact=True)).check()
        button=diamond.get_by_test_id('resolve-class-action');ready(button).focus();ready(button).scroll_into_view_if_needed();box=button.bounding_box();assert box and box['height']>=44 and box['y']>=120
        no_overflow(mobile);mobile.screenshot(path=str(artifacts/'armor-reroll-mobile-en.png'));save(mobile,button)
        assert state(monk)['history'][0]['rows'][0]['dice']==[19,3];assert json.loads(record(monk)['feature_resources_json'])['rule:monk:ki']['used']==1
        defense=mobile.get_by_test_id('class-controls-patient-defense');save(mobile,defense.get_by_test_id('resolve-class-action'))
        c=record(monk);api(f'/characters/{monk}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':c['revision'],
            'selection':{'ability':'apply-self-effect','name':'Blindness','kind':'spell','conditions':['blinded']}})
        open_all(mobile,monk,True);own=mobile.get_by_test_id('saving-throws')
        expect(own.get_by_label('I can see the effect causing this Dexterity save',exact=True)).not_to_be_checked()
        expect(ready(own.get_by_test_id('effective-save-mode'), interact=False)).to_contain_text('Normal')
        ready(own.get_by_label('Enter physical save dice',exact=True)).check();ready(own.get_by_label('Raw d20 (1 dice)',exact=True)).fill('12');save(mobile,own.get_by_test_id('roll-saving-throw'))
        assert state(monk)['history'][0]['mode']=='normal';assert json.loads(record(monk)['feature_resources_json'])['rule:monk:ki']['used']==2
        item=record(monk)['inventory'][0];api(f'/characters/{monk}/actions','POST',{'type':'updateInventory','itemId':item['id'],'isEquipped':False})
        open_all(mobile,monk,True);own=mobile.get_by_test_id('saving-throws');expect(ready(own.get_by_test_id('effective-save-mode'), interact=False)).to_contain_text('Advantage')
        ready(own.get_by_label('Enter physical save dice',exact=True)).check();ready(own.get_by_label('Raw d20 (2 dice)',exact=True)).fill('18 3');save(mobile,own.get_by_test_id('roll-saving-throw'))
        assert state(monk)['history'][0]['rows'][0]['dice']==[18,3];assert state(monk)['history'][0]['total']==25
        ready(own).scroll_into_view_if_needed();no_overflow(mobile);mobile.screenshot(path=str(artifacts/'dodge-save-mobile-en.png'))
        assert not errors,errors;browser.close()
    print('Armor UI passed: inline spell gates and item removal, real stealth and saving dice, persistent results, Indomitable/Diamond Soul retained dice, Chinese desktop and English 390px')
finally:
    for id in reversed(ids):api(f'/characters/{id}','DELETE')
