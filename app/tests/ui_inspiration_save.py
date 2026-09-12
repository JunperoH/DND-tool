"""Stored Bardic Inspiration applied to another character's Polymorph save."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API,UI=os.environ['API_BASE_URL'],os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids=[];artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(parents=True,exist_ok=True)
def api(path,method='GET',body=None):
    with urllib.request.urlopen(urllib.request.Request(API+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Content-Type':'application/json'})) as r:return json.load(r)
def record(id):return api(f'/characters/{id}')
def state(id):return json.loads(record(id)['combat_state_json'])
def action(id,s):return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':record(id)['revision'],'selection':s})
def create(subclass=None):
    level=14 if subclass=='eloquence' else 3;class_id='bard' if subclass else 'sorcerer';origin=subclass or 'wild-magic'
    features=['bardic-inspiration-d10','eloquence--unfailing-inspiration--lvl6','eloquence--infectious-inspiration--lvl14'] if subclass=='eloquence' else ['bardic-inspiration-d6','creation--mote-of-potential--lvl3'] if subclass else ['wild-magic--wild-magic-surge--lvl1']
    r=api('/characters','POST',{'name':'Bard source' if subclass else 'Recipient','race_id':'human','class_id':class_id,'subclass_id':origin,'level':level,'max_hp':40,'current_hp':30,'temp_hp':10,'ability_scores_json':'{"str":10,"dex":10,"con":14,"int":10,"wis":10,"cha":16}','_classes':[{'class_id':class_id,'subclass_id':origin,'level':level}],'_features':[{'feature_id':f,'name':f} for f in features],'_spells':[] if subclass else [{'spell_id':'misty-step','spellcasting_source':'sorcerer'}]});ids.append(r['id']);return r['id']
def pending(id,roll):
    action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[77]});action(id,{'ability':'wild-surge-effect','id':source,'polymorph':{'componentsAvailable':True,'shapechanger':False,'rolls':[roll]}})
def open_all(page,id,en):
    page.goto(f'{UI}/characters/{id}',wait_until='networkidle');page.get_by_role('button',name='All' if en else '全部',exact=True).click()
def click_action(page,button):
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:button.click()
    assert response.value.status==200,response.value.text()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en,width in [(False,1440),(True,390),(False,390),(True,1440)]:
   mote=width==390;succeeded=en and not mote;source=create('creation' if mote else 'eloquence');target=create();action(source,{'ability':'bardic-inspiration','target':'Recipient','eligibleTarget':True});pending(target,12 if succeeded else 1)
   page=browser.new_page(viewport={'width':width,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,source,en)
   panel=page.get_by_test_id('linked-inspiration');panel.locator('summary').click();panel.get_by_test_id('inspiration-find-target').click();expect(panel.get_by_test_id('inspiration-linked-target')).to_be_enabled();panel.get_by_test_id('inspiration-linked-target').select_option(str(target));expect(panel.get_by_test_id('inspiration-linked-total')).to_be_visible()
   panel.get_by_test_id('inspiration-linked-die').fill('99');panel.get_by_test_id('inspiration-linked-timing').check();expect(panel.get_by_test_id('inspiration-linked-use')).to_be_disabled();panel.get_by_test_id('inspiration-linked-die').fill('4')
   if mote:expect(panel.get_by_test_id('inspiration-linked-use')).to_be_disabled();panel.get_by_test_id('inspiration-linked-hp').select_option('replace')
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');panel.screenshot(path=str(artifacts/f'inspiration-linked-{en}-{width}.png'));click_action(page,panel.get_by_test_id('inspiration-linked-use'))
   if not mote:expect(page.get_by_test_id('inspiration-linked-pending')).to_be_visible()
   open_all(page,target,en);save=page.get_by_test_id('polymorph-record');expect(save.get_by_test_id('polymorph-inspiration')).to_contain_text('Bard source');assert record(target)['temp_hp']==(7 if mote else 10);click_action(page,save.get_by_test_id('polymorph-resolve'))
   expect(save.get_by_test_id('polymorph-status')).to_contain_text(('Save succeeded' if en else '豁免成功') if succeeded else '3/3');open_all(page,source,en)
   assert len(state(source)['classState']['bard']['grants'])==(0 if mote or succeeded else 1);assert json.loads(record(source)['feature_resources_json'])['rule:bard:bardic-inspiration']['used']==1;assert not errors,errors;page.close()
  browser.close()
 print('PASS inspiration save UI: both languages and widths, stored grant lookup, die validation, Mote HP choice and final recipient/source settlement')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
