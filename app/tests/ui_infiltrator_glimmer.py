import json
import os
import uuid
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
def api(path, method='GET', body=None):
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)
def read(id): return api(f'/characters/{id}')
def state(id): return json.loads(read(id)['combat_state_json'])
def action(id, selection):
    return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': read(id)['revision'], 'selection': selection})
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        for lang in ['zh', 'en']:
            l = lambda cn, en: cn if lang == 'zh' else en
            context = browser.new_context(viewport={'width':1440 if lang=='zh' else 390,'height':1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
            page.on('response',lambda response:errors.append('API: '+response.text()) if '/actions' in response.url and response.status>=400 else None)
            features=['armorer--arcane-armor--lvl3','armorer--tools-of-the-trade--lvl3','armorer--armor-model--lvl3','armorer--perfected-armor--lvl15']
            c=api('/characters','POST',{'name':'Infiltrator UI','race_id':'human','class_id':'artificer','level':15,'max_hp':80,'current_hp':80,
                'ability_scores_json':'{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
                '_classes':[{'class_id':'artificer','subclass_id':'armorer','level':15}], '_features':[{'feature_id':f,'name':f} for f in features],
                '_inventory':[{'equipment_id':'plate-armor','quantity':1,'is_equipped':1},{'equipment_id':'smiths-tools','quantity':1},{'equipment_id':'longsword','quantity':1}]})
            id=c['id'];ids.append(id);plate=c['inventory'][0]['instance_id'];smith=c['inventory'][1]['instance_id']
            action(id,{'ability':'arcane-armor','itemKey':plate,'toolKey':smith,'toolsHeld':True,'wearingArmor':True})
            armor_id=state(id)['classState']['artificer']['arcaneArmor']['current']['id']
            action(id,{'ability':'armor-model','armorId':armor_id,'model':'infiltrator','toolKey':smith,'toolsHeld':True})
            def shoot():
                attack=action(id,{'ability':'weapon-roll','weaponId':'armorer:lightning-launcher','kind':'attack','options':{},'context':{'attackTarget':{'target':'Ogre','creature':True}},'manual':[30]})
                aid=json.loads(attack['combat_state_json'])['history'][0]['id']
                action(id,{'ability':'weapon-roll','weaponId':'armorer:lightning-launcher','kind':'damage','attackId':aid,'hit':True,'options':{},'context':{'attackTarget':{'target':'Ogre','creature':True}},'manual':[8]})
            shoot();page.goto(f'{UI}/characters/{id}',wait_until='networkidle');page.get_by_role('button',name=l('全部','All'),exact=True).click()
            panel=page.get_by_test_id('glimmer-controls');expect(panel).to_be_visible()
            panel.get_by_test_id('glimmer-actual').fill('8');expect(panel.get_by_test_id('glimmer-confirm-damage')).to_be_disabled();panel.get_by_test_id('glimmer-applied').check()
            before=read(id)['revision'];button=panel.get_by_test_id('glimmer-confirm-damage');assert button.bounding_box()['height']>=44;button.dblclick()
            expect(panel.get_by_test_id('glimmer-active')).to_contain_text('8');assert read(id)['revision']==before+1
            sword=page.get_by_test_id('weapon-controls').filter(has=page.get_by_test_id('weapon-attack-longsword'))
            sword.get_by_label(l('本击目标','Attack target'),exact=True).fill('Ogre');expect(sword.get_by_test_id('quick-attack')).to_be_enabled()
            sword.get_by_test_id('quick-options').click();sword.get_by_label(l('实体骰录入','Physical dice'),exact=True).check()
            sword.get_by_label(l('实体骰类型','Physical roll kind'),exact=True).select_option('attack')
            sword.get_by_label(l('命中合计 · 包含加值的合计','Attack total · Total including modifiers'),exact=True).fill('25')
            before=read(id)['revision'];sword.get_by_role('button',name=l('记录并结算','Record & resolve'),exact=True).dblclick();expect(panel.get_by_test_id('glimmer-claim')).to_contain_text('25');assert read(id)['revision']==before+1
            sword.get_by_label(l('命中情况','Attack outcome'),exact=True).select_option('critical');sword.get_by_label(l('实体骰类型','Physical roll kind'),exact=True).select_option('damage')
            sword.get_by_label(l('长剑 · 挥砍 · 包含加值的合计','Longsword · Slashing · Total including modifiers'),exact=True).fill('9')
            sword.get_by_label(l('完美装甲发光附伤 · 闪电 · 包含加值的合计','Perfected Armor glimmer damage · Lightning · Total including modifiers'),exact=True).fill('7')
            sword.get_by_role('button',name=l('记录并结算','Record & resolve'),exact=True).click();expect(panel.get_by_test_id('glimmer-claim')).to_contain_text(l('闪电附伤 7','Extra lightning damage 7'))
            panel.get_by_test_id('glimmer-apply-bonus').click();expect(panel.get_by_test_id('glimmer-bonus-applied')).to_be_visible()
            page.reload(wait_until='networkidle');expect(panel.get_by_test_id('glimmer-claim')).to_contain_text('7');expect(panel.get_by_test_id('glimmer-bonus-applied')).to_be_visible()
            incoming=panel.get_by_test_id('glimmer-incoming');incoming.get_by_test_id('glimmer-attack-confirm').check();incoming.get_by_test_id('glimmer-modifier').fill('3');incoming.get_by_test_id('glimmer-attack-raw').fill('3 16')
            with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:incoming.get_by_test_id('glimmer-roll-attack').click()
            assert response.value.status==200;assert state(id)['history'][0]['total']==6
            rest=page.get_by_test_id('rest-controls')
            if rest.get_attribute('open') is None:rest.locator('summary').first.click()
            page.get_by_test_id('short-rest').click();page.get_by_test_id('confirm-rest').click();expect(page.get_by_test_id('rest-preview')).to_have_count(0);expect(panel.get_by_test_id('glimmer-incoming')).to_have_count(0)
            shoot();page.reload(wait_until='networkidle');panel.get_by_test_id('glimmer-actual').fill('8');panel.get_by_test_id('glimmer-applied').check();panel.get_by_test_id('glimmer-confirm-damage').click()
            external=panel.get_by_test_id('glimmer-external');expect(external).to_be_visible();external.get_by_test_id('glimmer-attacker').fill('Ally');external.get_by_test_id('glimmer-attack-confirm').check();external.get_by_test_id('glimmer-attack-raw').fill('20')
            expect(external.get_by_test_id('glimmer-roll-attack')).to_be_disabled();external.get_by_test_id('glimmer-attack-raw').fill('20 8');external.get_by_test_id('glimmer-roll-attack').click()
            result=panel.get_by_test_id('glimmer-external-result');expect(result.get_by_test_id('glimmer-outcome')).to_have_value('critical');expect(result.get_by_test_id('glimmer-outcome')).to_be_disabled()
            result.get_by_test_id('glimmer-damage-raw').fill('3');expect(result.get_by_test_id('glimmer-resolve-damage')).to_be_disabled();result.get_by_test_id('glimmer-damage-raw').fill('3 4');result.get_by_test_id('glimmer-resolve-damage').click()
            panel.get_by_test_id('glimmer-apply-bonus').click();expect(panel.get_by_test_id('glimmer-bonus-applied')).to_be_visible();expect(panel.get_by_test_id('glimmer-external')).to_have_count(0);expect(panel.get_by_test_id('glimmer-incoming')).to_be_visible()
            page.reload(wait_until='networkidle');expect(panel.get_by_test_id('glimmer-claim')).to_contain_text('Ally');expect(panel.get_by_test_id('glimmer-claim')).to_contain_text('7')
            assert not errors,errors;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True);panel.scroll_into_view_if_needed();page.screenshot(path=str(artifacts/f'glimmer-{lang}.png'))
            rest=page.get_by_test_id('rest-controls')
            if rest.get_attribute('open') is None:rest.locator('summary').first.click()
            page.get_by_test_id('long-rest').click();page.get_by_test_id('confirm-rest').click();expect(page.get_by_test_id('rest-preview')).to_have_count(0);expect(panel.get_by_test_id('glimmer-incoming')).to_have_count(0)
            context.close()
        browser.close()
    print('PASS Infiltrator UI: zh1440/en390 actual damage acknowledgement, physical weapon critical and automatic rider, duplicate click once, target receipt, incoming disadvantage, allied critical dice validation, reload, short/long rest, 44px and no overflow')
finally:
    for id in ids:api(f'/characters/{id}','DELETE')
