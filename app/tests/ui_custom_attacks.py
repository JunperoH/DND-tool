from combat_navigation import ready
import json
import os
import uuid
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []

from tracked_fixture import action_dice, tracked_creation_body

def click_roll(button, dice, *, double=False, valid=True):
    button = ready(button)
    page = button.page
    with action_dice(page, dice), page.expect_response(lambda r: '/actions' in r.url and r.request.method == 'POST') as response:
        if double:
            button.dblclick()
        else:
            button.click()
    assert response.value.ok == valid, response.value.text()
    return response.value.text() if not valid else None


def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

def read(id): return api(f'/characters/{id}')
def state(id): return json.loads(read(id)['combat_state_json'] or '{}')
def action(id, selection):
    return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': read(id)['revision'], 'selection': selection})

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        for lang in ['zh', 'en']:
            l = lambda cn, en: cn if lang == 'zh' else en
            context = browser.new_context(viewport={'width':1440 if lang == 'zh' else 390, 'height':1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('response', lambda response: errors.append('API: '+response.text()) if '/actions' in response.url and response.status >= 400 else None)
            c = api('/characters', 'POST', {'name':'Custom UI', 'race_id':'human', 'class_id':'fighter', 'level':2, 'max_hp':40, 'current_hp':40,
                'ability_scores_json':'{"str":14,"dex":14,"con":14,"int":18,"wis":14,"cha":14}', '_classes':[{'class_id':'fighter','level':2}]})
            id = c['id']; ids.append(id); pid = str(uuid.uuid4())
            parts = [{'id':key,'name':cn,'nameEn':en,'count':1,'die':die,'bonus':bonus,'ability':'none','damageType':damage_type,'optional':False,'enabled':True,'critical':True,'condition':''}
                for key,cn,en,die,bonus,damage_type in [('base','火焰','Fire',6,2,'fire'),('healing','治疗','Healing',4,0,'healing')]]
            preset = {'id':pid,'name':'Test bolt','sourceType':'custom','sourceId':'','enabledParts':[],'category':'action','attack':True,'attackAbility':'int','attackProficiency':True,'attackBonus':1,'parts':parts}
            action(id, {'ability':'next-turn'}); action(id, {'ability':'start-own-turn'})
            s = state(id); s['presets'] = [preset]; api(f'/characters/{id}', 'PUT', {'combat_state_json':json.dumps(s)})
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_role('button', name=l('全部','All'), exact=True)).click()
            row = page.get_by_test_id(f'combat-action-preset:{pid}'); controls = row.get_by_test_id('custom-attack-controls')
            expect(ready(controls, interact=False)).to_be_visible(); expect(row.get_by_test_id('quick-attack')).to_have_count(0)
            ready(controls.get_by_test_id('custom-attack-target')).fill('Ogre')
            before = read(id)['revision']
            button = ready(controls.get_by_test_id('custom-attack-roll'))
            assert button.bounding_box()['height'] >= 44
            rejection = click_roll(button, [20, 8], valid=False)
            assert json.loads(rejection)['error'] == 'Supply the required raw attack dice'
            errors.remove('API: '+rejection)
            assert read(id)['revision'] == before
            click_roll(button, [20], double=True)
            expect(ready(controls.get_by_test_id('custom-attack-pending'), interact=False)).to_contain_text('27'); assert read(id)['revision'] == before + 1
            page.reload(wait_until='networkidle'); expect(ready(controls.get_by_test_id('custom-attack-pending'), interact=False)).to_contain_text('Ogre')
            # The details dialog continues the same persisted attack instead of rolling again.
            ready(row.get_by_test_id('action-details')).click(); dialog = page.get_by_role('dialog'); pending = dialog.get_by_test_id('custom-attack-pending')
            expect(ready(pending, interact=False)).to_contain_text('27'); expect(dialog.get_by_test_id('roll-action')).to_have_count(0)
            expect(ready(pending.get_by_test_id('custom-attack-outcome'), interact=False)).to_be_disabled(); expect(ready(pending.get_by_test_id('custom-attack-outcome'), interact=False)).to_have_value('critical')
            before = read(id)['revision']
            resolve = pending.get_by_test_id('custom-resolve-result')
            rejection = click_roll(resolve, [[3], [4]], valid=False)
            assert json.loads(rejection)['error'] == 'The raw dice do not match this damage group'
            errors.remove('API: '+rejection)
            assert read(id)['revision'] == before
            click_roll(resolve, [[3, 4], [4]], double=True)
            receipt = dialog.get_by_test_id('custom-attack-receipt'); expect(ready(receipt, interact=False)).to_contain_text(l('伤害 9','Damage 9')); expect(ready(receipt, interact=False)).to_contain_text(l('治疗（单独处理） 4','Healing (resolve separately) 4'))
            assert read(id)['revision'] == before + 1; ready(dialog.get_by_role('button', name=l('关闭行动','Close action'), exact=True)).click()
            ready(controls.get_by_test_id('custom-apply-result')).click(); expect(ready(controls.get_by_test_id('custom-result-applied'), interact=False)).to_be_visible()
            expect(ready(controls.get_by_test_id('custom-attack-roll'), interact=False)).to_be_disabled()
            action(id, {'ability':'next-turn'}); action(id, {'ability':'start-own-turn'}); page.reload(wait_until='networkidle')
            ready(controls.get_by_test_id('custom-attack-target')).fill('Other')
            click_roll(controls.get_by_test_id('custom-attack-roll'), [1])
            expect(ready(controls.get_by_test_id('custom-attack-outcome'), interact=False)).to_have_value('miss')
            # Removing the preset must not make a committed result unreachable.
            s = state(id); s['presets'] = []; api(f'/characters/{id}', 'PUT', {'combat_state_json':json.dumps(s)}); page.reload(wait_until='networkidle')
            orphan = page.get_by_test_id('orphan-custom-attack'); expect(ready(orphan, interact=False)).to_be_visible(); expect(ready(orphan.get_by_test_id('custom-attack-pending'), interact=False)).to_contain_text('Other')
            ready(orphan.get_by_test_id('custom-resolve-result')).click(); expect(orphan).to_have_count(0)
            assert state(id)['classState']['customAttacks'][0]['damage']['total'] == 0
            assert state(id)['classState']['attacks']['normalUsed']
            api(f'/characters/{id}', 'PUT', {'combat_state_json':json.dumps({**state(id), 'presets':[preset]})}); page.reload(wait_until='networkidle')
            ready(controls).scroll_into_view_if_needed(); assert not errors, errors
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            artifacts = Path(os.environ['TEMP'])/'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            page.screenshot(path=str(artifacts/f'custom-attacks-{lang}.png'))
            # Real class effects must appear in the same custom attack form in both languages.
            c = api('/characters', 'POST', {'name':'Custom marked UI', 'race_id':'human', 'class_id':'artificer', 'level':18, 'max_hp':40, 'current_hp':40,
                'ability_scores_json':'{"str":14,"dex":14,"con":14,"int":18,"wis":14,"cha":14}',
                '_classes':[{'class_id':'artificer','subclass_id':'armorer','level':15},{'class_id':'warlock','level':1},{'class_id':'cleric','subclass_id':'tempest','level':2}],
                '_features':[{'feature_id':f,'name':f} for f in ['armorer--arcane-armor--lvl3','armorer--tools-of-the-trade--lvl3','armorer--armor-model--lvl3','armorer--perfected-armor--lvl15','channel-divinity-1-rest','tempest--channel-divinity-destructive-wrath--lvl2']],
                '_spells':[{'spell_id':'hex','spellcasting_source':'warlock'}], '_inventory':[{'equipment_id':'plate-armor','quantity':1,'is_equipped':1},{'equipment_id':'smiths-tools','quantity':1}]})
            id = c['id']; ids.append(id); tools = c['inventory'][1]['instance_id']
            action(id, {'ability':'arcane-armor','itemKey':c['inventory'][0]['instance_id'],'toolKey':tools,'toolsHeld':True,'wearingArmor':True})
            action(id, {'ability':'armor-model','armorId':state(id)['classState']['artificer']['arcaneArmor']['current']['id'],'model':'infiltrator','toolKey':tools,'toolsHeld':True})
            source = {'ability':'weapon-roll','weaponId':'armorer:lightning-launcher','kind':'attack','options':{},'context':{'attackTarget':{'target':'Ogre','creature':True}},'manual':[30]}
            a = action(id, source); aid = json.loads(a['combat_state_json'])['history'][0]['id']
            d = action(id, {**source,'kind':'damage','attackId':aid,'hit':True,'manual':[8]}); did = json.loads(d['combat_state_json'])['history'][0]['id']
            action(id, {'ability':'glimmer-actual-damage','effectId':did,'actualLightning':8,'appliedInScene':True})
            action(id, {'ability':'cast-spell','spellId':'hex','castingClass':'warlock','pool':'pact','slotLevel':1,'targetMark':{'target':'Ogre','eligibleCreature':True,'hexAbility':'wis'}})
            marked_preset = {**preset,'parts':[{**parts[0],'bonus':0}]}
            s = state(id); s['presets'] = [marked_preset]; api(f'/characters/{id}', 'PUT', {'combat_state_json':json.dumps(s)})
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            controls = page.get_by_test_id(f'combat-action-preset:{pid}').get_by_test_id('custom-attack-controls')
            ready(controls.get_by_test_id('custom-attack-target')).fill('Ogre'); expect(ready(controls.get_by_test_id('custom-attack-formula'), interact=False)).to_contain_text('2d20')
            click_roll(controls.get_by_test_id('custom-attack-roll'), [20, 8])
            pending = controls.get_by_test_id('custom-attack-pending'); expect(ready(pending, interact=False)).to_be_visible()
            ready(pending.get_by_test_id('domain-damage-options').get_by_role('checkbox')).check()
            click_roll(pending.get_by_test_id('custom-resolve-result'), [[2, 3], [3, 4], []])
            expect(ready(controls.get_by_test_id('custom-attack-receipt'), interact=False)).to_contain_text(l('伤害 24','Damage 24'))
            assert json.loads(read(id)['feature_resources_json'])['rule:channel-divinity']['used'] == 1
            ready(controls.get_by_test_id('custom-apply-result')).click(); expect(ready(controls.get_by_test_id('custom-result-applied'), interact=False)).to_be_visible()
            assert state(id)['classState']['artificer']['arcaneArmor']['glimmer'][0]['claim']['applied']
            page.reload(wait_until='networkidle'); receipt = controls.get_by_test_id('custom-attack-receipt'); expect(ready(receipt, interact=False)).to_contain_text(l('伤害 24','Damage 24'))
            ready(receipt).scroll_into_view_if_needed(); assert not errors, errors; assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.screenshot(path=str(artifacts/f'custom-marked-{lang}.png'))
            context.close()
        browser.close()
    print('PASS custom attack UI: zh1440/en390 direct row attack, modal continuation, raw critical dice validation, separate healing, double click once, target receipt, reload, spent action, deleted-preset miss recovery, actual Hex/glimmer/Destructive Wrath multiclass, 44px and no overflow')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
