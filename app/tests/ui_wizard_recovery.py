from combat_navigation import ready
"""Arcane Recovery from the ability row and short-rest preview, in both languages."""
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
    r=api('/characters','POST',{'name':'Arcane Recovery UI acceptance','race_id':'human','class_id':'wizard','level':3,'max_hp':30,'current_hp':20,
      'ability_scores_json':'{"str":10,"dex":14,"con":14,"int":18,"wis":12,"cha":12}', 'spell_slots_total_json':'[4,2]','spell_slots_used_json':'[2,1]',
      '_classes':[{'class_id':'wizard','level':3}], '_features':[{'feature_id':'arcane-recovery','name':'奥术回想'}]})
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
            row=page.get_by_test_id('arcane-recovery-controls');draft=row.get_by_test_id('arcane-recovery-choice');button=row.get_by_test_id('arcane-recovery-submit')
            ready(draft.get_by_label(l('本次短休使用奥术回想','Use Arcane Recovery at this short rest'),exact=True)).check()
            ready(draft.get_by_test_id('arcane-slots-regular:1')).fill('2');expect(ready(button, interact=False)).to_be_disabled()
            ready(draft.get_by_label(l('我在本次短休研读了法术书','I studied my spellbook during this short rest'),exact=True)).check()
            ready(draft.get_by_test_id('arcane-slots-regular:2')).fill('1');expect(ready(button, interact=False)).to_be_disabled();expect(ready(draft.get_by_test_id('arcane-budget'), interact=False)).to_contain_text('4/2')
            ready(draft.get_by_test_id('arcane-slots-regular:2')).fill('0');expect(ready(button, interact=False)).to_be_enabled();assert button.bounding_box()['height']>=44
            before=record(id);ready(button).dblclick();expect(ready(row.get_by_test_id('arcane-recovery-receipt'), interact=False)).to_contain_text('1 × 2');assert record(id)['revision']==before['revision']+1;assert json.loads(record(id)['spell_slots_used_json'])==[0,1]
            page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click();expect(ready(draft, interact=False)).to_contain_text(l('本游戏日已使用','Used this game day'));expect(ready(button, interact=False)).to_be_disabled()
            api(f'/characters/{id}/actions','POST',{'type':'longRest'});page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click();expect(ready(draft, interact=False)).to_contain_text(l('本游戏日已使用','Used this game day'))
            ready(row.locator('summary')).click();newday=row.get_by_test_id('wizard-new-day');expect(ready(newday, interact=False)).to_be_disabled()
            ready(row.get_by_label(l('游戏中已进入新的一天','A new day has begun in the game'),exact=True)).check();ready(newday).dblclick();expect(ready(draft, interact=False)).to_contain_text(l('第 2 游戏日','Game day 2'));assert combat(id)['classState']['wizard']['day']==2
            ready(draft.get_by_label(l('本次短休使用奥术回想','Use Arcane Recovery at this short rest'),exact=True)).check();expect(draft.get_by_label(l('我在本次短休研读了法术书','I studied my spellbook during this short rest'),exact=True)).not_to_be_checked()
            api(f'/characters/{id}/actions','POST',{'type':'spendSpellSlot','pool':'regular','level':2});page.reload(wait_until='networkidle')
            rests=page.get_by_test_id('rest-controls');ready(rests.locator('summary')).click();ready(rests.get_by_test_id('short-rest')).click();preview=rests.get_by_test_id('rest-preview');second=preview.get_by_test_id('arcane-recovery-choice')
            ready(second.get_by_label(l('本次短休使用奥术回想','Use Arcane Recovery at this short rest'),exact=True)).check();ready(second.get_by_label(l('我在本次短休研读了法术书','I studied my spellbook during this short rest'),exact=True)).check();ready(second.get_by_test_id('arcane-slots-regular:2')).fill('1')
            before=record(id);ready(preview.get_by_test_id('confirm-rest')).dblclick();expect(preview).not_to_be_visible();assert record(id)['revision']==before['revision']+1;assert json.loads(record(id)['spell_slots_used_json'])==[0,0];assert combat(id)['classState']['wizard']['arcaneUsedDay']==2
            ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click();ready(row).scroll_into_view_if_needed();expect(ready(row.get_by_test_id('arcane-recovery-receipt'), interact=False)).to_contain_text('2 × 1');page.screenshot(path=str(artifacts/f'wizard-recovery-{lang}.png'))
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth');assert not errors,errors;context.close()
        context=browser.new_context(viewport={'width':390,'height':844});context.add_init_script("localStorage.setItem('dnd-language','zh')");page=context.new_page()
        r=api('/characters','POST',{'name':'Created-slot Arcane Recovery UI','race_id':'human','class_id':'wizard','level':4,'max_hp':30,'current_hp':30,'ability_scores_json':'{"str":10,"dex":14,"con":14,"int":18,"wis":12,"cha":14}','spell_slots_total_json':'[4,3]','spell_slots_used_json':'[1,0]',
          '_classes':[{'class_id':'wizard','level':1},{'class_id':'sorcerer','level':3}], '_features':[{'feature_id':f,'name':f} for f in ['arcane-recovery','font-of-magic','flexible-casting-creating-spell-slots']]})
        id=r['id'];ids.append(id);action(id,{'ability':'create-spell-slot','level':1,'bonusAvailable':True});api(f'/characters/{id}/actions','POST',{'type':'spendSpellSlot','pool':'created','level':1})
        page.goto(f'{UI}/characters/{id}',wait_until='networkidle');rests=page.get_by_test_id('rest-controls');ready(rests.locator('summary')).click();ready(rests.get_by_test_id('short-rest')).click();preview=rests.get_by_test_id('rest-preview');draft=preview.get_by_test_id('arcane-recovery-choice')
        expect(ready(preview.get_by_test_id('created-slots-rest-preview'), interact=False)).to_contain_text('仅恢复本次奥术回想明确选择')
        ready(draft.get_by_label('本次短休使用奥术回想',exact=True)).check();ready(draft.get_by_label('我在本次短休研读了法术书',exact=True)).check();ready(draft.get_by_test_id('arcane-slots-created:1')).fill('1');ready(draft.get_by_test_id('arcane-slots-regular:1')).fill('1');expect(ready(preview.get_by_test_id('confirm-rest'), interact=False)).to_be_disabled()
        ready(preview.get_by_role('button',name='取消',exact=True)).click();ready(page.get_by_role('button',name='全部',exact=True)).click();row=page.get_by_test_id('arcane-recovery-controls');ready(row.locator('summary')).click();ready(row.get_by_label('游戏中已进入新的一天',exact=True)).check();ready(row.get_by_test_id('wizard-new-day')).click();expect(ready(row, interact=False)).to_contain_text('第 2 游戏日')
        ready(rests.get_by_test_id('short-rest')).click();expect(draft.get_by_label('本次短休使用奥术回想',exact=True)).not_to_be_checked();ready(draft.get_by_label('本次短休使用奥术回想',exact=True)).check();expect(draft.get_by_label('我在本次短休研读了法术书',exact=True)).not_to_be_checked();ready(draft.get_by_label('我在本次短休研读了法术书',exact=True)).check();ready(draft.get_by_test_id('arcane-slots-created:1')).fill('1')
        ready(draft.get_by_test_id('arcane-slots-regular:1')).fill('0');ready(preview.get_by_test_id('confirm-rest')).click();expect(preview).not_to_be_visible();assert combat(id)['classState']['sorcerer']['createdSlots'][0]=={'total':1,'used':0};assert json.loads(record(id)['spell_slots_used_json'])==[1,0]
        ready(page.get_by_role('button',name='全部',exact=True)).click();expect(ready(page.get_by_test_id('arcane-recovery-receipt'), interact=False)).to_contain_text('（临时）');context.close()
        browser.close()
    print('PASS Arcane Recovery UI: inline study/budget/expended-slot gates, combined short-rest preview, daily use, long-rest distinction, explicit new day, double-click once, refresh, Chinese desktop and English 390px')
finally:
    for id in ids[::-1]:api(f'/characters/{id}','DELETE')
