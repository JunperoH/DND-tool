"""Wizard talents, preparation and casting, in both languages."""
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
    request = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method,
                                     headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response:
        return json.load(response)


def record(id):return api(f'/characters/{id}')
def combat(id):return json.loads(record(id)['combat_state_json'])
def action(id,selection):return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':record(id)['revision'],'selection':selection})
def next_turn(id):action(id,{'ability':'next-turn'});action(id,{'ability':'start-own-turn'})
def create():
    r=api('/characters','POST',{'name':'Wizard talents UI acceptance','race_id':'human','class_id':'wizard','level':20,'max_hp':80,'current_hp':60,'ability_scores_json':'{"str":14,"dex":14,"con":14,"int":18,"wis":14,"cha":16}','spell_slots_total_json':'[4,3,3,3,3,2,2,1,1]','spell_slots_used_json':'[0,0,0,0,0,0,0,0,0]',
     '_classes':[{'class_id':'wizard','level':20}], '_features':[{'feature_id':f,'name':f} for f in ['spell-mastery','signature-spell']], '_spells':[{'spell_id':spell,'spellcasting_source':'wizard','is_prepared':0} for spell in ['magic-missile','shield','scorching-ray','web','fireball','fly']]})
    ids.append(r['id']);return r['id']
def row(page,spell):return page.get_by_test_id('combat-action-spell:'+spell)
try:
    with sync_playwright() as pw:
        exe=next(str(p) for p in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'),Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if p.exists())
        browser=pw.chromium.launch(headless=True,executable_path=exe)
        for lang in ['zh','en']:
            zh=lang=='zh';l=lambda cn,en:cn if zh else en
            context=browser.new_context(viewport={'width':1440 if zh else 390,'height':1000 if zh else 844});context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            id=create();page.goto(f'{UI}/characters/{id}',wait_until='networkidle');page.get_by_role('button',name=l('全部','All'),exact=True).click()
            for mode,spells in [('mastery',['magic-missile','scorching-ray']),('signature',['fireball','fly'])]:
                control=page.get_by_test_id(f'wizard-{mode}-controls');control.get_by_test_id('wizard-spell-0').select_option(spells[0]);control.get_by_test_id('wizard-spell-1').select_option(spells[1]);expect(control.get_by_test_id('wizard-save-spells')).to_be_disabled();control.get_by_label(l('这些法术已在我的法术书中','These spells are in my spellbook'),exact=True).check();before=record(id)['revision'];control.get_by_test_id('wizard-save-spells').dblclick();expect(control.get_by_test_id('wizard-selected-spells')).to_be_visible();assert record(id)['revision']==before+1
            expect(row(page,'magic-missile').get_by_test_id('quick-cast')).to_be_disabled()
            page.get_by_test_id('character-tab-spells').click();prep=page.get_by_test_id('wizard-preparation');prep.locator('summary').click();expect(prep.get_by_test_id('wizard-prepare-fireball')).to_be_checked();expect(prep.get_by_test_id('wizard-prepare-fireball')).to_be_disabled()
            for spell in ['magic-missile','scorching-ray']:prep.get_by_test_id('wizard-prepare-'+spell).check()
            expect(prep).to_contain_text('2/24');prep.get_by_label(l('已研读至少 3 分钟（不额外结算休息）','I studied for at least 3 minutes (no additional rest)'),exact=True).check();before=record(id)['revision'];prep.get_by_test_id('wizard-prepare-save').dblclick();expect(prep).to_contain_text(l('本次准备已保存','Preparation saved'));assert record(id)['revision']==before+1
            page.get_by_test_id('character-tab-combat').click();page.get_by_role('button',name=l('全部','All'),exact=True).click()
            missile=row(page,'magic-missile');missile.get_by_test_id('quick-slot').select_option('wizard:mastery');before=record(id);missile.get_by_test_id('quick-cast').dblclick();expect(missile.get_by_test_id('wizard-cast-receipt')).to_contain_text(l('法术精通','Spell Mastery'));assert record(id)['revision']==before['revision']+1;assert record(id)['spell_slots_used_json']==before['spell_slots_used_json']
            missile.get_by_test_id('quick-cast').click();expect(missile.get_by_test_id('quick-cast')).to_be_enabled();assert len([c for c in combat(id)['classState']['spellCasts'] if c['spellId']=='magic-missile'])==2
            fire=row(page,'fireball');fire.get_by_test_id('quick-slot').select_option('wizard:signature');fire.get_by_test_id('quick-cast').dblclick();expect(fire.get_by_test_id('wizard-cast-receipt')).to_contain_text(l('招牌法术','Signature Spells'));expect(fire.get_by_test_id('quick-cast')).to_be_disabled()
            damage=fire.get_by_test_id('spell-roll-instance-0');damage.get_by_label(l('录入实体骰','Enter physical dice'),exact=True).check();damage.get_by_role('textbox',name=l('伤害原始骰点','Raw damage dice'),exact=True).fill('1,1,1,1,1,1,1,1');damage.get_by_test_id('spell-roll-damage').dblclick();expect(damage.get_by_test_id('spell-damage-total')).to_have_text('8')
            fire.get_by_test_id('quick-slot').select_option('regular:4');fire.get_by_test_id('quick-cast').click();expect(fire.get_by_test_id('spell-roll-session')).to_have_count(2);assert json.loads(record(id)['spell_slots_used_json'])[3]==1
            page.reload(wait_until='networkidle');page.get_by_role('button',name=l('全部','All'),exact=True).click();expect(page.get_by_test_id('wizard-signature-controls').get_by_test_id('wizard-selected-spells')).to_contain_text('0/1')
            rests=page.get_by_test_id('rest-controls');rests.locator('summary').click();rests.get_by_test_id('short-rest').click();expect(rests.get_by_test_id('wizard-signature-rest-preview')).to_be_visible();rests.get_by_test_id('confirm-rest').click();expect(rests.get_by_test_id('rest-preview')).not_to_be_visible();assert combat(id)['classState']['wizardSpells']['signatureUsed']==[];assert combat(id)['classState']['wizardSpells']['preparedRest']==0
            row(page,'magic-missile').get_by_test_id('action-details').click();dialog=page.get_by_role('dialog');dialog.get_by_label(l('选择法术位','Choose spell slot'),exact=True).select_option('wizard:mastery');expect(dialog.get_by_test_id('cast-action')).to_have_text(l('确认免位施放','Cast without a slot'));paidBefore=record(id)['spell_slots_used_json'];dialog.get_by_test_id('cast-action').dblclick();expect(dialog.get_by_test_id('cast-action')).to_have_text(l('本次免位施法已记录','Slot-free cast recorded'));assert record(id)['spell_slots_used_json']==paidBefore;page.keyboard.press('Escape')
            mastery=page.get_by_test_id('wizard-mastery-controls');mastery.get_by_test_id('wizard-spell-0').select_option('shield');mastery.get_by_label(l('这些法术已在我的法术书中','These spells are in my spellbook'),exact=True).check();expect(mastery.get_by_test_id('wizard-save-spells')).to_be_disabled();mastery.get_by_label(l('已完成 8 小时研读以换选（不算长休）','I completed 8 hours of study to change spells (not a long rest)'),exact=True).check();mastery.get_by_test_id('wizard-save-spells').click();expect(mastery.get_by_test_id('wizard-selected-spells')).to_contain_text(l('护盾术','Shield'))
            page.get_by_test_id('character-tab-spells').click();prep=page.get_by_test_id('wizard-preparation')
            page.get_by_test_id('character-tab-combat').click();rests.locator('summary').click();rests.get_by_test_id('long-rest').click();rests.get_by_test_id('confirm-rest').click();expect(rests.get_by_test_id('rest-preview')).not_to_be_visible();page.get_by_test_id('character-tab-spells').click();prep.locator('summary').click();prep.get_by_test_id('wizard-preparation-study').check()
            page.get_by_test_id('character-tab-combat').click();rests.locator('summary').click();rests.get_by_test_id('long-rest').click();rests.get_by_test_id('confirm-rest').click();expect(rests.get_by_test_id('rest-preview')).not_to_be_visible();page.get_by_test_id('character-tab-spells').click();prep.locator('summary').click();expect(prep.get_by_test_id('wizard-preparation-study')).not_to_be_checked();expect(prep.get_by_test_id('wizard-prepare-save')).to_be_disabled()
            # General edits leave dedicated preparation authoritative over old is_prepared flags.
            api(f'/characters/{id}','PUT',{'_spells':[{'spell_id':spell,'spellcasting_source':'wizard','is_prepared':1} for spell in ['magic-missile','shield','scorching-ray','web','fireball','fly']]})
            page.reload(wait_until='networkidle');page.get_by_test_id('character-tab-spells').click()
            expect(page.get_by_test_id('spell-preparation-shield')).to_have_text(l('未准备','Not prepared'))
            expect(page.get_by_test_id('spell-preparation-magic-missile')).not_to_have_text(l('未准备','Not prepared'))
            api(f'/characters/{id}','PUT',{'level':1,'_classes':[{'class_id':'wizard','level':1}],'ability_scores_json':'{"str":14,"dex":14,"con":14,"int":8,"wis":14,"cha":16}'})
            page.reload(wait_until='networkidle');page.get_by_test_id('character-tab-spells').click();prep.locator('summary').click()
            # The two saved signature spells lose their exemption below wizard 20.
            assert len(combat(id)['classState']['wizardSpells']['prepared'])==4
            expect(prep.get_by_test_id('wizard-preparation-warning')).to_contain_text('4/1')
            expect(prep.get_by_test_id('wizard-preparation-warning')).to_contain_text(l('灼热射线','Scorching Ray'))
            expect(prep.get_by_test_id('wizard-prepare-scorching-ray')).to_have_count(0)
            expect(prep.get_by_test_id('wizard-preparation-warning')).to_contain_text(l('火球术','Fireball'))
            prep.scroll_into_view_if_needed();assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth');page.screenshot(path=str(artifacts/f'wizard-preparation-review-{lang}.png'))
            expect(page.get_by_test_id('spell-preparation-magic-missile')).to_have_text(l('未准备','Not prepared'))
            page.get_by_test_id('character-tab-combat').click();page.get_by_role('button',name=l('全部','All'),exact=True).click();row(page,'magic-missile').get_by_test_id('quick-slot').select_option('regular:1');expect(row(page,'magic-missile').get_by_test_id('quick-cast')).to_be_disabled()
            rests.locator('summary').click();rests.get_by_test_id('long-rest').click();rests.get_by_test_id('confirm-rest').click();expect(rests.get_by_test_id('rest-preview')).not_to_be_visible()
            page.get_by_test_id('character-tab-spells').click();prep.locator('summary').click();prep.get_by_test_id('wizard-preparation-study').check();prep.get_by_test_id('wizard-prepare-save').click()
            expect(prep.get_by_test_id('wizard-preparation-warning')).to_have_count(0);expect(prep).to_contain_text(l('本次准备已保存','Preparation saved'))
            assert combat(id)['classState']['wizardSpells']['prepared']==['magic-missile']
            page.get_by_test_id('character-tab-combat').click();page.get_by_role('button',name=l('全部','All'),exact=True).click();row(page,'magic-missile').get_by_test_id('quick-slot').select_option('regular:1');expect(row(page,'magic-missile').get_by_test_id('quick-cast')).to_be_enabled();before=record(id)['revision'];row(page,'magic-missile').get_by_test_id('quick-cast').click();expect(row(page,'magic-missile').get_by_test_id('quick-cast')).to_be_enabled();assert record(id)['revision']==before+1;assert json.loads(record(id)['spell_slots_used_json'])[0]==1
            row(page,'magic-missile').get_by_test_id('quick-cast').scroll_into_view_if_needed()
            row(page,'magic-missile').scroll_into_view_if_needed();assert row(page,'magic-missile').get_by_test_id('quick-cast').bounding_box()['height']>=44;assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth');assert not errors,errors;page.screenshot(path=str(artifacts/f'wizard-talents-{lang}.png'));context.close()
        browser.close()
    print('PASS Wizard talents UI: first preparation with signature exemption, inline mastery/signature choices, free casts and paid upcasting, damage receipt, independent rest uses, 8-hour replacement, double-click/reload, Chinese desktop and English 390px')
finally:
    for id in ids[::-1]:api(f'/characters/{id}','DELETE')
