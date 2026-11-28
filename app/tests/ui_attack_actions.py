from combat_navigation import ready
"""Persisted Attack actions, spell replacement and spell-triggered bonus attacks."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API+path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type':'application/json'})) as r:
        return json.load(r)

def create(classes, features, spells=()):
    c = api('/characters', 'POST', {'name':'攻击动作验收', 'race_id':'human', 'class_id':classes[0]['class_id'],
        'level':sum(c['level'] for c in classes), 'max_hp':40, 'current_hp':40,
        'ability_scores_json':'{"str":18,"dex":16,"con":14,"int":18,"wis":14,"cha":18}',
        '_classes':classes, '_features':[{'feature_id':f, 'name':f} for f in features],
        '_spells':[{'spell_id':s, 'is_prepared':1} for s in spells],
        '_inventory':[{'equipment_id':'longsword','quantity':1,'is_equipped':1}, {'equipment_id':'dagger','quantity':1}]})
    ids.append(c['id'])
    return c['id']

def state(id): return json.loads(api(f'/characters/{id}')['combat_state_json'])

def command(id, ability):
    c = api(f'/characters/{id}')
    return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':c['revision'],'selection':{'ability':ability}})

def next_turn(id): command(id,'next-turn'); command(id,'start-own-turn')

def physical(control, value, kind='damage', english=False):
    if control.get_by_test_id('quick-options').get_attribute('aria-expanded') != 'true':
        ready(control.get_by_test_id('quick-options')).click()
    ready(control.get_by_label('Physical dice entry' if english else '实体骰录入', exact=True)).check()
    ready(control.get_by_label('Physical roll kind' if english else '实体骰类型', exact=True)).select_option(kind)
    for i, number in enumerate(value if isinstance(value,list) else [value]):
        ready(control.get_by_role('spinbutton').nth(i)).fill(str(number))
    ready(control.get_by_role('button',name='Record & resolve' if english else '记录并结算',exact=True)).dblclick()

try:
    fighter = create([{'class_id':'fighter','level':11}], ['extra-attack-1','action-surge-1-use'])
    preset_fighter = create([{'class_id':'fighter','level':5}], ['extra-attack-1'])
    preset_id = str(uuid.uuid4())
    preset={'id':preset_id,'name':'烈焰长剑','sourceType':'weapon','sourceId':'longsword','category':'action',
            'attack':False,'attackAbility':'none','attackProficiency':False,'attackBonus':0,'enabledParts':[], 'weaponOptions':{'grip':'two'},
            'parts':[{'id':'flame','name':'烈焰','nameEn':'Flame','count':1,'die':6,'bonus':0,'ability':'none','damageType':'fire','optional':False,'enabled':True,'critical':True,'condition':''}]}
    next_turn(preset_fighter)
    saved=state(preset_fighter);saved['presets']=[preset]
    api(f'/characters/{preset_fighter}','PUT',{'combat_state_json':json.dumps(saved)})
    bard = create([{'class_id':'bard','level':14,'subclass_id':'valor'}, {'class_id':'wizard','level':6,'subclass_id':'bladesinging'}],
                  ['valor--battle-magic--lvl14','bladesinging--extra-attack--lvl6'], ['mage-hand','thunderwave'])
    knight = create([{'class_id':'fighter','level':7,'subclass_id':'eldritch-knight'}], ['eldritch-knight--war-magic--lvl7'], ['fire-bolt'])
    with sync_playwright() as pw:
        executable = next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser = pw.chromium.launch(headless=True, executable_path=executable)
        page = browser.new_page(viewport={'width':1440,'height':1000})
        errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(f'{UI}/characters/{fighter}',wait_until='networkidle')
        board=page.get_by_test_id('attack-actions')
        expect(ready(board, interact=False)).to_contain_text('3 击')
        ready(board.get_by_label('确认本次动作可用',exact=True)).check()
        ready(board.get_by_test_id('start-attack-action')).dblclick()
        seq=page.get_by_test_id('attack-sequence-action')
        expect(ready(seq, interact=False)).to_contain_text('0/3')
        current=seq.get_by_test_id('sequence-current-strike')
        ready(current.get_by_label('持握方式',exact=True)).select_option('two')
        expect(ready(current.get_by_test_id('quick-damage'), interact=False)).to_contain_text('1d10 +4')
        physical(current,19,'attack')
        expect(ready(current.get_by_test_id('quick-attack'), interact=False)).to_be_disabled()
        assert len(state(fighter)['history']) == 1
        page.reload(wait_until='networkidle')
        current=seq.get_by_test_id('sequence-current-strike')
        expect(ready(current.get_by_label('持握方式',exact=True), interact=False)).to_have_value('two')
        expect(ready(current.get_by_label('持握方式',exact=True), interact=False)).to_be_disabled()
        ready(current.get_by_label('本击命中情况',exact=True)).select_option('critical')
        expect(ready(current.get_by_test_id('quick-damage'), interact=False)).to_contain_text('2d10 +4')
        physical(current,18)
        expect(ready(seq, interact=False)).to_contain_text('1/3')
        expect(seq.get_by_role('button',name='第 2 击',exact=True)).to_have_attribute('aria-pressed','true')
        assert len(state(fighter)['history']) == 2
        ready(current.get_by_label('本击命中情况',exact=True)).select_option('miss')
        ready(current.get_by_role('button',name='记录未命中',exact=True)).click()
        expect(ready(seq, interact=False)).to_contain_text('2/3')
        ready(current.get_by_label('本击方式',exact=True)).select_option('grapple')
        ready(current.get_by_label('特殊攻击目标',exact=True)).fill('兽人')
        expect(ready(current.get_by_role('button',name='记录，消耗本击',exact=True), interact=False)).to_be_disabled()
        ready(current.get_by_label('目标体型',exact=True)).select_option(label='中型')
        ready(current.get_by_label('已在桌上核对体型、触及、空手要求和对抗结果',exact=True)).check()
        ready(current.get_by_role('button',name='记录，消耗本击',exact=True)).click()
        expect(ready(seq, interact=False)).to_contain_text('3/3')
        assert state(fighter)['classState']['attacks']['completedAction']
        expect(ready(board.get_by_test_id('start-attack-action'), interact=False)).to_be_disabled()
        assert page.get_by_role('dialog').count() == 0
        command(fighter,'action-surge');page.reload(wait_until='networkidle')
        expect(ready(board.get_by_label('攻击动作来源',exact=True), interact=False)).to_have_value('surge')
        ready(board.get_by_label('确认本次动作可用',exact=True)).check();ready(board.get_by_test_id('start-attack-action')).click()
        expect(ready(seq, interact=False)).to_contain_text('0/3')
        ready(seq.get_by_role('button',name='结束，放弃余下攻击',exact=True)).click()
        expect(ready(seq, interact=False)).to_contain_text('3/3')

        page.goto(f'{UI}/characters/{preset_fighter}',wait_until='networkidle')
        ready(board.get_by_label('确认本次动作可用',exact=True)).check();ready(board.get_by_test_id('start-attack-action')).click()
        expect(ready(seq, interact=False)).to_contain_text('0/2')
        current=seq.get_by_test_id('sequence-current-strike')
        ready(current.get_by_label('本击武器或预设',exact=True)).select_option('preset:'+preset_id)
        expect(ready(current.get_by_test_id('quick-damage'), interact=False)).to_contain_text('1d6')
        physical(current,19,'attack')
        expect(ready(current.get_by_test_id('quick-attack'), interact=False)).to_be_disabled()
        page.reload(wait_until='networkidle')
        expect(ready(current.get_by_label('本击武器或预设',exact=True), interact=False)).to_have_value('preset:'+preset_id)
        expect(ready(current.get_by_test_id('quick-damage'), interact=False)).to_contain_text('1d6')
        ready(current.get_by_label('本击命中情况',exact=True)).select_option('hit');physical(current,[10,4])
        expect(ready(seq, interact=False)).to_contain_text('1/2')
        expect(ready(current.get_by_label('本击武器或预设',exact=True), interact=False)).to_have_value('preset:'+preset_id)
        page.reload(wait_until='networkidle')
        expect(ready(current.get_by_label('本击武器或预设',exact=True), interact=False)).to_have_value('preset:'+preset_id)
        assert state(preset_fighter)['history'][0]['rows'][1]['total']==4
        seq.evaluate("el=>el.scrollIntoView({block:'center'})")
        page.screenshot(path=str(artifacts/'attack-sequence-desktop.png'))
        ready(current.get_by_label('本击命中情况',exact=True)).select_option('miss')
        ready(current.get_by_role('button',name='记录未命中',exact=True)).click()
        expect(ready(seq, interact=False)).to_contain_text('2/2')
        page.goto(f'{UI}/characters/{bard}',wait_until='networkidle')
        ready(page.get_by_role('button',name='全部',exact=True)).click()
        spell=page.get_by_test_id('combat-action-spell:mage-hand')
        expect(ready(spell.get_by_test_id('quick-cast-cantrip'), interact=False)).to_be_disabled()
        ready(spell.get_by_label('本次施法职业',exact=True)).select_option('wizard')
        ready(spell.get_by_test_id('quick-cast-cantrip')).dblclick()
        cast_dialog = page.get_by_test_id('spell-cast-dialog')
        expect(cast_dialog.get_by_test_id('spell-cast-receipt').filter(visible=True)).to_contain_text('已施放')
        expect(page.get_by_test_id('combat-history').get_by_role('button', name='施法记录 · 法师之手', exact=True)).to_be_visible()
        cast_dialog.get_by_role('button', name='关闭施法结算', exact=True).click()
        assert state(bard)['classState']['spellCasts'][0]['castingClass'] == 'wizard'
        assert state(bard)['classState']['attacks']['magic'] is None
        next_turn(bard);page.reload(wait_until='networkidle')
        ready(board.get_by_label('确认本次动作可用',exact=True)).check();ready(board.get_by_test_id('start-attack-action')).click()
        expect(ready(seq, interact=False)).to_contain_text('0/2')
        current=seq.get_by_test_id('sequence-current-strike')
        ready(current.get_by_label('本击方式',exact=True)).select_option('cantrip')
        ready(current.get_by_label('替换戏法',exact=True)).select_option('mage-hand')
        expect(ready(current.get_by_role('button',name='施放并替换本击',exact=True), interact=False)).to_be_disabled()
        ready(current.get_by_label('戏法所属职业',exact=True)).select_option('bard')
        ready(current.get_by_role('button',name='施放并替换本击',exact=True)).dblclick()
        expect(ready(seq, interact=False)).to_contain_text('1/2')
        assert current.get_by_label('本击方式',exact=True).locator('option[value="cantrip"]').count() == 0
        magic=page.get_by_test_id('attack-sequence-magic')
        expect(ready(magic, interact=False)).to_contain_text('战斗魔法')
        expect(ready(magic.get_by_test_id('quick-attack'), interact=False)).to_be_disabled()
        ready(current.get_by_label('本击命中情况',exact=True)).select_option('hit');physical(current,9)
        expect(ready(seq, interact=False)).to_contain_text('2/2')
        ready(magic.get_by_label('确认附赠动作可用',exact=True)).check()
        physical(magic,18,'attack')
        expect(ready(magic.get_by_test_id('quick-attack'), interact=False)).to_be_disabled()
        page.reload(wait_until='networkidle')
        expect(magic.get_by_label('确认附赠动作可用',exact=True)).not_to_be_visible()
        ready(magic.get_by_label('本击命中情况',exact=True)).select_option('hit');physical(magic,10)
        expect(ready(magic.get_by_test_id('sequence-strike-complete'), interact=False)).to_be_visible()
        assert len(state(bard)['history']) == 3
        ready(page.get_by_role('button',name='Switch to English',exact=True)).click()
        page.set_viewport_size({'width':390,'height':844})
        next_turn(bard);page.reload(wait_until='networkidle')
        ready(page.get_by_role('button',name='All',exact=True)).click()
        ready(spell.get_by_label('Casting class for this spell',exact=True)).select_option('bard')
        ready(spell.get_by_test_id('quick-cast-cantrip')).click()
        magic = cast_dialog.get_by_test_id('attack-sequence-magic').filter(visible=True)
        expect(magic).to_contain_text('Battle Magic')
        ready(magic.get_by_label('Confirm a bonus action is available',exact=True)).check()
        ready(magic.get_by_label('Strike outcome',exact=True)).select_option('hit')
        ready(magic).scroll_into_view_if_needed();page.screenshot(path=str(artifacts/'battle-magic-mobile.png'))
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        ready(magic.get_by_test_id('quick-damage')).dblclick()
        expect(ready(magic.get_by_test_id('sequence-strike-complete'), interact=False)).to_be_visible()
        assert len(state(bard)['history']) == 4
        page.goto(f'{UI}/characters/{knight}',wait_until='networkidle')
        ready(page.get_by_role('button',name='All',exact=True)).click()
        ready(page.get_by_test_id('combat-action-spell:fire-bolt').get_by_test_id('quick-cast-cantrip')).click()
        expect(magic).to_contain_text('War Magic')
        ready(magic.get_by_label('Confirm a bonus action is available',exact=True)).check()
        ready(magic.get_by_label('Strike outcome',exact=True)).select_option('miss')
        ready(magic.get_by_role('button',name='Record miss',exact=True)).click()
        expect(ready(magic.get_by_test_id('sequence-strike-complete'), interact=False)).to_contain_text('miss')
        cast_dialog.get_by_role('button', name='Close cast resolution', exact=True).click()
        history_before = state(knight)['history']
        ready(page.get_by_role('button', name='Use manual resolution', exact=True)).click()
        expect(page.get_by_test_id('legacy-combat-turns')).to_have_count(0)
        assert state(knight)['turnMode'] == 'manual' and state(knight)['history'] == history_before
        assert not errors,errors
        browser.close()
    print('Attack actions UI: separate strikes, grip/reload, double-click, Surge, cantrip sources/replacement, Battle/War Magic and bilingual mobile passed')
finally:
    for id in ids: api(f'/characters/{id}','DELETE')
