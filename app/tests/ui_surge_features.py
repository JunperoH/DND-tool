from combat_navigation import ready, use_spell_from_rules, close_cast_record
"""Flexible Casting and created-slot consumers, with an isolated character store."""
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
    record = api('/characters', 'POST', {'name': '术士行内转换验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
        'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":20}',
        '_classes': [{'class_id': 'sorcerer', 'level': level}],
        '_features': [{'feature_id': feature, 'name': feature} for feature in FEATURES],
        '_spells': [{'spell_id': spell, 'spellcasting_source': 'sorcerer'} for spell in ['thunderwave', 'fire-bolt']],
        '_inventory': [{'equipment_id': 'rapier', 'quantity': 1, 'is_equipped': 1}], **extra})
    ids.append(record['id']); return record['id']

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def created(id): return state(id)['classState']['sorcerer']['createdSlots']
def used(id): return json.loads(record(id)['feature_resources_json'])['rule:sorcerer:font-of-magic']['used']
def runtime(id, body): return api(f'/characters/{id}/actions', 'POST', body)
def action(id, selection):
    return runtime(id, {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def turn(id): action(id, {'ability': 'next-turn'}); action(id, {'ability': 'start-own-turn'})
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
    ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
def overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
def rest_preview(page, kind):
    button = page.get_by_test_id(f'{kind}-rest')
    if not button.is_visible(): ready(page.locator('details').filter(has=button).locator('summary').first).click()
    ready(button).click(); expect(ready(page.get_by_test_id('rest-preview'), interact=False)).to_be_visible()

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  seed=create(18)
  for en in [False,True]:
   for origin,feature,panel_id,button_id,cost in [
    ('draconic','draconic-presence','draconic-presence-panel','presence-start',5),
    ('aberrant-mind','aberrant-mind--warping-implosion--lvl18','implosion-controls','implosion-use',0),
    ('clockwork-soul','clockwork-soul--clockwork-cavalcade--lvl18','cavalcade-controls','cavalcade-use',0)]:
    grant=str(uuid.uuid4());saved=state(seed);cs=saved['classState'];cs['ownTurn']=False;cs['attacks']['normalUsed']=True;cs['attacks']['surgeAvailable']=True
    cs['sorcerer']['surge']={'records':[],'actions':[{'sourceId':grant,'turn':cs['turn'],'expired':False,'used':None}]}
    id=create(18,subclass_id=origin,_classes=[{'class_id':'sorcerer','subclass_id':origin,'level':18}],_features=[{'feature_id':f,'name':f} for f in ['font-of-magic',feature]],combat_state_json=json.dumps(saved))
    page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
    panel=page.get_by_test_id(panel_id);button=panel.get_by_test_id(button_id)
    if origin=='aberrant-mind':
     ready(panel.get_by_test_id('implosion-from')).fill('Bridge');ready(panel.get_by_test_id('implosion-to')).fill('Balcony');ready(panel.get_by_test_id('implosion-confirm')).check()
    elif origin=='clockwork-soul':
     ready(panel.get_by_test_id('cavalcade-cube')).fill('East from my square');ready(panel.get_by_test_id('cavalcade-confirm')).check()
    expect(ready(button, interact=False)).to_be_disabled();ready(panel.get_by_test_id('feature-wild-action')).select_option(grant);expect(ready(button, interact=False)).to_be_enabled()
    with action_dice(page,[3,5,7] if origin=='aberrant-mind' else None), page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):
     ready(button).click()
    expect(ready(button, interact=False)).to_be_disabled();cs=state(id)['classState'];receipt=cs['sorcerer']['surge']['actions'][0]['used'];assert receipt['kind']=='other'
    assert cs['ownTurn']==False and cs['attacks']['normalUsed']==True and cs['attacks']['surgeAvailable']==True
    assert used(id)==cost
    open_all(page,id,en);expect(panel.get_by_test_id('feature-wild-action')).to_have_count(0);expect(ready(button, interact=False)).to_be_disabled()
    assert state(id)['classState']['sorcerer']['surge']['actions'][0]['used']==receipt
    ready(panel).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/('surge-feature-'+origin+('-en' if en else '-zh')+'.png')))
    assert not errors,errors;page.close()
  for en in [False,True]:
   grant=str(uuid.uuid4());saved=state(seed);cs=saved['classState'];cs['ownTurn']=False
   cs['sorcerer']['surge']={'records':[],'actions':[{'sourceId':grant,'turn':cs['turn'],'expired':False,'used':None}]}
   id=create(18,combat_state_json=json.dumps(saved))
   page=browser.new_page(viewport={'width':390 if en else 1440,'height':1050})
   page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   form=use_spell_from_rules(page,'fire-bolt')
   ready(form.get_by_test_id('spell-wild-action')).select_option(grant)
   with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST' and r.status==200):ready(form.get_by_test_id('quick-cast-cantrip')).click()
   close_cast_record(page)
   expect(ready(page.get_by_test_id('combat-action-spell:fire-bolt').get_by_test_id('quick-cast-cantrip'), interact=False)).to_be_disabled();cs=state(id)['classState']
   assert cs['spellCasts'][0]['wildActionId']==grant and cs['sorcerer']['surge']['actions'][0]['used']['kind']=='spell'
   assert cs['ownTurn']==False
   overflow(page);page.screenshot(path=str(artifacts/('surge-advanced-'+('en' if en else 'zh')+'.png')))
   open_all(page,id,en);assert state(id)['classState']['spellCasts'][0]['wildActionId']==grant;page.close()
  browser.close()
 print('PASS extra action feature UI: three origins, bilingual desktop/mobile, out-of-turn selection, fees, single consumption, unchanged regular sources and refresh')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
