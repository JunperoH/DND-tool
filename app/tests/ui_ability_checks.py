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
FEATURES = ['font-of-magic', 'flexible-casting-creating-spell-slots', 'flexible-casting-converting-spell-slot', 'sorcerous-restoration', 'tcoe2020--sorcerer-magical-guidance']

from tracked_fixture import action_dice, tracked_creation_body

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
    button = page.get_by_test_id(f'{kind}-rest')
    if not button.is_visible(): ready(page.locator('details').filter(has=button).locator('summary').first).click()
    ready(button).click(); expect(ready(page.get_by_test_id('rest-preview'), interact=False)).to_be_visible()

try:
    id=create(5)
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page(viewport={'width':1440,'height':1000}); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("localStorage.setItem('dnd-language','zh')"); open_all(page,id)
        expect(ready(page.get_by_test_id('magical-guidance-action'), interact=False)).to_be_visible()
        panel=page.get_by_test_id('ability-checks'); form=panel.get_by_test_id('ability-check-form')
        ready(form.get_by_label('检定项目',exact=True)).select_option('cha');ready(form.get_by_label('检定方式',exact=True)).select_option('advantage')
        with action_dice(page, [4,8]):
            ready(form.get_by_test_id('roll-ability-check')).dblclick()
        expect(panel.get_by_test_id('ability-check-result')).to_have_count(1)
        result=panel.get_by_test_id('ability-check-result').first;expect(ready(result.get_by_test_id('ability-check-total'), interact=False)).to_contain_text('13')
        ready(result.get_by_test_id('check-failed')).click()
        ready(result.get_by_label('选择重掷的 d20',exact=True)).select_option('1')
        ready(result.get_by_label('仍在结算这次失败检定，并采用新结果',exact=True)).check()
        with action_dice(page, 3, field='roll'):
            ready(result.get_by_test_id('use-magical-guidance')).dblclick()
        expect(ready(result.get_by_test_id('guidance-result'), interact=False)).to_contain_text('9');assert used(id)==1
        assert state(id)['classState']['abilityChecks'][-1]['guidance']['dice']==[4,3]
        ready(result).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/'ability-checks-guidance-desktop.png'))
        open_all(page,id);expect(ready(panel.get_by_test_id('guidance-result'), interact=False)).to_contain_text('9');assert used(id)==1
        # Unknown DC has an explicit ruling, and the replacement needs a new ruling.
        ready(form.get_by_label('检定项目',exact=True)).select_option('perception')
        ready(form.get_by_label('检定方式',exact=True)).select_option('normal')
        with action_dice(page, [2]):
            ready(form.get_by_test_id('roll-ability-check')).click()
        result=panel.get_by_test_id('ability-check-result').first
        expect(ready(result.locator('h4'), interact=False)).to_have_text('感知（察觉）')
        expect(result.get_by_test_id('guidance-controls')).to_have_count(0);ready(result.get_by_test_id('check-failed')).click()
        expect(result.get_by_test_id('ability-check-total')).to_contain_text('失败')
        ready(result.get_by_label('仍在结算这次失败检定，并采用新结果',exact=True)).check();ready(result.get_by_test_id('use-magical-guidance')).click()
        expect(ready(result.get_by_test_id('check-passed'), interact=False)).to_be_visible();ready(result.get_by_test_id('check-passed')).click();assert used(id)==2
        # Mobile English retains a fixed external bonus on the reroll.
        page.add_init_script("localStorage.setItem('dnd-language','en')");page.set_viewport_size({'width':390,'height':844});open_all(page,id,True)
        ready(form.get_by_label('Check to make',exact=True)).select_option('cha');ready(form.locator('summary')).click()
        ready(form.get_by_label('Extra check modifier',exact=True)).fill('3')
        with action_dice(page, [1]):
            ready(form.get_by_test_id('roll-ability-check')).click()
        result=panel.get_by_test_id('ability-check-result').first
        expect(ready(result.locator('h4'), interact=False)).to_have_text('Charisma')
        ready(result.get_by_test_id('check-failed')).click()
        expect(result.get_by_test_id('ability-check-total')).to_contain_text('Failed')
        ready(result.get_by_label('Still resolving this failed check; use the new result',exact=True)).check()
        with action_dice(page, 20, field='roll'):
            ready(result.get_by_test_id('use-magical-guidance')).click()
        expect(ready(result.get_by_test_id('guidance-result'), interact=False)).to_contain_text('28');assert used(id)==3
        ready(result).scroll_into_view_if_needed();overflow(page);page.screenshot(path=str(artifacts/'ability-checks-guidance-mobile.png'))
        # Long-rest retains the result without reopening a spent or expired opportunity.
        runtime(id,{'type':'longRest'});open_all(page,id,True);assert used(id)==0
        expect(ready(panel.get_by_test_id('guidance-result').first, interact=False)).to_contain_text('28');expect(panel.get_by_test_id('guidance-controls')).to_have_count(0)
        assert not errors,errors;browser.close()
    print('Ability checks UI: direct failed-check guidance, independent advantage dice, lower replacement, fixed modifiers, pending outcomes, exact-once costs, reload, rest and bilingual 390px passed')
finally:
    for id in ids[::-1]:api(f'/characters/{id}','DELETE')
