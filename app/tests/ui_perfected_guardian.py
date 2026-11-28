from combat_navigation import ready
from tracked_fixture import tracked_creation_body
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
    body = tracked_creation_body(path, method, body)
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
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('response', lambda response: errors.append('API: ' + response.text()) if '/actions' in response.url and response.status >= 400 else None)
            features = ['armorer--arcane-armor--lvl3','armorer--tools-of-the-trade--lvl3','armorer--armor-model--lvl3','armorer--perfected-armor--lvl15']
            c = api('/characters', 'POST', {'name':'Guardian UI','race_id':'human','class_id':'artificer','level':15,'max_hp':80,'current_hp':80,
                'ability_scores_json':'{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
                '_classes':[{'class_id':'artificer','subclass_id':'armorer','level':15}], '_features':[{'feature_id':f,'name':f} for f in features],
                '_inventory':[{'equipment_id':'plate-armor','quantity':1,'is_equipped':1},{'equipment_id':'smiths-tools','quantity':1}]})
            id=c['id'];ids.append(id);plate=c['inventory'][0]['instance_id'];smith=c['inventory'][1]['instance_id']
            action(id,{'ability':'arcane-armor','itemKey':plate,'toolKey':smith,'toolsHeld':True,'wearingArmor':True})
            armor_id=state(id)['classState']['artificer']['arcaneArmor']['current']['id']
            action(id,{'ability':'armor-model','armorId':armor_id,'model':'guardian','toolKey':smith,'toolsHeld':True})
            page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name=l('反应','Reaction'),exact=True)).click()
            panel=page.get_by_test_id('guardian-controls');expect(ready(panel, interact=False)).to_be_visible();expect(ready(panel.get_by_test_id('guardian-uses'), interact=False)).to_contain_text('5/5')
            ready(panel.get_by_test_id('guardian-target')).fill('Ogre');ready(panel.get_by_test_id('guardian-size')).select_option('Huge');ready(panel.get_by_test_id('guardian-trigger-confirm')).check()
            ready(panel.get_by_test_id('guardian-distance')).fill('31');expect(ready(panel.get_by_test_id('guardian-activate'), interact=False)).to_be_disabled()
            ready(panel.get_by_test_id('guardian-distance')).fill('30');ready(panel.get_by_test_id('guardian-save-raw')).fill('1');button=panel.get_by_test_id('guardian-activate');before=read(id)['revision']
            assert button.bounding_box()['height']>=44;ready(button).dblclick();expect(ready(panel.get_by_test_id('guardian-followup'), interact=False)).to_be_visible();assert read(id)['revision']==before+1
            expect(ready(panel.get_by_test_id('guardian-uses'), interact=False)).to_contain_text('4/5')
            follow=panel.get_by_test_id('guardian-followup');ready(follow.get_by_test_id('guardian-destination')).fill('Beside me');ready(follow.get_by_test_id('guardian-move-confirm')).check()
            ready(follow.get_by_test_id('guardian-pull-distance')).fill('26');expect(ready(follow.get_by_test_id('guardian-pull'), interact=False)).to_be_disabled();ready(follow.get_by_test_id('guardian-pull-distance')).fill('25')
            with page.expect_response(lambda r: '/actions' in r.url and r.request.method == 'POST') as saved:
                ready(follow.get_by_test_id('guardian-pull')).click()
            assert saved.value.status == 200, saved.value.text()
            expect(ready(follow.get_by_test_id('guardian-weapon'), interact=False)).to_be_visible()
            ready(follow.get_by_test_id('armor-gauntlet-free')).check();ready(follow.get_by_test_id('quick-options')).click()
            ready(follow.get_by_label(l('实体骰录入','Physical dice'),exact=True)).check()
            ready(follow.get_by_label(l('实体骰类型','Physical roll kind'),exact=True)).select_option('attack')
            ready(follow.get_by_label(l('命中合计 · 包含加值的合计','Attack total · Total including modifiers'),exact=True)).fill('30')
            before=read(id)['revision'];ready(follow.get_by_role('button',name=l('记录并结算','Record & resolve'),exact=True)).dblclick()
            expect(ready(follow.get_by_test_id('quick-attack'), interact=False)).to_be_disabled();assert read(id)['revision']==before+1
            ready(follow.get_by_label(l('本击命中情况','Strike outcome'),exact=True)).select_option('hit')
            ready(follow.get_by_label(l('实体骰类型','Physical roll kind'),exact=True)).select_option('damage')
            ready(follow.get_by_label(l('雷霆战拳 · 雷鸣 · 包含加值的合计','Thunder Gauntlets · Thunder · Total including modifiers'),exact=True)).fill('10')
            ready(follow.get_by_role('button',name=l('记录并结算','Record & resolve'),exact=True)).click();expect(panel.get_by_test_id('guardian-followup')).to_have_count(0)
            expect(ready(panel.get_by_test_id('guardian-receipt').first, interact=False)).to_contain_text(l('伤害 10','Damage 10'))
            page.reload(wait_until='networkidle');expect(ready(panel.get_by_test_id('guardian-receipt').first, interact=False)).to_contain_text(l('伤害 10','Damage 10'));expect(ready(panel.get_by_test_id('guardian-uses'), interact=False)).to_contain_text('4/5')
            ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            rest=page.get_by_test_id('rest-controls')
            if rest.get_attribute('open') is None:ready(rest.locator('summary').first).click()
            ready(page.get_by_test_id('short-rest')).click();ready(page.get_by_test_id('confirm-rest')).click();expect(page.get_by_test_id('rest-preview')).to_have_count(0);expect(ready(panel.get_by_test_id('guardian-uses'), interact=False)).to_contain_text('4/5')
            ready(page.get_by_test_id('long-rest')).click();ready(page.get_by_test_id('confirm-rest')).click();expect(page.get_by_test_id('rest-preview')).to_have_count(0);expect(ready(panel.get_by_test_id('guardian-uses'), interact=False)).to_contain_text('5/5')
            assert not errors,errors;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True);ready(panel).scroll_into_view_if_needed();page.screenshot(path=str(artifacts/f'guardian-{lang}.png'))
            context.close()
        browser.close()
    print('PASS Guardian UI: zh1440/en390 reaction filter, trigger/range/save, confirmed pull, one physical melee attack and damage, double-click once, direct receipt, reload, short/long rest, 44px/no overflow')
finally:
    for id in ids:api(f'/characters/{id}','DELETE')
