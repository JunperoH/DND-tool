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
        '_classes': [{'class_id': cls, 'level': level}], '_features': [], '_inventory': [{'equipment_id': 'rapier', 'quantity': 1}],
        '_spells': [{'spell_id': spell, 'spellcasting_source': cls, 'is_prepared': 1}] + ([{'spell_id': 'eldritch-blast', 'spellcasting_source': 'warlock'}] if spell == 'hex' else [])})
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
            zh = lang == 'zh'
            l = lambda cn, en: cn if zh else en
            context = browser.new_context(viewport={'width': 1440 if zh else 390, 'height': 1000 if zh else 844})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            for spell in ['hex', 'hunters-mark']:
                id = create(spell)
                action(id, {'ability':'cast-spell','spellId':spell,'pool':'pact' if spell=='hex' else 'regular','slotLevel':5 if spell=='hex' else 1,
                    'targetMark':{'target':'Guard','eligibleCreature':True, **({'hexAbility':'wis'} if spell=='hex' else {})}})
                page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
                ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
                row=page.get_by_test_id('combat-action-weapon:rapier')
                expect(ready(row.get_by_test_id('quick-attack'), interact=False)).to_be_disabled()
                ready(row.get_by_role('button',name=l('选择标记目标','Choose marked target')+' · Guard',exact=True)).click()
                expect(ready(row.get_by_label(l('本击目标','Attack target'),exact=True), interact=False)).to_have_value('Guard')
                # A server-recorded physical critical avoids random UI test outcomes.
                action(id, {'ability':'weapon-roll','weaponId':'rapier','kind':'attack','options':{},'context':{'attackTarget':{'target':'Guard','creature':True}},'manual':[18]})
                page.reload(wait_until='networkidle'); ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
                expect(ready(row.get_by_label(l('本击目标','Attack target'),exact=True), interact=False)).to_be_disabled()
                ready(row.get_by_label(l('命中情况','Attack outcome'),exact=True)).select_option('critical')
                expect(ready(row, interact=False)).to_contain_text('2d6')
                before=record(id)
                ready(row.get_by_test_id('quick-damage')).dblclick()
                expect(ready(row.get_by_test_id('weapon-mark-target'), interact=False)).to_contain_text(l('命中后自动附加','Automatically added on hit'))
                state=combat(id); result=state['history'][0]
                assert result['kind']=='damage' and len(result['rows'])==2 and len(result['rows'][1]['dice'])==2, result
                assert result['markAttack']['mark']['spellId']==spell and result['target']=='Guard'
                assert record(id)['revision']==before['revision']+1, 'double click resolves once'
                assert record(id)['pact_slots_used']==before['pact_slots_used']
                ready(row).scroll_into_view_if_needed()
                page.screenshot(path=str(artifacts/f'mark-weapon-{spell}-{lang}.png'))
                if spell=='hex':
                    beam=page.get_by_test_id('combat-action-spell:eldritch-blast')
                    assert beam.get_by_test_id('quick-attack').count()==0, 'built-in spell must use its paid cast record'
                    ready(beam.get_by_test_id('quick-cast-cantrip')).click()
                    instance=beam.get_by_test_id('spell-roll-instance-0')
                    ready(instance.get_by_label(l('录入实体骰','Enter physical dice'),exact=True)).check()
                    ready(instance.get_by_label(l('攻击目标','Attack target'),exact=True)).fill('Guard')
                    ready(instance.get_by_role('textbox',name=l('命中原始骰点','Raw attack dice'),exact=True)).fill('20')
                    ready(instance.get_by_test_id('spell-roll-attack')).click()
                    expect(ready(instance.get_by_test_id('spell-mark-damage'), interact=False)).to_contain_text('2d6')
                    page.reload(wait_until='networkidle'); ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
                    expect(ready(instance.get_by_test_id('spell-mark-damage'), interact=False)).to_contain_text('Guard')
                    ready(instance.get_by_label(l('录入实体骰','Enter physical dice'),exact=True)).check()
                    ready(instance.get_by_role('textbox',name=l('伤害原始骰点','Raw damage dice'),exact=True)).fill('2,3')
                    ready(instance.get_by_role('textbox',name=l('诅咒原始骰点','Raw Hex dice'),exact=True)).fill('4,5')
                    ready(instance.get_by_test_id('spell-roll-damage')).dblclick()
                    expect(ready(instance.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('14')
                    assert combat(id)['history'][0]['rows'][1]['damageType']=='necrotic'
                    ready(instance).scroll_into_view_if_needed(); page.screenshot(path=str(artifacts/f'mark-spell-{lang}.png'))
                assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'no horizontal overflow'
                assert page.get_by_role('dialog').count()==0
            assert not errors, errors
            context.close()
        browser.close()
    print('PASS mark attacks UI: explicit weapon target, reload binding, critical, duplicate click, per-cast Hex dice, Chinese desktop and English 390px')
finally:
    for id in ids[::-1]: api(f'/characters/{id}','DELETE')
