from combat_navigation import ready, show_cast_record
"""Selected Metamagic travels with a real cast; only isolated characters are used."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
options = ['twinned', 'empowered', 'seeking']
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
        '_spells': [{'spell_id': spell, 'spellcasting_source': 'sorcerer'} for spell in ['scorching-ray','dragon-breath','fireball','hold-person','hypnotic-pattern','web','thunderwave','fire-bolt','mage-hand','haste','mage-armor','counterspell','shield','chromatic-orb','ray-of-frost','eldritch-blast','mind-spike','cure-wounds', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration']], **extra})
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

def roll(button, dice, *, field='rolls'):
    button = ready(button)
    page = button.page
    with action_dice(page, dice, field=field), page.expect_response(lambda r: '/actions' in r.url and r.request.method == 'POST') as response:
        button.click()
    assert response.value.ok, response.value.text()


def twins(view,a='甲',b='乙',zh=True):
    ready(view.get_by_label('孪生目标 1' if zh else 'Twin target 1',exact=True)).fill(a)
    ready(view.get_by_label('孪生目标 2' if zh else 'Twin target 2',exact=True)).fill(b)
    ready(view.get_by_label('两个不同生物都满足射程、可见性及本法术目标条件' if zh else 'Both distinct creatures meet range, visibility and spell targeting requirements',exact=True)).check()

try:
    id=create()
    low=create(3)
    with sync_playwright() as pw:
        exe=next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        page=browser.new_page(viewport={'width':1440,'height':1000}); errors=[]; page.on('pageerror',lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('dnd-language','zh')")
        open_all(page,id); haste=row(page,'haste'); choose(haste,'twinned','regular:3')
        expect(ready(haste.get_by_test_id('quick-cast'), interact=False)).to_be_disabled(); twins(haste)
        expect(ready(haste.get_by_test_id('metamagic-cost'), interact=False)).to_contain_text('3 术法点')
        ready(haste.get_by_test_id('quick-slot')).select_option('regular:5'); expect(ready(haste.get_by_test_id('metamagic-cost'), interact=False)).to_contain_text('5 术法点')
        ready(haste.get_by_test_id('quick-slot')).select_option('regular:3'); ready(haste.get_by_test_id('quick-cast')).dblclick()
        cast=page.get_by_test_id('spell-cast-dialog').get_by_test_id('exact-cast-record').filter(visible=True)
        expect(cast.get_by_test_id('spell-twin-session')).to_be_visible(); assert used(id)==3 and state(id)['concentration']=='haste'
        for index in [0,1]:
            target=cast.get_by_test_id(f'spell-twin-target-{index}'); ready(target.get_by_label('目标效果或未生效原因',exact=True)).fill('已在目标卡记录速度翻倍、AC +2')
            ready(target.get_by_test_id('spell-twin-apply')).dblclick(); expect(ready(target.get_by_test_id('twin-target-result'), interact=False)).to_contain_text('AC +2')
        assert used(id)==3; ready(cast.get_by_test_id('spell-twin-session')).scroll_into_view_if_needed(); no_overflow(page)
        page.screenshot(path=str(artifacts/'spell-twinning-haste-desktop.png'))
        saved=state(id)['classState']['spellTwins']; open_all(page,id); assert state(id)['classState']['spellTwins']==saved
        show_cast_record(page)
        expect(cast.get_by_test_id('twin-target-result')).to_have_count(2)

        turn(id); open_all(page,id)
        hold=row(page,'hold-person'); choose(hold,'twinned','regular:3')
        expect(ready(hold.get_by_test_id('quick-cast'), interact=False)).to_be_disabled(); expect(ready(hold, interact=False)).to_contain_text('不能孪生')
        ready(hold.get_by_test_id('quick-slot')).select_option('regular:2'); twins(hold,'目标甲','目标乙'); ready(hold.get_by_test_id('quick-cast')).click()
        expect(cast.get_by_test_id('spell-save-session')).to_be_visible(); expect(cast.get_by_text('添加其他受影响目标',exact=True)).to_have_count(0)
        for index,raw in [(0,20),(1,1)]:
            target=cast.get_by_test_id(f'spell-save-target-{index}')
            roll(target.get_by_test_id('spell-save-submit'), [raw])
            expect(ready(target.get_by_test_id('spell-target-last-save'), interact=False)).to_contain_text('豁免成功' if index==0 else '豁免失败')
        assert used(id)==5
        turn(id); open_all(page,id)
        ray=row(page,'ray-of-frost'); choose(ray,'twinned'); twins(ray,'目标甲','目标乙'); ready(ray.get_by_test_id('quick-cast-cantrip')).dblclick()
        for index,raw in [(0,20),(1,1)]:
            view=cast.get_by_test_id(f'spell-roll-instance-{index}'); expect(ready(view.get_by_text('攻击目标 · '+('目标甲' if index==0 else '目标乙'), exact=True), interact=False)).to_be_visible()
            expect(view.get_by_label('攻击目标',exact=True)).to_have_count(0)
            roll(view.get_by_test_id('spell-roll-attack'), [raw])
        first=cast.get_by_test_id('spell-roll-instance-0')
        roll(first.get_by_test_id('spell-roll-damage'), [[1]*8])
        expect(ready(first.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('8'); expect(ready(cast.get_by_test_id('spell-roll-instance-1'), interact=False)).to_contain_text('未命中')
        assert used(id)==6
        # The other target can use the same cast's Seeking, without another casting payment.
        second=cast.get_by_test_id('spell-roll-instance-1')
        roll(second.get_by_test_id('spell-seek'), 15, field='roll')
        ready(second.get_by_test_id('spell-outcome-hit')).click()
        roll(second.get_by_test_id('spell-roll-damage'), [[2]*4])
        expect(ready(second.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('8'); assert used(id)==8

        # Mobile English uses the same two locked targets; low-level Eldritch Blast is eligible.
        page.add_init_script("localStorage.setItem('dnd-language','en')"); page.set_viewport_size({'width':390,'height':844})
        page.goto(f'{UI}/characters/{low}',wait_until='networkidle'); ready(page.get_by_role('button',name='All',exact=True)).click()
        blast=row(page,'eldritch-blast'); choose(blast,'twinned'); twins(blast,'Enemy A','Enemy B',False)
        ready(blast.get_by_test_id('quick-cast-cantrip')).dblclick(); expect(cast.get_by_test_id('spell-roll-instance-1')).to_be_visible(); assert used(low)==1
        ready(cast.get_by_test_id('spell-roll-session')).scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'spell-twinning-attacks-mobile.png'))
        page.keyboard.press('Escape')
        invalid=row(page,'fire-bolt'); choose(invalid,'twinned'); expect(ready(invalid.get_by_test_id('quick-cast-cantrip'), interact=False)).to_be_disabled(); expect(ready(invalid, interact=False)).to_contain_text('target objects')
        # The advanced spell entry has the same dynamic cost and target controls.
        turn(id)
        page.goto(f'{UI}/characters/{id}',wait_until='networkidle'); ready(page.get_by_role('button',name='All',exact=True)).click()
        page.get_by_test_id('inspect-action-spell:haste').click()
        inspector=page.get_by_test_id('combat-inspector')
        inspector.get_by_test_id('inspector-use').click()
        choose(inspector,'twinned','regular:5')
        twins(inspector,'Ally C','Ally D',False); expect(inspector.get_by_test_id('metamagic-cost')).to_contain_text('5 sorcery points')
        inspector.get_by_test_id('quick-cast').click()
        expect(cast.get_by_test_id('spell-twin-target-0')).to_contain_text('Ally C')
        expect(cast.get_by_test_id('spell-twin-target-1')).to_contain_text('Ally D')
        haste_casts=[s for s in state(id)['classState']['spellTwins'] if s['cast']['spellId']=='haste']
        assert used(id)==13 and len(haste_casts)==2
        assert [t['name'] for t in haste_casts[1]['targets']]==['Ally C','Ally D']
        no_overflow(page); assert not errors,errors; browser.close()
    print('Twinned UI: inline and advanced casting, live slot cost, invalid upcasts/objects, two independent attacks/saves, Seeking, paid effect receipts, reload, double click and bilingual mobile passed')
finally:
    for id in ids[::-1]: api(f'/characters/{id}','DELETE')
