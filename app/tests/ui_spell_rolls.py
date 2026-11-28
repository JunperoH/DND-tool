from combat_navigation import ready
"""Selected Metamagic travels with a real cast; only isolated characters are used."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
options = ['careful', 'heightened', 'empowered']
features = ['font-of-magic', 'flexible-casting-creating-spell-slots', 'flexible-casting-converting-spell-slot', 'sorcerous-restoration', 'metamagic-1', 'metamagic-2', 'metamagic-3'] + ['metamagic-'+option+'-spell' for option in options]
picks = []
for i, option in enumerate(options):
    level = 3 if i < 2 else 10 if i == 2 else 17
    picks.append({'choice_id': f'choice--core--metamagic--{level}', 'option_type': 'class_feature', 'option_id': 'metamagic-'+option+'-spell', 'owner_type': 'class_feature', 'owner_id': 'metamagic-'+str(1 if i < 2 else 2 if i == 2 else 3), 'class_id': 'sorcerer', 'level': level})

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    request = urllib.request.Request(API+path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response: return json.load(response)

def create(level=20, **extra):
    record = api('/characters', 'POST', {'name': '超魔行内施法验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
        'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":12,"wis":10,"cha":20}', '_classes': [{'class_id': 'sorcerer', 'level': level}],
        '_features': [{'feature_id': f, 'name': f} for f in features], '_rule_choices': picks,
        '_spells': [{'spell_id': spell, 'spellcasting_source': 'sorcerer'} for spell in ['scorching-ray','dragon-breath','fireball','hold-person','hypnotic-pattern','web','thunderwave','fire-bolt','mage-hand','haste','mage-armor','counterspell','shield','chromatic-orb','cure-wounds', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration']], **extra})
    ids.append(record['id']); return record['id']

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def used(id): return json.loads(record(id)['feature_resources_json'])['rule:sorcerer:font-of-magic']['used']
def last(id): return state(id)['classState']['spellCasts'][0]
def runtime(id, body): return api(f'/characters/{id}/actions', 'POST', body)
def action(id, selection): return runtime(id, {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def turn(id): action(id, {'ability': 'next-turn'}); action(id, {'ability': 'start-own-turn'})
def open_all(page, id):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_role('button', name='全部', exact=True)).click()
def row(page, id): return page.get_by_test_id('combat-action-spell:'+id)
def no_overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
def choose(row, option, slot=None):
    ready(row.get_by_test_id('cast-metamagic')).select_option(option)
    if slot: ready(row.get_by_test_id('quick-slot')).select_option(slot)

def update(id, body):
    request=urllib.request.Request(API+f'/characters/{id}',data=json.dumps(body).encode(),method='PUT',headers={'Content-Type':'application/json','If-Match':str(record(id)['revision'])})
    with urllib.request.urlopen(request) as response: return json.load(response)

def session(id, spell): return next(entry for entry in state(id)['classState']['spellSaves'] if entry['cast']['spellId']==spell)
def save_result(id, spell, index=0): return session(id,spell)['targets'][index]['saves'][-1]
def cast_target(row, option, slot, name):
    choose(row,option,slot)
    expect(ready(row.get_by_test_id('quick-cast'), interact=False)).to_be_disabled()
    ready(row.get_by_test_id('spell-target-input-0')).fill(name)
    ready(row.get_by_test_id('spell-targets-eligible')).check()

def target_view(row,index=0): return row.get_by_test_id(f'spell-save-target-{index}')

try:
    id,mobile=create(),create()
    wizard=create(_classes=[{'class_id':'wizard','level':20}],_spells=[{'spell_id':'fireball','spellcasting_source':'wizard','is_prepared':0},{'spell_id':'fire-bolt','spellcasting_source':'wizard','is_prepared':0}])
    with sync_playwright() as pw:
        exe=next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        page=browser.new_page(viewport={'width':1440,'height':1000}); errors=[]; page.on('pageerror',lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('dnd-language','zh')")
        open_all(page,id); ray=row(page,'scorching-ray'); ready(ray.get_by_test_id('quick-slot')).select_option('regular:3'); ready(ray.get_by_test_id('quick-cast')).dblclick()
        instance=ray.get_by_test_id('spell-roll-instance-0'); expect(ready(instance, interact=False)).to_be_visible()
        assert len(state(id)['classState']['spellRolls'][0]['instances'])==4 and used(id)==0
        ready(instance.get_by_label('录入实体骰',exact=True)).check(); ready(instance.get_by_label('攻击目标',exact=True)).fill('敌人甲')
        ready(instance.get_by_role('textbox',name='命中原始骰点',exact=True)).fill('12'); ready(instance.get_by_test_id('spell-roll-attack')).dblclick()
        ready(instance.get_by_test_id('spell-outcome-hit')).click(); ready(instance.get_by_role('textbox',name='伤害原始骰点',exact=True)).fill('1, 2')
        ready(instance.get_by_test_id('spell-roll-damage')).dblclick(); expect(ready(instance.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('3')
        ready(instance.get_by_role('button',name='强效选择第 1 颗 d6：1',exact=True)).click()
        ready(instance.get_by_role('textbox',name='重掷原始骰点',exact=True)).fill('6'); ready(instance.get_by_test_id('spell-empower')).dblclick()
        expect(ready(instance.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('8'); assert used(id)==1
        open_all(page,id); ray=row(page,'scorching-ray'); instance=ray.get_by_test_id('spell-roll-instance-1')
        ready(instance.get_by_label('录入实体骰',exact=True)).check(); ready(instance.get_by_label('攻击目标',exact=True)).fill('敌人乙')
        ready(instance.get_by_role('textbox',name='命中原始骰点',exact=True)).fill('20'); ready(instance.get_by_test_id('spell-roll-attack')).click()
        expect(ready(instance, interact=False)).to_contain_text('暴击：伤害骰加倍')
        ready(instance.get_by_role('textbox',name='伤害原始骰点',exact=True)).fill('1, 2, 3, 4'); ready(instance.get_by_test_id('spell-roll-damage')).click()
        for i,value in [(1,1),(2,2)]: ready(instance.get_by_role('button',name=f'强效选择第 {i} 颗 d6：{value}',exact=True)).click()
        ready(instance.get_by_role('textbox',name='重掷原始骰点',exact=True)).fill('6, 6'); ready(instance.get_by_test_id('spell-empower')).dblclick()
        expect(ready(instance.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('19'); assert used(id)==1
        assert state(id)['classState']['spellRolls'][0]['empowered']['used']==3
        assert json.loads(record(id)['spell_slots_used_json'])[2]==1
        ready(instance).scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-rolls-desktop.png'))

        # Careful's successful save uses the final, locked Empowered Fireball roll.
        turn(id); open_all(page,id); fire=row(page,'fireball'); cast_target(fire,'careful','regular:3','同伴')
        ready(fire.get_by_test_id('quick-cast')).click(); damage=fire.get_by_test_id('spell-roll-instance-0')
        ready(damage.get_by_label('录入实体骰',exact=True)).check(); ready(damage.get_by_role('textbox',name='伤害原始骰点',exact=True)).fill('1,1,1,1,1,1,1,1')
        ready(damage.get_by_test_id('spell-roll-damage')).click(); ready(damage.get_by_role('button',name='强效选择第 1 颗 d6：1',exact=True)).click()
        ready(damage.get_by_role('textbox',name='重掷原始骰点',exact=True)).fill('6'); ready(damage.get_by_test_id('spell-empower')).click()
        target=target_view(fire); ready(target.get_by_test_id('spell-save-open-damage')).click(); form=target.get_by_test_id('spell-save-damage-input')
        source=next(entry for entry in state(id)['classState']['spellRolls'] if entry['cast']['spellId']=='fireball')['instances'][0]['damage']
        ready(form.get_by_role('combobox',name='伤害来源',exact=True)).select_option(source['id'])
        expect(ready(form.get_by_role('spinbutton',name='伤害数值 1',exact=True), interact=False)).to_be_disabled()
        ready(form.get_by_label('抗性',exact=True)).check(); ready(form.get_by_label('确认伤害属于本次豁免，输入方式符合目标规则',exact=True)).check()
        ready(form.get_by_test_id('spell-save-record-damage')).click(); expect(ready(target.get_by_test_id('spell-target-damage'), interact=False)).to_contain_text('3')
        expect(ready(damage, interact=False)).to_contain_text('已用于目标伤害，不能继续重掷'); assert used(id)==3 and record(id)['current_hp']==100

        open_all(page,wizard); fire=row(page,'fireball'); expect(ready(fire.get_by_test_id('quick-cast'), interact=False)).to_be_disabled(); expect(ready(fire, interact=False)).to_contain_text('尚未准备此法术')
        ready(fire.get_by_test_id('action-details')).click(); expect(ready(page.get_by_test_id('cast-action'), interact=False)).to_be_disabled(); page.keyboard.press('Escape')
        ready(row(page,'fire-bolt').get_by_test_id('quick-cast-cantrip')).click(); expect(ready(row(page,'fire-bolt').get_by_test_id('spell-roll-session'), interact=False)).to_be_visible()

        open_all(page,mobile); ready(page.get_by_role('button',name='Switch to English',exact=True)).click(); page.set_viewport_size({'width':390,'height':900})
        ray=row(page,'scorching-ray'); ready(ray.get_by_test_id('quick-slot')).select_option('regular:2'); ready(ray.get_by_test_id('quick-cast')).dblclick()
        instance=ray.get_by_test_id('spell-roll-instance-0'); ready(instance.get_by_label('Enter physical dice',exact=True)).check()
        ready(instance.get_by_label('Attack target',exact=True)).fill('Enemy'); ready(instance.get_by_role('textbox',name='Raw attack dice',exact=True)).fill('12')
        ready(instance.get_by_test_id('spell-roll-attack')).click(); ready(instance.get_by_test_id('spell-outcome-hit')).click()
        ready(instance.get_by_role('textbox',name='Raw damage dice',exact=True)).fill('1,2'); ready(instance.get_by_test_id('spell-roll-damage')).click()
        ready(instance.get_by_role('button',name='Empower die 1, d6: 1',exact=True)).click(); ready(instance.get_by_role('textbox',name='Raw replacement dice',exact=True)).fill('5')
        ready(instance.get_by_test_id('spell-empower')).click(); expect(ready(instance.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('7'); assert used(mobile)==1
        ready(instance).scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-rolls-mobile.png'))
        assert not errors,errors
        browser.close()
    print('Spell rolls UI: inline rays, hits/criticals, raw dice and Empowered selection, shared costs after reload, linked target reductions, preparation and bilingual 390px passed')
finally:
    for id in ids[::-1]: api(f'/characters/{id}','DELETE')
