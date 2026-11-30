from combat_navigation import ready, show_spell_management
from tracked_fixture import tracked_creation_body
"""Consumed ritual components, using actual inventory stacks on isolated characters."""
import json
import os
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API,UI=os.environ['API_BASE_URL'],os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids=[]
artifacts=Path(os.environ.get('TEMP','.'))/'dnd-combat-acceptance';artifacts.mkdir(parents=True,exist_ok=True)


def api(path,method='GET',body=None):
    body = tracked_creation_body(path, method, body)
    request=urllib.request.Request(API+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(request) as response:return json.load(response)


def record(id):return api(f'/characters/{id}')
def combat(id):return json.loads(record(id)['combat_state_json'])
def create(zh):
    r=api('/characters','POST',{'name':'Ritual material UI','race_id':'human','class_id':'wizard','level':1,'max_hp':20,'current_hp':20,'gold':100,
        '_classes':[{'class_id':'wizard','level':1}], '_features':[{'feature_id':'spellcasting-wizard','name':'Spellcasting'}],
        '_spells':[{'spell_id':'illusory-script','spellcasting_source':'wizard','is_prepared':0}],
        '_inventory':[{'custom_name':'含铅墨水' if zh else 'Lead-based ink','quantity':3},{'custom_name':'含铅墨水' if zh else 'Lead-based ink','quantity':1},{'custom_name':'工具' if zh else 'Tools','quantity':1}]})
    ids.append(r['id']);return r['id']


try:
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        for lang in ['zh','en']:
            zh=lang=='zh';l=lambda cn,en:cn if zh else en
            context=browser.new_context(viewport={'width':1440 if zh else 390,'height':1000 if zh else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            id=create(zh);page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page)
            ritual=page.get_by_test_id('wizard-ritual-controls');before=record(id);a,b=before['inventory'][0]['instance_id'],before['inventory'][1]['instance_id']
            expect(ready(ritual.get_by_test_id('ritual-material-picker'), interact=False)).to_contain_text('10 gp')
            ready(ritual.get_by_test_id('wizard-ritual-ready')).check();expect(ready(ritual.get_by_test_id('wizard-ritual-start'), interact=False)).to_be_disabled()
            ready(ritual.get_by_test_id('ritual-material-item-0')).select_option(a);ready(ritual.get_by_test_id('ritual-material-quantity-0')).fill('4');ready(ritual.get_by_test_id('ritual-material-confirm')).check();expect(ready(ritual.get_by_test_id('wizard-ritual-start'), interact=False)).to_be_disabled()
            ready(ritual.get_by_test_id('ritual-material-quantity-0')).fill('2');expect(ritual.get_by_test_id('ritual-material-confirm')).not_to_be_checked()
            ready(ritual.get_by_test_id('ritual-material-add')).click();ready(ritual.get_by_test_id('ritual-material-item-1')).select_option(b);ready(ritual.get_by_test_id('ritual-material-confirm')).check()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');page.screenshot(path=str(artifacts/f'ritual-material-picker-{lang}.png'))
            before=record(id);ready(ritual.get_by_test_id('wizard-ritual-start')).dblclick();expect(ready(ritual.get_by_test_id('wizard-ritual-progress'), interact=False)).to_be_visible();assert record(id)['revision']==before['revision']+1;assert record(id)['inventory']==before['inventory']
            expect(ready(ritual.get_by_test_id('ritual-material-receipt'), interact=False)).to_contain_text(l('数量尚未扣除','have not been deducted'))
            ready(ritual.get_by_test_id('wizard-ritual-maintained')).check();before=record(id);ready(ritual.get_by_test_id('wizard-ritual-finish')).dblclick();expect(ready(ritual.get_by_test_id('ritual-material-receipt'), interact=False)).to_contain_text(l('材料已从物品栏扣除','Materials deducted from inventory'))
            assert record(id)['revision']==before['revision']+1;assert [i['quantity'] for i in record(id)['inventory']]==[1,1];assert record(id)['gold']==100
            page.reload(wait_until='networkidle');ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page);expect(ready(ritual.get_by_test_id('ritual-material-receipt'), interact=False)).to_contain_text(l('请勿再次手动扣除','do not deduct them manually again'))
            # A cancelled ritual does not claim materials were consumed; record actual use explicitly.
            ready(ritual.get_by_test_id('ritual-material-item-0')).select_option(a);ready(ritual.get_by_test_id('ritual-material-confirm')).check();ready(ritual.get_by_test_id('wizard-ritual-ready')).check();ready(ritual.get_by_test_id('wizard-ritual-start')).click();expect(ready(ritual.get_by_test_id('wizard-ritual-progress'), interact=False)).to_be_visible()
            ready(ritual.get_by_test_id('wizard-ritual-cancel')).click();expect(ready(ritual.get_by_test_id('wizard-ritual-interrupted'), interact=False)).to_be_visible();assert len(record(id)['inventory'])==2
            ready(ritual.get_by_test_id('ritual-material-used')).check();before=record(id);ready(ritual.get_by_test_id('ritual-material-consume')).dblclick();expect(ritual.get_by_test_id('ritual-material-consume')).to_have_count(0);assert record(id)['revision']==before['revision']+1;assert len(record(id)['inventory'])==1
            assert record(id)['inventory'][0]['custom_name']==l('工具','Tools');assert record(id)['gold']==100
            # Import an old in-progress record with no binding. Finish supplies materials without restarting.
            legacy_id=create(zh);legacy=record(legacy_id);key=legacy['inventory'][0]['instance_id']
            import uuid
            api(f'/characters/{legacy_id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':legacy['revision'],'selection':{'ability':'start-wizard-ritual','spellId':'illusory-script','bookAndComponents':True,'materials':{'items':[{'itemKey':key,'quantity':1}],'requirementConfirmed':True}}})
            doc=api(f'/characters/{legacy_id}/export');state=json.loads(doc['character']['combat_state_json']);del state['classState']['wizardRituals'][0]['materials'];doc['character']['combat_state_json']=json.dumps(state)
            copied=api('/characters/import','POST',doc)['id'];ids.append(copied);page.goto(f'{UI}/characters/{copied}',wait_until='networkidle');ready(page.get_by_test_id('character-tab-spells')).click();show_spell_management(page)
            expect(ready(ritual.get_by_test_id('wizard-ritual-progress'), interact=False)).to_be_visible();ready(ritual.get_by_test_id('wizard-ritual-maintained')).check();expect(ready(ritual.get_by_test_id('wizard-ritual-finish'), interact=False)).to_be_disabled()
            ready(ritual.get_by_test_id('ritual-material-item-0')).select_option(key);ready(ritual.get_by_test_id('ritual-material-confirm')).check();ready(ritual.get_by_test_id('wizard-ritual-finish')).click();expect(ready(ritual.get_by_test_id('wizard-ritual-result'), interact=False)).to_be_visible();assert record(copied)['inventory'][0]['quantity']==2
            assert len(combat(copied)['classState']['wizardRituals'])==1
            ready(ritual).scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');assert ritual.get_by_test_id('wizard-ritual-start').bounding_box()['height']>=(36 if zh else 44);assert not errors,errors
            page.screenshot(path=str(artifacts/f'ritual-materials-{lang}.png'));context.close()
        browser.close()
    print('PASS Ritual materials UI: duplicate-name stack selection, quantity/confirmation validation, atomic completion, interrupted actual-use record, no double payment/coin substitution, reload and legacy completion, zh desktop/en mobile')
finally:
    for id in ids[::-1]:api(f'/characters/{id}','DELETE')
