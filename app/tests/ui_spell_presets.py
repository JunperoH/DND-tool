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
            page = context.new_page(); errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            id = create('hex')
            action(id, {'ability':'cast-spell','spellId':'hex','pool':'pact','slotLevel':5,'targetMark':{'target':'Guard','eligibleCreature':True,'hexAbility':'wis'}})
            state = combat(id)
            def group(id, **patch):
                return {'id':id,'name':id,'count':1,'die':6,'bonus':1,'ability':'cha','damageType':'cold','optional':True,'enabled':True,'critical':True,'condition':'Confirm this hit',**patch}
            state['presets'] = [{'id':'spell-combo','name':'Frozen combo','sourceType':'spell','sourceId':'eldritch-blast','category':'action','attack':False,'attackAbility':'none','attackProficiency':False,'attackBonus':0,'parts':[
                group('Cold rider'),group('Flat bonus',count=0,bonus=3,ability='none',optional=False,critical=False,condition=''),group('Healing',damageType='healing',ability='none')]}]
            api(f'/characters/{id}','PUT',{'combat_state_json':json.dumps(state)})
            page.goto(f'{UI}/characters/{id}',wait_until='networkidle')
            ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            row = page.get_by_test_id('combat-action-preset:spell-combo')
            expect(row.get_by_test_id('quick-attack')).to_have_count(0)
            expect(row.get_by_test_id('quick-damage')).to_have_count(0)
            before = record(id)
            ready(row.get_by_test_id('quick-cast-cantrip')).dblclick()
            first = row.get_by_test_id('spell-roll-instance-0')
            expect(ready(first, interact=False)).to_be_visible()
            assert record(id)['revision'] == before['revision'] + 1
            assert record(id)['pact_slots_used'] == before['pact_slots_used']
            cast_id = combat(id)['classState']['spellRolls'][-1]['cast']['id']
            # The actual editor changes only future casts.
            ready(row.get_by_role('button',name=l('编辑预设','Edit preset'),exact=True)).click()
            healing_critical = page.get_by_role('dialog').locator('fieldset').nth(2).get_by_label(l('暴击时增加骰子','Double dice on a critical'),exact=True)
            expect(ready(healing_critical, interact=False)).to_be_disabled(); expect(healing_critical).not_to_be_checked()
            ready(page.get_by_test_id('preset-name')).fill('Edited future combo')
            ready(page.get_by_test_id('save-dice-preset')).click()
            expect(page.get_by_role('dialog')).to_have_count(0)
            expect(ready(row.get_by_test_id('spell-cast-preset'), interact=False)).to_contain_text('Frozen combo')
            ready(first.get_by_label(l('录入实体骰','Enter physical dice'),exact=True)).check()
            ready(first.get_by_label(l('攻击目标','Attack target'),exact=True)).fill('Guard')
            ready(first.get_by_role('textbox',name=l('命中原始骰点','Raw attack dice'),exact=True)).fill('20')
            ready(first.get_by_test_id('spell-roll-attack')).click()
            expect(ready(first.get_by_test_id('spell-mark-damage'), interact=False)).to_contain_text('2d6')
            page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            ready(first.get_by_label(l('录入实体骰','Enter physical dice'),exact=True)).check()
            ready(first.get_by_role('textbox',name=l('伤害原始骰点','Raw damage dice'),exact=True)).fill('2,3')
            ready(first.get_by_role('textbox',name=l('诅咒原始骰点','Raw Hex dice'),exact=True)).fill('4,5')
            ready(first.get_by_role('textbox',name=l('预设原始骰点','Raw preset dice')+' · Cold rider',exact=True)).fill('2,3')
            ready(first.get_by_role('textbox',name=l('预设原始骰点','Raw preset dice')+' · Healing',exact=True)).fill('4')
            expect(ready(first.get_by_test_id('spell-roll-damage'), interact=False)).to_be_disabled()
            ready(first.get_by_label(l('本次所选条件成立，独立资源已按规则处理','Selected conditions apply and separate resources have been handled'),exact=True)).check()
            before = record(id)
            ready(first.get_by_test_id('spell-roll-damage')).dblclick()
            expect(ready(first.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('27')
            expect(ready(first.get_by_test_id('spell-preset-healing'), interact=False)).to_contain_text('5')
            assert record(id)['revision'] == before['revision'] + 1
            assert record(id)['current_hp'] == before['current_hp']
            ready(first.get_by_label(l('治疗目标','Healing target'),exact=True)).fill('Ally')
            ready(first.get_by_role('button',name=l('治疗已在目标卡处理','Healing applied on target sheet'),exact=True)).click()
            expect(ready(first.get_by_test_id('spell-preset-healing'), interact=False)).to_contain_text('Ally')
            second = row.get_by_test_id('spell-roll-instance-1')
            ready(second.get_by_label(l('录入实体骰','Enter physical dice'),exact=True)).check()
            ready(second.get_by_label(l('攻击目标','Attack target'),exact=True)).fill('Other')
            ready(second.get_by_role('textbox',name=l('命中原始骰点','Raw attack dice'),exact=True)).fill('12')
            ready(second.get_by_test_id('spell-roll-attack')).click()
            ready(second.get_by_test_id('spell-outcome-hit')).click()
            ready(second.get_by_role('checkbox',name='Cold rider',exact=False)).uncheck()
            ready(second.get_by_role('checkbox',name='Healing',exact=False)).uncheck()
            ready(second.get_by_role('textbox',name=l('伤害原始骰点','Raw damage dice'),exact=True)).fill('4')
            ready(second.get_by_test_id('spell-roll-damage')).click()
            expect(ready(second.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('7')
            assert second.get_by_test_id('spell-mark-damage').count() == 0
            page.reload(wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            expect(ready(first.get_by_test_id('spell-preset-healing'), interact=False)).to_contain_text('Ally')
            assert combat(id)['classState']['spellRolls'][-1]['cast']['id'] == cast_id
            assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
            assert not errors, errors
            ready(first).scroll_into_view_if_needed();page.screenshot(path=str(artifacts/f'spell-presets-{lang}.png'))
            context.close()
        browser.close()
    print('PASS spell preset UI: formal cast, actual editor snapshot, raw critical/Hex/custom groups, separate healing target, per-beam choices, double click/reload, Chinese desktop and English 390px')
finally:
    for id in ids[::-1]: api(f'/characters/{id}','DELETE')
