from combat_navigation import ready
"""Natural class riders are chosen inline and paid with actual hit damage."""
import json, os, re, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API,UI=os.environ['API_BASE_URL'],os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids=[];artifacts=Path(os.environ.get('TEMP','.'))/'dnd-combat-acceptance';artifacts.mkdir(parents=True,exist_ok=True)
features=['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed','moon--circle-forms--lvl2','moon--combat-wild-shape--lvl2']
from tracked_fixture import tracked_creation_body

def api(path,method='GET',body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Content-Type':'application/json'})) as r:return json.load(r)
def record(id):return api(f'/characters/{id}')
def state(id):return json.loads(record(id)['combat_state_json'])
def act(id,selection):return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':record(id)['revision'],'selection':selection})
def create(cls,level,extra):
    r=api('/characters','POST',{'name':'天然攻击职业联动验收','race_id':'human','class_id':'druid','level':level+2,'max_hp':30,'current_hp':21,
      'ability_scores_json':'{"str":14,"dex":14,"con":14,"int":12,"wis":18,"cha":16}','_classes':[{'class_id':'druid','level':2},{'class_id':cls,'level':level}],
      '_features':[{'feature_id':f,'name':f} for f in features+extra]});ids.append(r['id']);act(r['id'],{'ability':'wild-shape','formId':'brown-bear','timing':'bonus','seen':True,'mergeEquipment':True});return r['id']
def row(page,id):
    a=next(a for a in state(id)['classState']['druid']['shape']['form']['actions'] if a['nameEn']=='Bite')
    return page.get_by_test_id('natural-'+a['id'])
def open_all(page,id,en=False):
    page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click()
def save(page,button):
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as r:ready(button).click()
    assert r.value.status==200,r.value.text()
def no_overflow(page):assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
try:
    paladin=create('paladin',11,['divine-smite','improved-divine-smite'])
    bard=create('bard',6,['bardic-inspiration-d8','swords--blade-flourish--lvl3'])
    monk=create('monk',5,['ki','stunning-strike'])
    tempest=create('cleric',8,['channel-divinity-1-rest','tempest--channel-divinity-destructive-wrath--lvl2','tempest--divine-strike--lvl8'])
    grave=create('cleric',2,['channel-divinity-1-rest','grave--channel-divinity-path-to-the-grave--lvl2'])
    act(grave,{'ability':'path-to-grave','target':'Guard','visibleWithin30':True});act(grave,{'ability':'next-turn'});act(grave,{'ability':'start-own-turn'})
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True);errors=[]
        page=browser.new_page(viewport={'width':1440,'height':1000});page.add_init_script("localStorage.setItem('dnd-language','zh')")
        page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        open_all(page,paladin);natural=page.get_by_test_id('natural-actions');bite=row(page,paladin)
        ready(natural.get_by_label('形态攻击目标',exact=True)).fill('守卫');ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('20')
        save(page,bite.get_by_role('button',name=re.compile(r'^命中 [+-]')))
        open_all(page,paladin);bite=row(page,paladin);options=bite.get_by_test_id('natural-class-options')
        expect(ready(options, interact=False)).to_be_visible()
        ready(options.get_by_label('至圣斩法术位',exact=True)).select_option('regular:2')
        expect(ready(bite.get_by_test_id('natural-damage-preview'), interact=False)).to_contain_text('6d8')
        ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('1');expect(ready(bite.get_by_role('button',name='暴击伤害',exact=True), interact=False)).to_be_disabled()
        ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('1 2 3 4 5 6 7 8 1 2');save(page,bite.get_by_role('button',name='暴击伤害',exact=True))
        assert state(paladin)['history'][0]['total']==43;assert json.loads(record(paladin)['spell_slots_used_json'])[1]==1
        ready(natural.get_by_text('43',exact=True).first).scroll_into_view_if_needed();no_overflow(page);page.screenshot(path=str(artifacts/'natural-smite-desktop-zh.png'))
        open_all(page,paladin);assert state(paladin)['history'][0]['total']==43
        mobile=browser.new_page(viewport={'width':390,'height':844});mobile.add_init_script("localStorage.setItem('dnd-language','en')")
        mobile.on('pageerror',lambda e:errors.append(str(e)));mobile.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        open_all(mobile,bard,True);natural=mobile.get_by_test_id('natural-actions');bite=row(mobile,bard)
        ready(natural.get_by_label('Form attack target',exact=True)).fill('Guard');ready(natural.get_by_label('Physical form attack dice',exact=True)).fill('20')
        save(mobile,bite.get_by_role('button',name=re.compile(r'^Attack [+-]')))
        ready(bite.get_by_label('Blade Flourish',exact=True)).select_option('defensive');ready(natural.get_by_label('Physical form attack dice',exact=True)).fill('1 2 3 4')
        button=bite.get_by_role('button',name='Critical damage',exact=True);ready(button).focus();ready(button).scroll_into_view_if_needed();box=button.bounding_box();assert box and box['height']>=44 and box['y']>=120
        save(mobile,button);assert state(bard)['classState']['bard']['flourishAc']==3;assert json.loads(record(bard)['feature_resources_json'])['rule:bard:bardic-inspiration']['used']==1
        no_overflow(mobile);mobile.screenshot(path=str(artifacts/'natural-flourish-mobile-en.png'))
        open_all(mobile,monk,True);natural=mobile.get_by_test_id('natural-actions');bite=row(mobile,monk)
        ready(natural.get_by_label('Form attack target',exact=True)).fill('Guard');ready(natural.get_by_label('Physical form attack dice',exact=True)).fill('14');save(mobile,bite.get_by_role('button',name=re.compile(r'^Attack [+-]')))
        ready(bite.get_by_label('Stunning Strike: spend 1 ki and record the target CON save',exact=True)).check();ready(natural.get_by_label('Physical form attack dice',exact=True)).fill('3');save(mobile,bite.get_by_role('button',name='Hit damage',exact=True))
        assert json.loads(record(monk)['feature_resources_json'])['rule:monk:ki']['used']==1
        save(mobile,mobile.get_by_role('button',name='Target failed save',exact=True));assert state(monk)['classState']['monk']['stuns'][0]['save']=='failed'
        open_all(page,tempest);natural=page.get_by_test_id('natural-actions');bite=row(page,tempest)
        ready(natural.get_by_label('形态攻击目标',exact=True)).fill('守卫');ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('20')
        save(page,bite.get_by_role('button',name=re.compile(r'^命中 [+-]')))
        ready(bite.get_by_label('神圣打击',exact=True)).select_option('tempest--divine-strike--lvl8')
        domain=bite.get_by_test_id('domain-damage-options');ready(domain.get_by_label(re.compile('毁灭狂怒：雷鸣'))).check()
        expect(ready(domain, interact=False)).to_contain_text('仅录入其他类型的原始骰')
        ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('1 2 8 8');expect(ready(bite.get_by_role('button',name='暴击伤害',exact=True), interact=False)).to_be_disabled()
        ready(natural.get_by_label('形态攻击实体骰',exact=True)).fill('1 2');save(page,bite.get_by_role('button',name='暴击伤害',exact=True))
        assert state(tempest)['history'][0]['total']==23;assert state(tempest)['history'][0]['rows'][1]['maximized']
        assert json.loads(record(tempest)['feature_resources_json'])['rule:channel-divinity']['used']==1
        result=natural.get_by_test_id('roll-result');expect(ready(result, interact=False)).to_contain_text('[8, 8]');ready(result).scroll_into_view_if_needed();no_overflow(page)
        page.screenshot(path=str(artifacts/'natural-tempest-desktop-zh.png'))
        open_all(mobile,grave,True);natural=mobile.get_by_test_id('natural-actions');bite=row(mobile,grave)
        ready(natural.get_by_label('Form attack target',exact=True)).fill('Guard');ready(natural.get_by_label('Physical form attack dice',exact=True)).fill('20')
        save(mobile,bite.get_by_role('button',name=re.compile(r'^Attack [+-]')))
        grave_state=state(grave);grave_id=grave_state['classState']['cleric']['domains']['graves'][0]['id']
        act(grave,{'ability':'grave-hit','graveId':grave_id,'self':True,'attacker':'Self','attackId':grave_state['history'][0]['id'],'firstAlliedHit':True})
        open_all(mobile,grave,True);natural=mobile.get_by_test_id('natural-actions');bite=row(mobile,grave)
        domain=bite.get_by_test_id('domain-damage-options');ready(domain.get_by_label('Path to the Grave target',exact=True)).select_option(grave_id)
        expect(ready(domain, interact=False)).to_contain_text('hit recorded');ready(domain.get_by_label('Target piercing',exact=True)).select_option('resistant')
        ready(natural.get_by_label('Physical form attack dice',exact=True)).fill('1 2');button=bite.get_by_role('button',name='Critical damage',exact=True)
        ready(button).focus();ready(button).scroll_into_view_if_needed();box=button.bounding_box();assert box and box['height']>=44 and box['y']>=120
        save(mobile,button);assert state(grave)['history'][0]['total']==6;assert state(grave)['history'][0]['targetDamage']['base']==7
        assert state(grave)['classState']['cleric']['domains']['graves'][0]['status']=='resolved'
        assert json.loads(record(grave)['feature_resources_json'])['rule:channel-divinity']['used']==1
        result=natural.get_by_test_id('grave-final-damage');expect(ready(result, interact=False)).to_contain_text('Guard');expect(ready(result, interact=False)).to_contain_text('Base damage 7')
        ready(result).scroll_into_view_if_needed();no_overflow(mobile);mobile.screenshot(path=str(artifacts/'natural-grave-mobile-en.png'))
        expect(ready(domain.get_by_label('Path to the Grave target',exact=True), interact=False)).to_have_value(grave_id)
        expect(ready(domain, interact=False)).to_contain_text('Curse expired, consumed, or for another target')
        ready(domain.get_by_label('Path to the Grave target',exact=True)).select_option('')
        expect(bite.get_by_test_id('domain-damage-options')).to_have_count(0)
        open_all(mobile,grave,True);assert state(grave)['history'][0]['total']==6
        no_overflow(mobile);assert not errors,errors;browser.close()
    print('Natural domain UI passed: selective maximum raw dice, displayed maximum rows, reloaded bound critical curse, resistance and no second cost')
    print('Natural class UI passed: direct critical Smite with one cost, reload, separate Flourish effect die and linked Stunning Strike saves, Chinese desktop and English mobile')
finally:
    for id in reversed(ids):api(f'/characters/{id}','DELETE')
