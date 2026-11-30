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
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en in [False,True]:
   id=create(1,subrace_id='variant-human',_classes=[{'class_id':'sorcerer','level':1}],_features=[],_spells=[{'spell_id':'fire-bolt','spellcasting_source':'sorcerer'}],_level_choices=[],_rule_choices=[{'choice_id':'choice--subrace--variant-human--0--3','owner_type':'subrace','owner_id':'variant-human','option_type':'feat','option_id':'metamagic-adept','level':0}]+[{'choice_id':'choice--feat--metamagic-adept--0--1','owner_type':'feat','owner_id':'metamagic-adept','option_type':'class_feature','option_id':f,'level':0} for f in ['tcoe2020--sorcerer-metamagic-transmuted-spell','metamagic-subtle-spell']])
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click()
   bolt=row(page,'fire-bolt');choose(bolt,'transmuted');ready(bolt.get_by_label('Replacement damage type' if en else '转换后的伤害类型',exact=True)).select_option('cold');expect(ready(bolt.get_by_test_id('metamagic-adept-pool'), interact=False)).to_be_visible();expect(ready(bolt.get_by_test_id('quick-cast-cantrip'), interact=False)).to_be_enabled();ready(bolt).scroll_into_view_if_needed();no_overflow(page);page.screenshot(path=str(artifacts/('adept-racial-en.png' if en else 'adept-racial-zh.png')))
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(bolt.get_by_test_id('quick-cast-cantrip')).click()
   cast=page.get_by_test_id('spell-cast-dialog')
   expect(cast.get_by_test_id('spell-transmutation-result')).to_contain_text('Cold' if en else '寒冷');assert 'rule:sorcerer:font-of-magic' not in json.loads(record(id)['feature_resources_json']);assert json.loads(record(id)['feature_resources_json'])['rule:feat:metamagic-adept']['used']==1;assert not errors,errors;page.close()
  browser.close()
 print('PASS Adept racial UI: level-one variant human sorcerer, no Font or ASI, selected feat transmutation and restricted spending, zh/en mobile/desktop')
finally:
 for id in ids: api(f'/characters/{id}','DELETE')
