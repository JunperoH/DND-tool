from combat_navigation import ready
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


from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    request = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method,
                                     headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response:
        return json.load(response)


def create(spell):
    cls, level = ('warlock', 9) if spell == 'hex' else ('ranger', 5)
    record = api('/characters', 'POST', {'name': 'Mark UI acceptance', 'race_id': 'human', 'class_id': cls, 'level': level,
        'max_hp': 60, 'current_hp': 60, 'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":12,"wis":18,"cha":18}',
        '_classes': [{'class_id': cls, 'level': level}], '_features': [],
        '_spells': [{'spell_id': spell, 'spellcasting_source': cls, 'is_prepared': 1}]})
    ids.append(record['id'])
    return record['id']


def record(id):
    return api(f'/characters/{id}')


def combat(id):
    return json.loads(record(id)['combat_state_json'])


def action(id, selection):
    return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()),
               'expectedRevision': record(id)['revision'], 'selection': selection})


def next_turn(id):
    action(id, {'ability': 'next-turn'})
    action(id, {'ability': 'start-own-turn'})


try:
    with sync_playwright() as pw:
        exe = next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        for lang in ['zh', 'en']:
            zh=lang=='zh';l=lambda cn,en:cn if zh else en
            context=browser.new_context(viewport={'width':1440 if zh else 390,'height':1000 if zh else 844})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
            for spell in ['hex','hunters-mark']:
                id=create(spell)
                action(id,{'ability':'cast-spell','spellId':spell,'pool':'pact' if spell=='hex' else 'regular','slotLevel':5 if spell=='hex' else 1,
                    'targetMark':{'target':'Guard','eligibleCreature':True,**({'hexAbility':'wis'} if spell=='hex' else {})}})
                page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
                row=page.get_by_test_id('combat-action-spell:'+spell);lifecycle=row.get_by_test_id('target-mark-lifecycle')
                if spell=='hex':
                    checks=row.get_by_test_id('target-mark-checks')
                    expect(ready(checks.get_by_test_id('roll-hex-check'), interact=False)).to_be_disabled()
                    ready(checks.get_by_label(l('目标的检定总加值','Target’s total check modifier'),exact=True)).fill('3')
                    ready(checks.get_by_label(l('目标检定 DC（可留空）','Target check DC (optional)'),exact=True)).fill('12')
                    ready(checks.get_by_label(l('确认目标能进行本次属性检定，且不是攻击或豁免','Confirm the target can make this ability check; it is not an attack or save'),exact=True)).check()
                    ready(checks.get_by_label(l('录入目标实体骰','Enter target physical dice'),exact=True)).check()
                    ready(checks.get_by_label(l('目标原始 d20','Target raw d20'),exact=True)).fill('2,17')
                    expect(ready(checks.get_by_test_id('hex-check-preview'), interact=False)).to_contain_text('2d20kl1')
                    before=record(id);ready(checks.get_by_test_id('roll-hex-check')).dblclick()
                    result=checks.get_by_test_id('ability-check-result').first
                    expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('5 / DC 12')
                    assert record(id)['revision']==before['revision']+1
                    saved=combat(id)['classState']['abilityChecks'][-1]
                    assert saved['subject']=='target' and saved['mode']=='disadvantage' and not saved['opportunity']
                    assert checks.get_by_test_id('guidance-controls').count()==0
                    ready(checks.get_by_label(l('其他优势／劣势','Other advantage or disadvantage'),exact=True)).select_option('advantage')
                    ready(checks.get_by_label(l('目标原始 d20','Target raw d20'),exact=True)).fill('12')
                    expect(ready(checks.get_by_test_id('hex-check-preview'), interact=False)).to_contain_text('1d20')
                    ready(checks.get_by_test_id('roll-hex-check')).click()
                    expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('15 / DC 12')
                    expect(ready(result.get_by_test_id('check-mark-evidence'), interact=False)).to_contain_text(l('普通','Normal'))
                    ready(checks.get_by_label(l('目标本次使用属性','Target ability for this check'),exact=True)).select_option('str')
                    ready(checks.get_by_label(l('其他优势／劣势','Other advantage or disadvantage'),exact=True)).select_option('normal')
                    expect(ready(checks.get_by_test_id('hex-check-preview'), interact=False)).to_contain_text('1d20')
                    page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
                    expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('15 / DC 12')
                    expect(ready(result.get_by_test_id('ability-check-modifier'), interact=False)).to_contain_text('+3')
                    ready(result).scroll_into_view_if_needed();page.screenshot(path=str(artifacts/f'mark-hex-check-{lang}.png'))
                    ready(lifecycle.get_by_role('button',name=l('结束标记','End mark'),exact=True)).click()
                    expect(ready(checks.get_by_test_id('roll-hex-check'), interact=False)).to_be_disabled()
                else:
                    ready(row.get_by_role('link',name=l('寻找目标：进行察觉／求生检定','Find target: make a Perception/Survival check'),exact=True)).click()
                    panel=page.get_by_test_id('ability-checks');form=panel.get_by_test_id('ability-check-form')
                    choice=form.get_by_test_id('hunter-tracking-choice')
                    expect(ready(form.get_by_test_id('ability-check-preview'), interact=False)).to_contain_text('1d20')
                    ready(choice.get_by_role('checkbox')).check()
                    expect(ready(form.get_by_test_id('ability-check-preview'), interact=False)).to_contain_text('2d20kh1')
                    ready(form.get_by_label(l('检定项目','Check to make'),exact=True)).select_option('insight')
                    expect(ready(form.get_by_test_id('roll-ability-check'), interact=False)).to_be_disabled()
                    ready(form.get_by_label(l('检定项目','Check to make'),exact=True)).select_option('survival')
                    ready(form.get_by_label(l('录入本次实体骰','Enter physical check dice'),exact=True)).check()
                    ready(form.get_by_label(l('原始 d20 点数（2 颗）','Raw d20 results (2 dice)'),exact=True)).fill('2,17')
                    before=record(id);ready(form.get_by_test_id('roll-ability-check')).dblclick()
                    result=panel.get_by_test_id('ability-check-result').first
                    expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('21')
                    assert record(id)['revision']==before['revision']+1
                    saved=combat(id)['classState']['abilityChecks'][-1]
                    assert saved['subject']=='self' and saved['mode']=='advantage' and saved['skill']=='survival'
                    ready(form.get_by_label(l('检定方式','Check mode'),exact=True)).select_option('disadvantage')
                    expect(ready(form.get_by_test_id('ability-check-preview'), interact=False)).to_contain_text('1d20')
                    ready(form.get_by_label(l('原始 d20 点数（1 颗）','Raw d20 results (1 dice)'),exact=True)).fill('8')
                    ready(form.get_by_test_id('roll-ability-check')).click()
                    expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('12')
                    expect(ready(result.get_by_test_id('check-mark-evidence'), interact=False)).to_contain_text(l('普通','Normal'))
                    ready(result).scroll_into_view_if_needed();page.screenshot(path=str(artifacts/f'mark-hunter-check-{lang}.png'))
                    ready(lifecycle.get_by_role('button',name=l('结束标记','End mark'),exact=True)).click()
                    expect(ready(form.get_by_test_id('roll-ability-check'), interact=False)).to_be_disabled()
                    page.reload(wait_until='networkidle')
                    expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('12')
                assert record(id)['pact_slots_used']==(1 if spell=='hex' else 0)
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                assert page.get_by_role('dialog').count()==0
            assert not errors,errors
            context.close()
        browser.close()
    print('PASS mark checks UI: target modifier and Hex cancellation, explicit Hunter tracking, wrong-skill gate, raw dice, exact-once/reload/end, Chinese desktop and English 390px')
finally:
    for id in ids[::-1]:api(f'/characters/{id}','DELETE')
