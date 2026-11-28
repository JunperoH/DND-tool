from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Inline target marking and transfer, using isolated actors in both languages."""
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


def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    request = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method,
                                     headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response:
        return json.load(response)


def record(id):return api(f'/characters/{id}')
def combat(id):return json.loads(record(id)['combat_state_json'])
def create():
    r=api('/characters','POST',{'name':'Ranger enemy UI acceptance','race_id':'human','background_id':'soldier','class_id':'ranger','level':14,'max_hp':60,'current_hp':60,
      'ability_scores_json':'{"str":14,"dex":14,"con":14,"int":14,"wis":18,"cha":12}','_classes':[{'class_id':'ranger','level':14}],
      '_features':[{'feature_id':f,'name':f} for f in ['favored-enemy-1-type','favored-enemy-2-types','favored-enemy-3-enemies']]})
    ids.append(r['id']);return r['id']
try:
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        for lang in ['zh','en']:
            zh=lang=='zh';l=lambda cn,en:cn if zh else en
            context=browser.new_context(viewport={'width':1440 if zh else 390,'height':1000 if zh else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            id=create();page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            controls=page.get_by_test_id('favored-enemy-controls');expect(ready(controls, interact=False)).to_have_count(1)
            slot=controls.get_by_test_id('favored-enemy-slot-1');ready(slot.get_by_label(l('宿敌类型','Favored enemy type'),exact=True)).select_option('dragon')
            ready(slot.get_by_role('button',name=l('保存宿敌选择','Save favored enemy choice'),exact=True)).click();expect(ready(slot.get_by_test_id('saved-favored-enemy'), interact=False)).to_contain_text(l('龙','Dragon'))
            slot6=controls.get_by_test_id('favored-enemy-slot-6');ready(slot6.get_by_label(l('宿敌类型','Favored enemy type'),exact=True)).select_option('humanoid')
            ready(slot6.get_by_label(l('人形种族 1','Humanoid race 1'),exact=True)).fill('Orc');ready(slot6.get_by_label(l('人形种族 2','Humanoid race 2'),exact=True)).fill('Gnoll')
            ready(slot6.get_by_label(l('这些宿敌会使用语言','These enemies speak a language'),exact=True)).check()
            ready(slot6.get_by_label(l('学习的宿敌语言','Learned enemy language'),exact=True)).fill('Orc')
            expect(ready(slot6.get_by_role('button'), interact=False)).to_be_disabled();ready(slot6.get_by_label(l('已确认这是所选宿敌使用的语言','Confirmed this language is spoken by the chosen enemies'),exact=True)).check()
            ready(slot6.get_by_role('button')).click();expect(ready(slot6.get_by_test_id('saved-favored-enemy'), interact=False)).to_contain_text('Orc / Gnoll')
            assert 'Orc' in record(id)['derived']['snapshot']['languages']
            page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click();expect(ready(slot6.get_by_test_id('saved-favored-enemy'), interact=False)).to_contain_text('Orc / Gnoll')
            panel=page.get_by_test_id('ability-checks');form=panel.get_by_test_id('ability-check-form');fc=form.get_by_test_id('favored-enemy-check-controls')
            ready(fc.get_by_role('checkbox')).check();ready(fc.get_by_label(l('本次宿敌目标','Favored enemy target'),exact=True)).fill('Red dragon')
            ready(fc.get_by_label(l('目标生物类型','Target creature type'),exact=True)).select_option('dragon')
            expect(ready(form.get_by_test_id('roll-ability-check'), interact=False)).to_be_disabled()
            ready(form.get_by_label(l('检定项目','Check to make'),exact=True)).select_option('survival');expect(ready(form.get_by_test_id('ability-check-preview'), interact=False)).to_contain_text('2d20kh1')
            ready(form.get_by_label(l('录入本次实体骰','Enter physical check dice'),exact=True)).check();ready(form.get_by_label(l('原始 d20 点数（2 颗）','Raw d20 results (2 dice)'),exact=True)).fill('3 17')
            before=record(id);ready(form.get_by_test_id('roll-ability-check')).dblclick();result=panel.get_by_test_id('ability-check-result').first
            expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('21');assert record(id)['revision']==before['revision']+1
            expect(ready(result.get_by_test_id('check-favored-enemy-evidence'), interact=False)).to_contain_text('Red dragon')
            ready(fc.get_by_label(l('宿敌检定用途','Favored enemy check purpose'),exact=True)).select_option('recall');ready(form.get_by_label(l('检定项目','Check to make'),exact=True)).select_option('history')
            ready(fc.get_by_label(l('目标生物类型','Target creature type'),exact=True)).select_option('humanoid');ready(fc.get_by_label(l('目标人形种族','Target humanoid race'),exact=True)).fill('Goblin')
            expect(ready(form.get_by_test_id('roll-ability-check'), interact=False)).to_be_disabled();ready(fc.get_by_label(l('目标人形种族','Target humanoid race'),exact=True)).fill('Orc')
            ready(fc.get_by_label(l('本次宿敌目标','Favored enemy target'),exact=True)).fill('Scout')
            dice=form.get_by_label(l('原始 d20 点数（2 颗）','Raw d20 results (2 dice)'),exact=True)
            expect(ready(dice, interact=False)).to_have_value('');expect(ready(form.get_by_test_id('roll-ability-check'), interact=False)).to_be_disabled()
            ready(dice).fill('3 17');ready(form.get_by_test_id('roll-ability-check')).click()
            expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('19');expect(ready(result.get_by_test_id('check-favored-enemy-evidence'), interact=False)).to_contain_text('Scout')
            page.reload(wait_until='networkidle');expect(ready(result.get_by_test_id('check-favored-enemy-evidence'), interact=False)).to_contain_text('Scout')
            ready(result).scroll_into_view_if_needed();page.screenshot(path=str(artifacts/f'ranger-enemy-{lang}.png'));assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
            assert not errors,errors;context.close()
        browser.close()
    print('PASS ranger enemy UI: level slots, type/two-race and language choices, persistence, qualified tracking/recall, wrong targets disabled, double-click, Chinese desktop and English 390px')
finally:
    for id in ids[::-1]:api(f'/characters/{id}','DELETE')
