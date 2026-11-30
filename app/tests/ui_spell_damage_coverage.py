from combat_navigation import ready, close_reference, show_cast_record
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

from tracked_fixture import action_dice, tracked_creation_body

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


def roll(button, dice=None, *, double=False):
    button=ready(button)
    page=button.page
    with action_dice(page, dice), page.expect_response(lambda r: '/actions' in r.url and r.request.method == 'POST') as response:
        if double:
            button.dblclick()
        else:
            button.click()
    assert response.value.ok, response.value.text()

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
        open_all(page,id)
        page.get_by_test_id('inspect-action-spell:arms-of-hadar').click()
        rules=page.get_by_test_id('combat-inspector-body')
        expect(rules).to_contain_text('力量')
        expect(rules).to_contain_text('反应')
        close_reference(page)
        hadar=row(page,'arms-of-hadar')
        ready(hadar.get_by_test_id('quick-slot')).select_option('pact')
        ready(hadar.get_by_test_id('quick-cast')).dblclick()
        cast=page.get_by_test_id('spell-cast-dialog').get_by_test_id('exact-cast-record').filter(visible=True)
        instance=cast.get_by_test_id('spell-roll-instance-0'); expect(ready(instance, interact=False)).to_contain_text('4d6')
        roll(instance.get_by_test_id('spell-roll-damage'), [[3,4,5,6]], double=True); expect(ready(instance.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('18')
        assert record(id)['pact_slots_used']==1 and rolls(id)['instances'][0]['damage']['total']==18
        saves=cast.get_by_test_id('spell-save-session')
        add_target=saves.locator('details').filter(has=page.get_by_label('新目标姓名',exact=True))
        add_target.locator('summary').click()
        add_target.get_by_label('新目标姓名',exact=True).fill('失败目标')
        add_target.get_by_label('目标符合本次法术条件，不追加超魔',exact=True).check()
        add_target.get_by_role('button',name='添加目标记录',exact=True).dblclick()
        expect(saves.get_by_test_id('spell-save-target-1')).to_contain_text('失败目标')
        for index,raw,total in [(0,20,9),(1,1,18)]:
            target=cast.get_by_test_id(f'spell-save-target-{index}')
            roll(target.get_by_test_id('spell-save-submit'), [raw]); ready(target.get_by_test_id('spell-save-open-damage')).click()
            form=target.get_by_test_id('spell-save-damage-input'); ready(form.get_by_role('combobox',name='伤害来源',exact=True)).select_option(rolls(id)['instances'][0]['damage']['id'])
            ready(form.get_by_label('确认伤害属于本次豁免，输入方式符合目标规则',exact=True)).check(); ready(form.get_by_test_id('spell-save-record-damage')).click()
            expect(ready(target.get_by_test_id('spell-target-damage'), interact=False)).to_contain_text(str(total))
        assert record(id)['pact_slots_used']==1 and record(id)['current_hp']==100
        ready(cast.get_by_test_id('spell-roll-session')).scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-damage-hadar-desktop.png'))
        frozen=rolls(id); open_all(page,id); assert rolls(id)==frozen

        # Each stage of Hunger of Hadar has its own typed record, without another slot payment.
        turn(id); open_all(page,id)
        hunger=row(page,'hunger-of-hadar'); ready(hunger.get_by_test_id('quick-slot')).select_option('pact'); ready(hunger.get_by_test_id('quick-cast')).click()
        stage=cast.get_by_test_id('spell-stage-instance-0')
        ready(stage.get_by_test_id('spell-stage-target')).fill('敌人甲')
        ready(stage.get_by_test_id('spell-damage-stage')).select_option('start')
        expect(stage.get_by_test_id('spell-stage-roll')).to_be_disabled()
        ready(stage.get_by_test_id('spell-stage-confirm')).check()
        roll(stage.get_by_test_id('spell-stage-roll'), double=True)
        expect(stage.get_by_test_id('spell-stage-result')).to_be_visible()
        ready(cast.get_by_test_id('spell-manual-next')).click()
        stage=cast.get_by_test_id('spell-stage-instance-1')
        ready(stage.get_by_test_id('spell-stage-target')).fill('敌人甲')
        ready(stage.get_by_test_id('spell-damage-stage')).select_option('end')
        ready(stage.get_by_test_id('spell-stage-confirm')).check()
        roll(stage.get_by_test_id('spell-stage-roll'))
        expect(stage.get_by_test_id('spell-stage-result')).to_be_visible()
        parts=[entry['damage']['parts'][0] for entry in rolls(id)['instances']]
        assert [part['type'] for part in parts]==['cold','acid']
        assert all(len(part['dice'])==2 and 2<=part['total']<=12 for part in parts)
        assert record(id)['pact_slots_used']==2

        # The visible recovery action uses the old cast level and does not charge another pact slot.
        open_all(page,legacy); show_cast_record(page); restored=cast; expect(ready(restored.get_by_test_id('resume-spell-rolls'), interact=False)).to_be_visible()
        ready(restored.get_by_test_id('resume-spell-rolls')).dblclick(); expect(ready(restored.get_by_test_id('spell-roll-instance-0'), interact=False)).to_contain_text('4d6')
        assert record(legacy)['pact_slots_used']==1
        ready(restored.get_by_role('button',name='关闭本次掷骰记录',exact=True)).click(); expect(restored.get_by_test_id('resume-spell-rolls')).to_have_count(0)

        # English mobile: a druid uses the same flow, with separate cold and bludgeoning dice.
        page.add_init_script("localStorage.setItem('dnd-language','en')"); page.set_viewport_size({'width':390,'height':844})
        page.goto(f'{UI}/characters/{mobile}',wait_until='networkidle'); ready(page.get_by_role('button',name='All',exact=True)).click()
        storm=row(page,'ice-storm'); ready(storm.get_by_test_id('quick-slot')).select_option('regular:5'); ready(storm.get_by_test_id('quick-cast')).click()
        view=cast.get_by_test_id('spell-roll-instance-0')
        roll(view.get_by_test_id('spell-roll-damage'), [[1,2,3],[1,2,3,4]]); expect(ready(view.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('16')
        assert [p['type'] for p in rolls(mobile)['instances'][0]['damage']['parts']]==['bludgeoning','cold']
        ready(view).scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-damage-mixed-mobile.png'))
        turn(mobile); page.goto(f'{UI}/characters/{mobile}',wait_until='networkidle'); ready(page.get_by_role('button',name='All',exact=True)).click()
        moon=row(page,'moonbeam'); ready(moon.get_by_test_id('quick-slot')).select_option('regular:2'); ready(moon.get_by_test_id('quick-cast')).click()
        long_target=('Long-named enemy enters the moonbeam ' * 3)[:100].strip()
        view=cast.get_by_test_id('spell-stage-instance-0')
        ready(view.get_by_test_id('spell-stage-target')).fill(long_target)
        ready(view.get_by_test_id('spell-stage-confirm')).check()
        roll(view.get_by_test_id('spell-stage-roll'))
        expect(view.get_by_test_id('spell-stage-result')).to_contain_text(long_target)
        damage=rolls(mobile)['instances'][0]['damage']
        assert damage['parts'][0]['type']=='radiant' and len(damage['parts'][0]['dice'])==2
        ready(view).scroll_into_view_if_needed(); no_overflow(page)
        page.screenshot(path=str(artifacts/'spell-damage-manual-mobile.png'))
        page.goto(f'{UI}/characters/{ranger}',wait_until='networkidle'); ready(page.get_by_role('button',name='All',exact=True)).click()
        barrage=row(page,'conjure-barrage'); ready(barrage.get_by_test_id('quick-slot')).select_option('regular:3'); ready(barrage.get_by_test_id('quick-cast')).click()
        view=cast.get_by_test_id('spell-roll-instance-0'); expect(ready(view.get_by_test_id('spell-roll-damage'), interact=False)).to_be_disabled()
        ready(view.get_by_label('Damage type for this spell',exact=True)).select_option('slashing')
        roll(view.get_by_test_id('spell-roll-damage'), [[3,4,5]]); expect(ready(view.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('12')
        assert rolls(ranger)['instances'][0]['damage']['parts'][0]['type']=='slashing'
        page.goto(f'{UI}/characters/{lure}',wait_until='networkidle'); ready(page.get_by_role('button',name='All',exact=True)).click()
        lash=row(page,'lightning-lure'); ready(lash.get_by_test_id('quick-cast-cantrip')).click()
        view=cast.get_by_test_id('spell-roll-instance-0'); expect(ready(view.get_by_test_id('spell-roll-damage'), interact=False)).to_be_disabled()
        ready(view.get_by_test_id('spell-damage-trigger')).check()
        roll(view.get_by_test_id('spell-roll-damage'), [[3,4]])
        expect(ready(view.get_by_test_id('spell-damage-result'), interact=False)).to_be_visible(); assert len(rolls(lure)['instances'][0]['damage']['parts'][0]['dice'])==2
        assert not errors,errors; browser.close()
    print('Spell damage UI: Hadar pact dice/history/STR saves/half damage, direct normal targets, staged typed records, paid legacy recovery, mixed druid damage and bilingual 390px passed')
finally:
    for id in ids[::-1]: api(f'/characters/{id}','DELETE')
