from combat_navigation import ready
"""Inline Foe Slayer before/after rolls, using isolated actors in both languages."""
import json
import os
import uuid
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)


from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    request = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method,
                                     headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response:
        return json.load(response)


def record(id):return api(f'/characters/{id}')
def combat(id):return json.loads(record(id)['combat_state_json'])
def action(id,selection):return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':record(id)['revision'],'selection':selection})
def next_turn(id):action(id,{'ability':'next-turn'});action(id,{'ability':'start-own-turn'})
def create():
    r=api('/characters','POST',{'name':'Foe Slayer UI acceptance','race_id':'human','class_id':'ranger','level':20,'max_hp':100,'current_hp':100,
      'ability_scores_json':'{"str":18,"dex":14,"con":14,"int":12,"wis":18,"cha":12}','_classes':[{'class_id':'ranger','level':20}],
      '_features':[{'feature_id':f,'name':f} for f in ['favored-enemy-1-type','favored-enemy-2-types','favored-enemy-3-enemies','foe-slayer','tcoe2020--fighting-style-druidic-warrior']], '_spells':[{'spell_id':'thorn-whip','is_prepared':1,'casting_origin':'feature','spellcasting_source':'ranger'}], '_inventory':[{'equipment_id':'rapier','quantity':1}]})
    ids.append(r['id']);action(r['id'],{'ability':'configure-favored-enemy','level':1,'choice':{'kind':'type','type':'dragon'},'speaks':False});return r['id']
try:
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        for lang in ['zh','en']:
            zh=lang=='zh';l=lambda cn,en:cn if zh else en
            context=browser.new_context(viewport={'width':1440 if zh else 390,'height':1000 if zh else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            id=create();page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            row=page.get_by_test_id('combat-action-spell:thorn-whip')
            def start():
                cast_button = ready(row.get_by_test_id('quick-cast-cantrip'))
                prior_sessions = row.get_by_test_id('spell-roll-session').count()
                with page.expect_response(lambda response: '/actions' in response.url and response.request.method == 'POST') as response:
                    cast_button.click()
                assert response.value.status == 200, response.value.text()
                expect(row.get_by_test_id('spell-roll-session')).to_have_count(prior_sessions + 1)
                inst=row.get_by_test_id('spell-roll-instance-0').first
                ready(inst.get_by_label(l('录入实体骰','Enter physical dice'),exact=True)).check()
                ready(inst.get_by_label(l('攻击目标','Attack target'),exact=True)).fill('Dragon')
                ready(inst.get_by_role('textbox',name=l('命中原始骰点','Raw attack dice'),exact=True)).fill('10')
                return inst
            def enemy(container):
                ready(container.get_by_label(l('屠灭众敌资格','Foe Slayer eligibility'),exact=True)).select_option('enemy')
                ready(container.get_by_label(l('屠灭目标生物类型','Foe Slayer target type'),exact=True)).select_option('dragon')
            def roll_damage(inst):
                ready(inst.get_by_test_id('spell-outcome-hit')).click()
                ready(inst.get_by_role('textbox',name=l('伤害原始骰点','Raw damage dice'),exact=True)).fill('2,2,2,2')
                ready(inst.get_by_test_id('spell-roll-damage')).click();expect(ready(inst.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('8')
            inst=start();enemy(inst.get_by_test_id('spell-foe-slayer-before'));ready(inst.get_by_test_id('spell-roll-attack')).click()
            expect(ready(inst.get_by_test_id('spell-attack-result'), interact=False)).to_contain_text('24');expect(ready(inst.get_by_test_id('foe-slayer-receipt'), interact=False)).to_contain_text('+4');roll_damage(inst)
            ready(inst.get_by_test_id('spell-roll-applied')).click()
            next_turn(id);page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            inst=start();ready(inst.get_by_test_id('spell-roll-attack')).click();expect(ready(inst.get_by_test_id('spell-attack-result'), interact=False)).to_contain_text('20');ready(inst.get_by_test_id('spell-outcome-miss')).click()
            aw=inst.get_by_test_id('foe-slayer-window-attack');enemy(aw);button=aw.get_by_role('button',name=l('追加屠灭众敌加值','Add Foe Slayer modifier'),exact=True);expect(ready(button, interact=False)).to_be_disabled()
            ready(aw.get_by_label(l('此结果的效果尚未应用','The effects of this result have not been applied'),exact=True)).check();before=record(id);ready(button).dblclick();expect(ready(inst.get_by_test_id('spell-attack-result'), interact=False)).to_contain_text('24');assert record(id)['revision']==before['revision']+1
            roll_damage(inst)
            next_turn(id);page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            inst=start();ready(inst.get_by_test_id('spell-roll-attack')).click();roll_damage(inst)
            dw=inst.get_by_test_id('foe-slayer-window-damage');enemy(dw);ready(dw.get_by_label(l('此结果的效果尚未应用','The effects of this result have not been applied'),exact=True)).check();ready(dw.get_by_role('button',name=l('追加屠灭众敌加值','Add Foe Slayer modifier'),exact=True)).click();expect(ready(inst.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('12')
            assert combat(id)['classState']['spellRolls'][-1]['instances'][0]['damage']['revision']==2
            page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click();inst=row.get_by_test_id('spell-roll-instance-0').first;expect(ready(inst.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('12')
            ready(inst.get_by_test_id('spell-roll-applied')).click();assert combat(id)['classState']['spellRolls'][-1]['instances'][0]['damage']['applied']
            ready(inst.get_by_test_id('spell-damage-result')).scroll_into_view_if_needed();page.screenshot(path=str(artifacts/f'foe-slayer-spells-{lang}.png'))
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth');assert not errors,errors;context.close()
        browser.close()
    print('PASS Foe Slayer spell UI: ranger cantrip pre-roll modifier, post-roll miss recheck, double-click once, raw damage and adjusted live total/version, effect application, refresh, Chinese desktop and English 390px')
finally:
    for id in ids[::-1]:api(f'/characters/{id}','DELETE')
