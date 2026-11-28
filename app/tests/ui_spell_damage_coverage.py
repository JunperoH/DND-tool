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
options = ['seeking', 'transmuted', 'empowered']
def feature(option): return ('tcoe2020--sorcerer-' if option in ['seeking','transmuted'] else '')+'metamagic-'+option+'-spell'
features = ['font-of-magic', 'flexible-casting-creating-spell-slots', 'flexible-casting-converting-spell-slot', 'sorcerous-restoration', 'metamagic-1', 'metamagic-2', 'metamagic-3'] + [feature(option) for option in options]
picks = []
for i, option in enumerate(options):
    level = 3 if i < 2 else 10 if i == 2 else 17
    picks.append({'choice_id': f'choice--core--metamagic--{level}', 'option_type': 'class_feature', 'option_id': feature(option), 'owner_type': 'class_feature', 'owner_id': 'metamagic-'+str(1 if i < 2 else 2 if i == 2 else 3), 'class_id': 'sorcerer', 'level': level})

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


def caster(cls,level,spells,**extra):
    return create(level,class_id=cls,_classes=[{'class_id':cls,'level':level}],_features=[],_rule_choices=[],_spells=[{'spell_id':s,'spellcasting_source':cls,'is_prepared':1} for s in spells],**extra)
def rolls(id): return state(id)['classState']['spellRolls'][-1]

