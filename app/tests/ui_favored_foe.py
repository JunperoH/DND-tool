from combat_navigation import ready
"""Inline target marking and transfer, using isolated actors in both languages."""
import json
import re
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


FF='tcoe2020--ranger-favored-foe'
RESOURCE='rule:ranger:favored-foe'
def record(id): return api(f'/characters/{id}')
def combat(id): return json.loads(record(id)['combat_state_json'])
def action(id, selection): return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':record(id)['revision'],'selection':selection})
def create(form=False):
    r=api('/characters','POST',{'name':'Favored Foe UI acceptance','race_id':'human','class_id':'ranger','level':8,'max_hp':60,'current_hp':60,
        'ability_scores_json':'{"str":14,"dex":14,"con":14,"int":12,"wis":18,"cha":18}',
        '_classes':[{'class_id':'ranger','level':6},{'class_id':'druid' if form else 'warlock','level':2}],
        '_features':[{'feature_id':FF,'name':'宿怨','name_en':'Favored Foe'}]+([{'feature_id':f,'name':f} for f in ['wild-shape-cr-1-4-or-below-no-flying-or-swim-speed','moon--circle-forms--lvl2','moon--combat-wild-shape--lvl2']] if form else []),
        '_rule_choices':[{'choice_id':'choice--optional--'+FF,'owner_type':'class_feature','owner_id':FF,'option_type':'class_feature','option_id':FF,'class_id':'ranger','level':1}],
        '_inventory':[{'equipment_id':'rapier','quantity':1}], '_spells':[{'spell_id':'eldritch-blast','spellcasting_source':'warlock','is_prepared':1}]})
    ids.append(r['id']);return r['id']
def next_turn(id):
    action(id,{'ability':'next-turn'});action(id,{'ability':'start-own-turn'})
