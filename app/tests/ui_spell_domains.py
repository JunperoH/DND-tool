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

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Content-Type':'application/json'})) as r:
        return json.load(r)

def read(id): return api(f'/characters/{id}')
def state(id): return json.loads(read(id)['combat_state_json'])
def action(id, selection): return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':read(id)['revision'],'selection':selection})
def turn(id): action(id,{'ability':'next-turn'}); action(id,{'ability':'start-own-turn'})

def create(domain):
    options = ['metamagic-empowered-spell','metamagic-careful-spell']
    c = api('/characters','POST',{'name':'Spell domain UI','race_id':'human','class_id':'cleric','level':9,'max_hp':60,'current_hp':60,
        'ability_scores_json':'{"str":14,"dex":14,"con":14,"int":14,"wis":18,"cha":18}',
        '_classes':[{'class_id':'cleric','subclass_id':domain,'level':6},{'class_id':'sorcerer','level':3}],
        '_features':[{'feature_id':f,'name':f} for f in ['channel-divinity-1-rest','tempest--channel-divinity-destructive-wrath--lvl2' if domain=='tempest' else 'grave--channel-divinity-path-to-the-grave--lvl2','font-of-magic','metamagic-1',*options]],
        '_rule_choices':[{'choice_id':'choice--core--metamagic--3','owner_type':'class_feature','owner_id':'metamagic-1','class_id':'sorcerer','option_type':'class_feature','option_id':f,'level':3} for f in options],
        '_spells':[{'spell_id':'inflict-wounds','spellcasting_source':'cleric','is_prepared':1},{'spell_id':'scorching-ray','spellcasting_source':'sorcerer','is_prepared':1}]})
    ids.append(c['id']); return c['id']

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge',headless=True)
        for lang in ['zh','en']:
            l = lambda cn,en: cn if lang=='zh' else en
            context = browser.new_context(viewport={'width':1440 if lang=='zh' else 390,'height':1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
            page.on('response',lambda r:errors.append(r.text()) if '/actions' in r.url and r.status>=400 else None)
            id=create('tempest');turn(id);pid=str(uuid.uuid4())
            parts=[{'id':key,'name':cn,'nameEn':en,'count':1,'die':die,'bonus':0,'ability':'none','damageType':t,'optional':False,'enabled':True,'critical':True,'condition':''}
                for key,cn,en,die,t in [('storm','闪电','Lightning',6,'lightning'),('heal','治疗','Healing',4,'healing')]]
            preset={'id':pid,'name':'Mixed ray','sourceType':'spell','sourceId':'scorching-ray','enabledParts':[],'category':'action','attack':False,'attackAbility':'none','attackProficiency':False,'attackBonus':0,'parts':parts}
            s=state(id);s['presets']=[preset];api(f'/characters/{id}','PUT',{'combat_state_json':json.dumps(s)})
            page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            row=page.get_by_test_id(f'combat-action-preset:{pid}');ready(row.get_by_test_id('quick-slot')).select_option('regular:2');ready(row.get_by_test_id('quick-cast')).click()
            roll=row.get_by_test_id('spell-roll-instance-0');expect(ready(roll, interact=False)).to_be_visible()
            ready(roll.get_by_label(l('录入实体骰','Enter physical dice'),exact=True)).check();ready(roll.get_by_label(l('攻击目标','Attack target'),exact=True)).fill('Ogre')
            ready(roll.get_by_label(l('命中原始骰点','Raw attack dice'),exact=True)).fill('20');ready(roll.get_by_test_id('spell-roll-attack')).click()
            ready(roll.get_by_test_id('domain-damage-options').get_by_role('checkbox')).check()
            ready(roll.get_by_label(l('伤害原始骰点','Raw damage dice'),exact=True)).fill('1 2 3 4')
            ready(roll.get_by_label(l('预设原始骰点 · 治疗','Raw preset dice · Healing'),exact=True)).fill('4')
            expect(roll.get_by_label(l('预设原始骰点 · 闪电','Raw preset dice · Lightning'),exact=True)).to_have_count(0)
            before=read(id)['revision'];button=roll.get_by_test_id('spell-roll-damage');assert button.bounding_box()['height']>=44;ready(button).dblclick()
            expect(ready(roll.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('22');assert read(id)['revision']==before+1
            expect(ready(roll.get_by_test_id('spell-preset-healing'), interact=False)).to_contain_text('4');expect(ready(roll.get_by_test_id('spell-wrath-receipt'), interact=False)).to_be_visible()
            ready(roll.get_by_role('button',name=l('强效选择第 1 颗 d6：1','Empower die 1, d6: 1'),exact=True)).click()
            ready(roll.get_by_label(l('重掷原始骰点','Raw replacement dice'),exact=True)).fill('6');ready(roll.get_by_test_id('spell-empower')).click()
            expect(ready(roll.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('27')
            assert json.loads(read(id)['feature_resources_json'])['rule:channel-divinity']['used']==1
            ready(roll.get_by_test_id('spell-roll-applied')).click();expect(roll.get_by_test_id('spell-empower')).to_have_count(0)
            page.reload(wait_until='networkidle');expect(ready(roll.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('27')
            artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True)
            ready(roll.get_by_test_id('spell-damage-result')).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path=str(artifacts/f'spell-wrath-{lang}.png'))
            id=create('grave');page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            curse=page.get_by_test_id('domain-path-to-grave');ready(curse.get_by_label(l('诅咒目标','Curse target'),exact=True)).fill('Ogre')
            ready(curse.get_by_label(l('目标在 30 尺内且我能看见它','I can see this creature within 30 ft'),exact=True)).check();ready(curse.get_by_test_id('resolve-grave')).click();expect(ready(curse.get_by_test_id('grave-result'), interact=False)).to_be_visible()
            turn(id);page.reload(wait_until='networkidle');row=page.get_by_test_id('combat-action-spell:inflict-wounds')
            ready(row.get_by_test_id('quick-slot')).select_option('regular:1');ready(row.get_by_test_id('quick-cast')).click();roll=row.get_by_test_id('spell-roll-instance-0')
            ready(roll.get_by_label(l('录入实体骰','Enter physical dice'),exact=True)).check();ready(roll.get_by_label(l('攻击目标','Attack target'),exact=True)).fill('Ogre')
            ready(roll.get_by_label(l('命中原始骰点','Raw attack dice'),exact=True)).fill('20');ready(roll.get_by_test_id('spell-roll-attack')).click()
            ready(roll.get_by_test_id('spell-grave-claim-target')).select_option(state(id)['classState']['cleric']['domains']['graves'][0]['id'])
            expect(ready(roll.get_by_test_id('spell-grave-claim'), interact=False)).to_be_disabled();ready(roll.get_by_test_id('spell-grave-first-hit')).check();ready(roll.get_by_test_id('spell-grave-claim')).dblclick()
            expect(ready(roll.get_by_test_id('spell-grave-controls'), interact=False)).to_contain_text(l('已绑定本击','bound to this hit'))
            action(id,{'ability':'cleric-time','minutes':1});page.reload(wait_until='networkidle');ready(roll.get_by_label(l('录入实体骰','Enter physical dice'),exact=True)).check()
            ready(roll.get_by_label(l('伤害原始骰点','Raw damage dice'),exact=True)).fill('1 2 3 4 5 6');ready(roll.get_by_test_id('spell-roll-damage')).click()
            expect(ready(roll.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('21');ready(roll.get_by_role('button',name=l('强效选择第 1 颗 d10：1','Empower die 1, d10: 1'),exact=True)).click()
            ready(roll.get_by_label(l('重掷原始骰点','Raw replacement dice'),exact=True)).fill('10');ready(roll.get_by_test_id('spell-empower')).click();expect(ready(roll.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('30')
            ready(roll.get_by_label(l('目标 necrotic','Target necrotic'),exact=True)).select_option('resistant');before=read(id)['revision'];ready(roll.get_by_test_id('spell-grave-resolve')).dblclick()
            expect(ready(roll.get_by_test_id('spell-grave-final'), interact=False)).to_contain_text('30');assert read(id)['revision']==before+1;expect(roll.get_by_test_id('spell-empower')).to_have_count(0)
            ready(roll.get_by_test_id('spell-roll-applied')).click();page.reload(wait_until='networkidle');expect(ready(roll.get_by_test_id('spell-grave-final'), interact=False)).to_contain_text('30')
            assert json.loads(read(id)['feature_resources_json'])['rule:channel-divinity']['used']==1
            ready(roll.get_by_test_id('spell-grave-final')).scroll_into_view_if_needed();assert not errors,errors;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            page.screenshot(path=str(artifacts/f'spell-grave-{lang}.png'));context.close()
        browser.close()
    print('PASS spell domains UI: zh1440/en390 paid preset casting, critical mixed maximum and independent healing, Empowered remaining dice, next-hit curse binding through expiry, reroll then target resistance, immutable applied results, double click once, reload and no overflow')
finally:
    for id in ids: api(f'/characters/{id}','DELETE')
