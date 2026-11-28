from combat_navigation import ready
"""Flexible Casting and created-slot consumers, with an isolated character store."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
FEATURES = ['font-of-magic', 'flexible-casting-creating-spell-slots', 'flexible-casting-converting-spell-slot', 'sorcerous-restoration']

from tracked_fixture import tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as response:
        return json.load(response)

def create(level=7, **extra):
    record = api('/characters', 'POST', {'name': '术士行内转换验收', 'race_id': 'human', 'class_id': 'sorcerer', 'level': level, 'max_hp': 100, 'current_hp': 100,
        'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":10,"wis":10,"cha":20}',
        '_classes': [{'class_id': 'sorcerer', 'level': level}],
        '_features': [{'feature_id': feature, 'name': feature} for feature in FEATURES],
        '_spells': [{'spell_id': spell, 'spellcasting_source': 'sorcerer'} for spell in ['thunderwave', 'fire-bolt']],
        '_inventory': [{'equipment_id': 'rapier', 'quantity': 1, 'is_equipped': 1}], **extra})
    ids.append(record['id']); return record['id']

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def created(id): return state(id)['classState']['sorcerer']['createdSlots']
def used(id): return json.loads(record(id)['feature_resources_json'])['rule:sorcerer:font-of-magic']['used']
def runtime(id, body): return api(f'/characters/{id}/actions', 'POST', body)
def action(id, selection):
    return runtime(id, {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def turn(id): action(id, {'ability': 'next-turn'}); action(id, {'ability': 'start-own-turn'})
def open_all(page, id, en=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
    ready(page.get_by_role('button', name='All' if en else '全部', exact=True)).click()
def overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
def rest_preview(page, kind):
    long_options = page.get_by_test_id('long-rest-options')
    button = long_options if kind == 'long' and long_options.count() else page.get_by_test_id(f'{kind}-rest')
    ready(button).click(); expect(ready(page.get_by_test_id('rest-preview'), interact=False)).to_be_visible()

try:
    sorcerer, master = create(), create(20)
    mixed = create(12, _classes=[{'class_id': 'sorcerer', 'level': 7}, {'class_id': 'paladin', 'level': 2}, {'class_id': 'warlock', 'level': 3}],
        _features=[{'feature_id': feature, 'name': feature} for feature in [*FEATURES, 'divine-smite']])
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000}); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('dnd-language','zh')")
        open_all(page, sorcerer)
        maker = page.get_by_test_id('sorcerer-create-spell-slot')
        converter = page.get_by_test_id('sorcerer-convert-spell-slot')
        expect(ready(page.get_by_test_id('sorcerer-font-of-magic'), interact=False)).to_contain_text('术法点 7 / 7')
        expect(ready(page.get_by_test_id('combat-action-feature:flexible-casting-converting-spell-slot'), interact=False)).to_contain_text('灵活施法：转换法术位')
        expect(ready(maker.get_by_test_id('create-spell-slot'), interact=False)).to_be_visible()
        ready(maker.get_by_label('创造法术位环级', exact=True)).select_option('5')
        ready(maker.get_by_test_id('create-spell-slot')).dblclick()
        expect(ready(page.get_by_test_id('created-remaining-5'), interact=False)).to_have_text('1 / 1')
        assert used(sorcerer) == 7 and not state(sorcerer)['history']
        expect(ready(maker.get_by_test_id('create-spell-slot'), interact=False)).to_be_disabled()
        open_all(page, sorcerer)
        expect(ready(page.get_by_test_id('created-remaining-5'), interact=False)).to_have_text('1 / 1')
        spell = page.get_by_test_id('combat-action-spell:thunderwave')
        ready(spell.get_by_test_id('quick-slot')).select_option('created:5')
        expect(ready(spell.get_by_test_id('quick-slot'), interact=False)).to_contain_text('临时创造')
        ready(spell.get_by_test_id('quick-cast')).dblclick()
        expect(ready(page.get_by_test_id('created-remaining-5'), interact=False)).to_have_text('0 / 1')
        page.get_by_test_id('spell-cast-dialog').get_by_role('button', name='关闭施法结算').click()
        assert not any(json.loads(record(sorcerer)['spell_slots_used_json']))
        rest_preview(page, 'short')
        expect(ready(page.get_by_test_id('created-slots-rest-preview'), interact=False)).to_contain_text('已消耗的临时位不恢复')
        ready(page.get_by_test_id('confirm-rest')).dblclick(); expect(page.get_by_test_id('rest-preview')).not_to_be_visible()
        assert used(sorcerer) == 7 and created(sorcerer)[4]['used'] == 1
        ready(page.get_by_test_id('return-created-5')).dblclick()
        expect(ready(page.get_by_test_id('created-remaining-5'), interact=False)).to_have_text('1 / 1')
        ready(converter.get_by_label('转换的法术位', exact=True)).select_option('created:5')
        ready(converter.get_by_test_id('convert-spell-slot')).dblclick()
        expect(ready(converter.get_by_test_id('sorcery-points-status'), interact=False)).to_have_text('术法点 5 / 7')
        assert used(sorcerer) == 2 and created(sorcerer)[4]['used'] == 1
        ready(converter).scroll_into_view_if_needed(); overflow(page); page.screenshot(path=str(artifacts/'sorcerer-desktop.png'))
        rest_preview(page, 'long')
        expect(ready(page.get_by_test_id('created-slots-rest-preview'), interact=False)).to_contain_text('全部消失')
        ready(page.get_by_test_id('confirm-rest')).click(); expect(page.get_by_test_id('created-spell-slot')).to_have_count(0)
        assert used(sorcerer) == 0 and not any(slot['total'] for slot in created(sorcerer))
        print('Sorcerer: direct conversions, created-slot casting, independent pools, reload, double-click and rest expiry passed', flush=True)

        action(master, {'ability': 'create-spell-slot', 'level': 5, 'bonusAvailable': True}); turn(master)
        action(master, {'ability': 'create-spell-slot', 'level': 5, 'bonusAvailable': True})
        open_all(page, master)
        expect(ready(page.get_by_test_id('sorcerer-sorcerous-restoration'), interact=False)).to_contain_text('自动恢复最多 4 点')
        rest_preview(page, 'short'); expect(ready(page.get_by_test_id('sorcery-rest-preview'), interact=False)).to_contain_text('恢复 4 术法点')
        ready(page.get_by_test_id('confirm-rest')).dblclick(); expect(page.get_by_test_id('rest-preview')).not_to_be_visible()
        assert used(master) == 10, 'one completed rest restores four, even on double-click'
        assert created(master)[4] == {'total': 2, 'used': 0}

        action(mixed, {'ability': 'create-spell-slot', 'level': 1, 'bonusAvailable': True}); turn(mixed)
        open_all(page, mixed)
        ready(converter.get_by_label('转换的法术位', exact=True)).select_option('regular:4')
        expect(ready(converter.get_by_test_id('convert-spell-slot'), interact=False)).to_be_disabled()
        ready(converter.get_by_label('确认舍弃超过术法点上限的 2 点', exact=True)).check()
        ready(converter.get_by_test_id('convert-spell-slot')).click()
        expect(ready(converter.get_by_test_id('sorcery-points-status'), interact=False)).to_have_text('术法点 7 / 7')
        assert json.loads(record(mixed)['spell_slots_used_json'])[3] == 1
        weapon = page.get_by_test_id('combat-action-weapon:rapier')
        ready(weapon.get_by_test_id('quick-options')).click()
        ready(weapon.get_by_label('加入至圣斩', exact=True)).check()
        ready(weapon.get_by_label('至圣斩法术位', exact=True)).select_option('created:1')
        ready(weapon.get_by_label('命中情况', exact=True)).select_option('hit')
        ready(weapon.get_by_test_id('quick-damage')).dblclick()
        expect(ready(page.get_by_test_id('created-remaining-1'), interact=False)).to_have_text('0 / 1')
        assert json.loads(record(mixed)['spell_slots_used_json'])[3] == 1 and record(mixed)['pact_slots_used'] == 0

        open_all(page, master)
        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        page.set_viewport_size({'width': 390, 'height': 844})
        ready(maker.get_by_label('Created slot level', exact=True)).select_option('2')
        ready(maker.get_by_test_id('create-spell-slot')).click()
        expect(ready(page.get_by_test_id('created-remaining-2'), interact=False)).to_have_text('1 / 1')
        expect(ready(maker, interact=False)).to_contain_text('Sorcery points 7 / 20')
        ready(maker).scroll_into_view_if_needed(); overflow(page); page.screenshot(path=str(artifacts/'sorcerer-mobile.png'))
        rest_preview(page, 'long'); expect(ready(page.get_by_test_id('created-slots-rest-preview'), interact=False)).to_contain_text('3 unspent')
        ready(page.get_by_test_id('confirm-rest')).dblclick(); expect(page.get_by_test_id('created-spell-slot')).to_have_count(0)
        assert used(master) == 0
        assert page.get_by_role('dialog').count() == 0 and not errors, errors
        divine = create(18, current_hp=49, _classes=[{'class_id': 'sorcerer', 'level': 18, 'subclass_id': 'divine-soul'}],
            _features=[{'feature_id': 'divine-soul--unearthly-recovery--lvl18', 'name': '神秘复原'}])
        open_all(page, divine)
        recovery = page.get_by_test_id('sorcerer-unearthly-recovery')
        expect(ready(recovery.get_by_test_id('unearthly-recovery'), interact=False)).to_be_enabled()
        ready(recovery.get_by_test_id('unearthly-recovery')).dblclick()
        expect(ready(recovery, interact=False)).to_contain_text('本次已使用')
        assert record(divine)['current_hp'] == 99
        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        expect(ready(recovery, interact=False)).to_contain_text('Already used')
        expect(ready(recovery.get_by_test_id('unearthly-recovery'), interact=False)).to_be_disabled()
        ready(recovery).scroll_into_view_if_needed(); overflow(page)
        page.screenshot(path=str(artifacts/'sorcerer-recovery-mobile.png'))
        assert not errors, errors
        angel = create(14, _classes=[{'class_id':'sorcerer','level':14,'subclass_id':'divine-soul'}],
            _features=[{'feature_id':f,'name':f} for f in ['divine-soul--otherworldly-wings--lvl14','divine-soul--option--good']])
        open_all(page, angel)
        wings = page.get_by_test_id('sorcerer-otherworldly-wings')
        ready(wings.get_by_test_id('otherworldly-wings')).dblclick()
        expect(ready(wings.get_by_test_id('divine-flight-status'), interact=False)).to_contain_text('飞行 30 尺')
        expect(ready(wings, interact=False)).to_contain_text('鹰翼')
        expect(ready(wings.get_by_test_id('otherworldly-wings'), interact=False)).to_be_disabled()
        open_all(page, angel)
        expect(ready(wings.get_by_test_id('divine-flight-status'), interact=False)).to_contain_text('飞行 30 尺')
        turn(angel); open_all(page, angel)
        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        expect(ready(wings, interact=False)).to_contain_text('Eagle wings')
        ready(wings).scroll_into_view_if_needed(); overflow(page)
        page.screenshot(path=str(artifacts/'sorcerer-wings-mobile.png'))
        ready(wings.get_by_test_id('otherworldly-wings')).click()
        expect(ready(wings.get_by_test_id('divine-flight-status'), interact=False)).to_have_text('Dismissed')
        assert state(angel)['classState']['sorcerer']['wings'] is None
        assert not errors, errors
        browser.close()
    print('Sorcerer UI: 20th-level rest preview/cap, overflow confirmation, created-slot Smite, Divine Soul healing/charge, Chinese/English and 390px passed')
finally:
    for id in reversed(ids): api(f'/characters/{id}', 'DELETE')
