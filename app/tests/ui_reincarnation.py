from combat_navigation import ready
from tracked_fixture import tracked_creation_body
"""Reincarnate's full body review and return flow on isolated bilingual sheets."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts=Path(os.environ.get('TEMP','.'))/'dnd-combat-acceptance'
artifacts.mkdir(parents=True,exist_ok=True)
ids=[]
def api(path,method='GET',body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Content-Type':'application/json'})) as response:return json.load(response)
def read(id):return api(f'/characters/{id}')
def combat(id):return json.loads(read(id)['combat_state_json'])
def state(id):return combat(id)['classState']['sorcerer']['surge']['reincarnation']
def action(id,selection):return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':read(id)['revision'],'selection':selection})
def create(roll=91,shared=False):
    c=api('/characters','POST',{'name':'Reincarnate UI acceptance','race_id':'elf','subrace_id':'high-elf','background_id':'acolyte','class_id':'sorcerer','subclass_id':'wild-magic','level':3,'max_hp':25,'current_hp':20,'ability_scores_json':json.dumps({'str':10,'dex':12,'con':10,'int':11,'wis':10,'cha':16}),'skill_prof_json':'["arcana","perception","insight","religion"]','language_json':'["common","elvish"]','_classes':[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}], '_features':[{'feature_id':id,'name':id,'source_type':'class'} for id in ['font-of-magic','wild-magic--wild-magic-surge--lvl1']], '_spells':[{'spell_id':'misty-step','casting_origin':'class','spellcasting_source':'sorcerer'},{'spell_id':'fire-bolt','casting_origin':'class' if shared else 'feature','is_prepared':1,'is_always_prepared':1,'spellcasting_source':'wizard','grant_owner_type':'race_trait','grant_owner_id':'cantrip'}]})
    id=c['id'];ids.append(id);action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=combat(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=combat(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[roll]});return id
def open_all(page,id,en):
    page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click()
def click(page,button,suffix,status=200):
    with page.expect_response(lambda r:r.url.endswith(suffix) and r.request.method=='POST') as response:ready(button).click()
    assert response.value.status==status,response.value.text()
    return response.value.json()
def soul_roll(page,button,roll,status):
    def supply_roll(route):
        body=route.request.post_data_json
        assert body['type']=='soul' and body['choice']['body']=={'kind':'roll'}
        body['choice']['body']['roll']=roll
        route.continue_(post_data=json.dumps(body))
    page.route('**/reincarnation',supply_roll,times=1)
    try:
        return click(page,button,'/reincarnation',status)
    finally:
        page.unroute('**/reincarnation',supply_roll)

try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en,width in ([] if os.environ.get('REINCARNATION_SHARED_ONLY') else [(False,1440),(True,390),(False,390),(True,1440)]):
   id=create(92 if en else 91);page=browser.new_page(viewport={'width':width,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')"%('en' if en else 'zh'));open_all(page,id,en)
   choice=page.get_by_test_id('reincarnation-choice');expect(ready(choice.get_by_test_id('reincarnation-begin'), interact=False)).to_be_disabled();ready(choice.get_by_test_id('reincarnation-repeat')).select_option('once');click(page,choice.get_by_test_id('reincarnation-begin'),'/actions');expect(ready(page.get_by_test_id('reincarnation-window'), interact=False)).to_contain_text('60')
   before=read(id);api(f'/characters/{id}/actions','POST',{'type':'takeDamage','amount':100});open_all(page,id,en);expect(page.get_by_test_id('reincarnation-time')).to_have_count(0)
   soul=page.get_by_test_id('reincarnation-soul');expect(ready(soul.get_by_test_id('reincarnation-soul-save'), interact=False)).to_be_disabled();ready(soul.get_by_test_id('reincarnation-decision')).select_option('return');ready(soul.get_by_test_id('reincarnation-eligible')).check()
   dm=en and width==1440
   if dm:
    ready(soul.get_by_test_id('reincarnation-body-mode')).select_option('dm');ready(soul.get_by_test_id('reincarnation-race')).select_option('dwarf');ready(soul.get_by_test_id('reincarnation-subrace')).select_option('hill-dwarf');ready(soul.get_by_test_id('reincarnation-body-ruling')).fill('DM: hill dwarf adult body')
    click(page,soul.get_by_test_id('reincarnation-soul-save'),'/reincarnation')
   else:
    before_choice=read(id)
    soul_roll(page,soul.get_by_test_id('reincarnation-soul-save'),101,400)
    assert read(id)['revision']==before_choice['revision']
    soul_roll(page,soul.get_by_test_id('reincarnation-soul-save'),80,200)
   body=page.get_by_test_id('reincarnation-body');expect(ready(body.get_by_test_id('reincarnation-frozen'), interact=False)).to_contain_text('DM:' if dm else '80');expect(ready(body.get_by_test_id('reincarnation-frozen'), interact=False)).to_contain_text('Hill Dwarf' if dm else ('Human' if en else '人类'));open_all(page,id,en);expect(ready(body.get_by_test_id('reincarnation-frozen'), interact=False)).to_contain_text('DM:' if dm else '80')
   expect(page.get_by_test_id('reincarnation-soul')).to_have_count(0);expect(ready(body.get_by_test_id('reincarnation-preview'), interact=False)).to_be_disabled();ready(body.get_by_test_id('reincarnation-review-skills').locator('input[data-source-id="arcana"]')).check();ready(body.get_by_test_id('reincarnation-review-confirm')).check()
   preview=click(page,body.get_by_test_id('reincarnation-preview'),'/reincarnation/preview');assert not preview['ready'];expect(ready(body.get_by_test_id('reincarnation-finish'), interact=False)).to_be_disabled()
   for group in preview['groups']:
    for option in group['options'][:group['choose_count']]:
     if not dm and any(o['option_id']=='draconic' for o in group['options']):option=next(o for o in group['options'] if o['option_id']=='draconic')
     ready(body.get_by_test_id('reincarnation-racial-group').filter(has=page.locator('input[data-option-id="'+option['option_id']+'"]')).locator('input[data-option-id="'+option['option_id']+'"]')).check()
   expect(body.get_by_test_id('reincarnation-preview-result')).to_have_count(0)
   preview=click(page,body.get_by_test_id('reincarnation-preview'),'/reincarnation/preview');assert preview['ready'];assert preview['maxHp']==(31 if dm else 25)
   ready(body.get_by_test_id('reincarnation-hp')).fill(str(preview['maxHp']+1));ready(body.get_by_test_id('reincarnation-hp-ruling')).fill('DM: return with 7 HP');expect(ready(body.get_by_test_id('reincarnation-finish'), interact=False)).to_be_disabled();ready(body.get_by_test_id('reincarnation-hp')).fill('7');expect(ready(body.get_by_test_id('reincarnation-finish'), interact=False)).to_be_enabled()
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),'horizontal overflow in body review';body.screenshot(path=str(artifacts/f'reincarnation-review-{en}-{width}.png'))
   click(page,body.get_by_test_id('reincarnation-finish'),'/reincarnation');expect(ready(page.get_by_test_id('reincarnation-outcome'), interact=False)).to_contain_text('Reincarnated' if en else '已转生');assert read(id)['current_hp']==7;assert read(id)['life_status']=='alive';assert read(id)['race_id']==('dwarf' if dm else 'human');assert read(id)['spell_slots_used_json']==before['spell_slots_used_json'];assert read(id)['feature_resources_json']==before['feature_resources_json'];assert 'perception' not in json.loads(read(id)['skill_prof_json']);assert not any(s['spell_id']=='fire-bolt' for s in read(id)['spells'])
   open_all(page,id,en);expect(ready(page.get_by_test_id('reincarnation-outcome'), interact=False)).to_contain_text('7/');ready(page.get_by_test_id('reincarnation-seconds')).fill('60');click(page,page.get_by_test_id('reincarnation-time'),'/actions');expect(ready(page.get_by_test_id('reincarnation-window'), interact=False)).to_contain_text('expired' if en else '已到期');assert not errors,errors;page.close()
  for en,reason in ([] if os.environ.get('REINCARNATION_SHARED_ONLY') else [(False,'unwilling'),(True,'soul-not-free')]):
   id=create();source=combat(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-effect','id':source,'reincarnation':{'repeat':'once'}});api(f'/characters/{id}/actions','POST',{'type':'takeDamage','amount':100});page=browser.new_page(viewport={'width':390,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')"%('en' if en else 'zh'));open_all(page,id,en);ready(page.get_by_test_id('reincarnation-decision')).select_option(reason);click(page,page.get_by_test_id('reincarnation-soul-save'),'/reincarnation');expect(ready(page.get_by_test_id('reincarnation-outcome'), interact=False)).to_contain_text('Did not return' if en else '未返回');assert read(id)['life_status']=='dead';page.close()
  for en in ([] if os.environ.get('REINCARNATION_SHARED_ONLY') else [False,True]):
   id=create();source=combat(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-effect','id':source,'reincarnation':{'repeat':'once'}});api(f'/characters/{id}/actions','POST',{'type':'takeDamage','amount':100});dead=read(id)
   api(f'/characters/{id}/reincarnation','POST',{'type':'soul','requestId':str(uuid.uuid4()),'expectedRevision':dead['revision'],'eventId':state(id)['events'][0]['id'],'choice':{'returns':True,'humanoid':True,'soulFree':True,'willing':True,'body':{'kind':'dm','body':{'raceId':'human','subraceId':'variant-human'},'ruling':'DM variant human'}}})
   page=browser.new_page(viewport={'width':390,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')"%('en' if en else 'zh'));open_all(page,id,en);body=page.get_by_test_id('reincarnation-body');ready(body.get_by_test_id('reincarnation-review-confirm')).check();preview=click(page,body.get_by_test_id('reincarnation-preview'),'/reincarnation/preview')
   for group in preview['groups']:
    options=[o for o in group['options'] if o['option_type']!='feat' or o['option_id']=='heavy-armor-master'][:group['choose_count']]
    for option in options:ready(body.locator('input[data-option-id="'+option['option_id']+'"]')).check()
   preview=click(page,body.get_by_test_id('reincarnation-preview'),'/reincarnation/preview');assert not preview['ready'];expect(ready(body.get_by_test_id('reincarnation-feat-issue'), interact=False)).to_contain_text('Proficiency with heavy armor' if en else '重甲');ready(body.get_by_test_id('reincarnation-hp')).fill('7');ready(body.get_by_test_id('reincarnation-hp-ruling')).fill('DM 7 HP');expect(ready(body.get_by_test_id('reincarnation-finish'), interact=False)).to_be_disabled();assert read(id)['life_status']=='dead'
   ready(body.locator('input[data-option-id="heavy-armor-master"]')).uncheck();ready(body.locator('input[data-option-id="alert"]')).check();preview=click(page,body.get_by_test_id('reincarnation-preview'),'/reincarnation/preview');assert preview['ready'];expect(body.get_by_test_id('reincarnation-feat-issue')).to_have_count(0);click(page,body.get_by_test_id('reincarnation-finish'),'/reincarnation');assert any(f['feature_id']=='alert' for f in read(id)['features']);page.close()
  for en,width in [(False,1440),(True,1440),(False,390),(True,390)]:
   id=create(shared=True);source=combat(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-effect','id':source,'reincarnation':{'repeat':'once'}});api(f'/characters/{id}/actions','POST',{'type':'takeDamage','amount':100});dead=read(id)
   api(f'/characters/{id}/reincarnation','POST',{'type':'soul','requestId':str(uuid.uuid4()),'expectedRevision':dead['revision'],'eventId':state(id)['events'][0]['id'],'choice':{'returns':True,'humanoid':True,'soulFree':True,'willing':True,'body':{'kind':'roll','roll':80}}})
   page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')"%('en' if en else 'zh'));open_all(page,id,en);body=page.get_by_test_id('reincarnation-body');shared=body.get_by_test_id('reincarnation-shared-spell');expect(ready(shared, interact=False)).to_contain_text('class knowledge' if en else '职业知识');expect(ready(shared.locator('legend'), interact=False)).to_have_text(next(s for s in read(id)['spells'] if s['spell_id']=='fire-bolt')['name_en' if en else 'name_zh']);ready(body.get_by_test_id('reincarnation-review-confirm')).check();preview=click(page,body.get_by_test_id('reincarnation-preview'),'/reincarnation/preview')
   for group in preview['groups']:
    for option in group['options'][:group['choose_count']]:ready(body.locator('input[data-option-id="'+option['option_id']+'"]')).check()
   preview=click(page,body.get_by_test_id('reincarnation-preview'),'/reincarnation/preview');assert not preview['ready'];ready(body.get_by_test_id('reincarnation-hp')).fill('7');ready(body.get_by_test_id('reincarnation-hp-ruling')).fill('DM 7 HP');expect(ready(body.get_by_test_id('reincarnation-finish'), interact=False)).to_be_disabled()
   expect(ready(shared.get_by_test_id('reincarnation-spell-class').locator('option[value="sorcerer"]'), interact=False)).to_have_text('Sorcerer' if en else '术士');ready(shared.get_by_test_id('reincarnation-spell-class')).select_option('sorcerer');expect(body.get_by_test_id('reincarnation-preview-result')).to_have_count(0);expect(ready(body.get_by_test_id('reincarnation-preview'), interact=False)).to_be_disabled();ready(body.get_by_test_id('reincarnation-review-confirm')).check();preview=click(page,body.get_by_test_id('reincarnation-preview'),'/reincarnation/preview');assert preview['ready'];assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');ready(shared).scroll_into_view_if_needed();page.evaluate('window.scrollBy(0,-180)');page.screenshot(path=str(artifacts/f'reincarnation-shared-{en}-{width}.png'))
   click(page,body.get_by_test_id('reincarnation-finish'),'/reincarnation');spell=next(s for s in read(id)['spells'] if s['spell_id']=='fire-bolt');assert spell['spellcasting_source']=='sorcerer';assert spell['grant_owner_type'] is None;assert spell['is_always_prepared']==0;assert spell['casting_origin']=='class';page.close()
  browser.close()
 print('PASS Reincarnate UI: bilingual desktop/390px protection, death, frozen roll/DM body, sources, racial choices, preview invalidation, HP, return, refresh, expiry and soul failure')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
