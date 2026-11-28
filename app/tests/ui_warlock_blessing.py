from combat_navigation import ready
from tracked_fixture import tracked_creation_body
import json
import os
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API+path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type':'application/json'})) as r:
        return json.load(r)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        for lang, fid in [('zh','dark-ones-blessing'),('en','fiend--dark-one-blessing--lvl1')]:
            l = lambda cn,en: cn if lang == 'zh' else en
            c = api('/characters','POST',{'name':'Warlock blessing UI','race_id':'human','class_id':'warlock','level':5,'max_hp':40,'current_hp':12,
                'ability_scores_json':'{"str":14,"dex":14,"con":14,"int":14,"wis":14,"cha":16}', 'custom_ability_scores_json':'{"cha":16}',
                '_classes':[{'class_id':'warlock','subclass_id':'fiend','level':5}], '_features':[{'feature_id':fid,'name':fid}]})
            id = c['id']; ids.append(id)
            context = browser.new_context(viewport={'width':1440 if lang=='zh' else 390,'height':1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.on('response',lambda r:errors.append(r.text()) if '/actions' in r.url and r.status>=400 else None)
            page.goto(f'{UI}/characters/{id}',wait_until='networkidle')
            ready(page.get_by_role('button',name=l('全部','All'),exact=True)).click()
            row=page.get_by_test_id(f'combat-action-feature:{fid}'); form=row.get_by_test_id('warlock-blessing')
            expect(ready(form, interact=False)).to_be_visible();expect(ready(form, interact=False)).to_contain_text(l('无需动作或次数','No action or limited uses'))
            target=form.get_by_test_id('blessing-target');confirm=form.get_by_test_id('blessing-confirm');button=form.get_by_test_id('blessing-apply')
            expect(ready(button, interact=False)).to_be_disabled();ready(target).fill('Orc A');expect(ready(button, interact=False)).to_be_disabled();ready(confirm).check()
            assert button.bounding_box()['height']>=44
            before=api(f'/characters/{id}');ready(button).dblclick()
            expect(ready(form.get_by_test_id('blessing-receipt').first, interact=False)).to_contain_text('0 → 8');expect(ready(target, interact=False)).to_have_value('');expect(confirm).not_to_be_checked()
            c=api(f'/characters/{id}');assert c['revision']==before['revision']+1;assert c['temp_hp']==8;assert c['current_hp']==12
            assert c['feature_resources_json']==before['feature_resources_json'];expect(ready(button, interact=False)).to_be_disabled()
            page.reload(wait_until='networkidle');expect(ready(form.get_by_test_id('blessing-receipt').first, interact=False)).to_contain_text('0 → 8')
            api(f'/characters/{id}/actions','POST',{'type':'gainTempHp','amount':20});page.reload(wait_until='networkidle')
            ready(target).fill('Orc B');ready(confirm).check();ready(form.get_by_test_id('blessing-choice')).select_option('keep');ready(button).click()
            expect(ready(form.get_by_test_id('blessing-receipt').first, interact=False)).to_contain_text('20 → 20');assert api(f'/characters/{id}')['temp_hp']==20
            ready(target).fill('Orc C');ready(confirm).check();ready(form.get_by_test_id('blessing-choice')).select_option('replace');ready(button).click()
            expect(ready(form.get_by_test_id('blessing-receipt').first, interact=False)).to_contain_text('20 → 8');assert api(f'/characters/{id}')['temp_hp']==8
            api(f'/characters/{id}/actions','POST',{'type':'shortRest'});page.reload(wait_until='networkidle');assert api(f'/characters/{id}')['temp_hp']==8
            api(f'/characters/{id}/actions','POST',{'type':'longRest'});page.reload(wait_until='networkidle');assert api(f'/characters/{id}')['temp_hp']==0
            expect(ready(form.get_by_test_id('blessing-receipt').first, interact=False)).to_contain_text('20 → 8')
            assert not errors,errors;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            ready(form).scroll_into_view_if_needed();artifacts=Path(os.environ['TEMP'])/'dnd-combat-acceptance';artifacts.mkdir(exist_ok=True)
            page.screenshot(path=str(artifacts/f'warlock-blessing-{lang}.png'));context.close()
        browser.close()
    print('PASS warlock blessing UI: zh1440/en390 inline trigger confirmation, double click once, keep/replace, actual HP unchanged, refresh, short/long rest and retained bilingual receipts, 44px controls and no overflow')
finally:
    for id in ids:api(f'/characters/{id}','DELETE')