try:
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        for lang in ['zh','en']:
            zh=lang=='zh';l=lambda cn,en:cn if zh else en
            context=browser.new_context(viewport={'width':1440 if zh else 390,'height':1000 if zh else 844})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            id=create()
            action(id,{'ability':'weapon-roll','weaponId':'rapier','kind':'attack','options':{},'context':{'attackTarget':{'target':'Guard','creature':True}},'manual':[20]})
            page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            row=page.get_by_test_id('combat-action-weapon:rapier');choice=row.get_by_test_id('favored-foe-choice')
            ready(row.get_by_label(l('命中情况','Attack outcome'),exact=True)).select_option('critical')
            ready(choice.get_by_role('combobox')).select_option('mark')
            expect(ready(row.get_by_test_id('quick-damage'), interact=False)).to_be_disabled()
            ready(choice.get_by_label(l('这是自己本回合首次命中该标记者且对其造成伤害','This is my first hit this turn that damages the marked creature'),exact=True)).check()
            expect(ready(row.get_by_test_id('quick-damage'), interact=False)).to_be_enabled()
            before=record(id);ready(row.get_by_test_id('quick-damage')).dblclick()
            expect(ready(choice.get_by_role('combobox'), interact=False)).to_have_value('')
            expect(ready(row.get_by_test_id('favored-foe-receipt'), interact=False)).to_contain_text(l('该次标记已消耗 1 次使用','This mark spent 1 use'))
            state=combat(id);assert record(id)['revision']==before['revision']+1
            assert state['history'][0]['favoredFoe']['marked'] and state['history'][0]['favoredFoe']['damage']
            assert len(state['history'][0]['rows'][1]['dice'])==2
            status=page.get_by_test_id('favored-foe-status');expect(ready(status, interact=False)).to_contain_text('2/3');expect(ready(status, interact=False)).to_contain_text('Guard')
            page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click();expect(ready(status, interact=False)).to_contain_text('2/3')
            next_turn(id);page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            beam=page.get_by_test_id('combat-action-spell:eldritch-blast');ready(beam.get_by_test_id('quick-cast-cantrip')).click()
            instance=beam.get_by_test_id('spell-roll-instance-0')
            ready(instance.get_by_label(l('录入实体骰','Enter physical dice'),exact=True)).check()
            ready(instance.get_by_label(l('攻击目标','Attack target'),exact=True)).fill('Guard')
            ready(instance.get_by_role('textbox',name=l('命中原始骰点','Raw attack dice'),exact=True)).fill('20')
            ready(instance.get_by_test_id('spell-roll-attack')).click()
            sc=instance.get_by_test_id('favored-foe-choice');ready(sc.get_by_role('combobox')).select_option('damage')
            ready(sc.get_by_label(l('这是自己本回合首次命中该标记者且对其造成伤害','This is my first hit this turn that damages the marked creature'),exact=True)).check()
            ready(instance.get_by_role('textbox',name=l('伤害原始骰点','Raw damage dice'),exact=True)).fill('2,3')
            ready(instance.get_by_role('textbox',name=l('宿怨原始骰点','Raw Favored Foe dice'),exact=True)).fill('1,2')
            ready(instance.get_by_test_id('spell-roll-damage')).dblclick();expect(ready(instance.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('8')
            expect(ready(status, interact=False)).to_contain_text('2/3');assert combat(id)['history'][0]['favoredFoe']['marked'] is False
            ready(instance).scroll_into_view_if_needed();page.screenshot(path=str(artifacts/f'favored-foe-{lang}.png'))
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
            end=status.get_by_role('button',name=l('结束宿怨','End Favored Foe'),exact=True)
            assert ready(end).bounding_box()['height']>=44
            ready(end).click();expect(ready(status, interact=False)).to_contain_text(l('已结束','Ended'));expect(ready(status, interact=False)).to_contain_text('2/3')
            assert combat(id)['concentration']==''

            shaped=create(True);action(shaped,{'ability':'wild-shape','formId':'brown-bear','timing':'bonus','seen':True,'mergeEquipment':True})
            shape=combat(shaped)['classState']['druid']['shape'];bite=next(a for a in shape['form']['actions'] if a['nameEn']=='Bite')
            page.goto(f'{UI}/characters/{shaped}',wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            natural=page.get_by_test_id('natural-actions');nr=page.get_by_test_id('natural-'+bite['id'])
            ready(natural.get_by_label(l('形态攻击目标','Form attack target'),exact=True)).fill('Guard')
            ready(natural.get_by_label(l('形态攻击实体骰','Physical form attack dice'),exact=True)).fill('20')
            ready(nr.get_by_role('button',name=re.compile(r'^'+l('命中','Attack')+r' [+-]'))).click()
            fc=nr.get_by_test_id('favored-foe-choice');ready(fc.get_by_role('combobox')).select_option('mark')
            ready(fc.get_by_label(l('这是自己本回合首次命中该标记者且对其造成伤害','This is my first hit this turn that damages the marked creature'),exact=True)).check()
            ready(natural.get_by_label(l('形态攻击实体骰','Physical form attack dice'),exact=True)).fill('1 2 3 4')
            ready(nr.get_by_role('button',name=l('暴击伤害','Critical damage'),exact=True)).click()
            expect(ready(fc.get_by_role('combobox'), interact=False)).to_have_value('')
            assert combat(shaped)['history'][0]['favoredFoe']['damage']
            assert combat(shaped)['history'][0]['rows'][1]['total']==7
            assert json.loads(record(shaped)['feature_resources_json'])[RESOURCE]['used']==1
            ready(nr).scroll_into_view_if_needed();page.screenshot(path=str(artifacts/f'favored-foe-natural-{lang}.png'))
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')

            assert not errors,errors
            context.close()
        browser.close()
    print('PASS Favored Foe UI: direct weapon critical and spell rider, once-only double click, shared cost, refresh, explicit end, Chinese desktop and English 390px, no overflow or page errors')
finally:
    for id in ids[::-1]: api(f'/characters/{id}','DELETE')
