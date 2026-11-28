from combat_navigation import ready
"""Polymorph casting and lifecycle through an isolated bilingual browser session."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type':'application/json'})) as response: return json.load(response)
def record(id): return api(f'/characters/{id}')
def action(id, selection): return api(f'/characters/{id}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':record(id)['revision'],'selection':selection})
def state(id): return json.loads(record(id)['combat_state_json'])
def create(roll,genius=False):
    r=api('/characters','POST',{'name':'Sheep UI acceptance','race_id':'human','class_id':'sorcerer','subclass_id':'wild-magic','level':10 if genius else 3,'max_hp':30,'current_hp':21,'ability_scores_json':json.dumps({'str':14,'dex':14,'con':14,'int':18 if genius else 10,'wis':10,'cha':18}),
      '_classes':[{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}]+([{'class_id':'artificer','level':7}] if genius else []), '_features':[{'feature_id':'wild-magic--wild-magic-surge--lvl1','name':'Surge'}]+([{'feature_id':'artificer--flash-of-genius--lvl7','name':'Flash of Genius'}] if genius else []), '_spells':[{'spell_id':'misty-step','spellcasting_source':'sorcerer'}]})
    id=r['id'];ids.append(id);action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[roll]});return id
def open_all(page,id,en):
    page.goto(f'{UI}/characters/{id}',wait_until='networkidle');ready(page.get_by_role('button',name='All' if en else '全部',exact=True)).click()
def click_action(page,button):
    with page.expect_response(lambda r:'/actions' in r.url and r.request.method=='POST') as response:ready(button).click()
    assert response.value.status==200,response.value.text()
def finish_save(page,id,en):
    if state(id)['classState']['sorcerer']['surge']['polymorphs'][0]['outcome']!='pending-save':return
    panel=page.get_by_test_id('polymorph-record');expect(ready(panel.get_by_test_id('polymorph-status'), interact=False)).to_contain_text('Awaiting' if en else '等待')
    assert not state(id)['classState'].get('polymorph');assert record(id)['current_hp']==21
    open_all(page,id,en);expect(ready(panel.get_by_test_id('polymorph-resolve'), interact=False)).to_be_enabled()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),'pending save horizontal overflow'
    panel.screenshot(path=str(artifacts/f'polymorph-pending-{en}-{page.viewport_size["width"]}.png'))
    click_action(page,panel.get_by_test_id('polymorph-resolve'))
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge',headless=True)
  for en,width in [(False,1440),(True,390),(False,390),(True,1440)]:
   id=create(77 if en else 78);page=browser.new_page(viewport={'width':width,'height':1050});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   form=page.get_by_test_id('polymorph-choice');expect(ready(form.get_by_test_id('polymorph-cast'), interact=False)).to_be_disabled();ready(form.get_by_test_id('polymorph-kind')).select_option('ordinary');ready(form.get_by_test_id('polymorph-components')).check();ready(form.get_by_test_id('polymorph-dice')).fill('21');expect(ready(form.get_by_test_id('polymorph-cast'), interact=False)).to_be_disabled();ready(form.get_by_test_id('polymorph-dice')).fill('1')
   click_action(page,form.get_by_test_id('polymorph-cast'));finish_save(page,id,en);panel=page.get_by_test_id('polymorph-record');expect(ready(panel.get_by_test_id('polymorph-status'), interact=False)).to_contain_text('3/3');expect(ready(panel.get_by_test_id('polymorph-dispel'), interact=False)).to_be_disabled();open_all(page,id,en);expect(ready(panel.get_by_test_id('polymorph-status'), interact=False)).to_contain_text('3600')
   attacks=page.get_by_test_id('attack-actions');expect(ready(attacks.get_by_test_id('polymorph-no-attacks'), interact=False)).to_be_visible();ready(attacks.get_by_role('checkbox',name='Confirm this action is available' if en else '确认本次动作可用',exact=True)).check();expect(ready(attacks.get_by_test_id('start-attack-action'), interact=False)).to_be_disabled()
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),'horizontal overflow';panel.screenshot(path=str(artifacts/f'polymorph-{en}-{width}.png'))
   click_action(page,panel.get_by_test_id('polymorph-time'));expect(ready(panel.get_by_test_id('polymorph-status'), interact=False)).to_contain_text('3540')
   if width==390:
    ready(panel.get_by_test_id('polymorph-seconds')).fill('3540');click_action(page,panel.get_by_test_id('polymorph-time'))
   else:
    ready(panel.get_by_test_id('polymorph-dispel-confirm')).check();click_action(page,panel.get_by_test_id('polymorph-dispel'))
   expect(ready(panel.get_by_test_id('polymorph-status'), interact=False)).to_contain_text('original form restored' if en else '恢复原形');open_all(page,id,en);expect(ready(panel.get_by_test_id('polymorph-status'), interact=False)).to_contain_text('original form restored' if en else '恢复原形');assert record(id)['current_hp']==21;assert not errors,errors;page.close()
  for en in [False,True]:
   for immune in [False,True]:
    id=create(77);page=browser.new_page(viewport={'width':390,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en);form=page.get_by_test_id('polymorph-choice');ready(form.get_by_test_id('polymorph-kind')).select_option('shapechanger' if immune else 'ordinary');ready(form.get_by_test_id('polymorph-components')).check()
    if immune:expect(form.get_by_test_id('polymorph-dice')).to_have_count(0)
    else:ready(form.get_by_test_id('polymorph-dice')).fill('20')
    click_action(page,form.get_by_test_id('polymorph-cast'));finish_save(page,id,en);panel=page.get_by_test_id('polymorph-record');expect(ready(panel.get_by_test_id('polymorph-status'), interact=False)).to_contain_text(('Immune to Polymorph' if immune else 'Save succeeded') if en else ('免疫变形术' if immune else '豁免成功'));expect(panel.get_by_test_id('polymorph-time')).to_have_count(0);assert record(id)['current_hp']==21;page.close()
  for en in [False,True]:
   id=create(21);source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-effect','id':source});action(id,{'ability':'next-turn'});action(id,{'ability':'start-own-turn'});action(id,{'ability':'cast-spell','spellId':'misty-step','pool':'regular','slotLevel':2});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[77]})
   page=browser.new_page(viewport={'width':390,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en);form=page.get_by_test_id('polymorph-choice');expect(ready(form.get_by_test_id('polymorph-next-save'), interact=False)).to_be_visible();ready(form.get_by_test_id('polymorph-kind')).select_option('ordinary');ready(form.get_by_test_id('polymorph-components')).check();ready(form.get_by_test_id('polymorph-dice')).fill('18');expect(ready(form.get_by_test_id('polymorph-cast'), interact=False)).to_be_disabled();ready(form.get_by_test_id('polymorph-mode')).select_option('advantage');expect(ready(form.get_by_test_id('polymorph-cast'), interact=False)).to_be_enabled();click_action(page,form.get_by_test_id('polymorph-cast'));finish_save(page,id,en);assert state(id)['classState']['sorcerer']['surge']['nextSave']['seconds']==0;expect(ready(page.get_by_test_id('polymorph-status'), interact=False)).to_contain_text('Save succeeded' if en else '豁免成功');page.close()
  for en in [False,True]:
   id=create(77,True);page=browser.new_page(viewport={'width':390,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   form=page.get_by_test_id('polymorph-choice');ready(form.get_by_test_id('polymorph-kind')).select_option('ordinary');ready(form.get_by_test_id('polymorph-components')).check();ready(form.get_by_test_id('polymorph-dice')).fill('13');click_action(page,form.get_by_test_id('polymorph-cast'))
   panel=page.get_by_test_id('polymorph-record');expect(ready(panel.get_by_test_id('polymorph-current-save'), interact=False)).to_contain_text('13');genius=panel.get_by_test_id('genius-after');ready(genius.get_by_test_id('genius-after-confirm')).check();click_action(page,genius.get_by_test_id('genius-after-apply'));expect(ready(panel.get_by_test_id('polymorph-current-save'), interact=False)).to_contain_text('17');assert not state(id)['classState'].get('polymorph')
   finish_save(page,id,en);expect(ready(panel.get_by_test_id('polymorph-status'), interact=False)).to_contain_text('Save succeeded' if en else '豁免成功');assert state(id)['classState']['artificer']['geniusUsed']==1;page.close()
  for en,width in [(False,1440),(True,390),(False,390),(True,1440)]:
   id=create(77);page=browser.new_page(viewport={'width':width,'height':1050});page.add_init_script("localStorage.setItem('dnd-language','%s')" % ('en' if en else 'zh'));open_all(page,id,en)
   form=page.get_by_test_id('polymorph-choice');ready(form.get_by_test_id('polymorph-kind')).select_option('ordinary');ready(form.get_by_test_id('polymorph-components')).check();ready(form.get_by_test_id('polymorph-dice')).fill('13');click_action(page,form.get_by_test_id('polymorph-cast'))
   panel=page.get_by_test_id('polymorph-record');spells=panel.get_by_test_id('polymorph-save-spells');ready(spells.locator('summary')).click()
   for kind,die,total in [('bless','2','15'),('bane','3','12'),('resistance','4','16')]:
    ready(spells.get_by_test_id('save-spell-kind')).select_option(kind);ready(spells.get_by_test_id('save-spell-caster')).fill('Scene '+kind+' caster');ready(spells.get_by_test_id('save-spell-source')).fill('encounter-'+kind);ready(spells.get_by_test_id('save-spell-die')).fill('5');ready(spells.get_by_test_id('save-spell-active')).check();expect(ready(spells.get_by_test_id('save-spell-apply'), interact=False)).to_be_disabled();ready(spells.get_by_test_id('save-spell-die')).fill(die)
    if kind=='resistance':
     expect(ready(spells.get_by_test_id('save-spell-apply'), interact=False)).to_be_disabled();ready(spells.get_by_test_id('save-spell-unused')).check()
    click_action(page,spells.get_by_test_id('save-spell-apply'));expect(ready(panel.get_by_test_id('polymorph-current-save'), interact=False)).to_contain_text(total);expect(ready(spells.get_by_test_id('save-spell-apply'), interact=False)).to_be_disabled()
   ready(panel.get_by_test_id('polymorph-spell-evidence').first, interact=False);expect(panel.get_by_test_id('polymorph-spell-evidence')).to_have_count(3);assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');panel.screenshot(path=str(artifacts/f'polymorph-spells-{en}-{width}.png'));click_action(page,panel.get_by_test_id('polymorph-resolve'));open_all(page,id,en);ready(panel.get_by_test_id('polymorph-spell-evidence').first, interact=False);expect(panel.get_by_test_id('polymorph-spell-evidence')).to_have_count(3);expect(ready(panel.get_by_test_id('polymorph-status'), interact=False)).to_contain_text('Save succeeded' if en else '豁免成功');page.close()
  browser.close()
 print('PASS Polymorph UI: both languages at desktop/390px, input validation, casting, refresh, HP, time, dispel and expiry')
finally:
 for id in ids:api(f'/characters/{id}','DELETE')
