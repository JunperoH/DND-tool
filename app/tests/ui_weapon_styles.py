"""Inline weapon handling, persisted bonus attack and bilingual preset acceptance."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
def api(path, method='GET', body=None):
    with urllib.request.urlopen(urllib.request.Request(API+path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type':'application/json'})) as r: return json.load(r)
ids=[]
def create(style, weapons):
    c=api('/characters','POST',{'name':'剑舞风格验收','race_id':'human','class_id':'bard','level':6,'max_hp':40,'current_hp':40,
      'ability_scores_json':'{"str":14,"dex":18,"con":14,"int":10,"wis":10,"cha":18}',
      '_classes':[{'class_id':'bard','subclass_id':'swords','level':6}],
      '_features':[{'feature_id':'swords--fighting-style--lvl3','name':'Fighting Style'}],
      '_rule_choices':[{'choice_id':'choice--class-feature--swords-fighting-style-lvl3--3--1','option_type':'class_feature','option_id':style,'owner_type':'class_feature','owner_id':'swords--fighting-style--lvl3','class_id':'bard','level':3}],
      '_inventory':[{'equipment_id':w,'quantity':1,'is_equipped':1} for w in weapons]})
    ids.append(c['id']);return c['id']
def state(id):return json.loads(api(f'/characters/{id}')['combat_state_json'])
def turn(id, ability):
    c=api(f'/characters/{id}');api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':c['revision'],'selection':{'ability':ability}})
try:
    duelist=create('fighter-fighting-style-dueling',['longsword'])
    dual=create('fighter-fighting-style-two-weapon-fighting',['shortsword','dagger'])
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        page=browser.new_page(viewport={'width':1440,'height':1000});errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(f'{UI}/characters/{duelist}',wait_until='networkidle')
        weapon=page.get_by_test_id('combat-action-weapon:longsword')
        expect(weapon.get_by_test_id('quick-damage')).to_contain_text('1d8 +4')
        expect(weapon.get_by_test_id('weapon-handling')).to_contain_text('对决 +2 已计入伤害')
        weapon.get_by_label('持握方式',exact=True).select_option('two')
        expect(weapon.get_by_test_id('quick-damage')).to_contain_text('1d10 +2')
        expect(page.get_by_role('dialog')).not_to_be_visible()
        weapon.get_by_test_id('quick-damage').click()
        expect(weapon.get_by_test_id('quick-result')).to_be_visible()
        assert state(duelist)['history'][0]['formula']=='1d10 + 2'
        page.get_by_role('button',name='全部',exact=True).click()
        feature=page.get_by_test_id('combat-action-feature:swords--fighting-style--lvl3')
        expect(feature.get_by_test_id('weapon-style-summary')).to_contain_text('对决已接入武器伤害')
        expect(feature.get_by_role('button',name='配置骰组',exact=True)).not_to_be_visible()
        weapon.scroll_into_view_if_needed();page.screenshot(path=str(artifacts/'weapon-grip-desktop.png'))
        page.goto(f'{UI}/characters/{dual}',wait_until='networkidle')
        weapon=page.get_by_test_id('combat-action-weapon:shortsword')
        weapon.get_by_label('本击用途',exact=True).select_option('dagger')
        expect(weapon.get_by_test_id('quick-attack')).to_be_disabled()
        weapon.get_by_label('本回合已用另一手武器执行攻击动作，且附赠动作可用',exact=True).check()
        weapon.get_by_test_id('quick-options').click()
        weapon.get_by_label('实体骰录入',exact=True).check()
        weapon.get_by_label('实体骰类型',exact=True).select_option('attack')
        weapon.get_by_role('spinbutton').fill('19')
        weapon.get_by_role('button',name='记录并结算',exact=True).dblclick()
        expect(weapon.get_by_test_id('quick-result')).to_contain_text('19')
        assert len(state(dual)['history'])==1
        page.reload(wait_until='networkidle')
        weapon=page.get_by_test_id('combat-action-weapon:shortsword')
        expect(weapon.get_by_label('本击用途',exact=True)).to_have_value('dagger')
        expect(weapon.get_by_test_id('quick-attack')).to_be_disabled()
        weapon.get_by_label('命中情况',exact=True).select_option('critical')
        expect(weapon.get_by_test_id('quick-damage')).to_contain_text('2d6 +4')
        weapon.get_by_test_id('quick-options').click()
        weapon.get_by_label('实体骰录入',exact=True).check()
        weapon.get_by_role('spinbutton').fill('12')
        weapon.get_by_role('button',name='记录并结算',exact=True).dblclick()
        expect(weapon.get_by_test_id('quick-result')).to_contain_text('12')
        assert len(state(dual)['history'])==2
        expect(weapon.get_by_test_id('quick-damage')).to_be_disabled()
        weapon.get_by_role('button',name='保存组合预设',exact=True).click()
        page.get_by_test_id('preset-name').fill('短剑附赠攻击')
        page.get_by_test_id('save-dice-preset').click()
        expect(page.get_by_role('dialog')).not_to_be_visible()
        saved=state(dual)['presets'][0]
        assert saved['category']=='bonus' and saved['weaponOptions']['offhand']['otherWeaponId']=='dagger'
        assert not saved['weaponOptions']['critical'] and 'afterAttack' not in saved['weaponOptions']
        turn(dual,'next-turn');turn(dual,'start-own-turn')
        page.get_by_role('button',name='Switch to English',exact=True).click()
        page.set_viewport_size({'width':390,'height':844});page.reload(wait_until='networkidle')
        preset=page.get_by_test_id('combat-action-preset:'+saved['id'])
        expect(preset.get_by_label('Attack use',exact=True)).to_have_value('dagger')
        expect(preset.get_by_test_id('quick-attack')).to_be_disabled()
        preset.get_by_label('Used the Attack action with the other hand this turn; bonus action available',exact=True).check()
        preset.get_by_label('Attack outcome',exact=True).select_option('hit')
        preset.get_by_test_id('quick-damage').dblclick()
        expect(preset.get_by_test_id('quick-result')).to_be_visible()
        expect(preset.get_by_test_id('quick-damage')).to_be_disabled()
        assert len(state(dual)['history'])==3
        preset.scroll_into_view_if_needed();page.screenshot(path=str(artifacts/'weapon-offhand-mobile.png'))
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors,errors
        browser.close()
    print('Weapon styles UI: inline grip, one bonus strike, reload, preset and bilingual mobile passed')
finally:
    for id in ids:api(f'/characters/{id}','DELETE')