try:
    id=caster('warlock',5,['arms-of-hadar','hunger-of-hadar'])
    mobile=caster('druid',9,['ice-storm','moonbeam'])
    ranger=caster('ranger',9,['conjure-barrage'])
    lure=caster('sorcerer',5,['lightning-lure'])
    # Emulate an old file written when the paid spell had no damage profile.
    old=caster('warlock',5,['arms-of-hadar']); action(old,{'ability':'cast-spell','spellId':'arms-of-hadar','pool':'pact','slotLevel':3})
    old_state=state(old); old_state['classState']['spellRolls']=[]; old_state['classState']['spellCasts'][0].pop('rollsOpened',None)
    legacy=caster('warlock',5,['arms-of-hadar'],combat_state_json=json.dumps(old_state),pact_slots_used=1)
    with sync_playwright() as pw:
        exe=next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        page=browser.new_page(viewport={'width':1440,'height':1000}); errors=[]; page.on('pageerror',lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('dnd-language','zh')")
        open_all(page,id); hadar=row(page,'arms-of-hadar'); ready(hadar.get_by_test_id('quick-slot')).select_option('pact')
        ready(hadar.get_by_test_id('quick-cast')).dblclick(); expect(ready(hadar.get_by_test_id('spell-save-summary'), interact=False)).to_contain_text('力量')
        expect(ready(hadar.get_by_test_id('spell-save-summary'), interact=False)).to_contain_text('成功伤害减半'); expect(ready(hadar, interact=False)).to_contain_text('不能执行反应')
        instance=hadar.get_by_test_id('spell-roll-instance-0'); expect(ready(instance, interact=False)).to_contain_text('4d6')
        ready(instance.get_by_label('录入实体骰',exact=True)).check(); ready(instance.get_by_label('伤害原始骰点',exact=True)).fill('3,4,5,6')
        ready(instance.get_by_test_id('spell-roll-damage')).dblclick(); expect(ready(instance.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('18')
        assert record(id)['pact_slots_used']==1 and rolls(id)['instances'][0]['damage']['total']==18
        entry=hadar.get_by_test_id('spell-roll-target-entry'); ready(entry.get_by_label('伤害目标 1',exact=True)).fill('成功目标')
        ready(entry.get_by_role('button',name='添加伤害目标',exact=True)).click(); ready(entry.get_by_label('伤害目标 2',exact=True)).fill('失败目标')
        ready(entry.get_by_label('这些目标在效果范围内，需要进行本次豁免',exact=True)).check(); ready(entry.get_by_test_id('spell-roll-open-targets')).dblclick()
        expect(ready(hadar.get_by_test_id('spell-save-session'), interact=False)).to_be_visible()
        for index,raw,total in [(0,'20',9),(1,'1',18)]:
            target=hadar.get_by_test_id(f'spell-save-target-{index}')
            ready(target.get_by_label('录入实体骰',exact=True)).check(); ready(target.get_by_label('1 颗 d20 原始点数',exact=True)).fill(raw)
            ready(target.get_by_test_id('spell-save-submit')).click(); ready(target.get_by_test_id('spell-save-open-damage')).click()
            form=target.get_by_test_id('spell-save-damage-input'); ready(form.get_by_role('combobox',name='伤害来源',exact=True)).select_option(rolls(id)['instances'][0]['damage']['id'])
            ready(form.get_by_label('确认伤害属于本次豁免，输入方式符合目标规则',exact=True)).check(); ready(form.get_by_test_id('spell-save-record-damage')).click()
            expect(ready(target.get_by_test_id('spell-target-damage'), interact=False)).to_contain_text(str(total))
        assert record(id)['pact_slots_used']==1 and record(id)['current_hp']==100
        ready(hadar.get_by_test_id('spell-roll-session')).scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-damage-hadar-desktop.png'))
        frozen=rolls(id); open_all(page,id); assert rolls(id)==frozen

        # Each stage of Hunger of Hadar has its own typed record, without another slot payment.
        turn(id); open_all(page,id)
        hunger=row(page,'hunger-of-hadar'); ready(hunger.get_by_test_id('quick-slot')).select_option('pact'); ready(hunger.get_by_test_id('quick-cast')).click()
        manual=hunger.get_by_test_id('spell-manual-instance-0'); ready(manual.get_by_label('目标与触发效果',exact=True)).fill('敌人甲 · 回合开始')
        ready(manual.get_by_label('记录伤害类型 1',exact=True)).select_option('cold'); ready(manual.get_by_label('记录伤害合计 1',exact=True)).fill('7')
        expect(ready(manual.get_by_test_id('spell-manual-save'), interact=False)).to_be_disabled()
        ready(manual.get_by_label('该效果已触发，填写的是减免前伤害',exact=True)).check(); ready(manual.get_by_test_id('spell-manual-save')).dblclick()
        expect(ready(manual.get_by_test_id('spell-manual-result'), interact=False)).to_contain_text('7'); ready(hunger.get_by_test_id('spell-manual-next')).click()
        next=hunger.get_by_test_id('spell-manual-instance-1'); ready(next.get_by_label('目标与触发效果',exact=True)).fill('敌人甲 · 回合结束')
        ready(next.get_by_label('记录伤害类型 1',exact=True)).select_option('acid'); ready(next.get_by_label('记录伤害合计 1',exact=True)).fill('5')
        ready(next.get_by_label('该效果已触发，填写的是减免前伤害',exact=True)).check(); ready(next.get_by_test_id('spell-manual-save')).click()
        expect(ready(next.get_by_test_id('spell-manual-result'), interact=False)).to_contain_text('5'); assert record(id)['pact_slots_used']==2

        # The visible recovery action uses the old cast level and does not charge another pact slot.
        open_all(page,legacy); restored=row(page,'arms-of-hadar'); expect(ready(restored.get_by_test_id('resume-spell-rolls'), interact=False)).to_be_visible()
        ready(restored.get_by_test_id('resume-spell-rolls')).dblclick(); expect(ready(restored.get_by_test_id('spell-roll-instance-0'), interact=False)).to_contain_text('4d6')
        assert record(legacy)['pact_slots_used']==1
        ready(restored.get_by_role('button',name='关闭本次掷骰记录',exact=True)).click(); expect(restored.get_by_test_id('resume-spell-rolls')).to_have_count(0)

        # English mobile: a druid uses the same flow, with separate cold and bludgeoning dice.
        page.add_init_script("localStorage.setItem('dnd-language','en')"); page.set_viewport_size({'width':390,'height':844})
        page.goto(f'{UI}/characters/{mobile}',wait_until='networkidle'); ready(page.get_by_role('button',name='All',exact=True)).click()
        storm=row(page,'ice-storm'); ready(storm.get_by_test_id('quick-slot')).select_option('regular:5'); ready(storm.get_by_test_id('quick-cast')).click()
        view=storm.get_by_test_id('spell-roll-instance-0'); ready(view.get_by_label('Enter physical dice',exact=True)).check()
        ready(view.get_by_label('Raw damage dice',exact=True)).fill('1,2,3'); ready(view.get_by_label('Raw damage dice · Cold',exact=True)).fill('1,2,3,4')
        ready(view.get_by_test_id('spell-roll-damage')).click(); expect(ready(view.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('16')
        assert [p['type'] for p in rolls(mobile)['instances'][0]['damage']['parts']]==['bludgeoning','cold']
        ready(view).scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-damage-mixed-mobile.png'))
        turn(mobile); page.goto(f'{UI}/characters/{mobile}',wait_until='networkidle'); ready(page.get_by_role('button',name='All',exact=True)).click()
        moon=row(page,'moonbeam'); ready(moon.get_by_test_id('quick-slot')).select_option('regular:2'); ready(moon.get_by_test_id('quick-cast')).click()
        long_effect=('Enemy enters the beam; ' * 12)[:200]
        view=moon.get_by_test_id('spell-manual-instance-0'); ready(view.get_by_label('Target and triggered effect',exact=True)).fill(long_effect)
        ready(view.get_by_label('Recorded damage type 1',exact=True)).select_option('radiant'); ready(view.get_by_label('Recorded damage total 1',exact=True)).fill('11')
        ready(view.get_by_label('The effect triggered; these are damage totals before reductions',exact=True)).check(); ready(view.get_by_test_id('spell-manual-save')).click()
        expect(ready(view.get_by_test_id('spell-manual-result'), interact=False)).to_contain_text('11'); expect(ready(view.get_by_test_id('spell-manual-result'), interact=False)).to_contain_text(long_effect)
        ready(view).scroll_into_view_if_needed(); no_overflow(page)
        page.screenshot(path=str(artifacts/'spell-damage-manual-mobile.png'))
        page.goto(f'{UI}/characters/{ranger}',wait_until='networkidle'); ready(page.get_by_role('button',name='All',exact=True)).click()
        barrage=row(page,'conjure-barrage'); ready(barrage.get_by_test_id('quick-slot')).select_option('regular:3'); ready(barrage.get_by_test_id('quick-cast')).click()
        view=barrage.get_by_test_id('spell-roll-instance-0'); expect(ready(view.get_by_test_id('spell-roll-damage'), interact=False)).to_be_disabled()
        ready(view.get_by_label('Damage type for this spell',exact=True)).select_option('slashing')
        ready(view.get_by_label('Enter physical dice',exact=True)).check(); ready(view.get_by_label('Raw damage dice',exact=True)).fill('3,4,5')
        ready(view.get_by_test_id('spell-roll-damage')).click(); expect(ready(view.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('12')
        assert rolls(ranger)['instances'][0]['damage']['parts'][0]['type']=='slashing'
        page.goto(f'{UI}/characters/{lure}',wait_until='networkidle'); ready(page.get_by_role('button',name='All',exact=True)).click()
        lash=row(page,'lightning-lure'); ready(lash.get_by_test_id('quick-cast-cantrip')).click()
        view=lash.get_by_test_id('spell-roll-instance-0'); expect(ready(view.get_by_test_id('spell-roll-damage'), interact=False)).to_be_disabled()
        # Physical-dice preference persists across characters; supply both cantrip dice.
        ready(view.get_by_label('Raw damage dice', exact=True)).fill('3,4')
        ready(view.get_by_test_id('spell-damage-trigger')).check(); ready(view.get_by_test_id('spell-roll-damage')).click()
        expect(ready(view.get_by_test_id('spell-damage-result'), interact=False)).to_be_visible(); assert len(rolls(lure)['instances'][0]['damage']['parts'][0]['dice'])==2
        assert not errors,errors; browser.close()
    print('Spell damage UI: Hadar pact dice/history/STR saves/half damage, direct normal targets, staged typed records, paid legacy recovery, mixed druid damage and bilingual 390px passed')
finally:
    for id in ids[::-1]: api(f'/characters/{id}','DELETE')
