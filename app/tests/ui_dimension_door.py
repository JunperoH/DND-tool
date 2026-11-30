from combat_navigation import ready, close_cast_record, use_spell_from_rules
"""Astral position and both local surge teleports, using isolated characters."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
FEATURES = ['font-of-magic', 'flexible-casting-creating-spell-slots', 'flexible-casting-converting-spell-slot', 'sorcerous-restoration', 'tcoe2020--sorcerer-magical-guidance']

from tracked_fixture import action_dice, tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

def create(level=7, **extra):
    record = api('/characters', 'POST', {'name': '星界传送验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
        'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":20}',
        '_classes': [{'class_id': 'sorcerer', 'level': level}],
        '_features': [{'feature_id': feature, 'name': feature} for feature in FEATURES],
        '_spells': [{'spell_id': spell, 'spellcasting_source': 'sorcerer'} for spell in ['thunderwave', 'fire-bolt']],
        '_inventory': [{'equipment_id': 'rapier', 'quantity': 1, 'is_equipped': 1}], **extra})
    ids.append(record['id']); return record['id']

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def runtime(id, body): return api(f'/characters/{id}/actions', 'POST', body)
def action(id, selection):
    return runtime(id, {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def turn(id): action(id, {'ability': 'next-turn'}); action(id, {'ability': 'start-own-turn'})
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
    ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
def overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for failed in [False,True]:
   for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
    id=create(7,subclass_id='wild-magic',_classes=[{'class_id':'sorcerer','subclass_id':'wild-magic','level':7}],_features=[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}],_spells=[{'spell_id':spell,'spellcasting_source':'sorcerer'} for spell in ['invisibility','dimension-door']],_inventory=[])
    action(id,{'ability':'cast-spell','spellId':'invisibility','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[31]});action(id,{'ability':'wild-surge-effect','id':source,'astral':{'plane':'Material','location':'Original bridge','transportedInScene':True}});turn(id)
    page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
    landing=page.get_by_test_id('dimension-door-landing');expect(ready(landing, interact=False)).to_contain_text('Astral');row=landing.locator('xpath=ancestor::*[.//*[@data-testid="quick-cast"]][1]')
    if os.environ.get('DIMENSION_ADVANCED')=='1':
     section=use_spell_from_rules(page,'dimension-door')
     button=section.get_by_test_id('quick-cast')
     landing=section.get_by_test_id('dimension-door-landing')
     section.get_by_test_id('quick-slot').select_option(index=1)
    else:
     button=row.get_by_test_id('quick-cast');ready(row.get_by_test_id('quick-slot')).select_option(index=1)
    expect(ready(button, interact=False)).to_be_disabled();ready(landing.get_by_test_id('dimension-to')).fill('Astral island');ready(landing.get_by_test_id('dimension-feet')).fill('501');ready(landing.get_by_test_id('dimension-confirm')).check();expect(ready(button, interact=False)).to_be_disabled();ready(landing.get_by_test_id('dimension-feet')).fill('500');ready(landing.get_by_test_id('dimension-weight')).fill('10000');ready(landing.get_by_test_id('dimension-confirm')).check();expect(ready(button, interact=False)).to_be_disabled();ready(landing.get_by_test_id('dimension-weight')).fill('0')
    if failed:
     ready(landing.get_by_test_id('dimension-occupied')).check();ready(landing.get_by_test_id('dimension-resistant')).check();ready(landing.get_by_test_id('dimension-confirm')).check();expect(ready(button, interact=False)).to_be_disabled();ready(landing.get_by_test_id('dimension-source')).fill('Scene force ward')
    else:
     ready(landing.get_by_test_id('dimension-companion')).check();ready(landing.get_by_test_id('dimension-name')).fill('Ally');ready(landing.get_by_test_id('dimension-capacity')).fill('50');ready(landing.get_by_test_id('dimension-willing')).check();ready(landing.get_by_test_id('dimension-size')).select_option('Large');ready(landing.get_by_test_id('dimension-confirm')).check();expect(ready(button, interact=False)).to_be_disabled();ready(landing.get_by_test_id('dimension-size')).select_option('Small')
    ready(landing.get_by_test_id('dimension-confirm')).check()
    dice=[6,6,6,6] if failed else None
    with action_dice(page,dice,field='failureDice',selection_key='dimensionDoor'), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:
     ready(button).click()
    assert response.value.status==200,response.value.text()
    close_cast_record(page)
    landing=page.get_by_test_id('dimension-door-landing')
    current=state(id);receipt=current['classState']['spellCasts'][0]['dimensionDoor'];assert receipt['failed']==failed;assert receipt.get('selfDamage',0)==(12 if failed else 0);assert receipt['companionPending']==(not failed);assert record(id)['current_hp']==(88 if failed else 100);assert current['classState']['sorcerer']['surge']['planarPosition']['location']==(None if failed else 'Astral island');expect(ready(landing.get_by_test_id('dimension-receipt'), interact=False)).to_contain_text('12' if failed else 'Astral island');overflow(page);landing.screenshot(path=str(artifacts/f'dimension-door-{failed}-{en}-{width}-{os.environ.get("DIMENSION_ADVANCED","0")}.png'));page.reload(wait_until='networkidle');ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click();expect(ready(page.get_by_test_id('dimension-receipt'), interact=False)).to_contain_text('12' if failed else 'Astral island');page.close()
  browser.close()
 print('PASS Dimension Door UI: same-plane cast, range/capacity/companion gates, occupied failure with resistance, bilingual desktop/mobile and reload')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
