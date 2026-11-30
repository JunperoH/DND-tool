from combat_navigation import ready, show_spell_management
from tracked_fixture import tracked_creation_body
"""Wizard rituals across Combat/Spells, with isolated characters and bilingual mobile acceptance."""
import json
import os
import uuid
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)


def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    request = urllib.request.Request(API+path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response: return json.load(response)


def record(id): return api(f'/characters/{id}')
def combat(id): return json.loads(record(id)['combat_state_json'])
def create():
    r=api('/characters','POST',{'name':'Wizard ritual UI','race_id':'human','class_id':'wizard','level':1,'max_hp':20,'current_hp':20,
        'ability_scores_json':'{"str":14,"dex":14,"con":14,"int":18,"wis":14,"cha":16}', 'spell_slots_total_json':'[2,0,0,0,0,0,0,0,0]','spell_slots_used_json':'[2,0,0,0,0,0,0,0,0]',
        '_inventory':[{'custom_name':'10 gp familiar components','quantity':2}], '_classes':[{'class_id':'wizard','level':1}], '_features':[{'feature_id':'spellcasting-wizard','name':'Spellcasting'}],
        '_spells':[{'spell_id':spell,'spellcasting_source':'wizard','is_prepared':0} for spell in ['detect-magic','alarm','find-familiar']]})
    ids.append(r['id']); return r['id']


try:
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        for lang in ['zh','en']:
            zh=lang=='zh'; l=lambda cn,en:cn if zh else en
            context=browser.new_context(viewport={'width':1440 if zh else 390,'height':1000 if zh else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            id=create();page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            row=page.get_by_test_id('combat-action-spell:detect-magic');ritual=row.get_by_test_id('wizard-ritual-controls')
            expect(ready(row.get_by_test_id('quick-cast'), interact=False)).to_be_disabled();expect(ready(ritual.get_by_test_id('wizard-ritual-start'), interact=False)).to_be_disabled();expect(ready(ritual, interact=False)).to_contain_text(l('10 分 6 秒','10 min 6 sec'))
            ready(ritual.get_by_test_id('wizard-ritual-ready')).check();before=record(id);ready(ritual.get_by_test_id('wizard-ritual-start')).dblclick();expect(ready(ritual.get_by_test_id('wizard-ritual-progress'), interact=False)).to_be_visible();assert record(id)['revision']==before['revision']+1
            assert not combat(id)['classState']['spellCasts'];assert record(id)['spell_slots_used_json']==before['spell_slots_used_json']
            page.reload(wait_until='networkidle');ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page);ritual=page.get_by_test_id('wizard-ritual-controls');expect(ritual.get_by_test_id('wizard-ritual-maintained')).not_to_be_checked()
            ready(ritual.get_by_test_id('wizard-ritual-maintained')).check();before=record(id);ready(ritual.get_by_test_id('wizard-ritual-finish')).dblclick();expect(ready(ritual.get_by_test_id('wizard-ritual-result'), interact=False)).to_be_visible();assert record(id)['revision']==before['revision']+1
            cast=combat(id)['classState']['spellCasts'][0];assert cast['ritual']['seconds']==606 and cast['pool'] is None;assert combat(id)['concentrationCastId']==cast['id'];assert combat(id)['concentrationElapsedSeconds']==0
            ready(ritual.get_by_test_id('wizard-ritual-target')).fill('Self / room');ready(ritual.get_by_test_id('wizard-ritual-effect')).fill(l('已探测房间内魔法灵光，继续维持专注','Detected the room’s magic aura; maintaining concentration'))
            ready(ritual.get_by_test_id('wizard-ritual-applied')).check();ready(ritual.get_by_test_id('wizard-ritual-record')).dblclick();expect(ready(ritual.get_by_test_id('wizard-ritual-result'), interact=False)).to_contain_text('Self / room')
            ready(ritual.get_by_test_id('wizard-ritual-spell')).select_option('alarm');expect(ready(ritual, interact=False)).to_contain_text(l('11 分 0 秒','11 min 0 sec'));ready(ritual.get_by_test_id('wizard-ritual-ready')).check();ready(ritual.get_by_test_id('wizard-ritual-start')).click();expect(ready(ritual.get_by_test_id('wizard-ritual-progress'), interact=False)).to_be_visible()
            state=combat(id);state['concentration']='';api(f'/characters/{id}','PUT',{'combat_state_json':json.dumps(state)})
            page.reload(wait_until='networkidle');ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page);expect(ready(ritual.get_by_test_id('wizard-ritual-interrupted'), interact=False)).to_be_visible();expect(ritual.get_by_test_id('wizard-ritual-finish')).to_have_count(0)
            ready(ritual.get_by_test_id('wizard-ritual-spell')).select_option('find-familiar');expect(ready(ritual, interact=False)).to_contain_text(l('70 分 0 秒','70 min 0 sec'));ready(ritual.get_by_test_id('ritual-material-item-0')).select_option(record(id)['inventory'][0]['instance_id']);ready(ritual.get_by_test_id('ritual-material-confirm')).check();ready(ritual.get_by_test_id('wizard-ritual-ready')).check();ready(ritual.get_by_test_id('wizard-ritual-start')).click();expect(ready(ritual.get_by_test_id('wizard-ritual-progress'), interact=False)).to_be_visible()
            assert combat(id)['classState']['wizardRituals'][0]['elapsed']==0
            ready(ritual.get_by_test_id('wizard-ritual-cancel')).click();expect(ready(ritual.get_by_test_id('wizard-ritual-interrupted'), interact=False)).to_be_visible()
            ready(ritual.get_by_label(l('选择仪式记录','Choose ritual record'),exact=True)).select_option(cast['ritual']['castingId']);expect(ready(ritual.get_by_test_id('wizard-ritual-result'), interact=False)).to_contain_text('Self / room')
            assert json.loads(record(id)['spell_slots_used_json'])[0]==2;assert record(id)['current_hp']==20
            ready(ritual).scroll_into_view_if_needed();assert ritual.get_by_test_id('wizard-ritual-start').bounding_box()['height']>=(36 if zh else 44);assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors
            page.screenshot(path=str(artifacts/f'wizard-rituals-{lang}.png'));context.close()
        browser.close()
    print('PASS Wizard rituals UI: unprepared/exhausted inline start, cross-tab and reload continuation, declared completion, effect history, interruption/cancel/retry, three durations, zh desktop/en 390px')
finally:
    for id in ids[::-1]:api(f'/characters/{id}','DELETE')
