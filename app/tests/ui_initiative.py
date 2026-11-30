from combat_navigation import ready, show_initiative, show_turns
import json
import os
import uuid
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
ids = []
from tracked_fixture import action_dice, tracked_creation_body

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
            kinds = ['enhanced-defense', 'enhanced-weapon', 'returning-weapon', 'mind-sharpener', 'boots-of-the-winding-path', 'helm-of-awareness']
            features = ['armorer--arcane-armor--lvl3', 'armorer--tools-of-the-trade--lvl3', 'armorer--armor-model--lvl3', 'armorer--armor-modifications--lvl9', 'artificer--infuse-item--lvl2', 'artificer--magic-item-adept--lvl10', 'artificer--flash-of-genius--lvl7', *['tcoe2020--artificer-infusion-' + k for k in kinds]]
            c = api('/characters', 'POST', {'name': 'Winding Path UI', 'race_id': 'human', 'class_id': 'artificer', 'level': 10, 'max_hp': 40, 'current_hp': 40,
                'ability_scores_json': '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
                '_classes': [{'class_id': 'artificer', 'subclass_id': 'armorer', 'level': 10}], '_features': [{'feature_id': f, 'name': f} for f in features],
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
            objects = [plate + '#chest', plate + '#weapon', c['inventory'][2]['instance_id'], c['inventory'][3]['instance_id'], plate + '#boots', plate + '#helmet']
            for kind, target in zip(kinds, objects):
                ready(panel.get_by_label(l('已知注法', 'Known infusion'), exact=True)).select_option(kind)
                ready(panel.get_by_label(l('目标物品', 'Target item'), exact=True)).select_option(target)
                if kind == 'boots-of-the-winding-path':
                    ready(panel.get_by_test_id('infusion-boots-confirm')).check(); ready(panel.get_by_test_id('infusion-attune-now').get_by_role('checkbox')).check()
                    ready(panel.get_by_test_id('infusion-other-attuned')).fill('Ring\nAmulet\nWand\nStaff'); expect(ready(apply, interact=False)).to_be_disabled()
                    ready(panel.get_by_test_id('infusion-other-attuned')).fill('Ring\nAmulet')
                if kind == 'helm-of-awareness':
                    ready(panel.get_by_test_id('infusion-helmet-confirm')).check(); ready(panel.get_by_test_id('infusion-attune-now').get_by_role('checkbox')).check()
                    ready(panel.get_by_test_id('infusion-other-attuned')).fill('Ring\nAmulet\nWand'); expect(ready(apply, interact=False)).to_be_disabled()
                    ready(panel.get_by_test_id('infusion-other-attuned')).fill('Ring\nAmulet')
                ready(panel.get_by_label(l('我在本次长休结束时触摸此非魔法物品，并确认上述替换。', 'I touch this nonmagical object at the end of this long rest and confirm the replacements above.'), exact=True)).check()
                before = read(id)['revision']; assert apply.bounding_box()['height'] >= 44; ready(apply).dblclick()
                expect(ready(panel.get_by_test_id('infusion-' + kind), interact=False)).to_be_visible(); assert read(id)['revision'] == before + 1
            assert len(state(id)['classState']['artificer']['infusions']['items']) == 6
            dialog = show_initiative(page)
            initiative = dialog.get_by_test_id('initiative-controls'); attune = initiative.get_by_test_id('helm-attunement')
            expect(ready(attune.get_by_test_id('helm-attunement-status'), interact=False)).to_have_text(l('已调谐', 'Attuned'))
            expect(ready(initiative.get_by_test_id('initiative-preview'), interact=False)).to_have_text('2d20kh1 + 2')
            ready(initiative.get_by_test_id('initiative-new-confirm')).check(); ready(initiative.get_by_test_id('initiative-surprised')).check()
            button = initiative.get_by_test_id('initiative-roll'); before = read(id)['revision']
            assert button.bounding_box()['height'] >= 44
            with action_dice(page, [3,18]), page.expect_response(lambda r: '/actions' in r.url and r.request.method == 'POST'):
                ready(button).dblclick()
            expect(ready(initiative.get_by_test_id('initiative-result'), interact=False)).to_contain_text('20'); expect(ready(initiative.get_by_test_id('initiative-status'), interact=False)).to_have_text(l('已免于突袭', 'Surprise prevented'))
            assert read(id)['revision'] == before + 1
            ready(initiative.get_by_test_id('initiative-genius-confirm')).check(); ready(initiative.get_by_test_id('initiative-genius')).click()
            expect(ready(initiative.get_by_test_id('initiative-result'), interact=False)).to_contain_text('24'); assert state(id)['classState']['artificer']['geniusUsed'] == 1
            page.reload(wait_until='networkidle'); show_initiative(page)
            expect(initiative.get_by_test_id('initiative-result')).to_contain_text('24')
            ready(initiative.get_by_test_id('initiative-close-confirm')).check(); ready(initiative.get_by_test_id('initiative-close')).click()
            expect(ready(initiative.get_by_test_id('initiative-new-confirm'), interact=False)).to_be_visible()
            # Retract the real armor helmet; its infusion and attunement remain but its effects pause.
            page.keyboard.press('Escape')
            show_turns(page)
            ready(page.get_by_role('button', name=l('我的回合开始', 'Start my turn'), exact=True)).click()
            armor = page.get_by_test_id('arcane-armor-controls'); ready(armor.get_by_test_id('arcane-armor-helmet')).click()
            show_initiative(page)
            expect(ready(initiative.get_by_test_id('initiative-preview'), interact=False)).to_have_text('1d20 + 2')
            ready(initiative.get_by_test_id('initiative-new-confirm')).check(); ready(initiative.get_by_test_id('initiative-surprised')).check()
            with action_dice(page, [11]), page.expect_response(lambda r: '/actions' in r.url and r.request.method == 'POST'):
                ready(initiative.get_by_test_id('initiative-roll')).click()
            expect(ready(initiative.get_by_test_id('initiative-status'), interact=False)).to_have_text(l('正受突袭', 'Surprised'))
            ready(page.get_by_role('button', name=l('下一回合', 'Next turn'), exact=True)).click(); expect(ready(initiative.get_by_test_id('initiative-status'), interact=False)).to_have_text(l('正受突袭', 'Surprised'))
            ready(page.get_by_role('button', name=l('我的回合开始', 'Start my turn'), exact=True)).click(); expect(ready(initiative.get_by_test_id('initiative-status'), interact=False)).to_have_text(l('正受突袭', 'Surprised'))
            ready(page.get_by_role('button', name=l('下一回合', 'Next turn'), exact=True)).click(); expect(ready(initiative.get_by_test_id('initiative-status'), interact=False)).to_have_text(l('突袭限制已结束', 'Surprise restrictions ended'))
            # The shared short-rest UI can release and restore the helmet attunement.
            ready(attune.get_by_role('button', name=l('前往短休，专注于头盔', 'Open a short rest focused on the helmet'), exact=True)).click()
            expect(dialog).to_be_hidden()
            expect(page.locator('#combat-rest')).to_be_focused()
            ready(page.get_by_test_id('short-rest')).click(); ready(page.get_by_test_id('confirm-rest')).click(); expect(page.get_by_test_id('rest-preview')).to_have_count(0)
            show_initiative(page)
            ready(attune.get_by_test_id('helm-end-confirm')).check(); ready(attune.get_by_test_id('helm-end-attunement')).click(); expect(ready(attune.get_by_test_id('helm-attunement-status'), interact=False)).to_have_text(l('尚未调谐', 'Not attuned'))
            ready(attune.get_by_role('button', name=l('前往短休，专注于头盔', 'Open a short rest focused on the helmet'), exact=True)).click()
            ready(page.get_by_test_id('short-rest')).click(); ready(page.get_by_test_id('confirm-rest')).click(); expect(page.get_by_test_id('rest-preview')).to_have_count(0)
            show_initiative(page)
            ready(attune.get_by_test_id('helm-focus-rest')).check(); ready(attune.get_by_test_id('helm-attune')).click(); expect(ready(attune.get_by_test_id('helm-attunement-status'), interact=False)).to_have_text(l('已调谐', 'Attuned'))
            page.reload(wait_until='networkidle'); show_initiative(page)
            expect(attune.get_by_test_id('helm-attunement-status')).to_have_text(l('已调谐', 'Attuned'))
            assert not errors, errors; assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            artifacts = Path(os.environ['TEMP']) / 'dnd-combat-acceptance'; artifacts.mkdir(exist_ok=True)
            ready(initiative).scroll_into_view_if_needed(); page.screenshot(path=str(artifacts / f'initiative-{lang}.png'))
            context.close()
        browser.close()
    print('PASS Initiative UI: zh1440/en390 six armor/ordinary infusions, shared four-slot attunement, raw dice and double-click lock, helmet deployment/protection, surprise first own turn, reload, real short-rest end/re-attune, 44px/no overflow')
finally:
    for id in ids: api(f'/characters/{id}', 'DELETE')
