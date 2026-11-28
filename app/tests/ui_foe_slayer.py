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
      '_features':[{'feature_id':f,'name':f} for f in ['favored-enemy-1-type','favored-enemy-2-types','favored-enemy-3-enemies','foe-slayer']], '_inventory':[{'equipment_id':'rapier','quantity':1}]})
    ids.append(r['id']);action(r['id'],{'ability':'configure-favored-enemy','level':1,'choice':{'kind':'type','type':'dragon'},'speaks':False});return r['id']
try:
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        for lang in ['zh','en']:
            zh=lang=='zh';l=lambda cn,en:cn if zh else en
            context=browser.new_context(viewport={'width':1440 if zh else 390,'height':1000 if zh else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            id=create();attack=action(id,{'ability':'weapon-roll','weaponId':'rapier','kind':'attack','options':{},'context':{'attackTarget':{'target':'Dragon','creature':True}},'manual':[18]});root=combat(id)['history'][0]['id']
            page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            row=page.get_by_test_id('combat-action-weapon:rapier');window=row.get_by_test_id('foe-slayer-window-attack')
            ready(window.get_by_label(l('屠灭众敌资格','Foe Slayer eligibility'),exact=True)).select_option('enemy');ready(window.get_by_label(l('屠灭目标生物类型','Foe Slayer target type'),exact=True)).select_option('dragon')
            button=window.get_by_role('button',name=l('追加屠灭众敌加值','Add Foe Slayer modifier'),exact=True);expect(ready(button, interact=False)).to_be_disabled()
            ready(window.get_by_label(l('此结果的效果尚未应用','The effects of this result have not been applied'),exact=True)).check()
            draft=row.get_by_test_id('foe-slayer-before');ready(draft.get_by_label(l('屠灭众敌资格','Foe Slayer eligibility'),exact=True)).select_option('enemy');ready(draft.get_by_label(l('屠灭目标生物类型','Foe Slayer target type'),exact=True)).select_option('dragon')
            before=record(id);ready(button).dblclick();expect(ready(window.get_by_test_id('roll-total'), interact=False)).to_have_text('22');assert record(id)['revision']==before['revision']+1
            assert next(r for r in combat(id)['history'] if r['id']==root)['total']==18
            expect(ready(window.get_by_test_id('foe-slayer-receipt'), interact=False)).to_contain_text('+4')
            ready(row.get_by_label(l('命中情况','Attack outcome'),exact=True)).select_option('hit');expect(ready(row.get_by_test_id('quick-damage'), interact=False)).to_be_enabled()
            page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click();expect(ready(window.get_by_test_id('roll-total'), interact=False)).to_have_text('22')
            ready(row.get_by_label(l('命中情况','Attack outcome'),exact=True)).select_option('hit');ready(row.get_by_test_id('quick-damage')).click()
            next_turn(id);page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            ready(row.get_by_label(l('本击目标','Attack target'),exact=True)).fill('Dragon')
            pre=row.get_by_test_id('foe-slayer-before');ready(pre.get_by_label(l('加值用于','Apply modifier to'),exact=True)).select_option('attack')
            ready(pre.get_by_label(l('屠灭众敌资格','Foe Slayer eligibility'),exact=True)).select_option('enemy');ready(pre.get_by_label(l('屠灭目标生物类型','Foe Slayer target type'),exact=True)).select_option('dragon')
            expect(ready(row.get_by_test_id('weapon-attack-rapier'), interact=False)).to_have_text('+14')
            ready(row.get_by_test_id('quick-attack')).click();expect(ready(pre.get_by_label(l('屠灭众敌资格','Foe Slayer eligibility'),exact=True), interact=False)).to_have_value('')
            assert combat(id)['history'][0]['foeSlayer']['timing']=='before';assert combat(id)['history'][0]['foeSlayer']['kind']=='attack'
            next_turn(id);action(id,{'ability':'weapon-roll','weaponId':'rapier','kind':'damage','hit':True,'options':{},'context':{'attackTarget':{'target':'Dragon','creature':True}},'manual':[8]})
            page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click();dw=row.get_by_test_id('foe-slayer-window-damage')
            ready(dw.get_by_label(l('屠灭众敌资格','Foe Slayer eligibility'),exact=True)).select_option('enemy');ready(dw.get_by_label(l('屠灭目标生物类型','Foe Slayer target type'),exact=True)).select_option('dragon');ready(dw.get_by_label(l('此结果的效果尚未应用','The effects of this result have not been applied'),exact=True)).check()
            ready(dw.get_by_role('button',name=l('追加屠灭众敌加值','Add Foe Slayer modifier'),exact=True)).click();expect(ready(dw.get_by_test_id('roll-total'), interact=False)).to_have_text('12')
            ready(dw).scroll_into_view_if_needed();page.screenshot(path=str(artifacts/f'foe-slayer-{lang}.png'));assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
            assert not errors,errors;context.close()
        browser.close()
    print('PASS Foe Slayer weapon UI: inline pre-roll attack preview, post-roll attack and damage, explicit unapplied effects, shared turn use, double-click, reload, Chinese desktop and English 390px')
finally:
    for id in ids[::-1]:api(f'/characters/{id}','DELETE')
