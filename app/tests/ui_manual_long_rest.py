"""One-click manual long rest restores persisted resources and survives reload."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API=os.environ['API_BASE_URL']; UI=os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI
def api(path, method='GET', body=None):
    request=urllib.request.Request(API+path,method=method,data=None if body is None else json.dumps(body).encode(),headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(request) as response:return json.load(response)
c=api('/characters','POST',{'name':'Manual rest regression','race_id':'human','level':4,'max_hp':25,'current_hp':7,'temp_hp':3,
    '_spells':[{'spell_id':'hex','spellcasting_source':'warlock'}],
    '_classes':[{'class_id':'sorcerer','level':2},{'class_id':'warlock','level':2}],
    'hit_dice_used':3,'hit_dice_pools_json':json.dumps({'sorcerer':{'die':6,'total':2,'used':1},'warlock':{'die':8,'total':2,'used':2}}),
    'spell_slots_total_json':'[3]','spell_slots_used_json':'[2]','pact_slots_used':2,
    'feature_resources_json':json.dumps({'custom:daily':{'name':'Daily use','max':3,'used':2,'reset':'long'}})})
try:
    def action(selection):
        global c
        c=api(f'/characters/{c["id"]}/actions','POST',{'type':'resolveClassAction','requestId':str(uuid.uuid4()),'expectedRevision':c['revision'],'selection':selection})
    action({'ability':'cast-spell','spellId':'hex','castingClass':'warlock','pool':'regular','slotLevel':1,'targetMark':{'target':'Guard','eligibleCreature':True,'hexAbility':'wis'}})
    action({'ability':'receive-damage','amount':1})
    assert json.loads(c['combat_state_json'])['classState']['concentrationChecks'][0]['status']=='unrolled'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
        page=browser.new_page(viewport={'width':390,'height':844})
        page.goto(f'{UI}/characters/{c["id"]}',wait_until='networkidle')
        page.get_by_test_id('character-sheet-header').get_by_role('button', name='休息', exact=True).click()
        page.get_by_test_id('long-rest').dblclick()
        expect(page.get_by_test_id('rest-success')).to_be_visible()
        after=api(f'/characters/{c["id"]}')
        assert after['current_hp']==after['max_hp']==25
        assert after['temp_hp']==0
        combat=json.loads(after['combat_state_json'])
        assert combat['concentration']==''
        assert combat['classState']['concentrationChecks'][0]['status']=='cancelled'
        assert after['revision']==c['revision']+1, 'double click resolves only once'
        assert after['hit_dice_used']==1, 'recover half the level in Hit Dice'
        assert sum(p['used'] for p in json.loads(after['hit_dice_pools_json']).values())==1
        assert all(n==0 for n in json.loads(after['spell_slots_used_json']))
        assert after['pact_slots_used']==0
        assert all(r['used']==0 for r in json.loads(after['feature_resources_json']).values())
        page.reload(wait_until='networkidle')
        assert api(f'/characters/{c["id"]}')['current_hp']==25
        page.get_by_test_id('character-sheet-header').get_by_role('button', name='休息', exact=True).click()
        page.get_by_text('生命骰与休息选项', exact=True).click()
        page.get_by_test_id('long-rest-options').click()
        expect(page.get_by_test_id('rest-preview')).to_be_visible()
        assert api(f'/characters/{c["id"]}')['revision']==after['revision']
        browser.close()
    print('PASS one-click long rest: HP, temporary HP, regular/Pact slots, ability resources, reload and optional preview')
finally:
    api(f'/characters/{c["id"]}','DELETE')
