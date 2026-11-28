"""Supplemental spell discovery in the real character editor, plus manual casting."""
import json, os, re, urllib.request
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI

def api(path, method='GET', body=None):
    with urllib.request.urlopen(urllib.request.Request(API+path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type':'application/json'})) as response:
        return json.load(response)

for owner in ['bard','sorcerer','wizard']:
    for suffix in ['', '&subclass=aberrant-mind' if owner=='sorcerer' else '&subclass=none']:
        assert any(s['id']=='silvery-barbs' for s in api(f'/spells?class={owner}&level=1{suffix}'))
assert not any(s['id']=='silvery-barbs' for s in api('/spells?class=warlock&level=1'))
spell=api('/spells/silvery-barbs')
assert spell['level']==1 and spell['school_id']=='enchantment' and spell['casting_time']=='1 reaction'
record=api('/characters','POST',{'name':'Silvery Barbs discovery','race_id':'human','class_id':'sorcerer','level':2,'max_hp':18,'current_hp':18,
    'spell_slots_total_json':'[3]','spell_slots_used_json':'[0]',
    'ability_scores_json':'{"str":10,"dex":14,"con":14,"int":10,"wis":10,"cha":16}',
    '_classes':[{'class_id':'sorcerer','level':2,'spellcasting_ability':'cha'}],
    '_spells':[{'spell_id':'silvery-barbs','spellcasting_source':'sorcerer','is_prepared':1}]})
id=record['id']
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1440,'height':1000})
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(f'{UI}/characters/{id}/edit',wait_until='networkidle')
        page.locator('nav button').filter(has_text=re.compile('法术')).click()
        search=page.get_by_role('searchbox',name='搜索法术')
        for query in ['Silvery Barbs','silvery','锐言术']:
            search.fill(query)
            expect(page.get_by_test_id('creation-spell-silvery-barbs')).to_be_visible()
        expect(page.get_by_test_id('creation-spell-silvery-barbs').locator('xpath=..')).to_contain_text('斯翠海文')
        page.goto(f'{UI}/characters/{id}',wait_until='networkidle')
        page.get_by_role('button',name='反应',exact=True).click()
        page.get_by_test_id('open-spell-spell:silvery-barbs').click()
        row=page.get_by_test_id('combat-action-spell:silvery-barbs')
        row.get_by_test_id('quick-cast').click()
        expect(row.get_by_role('status')).to_contain_text('已施放')
        assert json.loads(api(f'/characters/{id}')['spell_slots_used_json'])[0]==1
        assert not errors,errors
        browser.close()
    print('PASS Silvery Barbs: class/subclass lists, exclusion from warlock, bilingual editor search, reaction casting and slot cost')
finally:
    api(f'/characters/{id}','DELETE')
