"""Two-character Bend Luck and Polymorph confirmation in an isolated browser stack."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids=[]
artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance'
artifacts.mkdir(parents=True,exist_ok=True)
def api(path,method='GET',body=None):
    with urllib.request.urlopen(urllib.request.Request(API+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'Content-Type':'application/json'})) as response:return json.load(response)
def record(id):return api(f'/characters/{id}')
def state(id):return json.loads(record(id)['combat_state_json'])
def action(id,selection):return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':record(id)['revision'],'selection':selection})
def create(name):
    r=api('/characters','POST',{'name':name,'race_id':'human','class_id':'sorcerer','subclass_id':'wild-magic','level':6,'max_hp':40,'current_hp':30,'ability_scores_json':'{"str":10,"dex":10,"con":14,"int":10,"wis":10,"cha":16}',
      '_classes':[{'class_id':'sorcerer','subclass_id':'wild-magic','level':6}], '_features':[{'feature_id':f,'name':f} for f in ['font-of-magic','wild-magic--wild-magic-surge--lvl1','wild-magic--bend-luck--lvl6']], '_spells':[{'spell_id':'misty-step','spellcasting_source':'sorcerer'}]})
    ids.append(r['id']);return r['id']
def pending(id,roll):
    action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId']
    action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[77]});action(id,{'ability':'wild-surge-effect','id':source,'polymorph':{'componentsAvailable':True,'shapechanger':False,'rolls':[roll]}})
def open_all(page,id,en):
    page.goto(f'{UI}/characters/{id}',wait_until='networkidle');page.get_by_role('button',name='All' if en else '全部',exact=True).click()
def click_action(page,button):
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:button.click()
    assert response.value.status==200,response.value.text()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en,width,penalty in [(False,1440,False),(True,390,True),(False,390,True),(True,1440,False)]:
   source=create('Luck provider');target=create('Polymorph recipient');pending(target,16 if penalty else 12)
   page=browser.new_page(viewport={'width':width,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,source,en)
   panel=page.get_by_test_id('bend-luck-controls');panel.get_by_test_id('bend-linked').check();expect(panel.get_by_test_id('bend-linked-target')).to_be_enabled();panel.get_by_test_id('bend-linked-target').select_option(str(target));expect(panel.get_by_test_id('bend-linked-ready')).to_be_visible()
   expect(panel.get_by_test_id('bend-original')).to_have_value('16' if penalty else '12');expect(panel.get_by_test_id('bend-original')).to_be_disabled();expect(panel.get_by_test_id('bend-target')).to_be_disabled()
   panel.get_by_test_id('bend-direction').select_option('penalty' if penalty else 'bonus');panel.get_by_test_id('bend-die').fill('4');panel.get_by_test_id('bend-visible').check();panel.get_by_test_id('bend-before').check();click_action(page,panel.get_by_test_id('bend-use'))
   expect(panel.get_by_test_id('bend-linked-applied')).to_be_visible();expect(panel.get_by_test_id('bend-applied')).to_be_disabled();assert json.loads(record(source)['feature_resources_json'])['rule:sorcerer:font-of-magic']['used']==2
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');panel.screenshot(path=str(artifacts/f'bend-linked-{en}-{width}.png'))
   open_all(page,target,en);save=page.get_by_test_id('polymorph-record');expect(save.get_by_test_id('polymorph-external-adjustment')).to_contain_text('Luck provider');expect(save.get_by_test_id('polymorph-current-save')).to_contain_text('12' if penalty else '16');assert not state(target)['classState'].get('polymorph')
   click_action(page,save.get_by_test_id('polymorph-resolve'));expect(save.get_by_test_id('polymorph-status')).to_contain_text('3/3' if penalty else ('Save succeeded' if en else '豁免成功'));open_all(page,target,en);expect(save.get_by_test_id('polymorph-external-adjustment')).to_contain_text('Luck provider');assert not errors,errors;page.close()
  browser.close()
 print('PASS linked Bend Luck UI: both languages, desktop/390px, saved target lookup, locked original, source payment and target confirmation')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
