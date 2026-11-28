from combat_navigation import ready
import json
import os
import uuid
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)
def read(id): return api(f'/characters/{id}')
def state(id): return json.loads(read(id)['combat_state_json'])
def action(id, selection):
    return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': read(id)['revision'], 'selection': selection})
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', headless=True)
        for lang in ['zh', 'en']:
            l = lambda cn, en: cn if lang == 'zh' else en
            context = browser.new_context(viewport={'width': 1440 if lang == 'zh' else 390, 'height': 1000})
            context.add_init_script(f"localStorage.setItem('dnd-language','{lang}')")
            page = context.new_page(); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('response', lambda response: errors.append('API: ' + response.text()) if '/actions' in response.url and response.status >= 400 else None)
            kinds = ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener', 'boots-of-the-winding-path']
            features = ['armorer--arcane-armor--lvl3', 'armorer--tools-of-the-trade--lvl3', 'armorer--armor-model--lvl3', 'armorer--armor-modifications--lvl9', 'artificer--infuse-item--lvl2', *['tcoe2020--artificer-infusion-' + k for k in kinds]]
            c = api('/characters', 'POST', {'name': 'Winding Path UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 9, 'max_hp': 40, 'current_hp': 40,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
                '_classes': [{'class_id': 'artificer', 'subclass_id': 'armorer', 'level': 9}], '_features': [{'feature_id': f, 'name': f} for f in features],
                '_inventory': [{'equipment_id': f, 'quantity': 1, 'is_equipped': int(i == 0)} for i, f in enumerate(['plate-armor', 'smiths-tools', 'handaxe', 'robes'])]})
            id = c['id']; ids.append(id); plate = c['inventory'][0]['instance_id']; smith = c['inventory'][1]['instance_id']
            action(id, {'ability': 'arcane-armor', 'itemKey': plate, 'toolKey': smith, 'toolsHeld': True, 'wearingArmor': True})
            armor_id = state(id)['classState']['artificer']['arcaneArmor']['current']['id']
            action(id, {'ability': 'armor-model', 'armorId': armor_id, 'model': 'guardian', 'toolKey': smith, 'toolsHeld': True})
            page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            panel = page.get_by_test_id('infusion-controls')
            ready(panel.get_by_role('button', name=l('前往休息与生命骰', 'Open Rest & Hit Dice'), exact=True)).click()
            ready(page.get_by_test_id('long-rest')).click(); ready(page.get_by_test_id('confirm-rest')).click(); expect(page.get_by_test_id('rest-preview')).to_have_count(0)
            apply = panel.get_by_role('button', name=l('为此物品注法', 'Infuse this item'), exact=True)
            objects = [plate + '#chest', plate + '#weapon', c['inventory'][2]['instance_id'], c['inventory'][3]['instance_id'], plate + '#boots']
            for kind, target in zip(kinds, objects):
                ready(panel.get_by_label(l('已知注法', 'Known infusion'), exact=True)).select_option(kind)
                ready(panel.get_by_label(l('目标物品', 'Target item'), exact=True)).select_option(target)
                if kind == 'boots-of-the-winding-path':
                    ready(panel.get_by_test_id('infusion-boots-confirm')).check(); ready(panel.get_by_test_id('infusion-attune-now').get_by_role('checkbox')).check()
                    ready(panel.get_by_test_id('infusion-other-attuned')).fill('Ring\nAmulet\nWand'); expect(ready(apply, interact=False)).to_be_disabled()
                    ready(panel.get_by_test_id('infusion-other-attuned')).fill('Ring\nAmulet')
                ready(panel.get_by_label(l('我在本次长休结束时触摸此非魔法物品，并确认上述替换。', 'I touch this nonmagical object at the end of this long rest and confirm the replacements above.'), exact=True)).check()
                before = read(id)['revision']; assert apply.bounding_box()['height'] >= 44; ready(apply).dblclick()
                expect(ready(panel.get_by_test_id('infusion-' + kind), interact=False)).to_be_visible(); assert read(id)['revision'] == before + 1
            assert len(state(id)['classState']['artificer']['infusions']['items']) == 5
            boots = page.get_by_test_id('winding-path-controls'); attune = boots.get_by_test_id('boots-attunement')
            ready(page.get_by_role('button', name=l('附赠', 'Bonus'), exact=True)).click(); expect(ready(boots, interact=False)).to_be_visible(); expect(ready(attune.get_by_test_id('boots-attunement-status'), interact=False)).to_have_text(l('已调谐', 'Attuned'))
            for place in ['Door', 'Pillar']:
                ready(boots.get_by_test_id('boots-position-label')).fill(place); ready(boots.get_by_test_id('boots-record-position')).click(); expect(ready(boots.get_by_test_id('boots-current'), interact=False)).to_contain_text(place)
            ready(boots.get_by_test_id('boots-destination')).select_option(label='Door'); ready(boots.get_by_test_id('boots-distance')).fill('16'); ready(boots.get_by_test_id('boots-visible-empty')).check(); expect(ready(boots.get_by_test_id('boots-teleport'), interact=False)).to_be_disabled()
            ready(boots.get_by_test_id('boots-distance')).fill('15'); ready(boots.get_by_test_id('boots-visible-empty')).check(); before = read(id)['revision']
            button = boots.get_by_test_id('boots-teleport'); assert button.bounding_box()['height'] >= 44; ready(button).dblclick()
            expect(ready(boots.get_by_test_id('boots-move-receipt').first, interact=False)).to_contain_text('Pillar → Door'); assert read(id)['revision'] == before + 1; expect(ready(button, interact=False)).to_be_disabled()
            page.reload(wait_until='networkidle'); expect(ready(boots.get_by_test_id('boots-move-receipt').first, interact=False)).to_contain_text('Pillar → Door')
            ready(page.get_by_role('button', name=l('下一回合', 'Next turn'), exact=True)).click(); ready(page.get_by_role('button', name=l('我的回合开始', 'Start my turn'), exact=True)).click()
            expect(boots.get_by_test_id('boots-destination').locator('option')).to_have_count(1)
            # Preserve real boots while adding a Wild Magic source, then enter Astral this turn.
            api(f'/characters/{id}', 'PUT', {'level':12,'_classes':[{'class_id':'artificer','subclass_id':'armorer','level':9},{'class_id':'sorcerer','subclass_id':'wild-magic','level':3}], '_features':[{'feature_id':f,'name':f} for f in features+['wild-magic--wild-magic-surge--lvl1']], '_spells':[{'spell_id':'thunderwave','spellcasting_source':'sorcerer'}]})
            for label in ['Material door','Material pillar']:action(id,{'ability':'record-boots-position','label':label,'occupiedNow':True})
            action(id,{'ability':'cast-spell','spellId':'thunderwave','pool':'regular','slotLevel':1});cast=state(id)['classState']['sorcerer']['surge']['window']['castId'];action(id,{'ability':'wild-magic-surge','castId':cast,'reason':'check','dmRequires':True,'roll':1});source=state(id)['classState']['sorcerer']['surge']['records'][0]['id'];action(id,{'ability':'wild-surge-roll','id':source,'rolls':[31]});action(id,{'ability':'wild-surge-effect','id':source,'astral':{'plane':'Material','location':'Material pillar','transportedInScene':True}})
            page.reload(wait_until='networkidle');expect(ready(boots.get_by_test_id('boots-plane'), interact=False)).to_contain_text('Astral');expect(boots.get_by_test_id('boots-destination').locator('option')).to_have_count(1);expect(ready(boots.get_by_test_id('boots-teleport'), interact=False)).to_be_disabled()
            for label in ['Astral door','Astral pillar']:
                ready(boots.get_by_test_id('boots-position-label')).fill(label);ready(boots.get_by_test_id('boots-record-position')).click();expect(ready(boots.get_by_test_id('boots-current'), interact=False)).to_contain_text(label)
            expect(boots.get_by_test_id('boots-destination').locator('option')).to_have_count(2);ready(boots.get_by_test_id('boots-destination')).select_option(label='Astral door');ready(boots.get_by_test_id('boots-visible-empty')).check();ready(boots.get_by_test_id('boots-teleport')).click();expect(ready(boots.get_by_test_id('boots-move-receipt').first, interact=False)).to_contain_text('Astral pillar → Astral door');assert state(id)['classState']['sorcerer']['surge']['planarPosition']['location']=='Astral door'
            # Actual short rest, voluntary release, then another short rest to attune again.
            ready(attune.get_by_role('button', name=l('前往短休，专注于这双靴子', 'Open a short rest focused on these boots'), exact=True)).click()
            ready(page.get_by_test_id('short-rest')).click(); ready(page.get_by_test_id('confirm-rest')).click(); expect(page.get_by_test_id('rest-preview')).to_have_count(0)
            ready(attune.get_by_test_id('boots-end-confirm')).check(); ready(attune.get_by_test_id('boots-end-attunement')).click()
            expect(ready(attune.get_by_test_id('boots-attunement-status'), interact=False)).to_have_text(l('尚未调谐', 'Not attuned')); expect(ready(boots.get_by_test_id('boots-record-position'), interact=False)).to_be_disabled()
            ready(attune.get_by_role('button', name=l('前往短休，专注于这双靴子', 'Open a short rest focused on these boots'), exact=True)).click()
            ready(page.get_by_test_id('short-rest')).click(); ready(page.get_by_test_id('confirm-rest')).click(); expect(page.get_by_test_id('rest-preview')).to_have_count(0)
            ready(attune.get_by_test_id('boots-other-attuned')).fill('Ring\nAmulet\nWand'); ready(attune.get_by_test_id('boots-focus-rest')).check(); expect(ready(attune.get_by_test_id('boots-attune'), interact=False)).to_be_disabled()
            ready(attune.get_by_test_id('boots-other-attuned')).fill('Ring\nAmulet'); ready(attune.get_by_test_id('boots-attune')).dblclick()
            expect(ready(attune.get_by_test_id('boots-attunement-status'), interact=False)).to_have_text(l('已调谐', 'Attuned'))
            ready(page.get_by_role('button', name=l('全部', 'All'), exact=True)).click()
            armor = page.get_by_test_id('arcane-armor-controls'); ready(armor.get_by_test_id('arcane-armor-voluntary')).check(); ready(armor.get_by_test_id('arcane-armor-wear')).click()
            expect(ready(boots.get_by_test_id('boots-record-position'), interact=False)).to_be_disabled(); expect(ready(attune.get_by_test_id('boots-attunement-status'), interact=False)).to_have_text(l('已调谐', 'Attuned'))
            ready(armor.get_by_test_id('arcane-armor-voluntary')).check(); ready(armor.get_by_test_id('arcane-armor-wear')).click()
            ready(boots.get_by_test_id('boots-position-label')).fill('Door'); expect(ready(boots.get_by_test_id('boots-record-position'), interact=False)).to_be_enabled()
            page.reload(wait_until='networkidle'); expect(ready(attune.get_by_test_id('boots-attunement-status'), interact=False)).to_have_text(l('已调谐', 'Attuned'))
            assert not errors, errors; assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            expect(ready(attune.get_by_test_id('boots-end-description'), interact=False)).to_contain_text(l('完整短休', 'entire short rest'))
            expect(ready(attune, interact=False)).to_contain_text('Ring')
            ready(attune).scroll_into_view_if_needed(); page.screenshot(path=str(artifacts / f'winding-path-{lang}.png'))
            context.close()
        browser.close()
    print('PASS Winding Path UI: zh1440/en390 five-item armor capacity, immediate attunement, bonus filter, real visited-space/range/teleport and duplicate lock, reload/turn expiry, short-rest release/re-attune and doff preservation, 44px/no overflow')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
