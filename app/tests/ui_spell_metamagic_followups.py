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

def rolls(id): return state(id)['classState']['spellRolls'][-1]

def physical_attack(view, values, name='敌人', mode='normal', en=False):
    ready(view.get_by_label('Enter physical dice' if en else '录入实体骰',exact=True)).check()
    ready(view.get_by_label('Attack target' if en else '攻击目标',exact=True)).fill(name)
    ready(view.get_by_label('Attack mode' if en else '攻击方式',exact=True)).select_option(mode)
    ready(view.get_by_label('Raw attack dice' if en else '命中原始骰点',exact=True)).fill(values)
    ready(view.get_by_test_id('spell-roll-attack')).click()

try:
    id,mobile,automatic,poor=create(),create(),create(),create()
    with sync_playwright() as pw:
        exe=next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        page=browser.new_page(viewport={'width':1440,'height':1000}); errors=[]; page.on('pageerror',lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('dnd-language','zh')")
        open_all(page,id); ray=row(page,'scorching-ray'); choose(ray,'transmuted','regular:2')
        expect(ready(ray.get_by_test_id('quick-cast'), interact=False)).to_be_disabled()
        expect(ready(ray.get_by_label('被替换的伤害类型',exact=True), interact=False)).to_have_value('fire')
        ready(ray.get_by_label('转换后的伤害类型',exact=True)).select_option('cold')
        assert ray.get_by_label('转换后的伤害类型',exact=True).locator('option[value="force"]').count()==0
        try:
            ready(ray.get_by_test_id('quick-cast')).dblclick(); expect(ready(ray.get_by_test_id('spell-transmutation-result'), interact=False)).to_contain_text('寒冷')
        except AssertionError:
            print('Transmuted cast diagnostic:', json.dumps({'resources':record(id)['feature_resources_json'],'casts':state(id)['classState']['spellRolls'],'row':ray.inner_text(),'pageErrors':errors},ensure_ascii=False))
            page.screenshot(path=str(artifacts/'spell-transmutation-failure.png'))
            raise
        assert used(id)==1 and rolls(id)['cast']['damageConversion']=={'from':'fire','to':'cold'}
        first=ray.get_by_test_id('spell-roll-instance-0')
        physical_attack(first,'8, 12',mode='advantage'); ready(first.get_by_test_id('spell-outcome-miss')).click()
        ready(first.get_by_label('追踪重掷哪颗 d20',exact=True)).select_option('1')
        ready(first.get_by_label('录入追踪实体骰',exact=True)).check()
        expect(ready(first.get_by_test_id('spell-seek'), interact=False)).to_be_disabled()
        ready(first.get_by_label('追踪的新 d20 点数',exact=True)).fill('25'); expect(ready(first.get_by_test_id('spell-seek'), interact=False)).to_be_disabled()
        ready(first.get_by_label('追踪的新 d20 点数',exact=True)).fill('5')
        ready(first.get_by_test_id('spell-seeking-controls')).scroll_into_view_if_needed(); no_overflow(page)
        page.screenshot(path=str(artifacts/'spell-metamagic-followups-desktop.png'))
        ready(first.get_by_test_id('spell-seek')).dblclick(); expect(ready(first.get_by_test_id('spell-seeking-result'), interact=False)).to_contain_text('[8, 5]')
        assert used(id)==3 and rolls(id)['instances'][0]['attack']['dice']==[8,5]
        ready(first.get_by_test_id('spell-outcome-hit')).click()
        ready(first.get_by_label('伤害原始骰点',exact=True)).fill('1,2'); ready(first.get_by_test_id('spell-roll-damage')).click()
        ready(first.get_by_role('button',name='强效选择第 1 颗 d6：1',exact=True)).click()
        ready(first.get_by_label('重掷原始骰点',exact=True)).fill('6'); ready(first.get_by_test_id('spell-empower')).dblclick()
        expect(ready(first.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('8'); assert used(id)==4
        assert rolls(id)['instances'][0]['damage']['parts'][0]['type']=='cold'
        second=ray.get_by_test_id('spell-roll-instance-1'); physical_attack(second,'1')
        expect(second.get_by_test_id('spell-seek')).to_have_count(0)
        frozen=rolls(id); open_all(page,id); expect(ready(row(page,'scorching-ray').get_by_test_id('spell-seeking-result'), interact=False)).to_contain_text('[8, 5]')
        assert rolls(id)==frozen

        # Switching off conversion clears the draft; the advanced entry pays the identical transaction.
        turn(id); open_all(page,id)
        hand=row(page,'mage-hand'); choose(hand,'transmuted')
        expect(ready(hand.get_by_test_id('quick-cast-cantrip'), interact=False)).to_be_disabled(); expect(hand.get_by_test_id('transmuted-types')).to_have_count(0)
        expect(ready(hand, interact=False)).to_contain_text('此法术没有已识别的可转化伤害类型')
        orb=row(page,'chromatic-orb'); choose(orb,'transmuted','regular:1')
        expect(ready(orb.get_by_test_id('quick-cast'), interact=False)).to_be_disabled()
        ready(orb.get_by_label('被替换的伤害类型',exact=True)).select_option('fire'); ready(orb.get_by_label('转换后的伤害类型',exact=True)).select_option('lightning')
        choose(orb,''); expect(orb.get_by_test_id('transmuted-types')).to_have_count(0)
        choose(orb,'transmuted'); expect(ready(orb.get_by_label('转换后的伤害类型',exact=True), interact=False)).to_have_value(''); expect(ready(orb.get_by_test_id('quick-cast'), interact=False)).to_be_disabled()
        ready(orb.get_by_test_id('action-details')).click(); dialog=page.get_by_role('dialog'); ready(dialog.get_by_test_id('cast-metamagic')).select_option('transmuted')
        ready(dialog.get_by_label('选择法术位',exact=True)).select_option('regular:1')
        ready(dialog.get_by_label('被替换的伤害类型',exact=True)).select_option('fire'); ready(dialog.get_by_label('转换后的伤害类型',exact=True)).select_option('lightning')
        prior=used(id); ready(dialog.get_by_test_id('cast-action')).dblclick(); expect(ready(dialog.get_by_test_id('cast-action'), interact=False)).to_have_text('本次已扣除法术位')
        assert used(id)==prior+1 and rolls(id)['profile']['parts'][0]['type']=='lightning'
        page.keyboard.press('Escape')

        # Automated reroll needs no extra dialog or raw-die entry.
        open_all(page,automatic); auto=row(page,'scorching-ray'); ready(auto.get_by_test_id('quick-slot')).select_option('regular:2'); ready(auto.get_by_test_id('quick-cast')).click()
        view=auto.get_by_test_id('spell-roll-instance-0'); physical_attack(view,'1')
        ready(view.get_by_test_id('spell-seek')).click(); expect(ready(view.get_by_test_id('spell-seeking-result'), interact=False)).to_be_visible()
        assert used(automatic)==2 and 1<=rolls(automatic)['seeking']['roll']<=20 and not rolls(automatic)['instances'][0]['attack']['manual']

        # Insufficient points explain why the inline button is disabled.
        action(poor,{'ability':'cast-spell','spellId':'scorching-ray','pool':'regular','slotLevel':2})
        action(poor,{'ability':'spell-roll-attack','castId':rolls(poor)['cast']['id'],'index':0,'target':'敌人','rolls':[1]})
        runtime(poor,{'type':'useFeatureResource','resourceId':'rule:sorcerer:font-of-magic','amount':19})
        open_all(page,poor); view=row(page,'scorching-ray').get_by_test_id('spell-roll-instance-0')
        expect(ready(view.get_by_test_id('spell-seek'), interact=False)).to_be_disabled(); expect(ready(view.get_by_test_id('spell-seeking-controls'), interact=False)).to_contain_text('术法点不足')

        # English, 390px: type conversion, natural-20 Seeking and critical damage stay on the action row.
        page.set_viewport_size({'width':390,'height':844}); page.add_init_script("localStorage.setItem('dnd-language','en')")
        page.goto(f'{UI}/characters/{mobile}',wait_until='networkidle'); ready(page.get_by_role('button',name='All',exact=True)).click()
        fire=row(page,'fire-bolt'); choose(fire,'transmuted'); ready(fire.get_by_label('Replacement damage type',exact=True)).select_option('cold')
        ready(fire.get_by_test_id('quick-cast-cantrip')).click(); expect(ready(fire.get_by_test_id('spell-transmutation-result'), interact=False)).to_contain_text('Cold')
        view=fire.get_by_test_id('spell-roll-instance-0'); physical_attack(view,'1',name='Enemy',en=True)
        ready(view.get_by_label('Enter physical Seeking die',exact=True)).check(); ready(view.get_by_label('New d20 for Seeking',exact=True)).fill('20')
        ready(view.get_by_test_id('spell-seeking-controls')).scroll_into_view_if_needed(); no_overflow(page)
        page.screenshot(path=str(artifacts/'spell-metamagic-followups-mobile.png'))
        ready(view.get_by_test_id('spell-seek')).click(); expect(ready(view.get_by_test_id('spell-seeking-result'), interact=False)).to_contain_text('Seeking resolved')
        expect(ready(view, interact=False)).to_contain_text('Critical hit: double damage dice')
        ready(view.get_by_label('Raw damage dice',exact=True)).fill('1,1,1,1,1,1,1,1'); ready(view.get_by_test_id('spell-roll-damage')).click()
        expect(ready(view.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('8')
        assert used(mobile)==3 and rolls(mobile)['instances'][0]['damage']['parts'][0]['type']=='cold'
        no_overflow(page); assert not errors,errors; browser.close()
    print('Seeking/Transmuted UI: direct bilingual controls, advantage die choice, physical/automatic rerolls, double-submit protection, type changes, combined costs, advanced entry, persistence and 390px passed')
finally:
    for id in ids[::-1]: api(f'/characters/{id}','DELETE')
