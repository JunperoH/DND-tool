"""Misty Step casts from a mixed-class manual sheet, using an isolated store."""
import json, os, urllib.request
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
def api(path, method='GET', body=None):
 with urllib.request.urlopen(urllib.request.Request(API+path, method=method, data=None if body is None else json.dumps(body).encode(), headers={'Content-Type':'application/json'})) as response:
  return json.load(response)
id=os.environ.get('MISTY_CHARACTER_ID')
created=not id
if created:
 id=api('/characters','POST',{'name':'Misty Step mixed-class recording','race_id':'human','level':5,'max_hp':39,'current_hp':39,
  '_classes':[{'class_id':'sorcerer','subclass_id':'aberrant-mind','level':3},{'class_id':'warlock','subclass_id':'hexblade','level':2}],
  '_spells':[{'spell_id':'misty-step','is_prepared':0}]})['id']
try:
 with sync_playwright() as p:
  b=p.chromium.launch(channel='msedge',headless=True)
  page=b.new_page(viewport={'width':1440,'height':1000})
  page.goto(f'{UI}/characters/{id}',wait_until='networkidle',timeout=60000)
  page.get_by_role('button',name='全部',exact=True).click()
  page.get_by_test_id('open-spell-spell:misty-step').click()
  row=page.get_by_test_id('combat-action-spell:misty-step')
  row.get_by_label('本次施法职业',exact=True).select_option('warlock')
  row.get_by_test_id('quick-slot').select_option('regular:2')
  expect(row.get_by_test_id('quick-cast')).to_be_enabled()
  before=api(f'/characters/{id}')
  action_url=f'**/api/characters/{id}/actions'
  page.route(action_url,lambda route:route.fulfill(status=500,content_type='text/plain',body=''))
  row.get_by_test_id('quick-cast').click()
  expect(row.get_by_role('alert')).to_contain_text('保存服务暂时无法连接')
  disconnected=api(f'/characters/{id}')
  assert disconnected['revision']==before['revision']
  assert disconnected['spell_slots_used_json']==before['spell_slots_used_json']
  page.unroute(action_url)
  page.route(action_url,lambda route:route.abort('connectionrefused'))
  row.get_by_test_id('quick-cast').click()
  expect(row.get_by_role('alert')).to_contain_text('保存服务暂时无法连接')
  assert api(f'/characters/{id}')['revision']==before['revision']
  page.unroute(action_url)
  page.route(action_url,lambda route:route.fulfill(status=409,content_type='application/json',body=json.dumps({'error':'Character revision mismatch'})))
  row.get_by_test_id('quick-cast').click()
  expect(row.get_by_role('alert')).to_contain_text('角色已在其他操作中更新')
  assert api(f'/characters/{id}')['revision']==before['revision']
  page.unroute(action_url)
  with page.expect_response(lambda response:'/actions' in response.url and response.request.method=='POST') as captured:
   row.get_by_test_id('quick-cast').click()
  response=captured.value
  print('CAST RESPONSE',response.status,response.text() if response.status!=200 else 'saved',flush=True)
  assert response.status==200,response.text()
  expect(row.get_by_role('status')).to_contain_text('已施放')
  after=api(f'/characters/{id}')
  before_used=json.loads(before['spell_slots_used_json'] or '[]')
  assert json.loads(after['spell_slots_used_json'])[1]==(before_used[1] if len(before_used)>1 else 0)+1
  assert after['pact_slots_used']==before['pact_slots_used']
  assert after['current_hp']==before['current_hp']
  state=json.loads(after['combat_state_json'])
  assert state['classState']['spellCasts'][0]['spellId']=='misty-step'
  page.reload(wait_until='networkidle')
  assert json.loads(api(f'/characters/{id}')['combat_state_json'])['classState']['spellCasts'][0]['spellId']=='misty-step'
  b.close()
 print('PASS Misty Step: clear offline/conflict errors, failed requests spend nothing, mixed sources, manual mode, slot and receipt saved once, reload')
finally:
 if created: api(f'/characters/{id}','DELETE')
