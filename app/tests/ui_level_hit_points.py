"""Exercise level HP through the real wizard and isolated character storage."""
import json, re, os, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import ui_creation_matrix as m

assert ':3001' not in m.API_BASE_URL and ':5173' not in m.UI_BASE_URL
ids = []
results = {}
original_select_class = m.select_class
original_assert_persisted = m.assert_persisted
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-hp-acceptance'
artifacts.mkdir(exist_ok=True)

def nav(page, step):
    if page.locator('#wizard-step-select').is_visible():
        page.locator('#wizard-step-select').select_option(str(step))
    else:
        page.locator('nav button').nth(step).click()
    m.wait_for_step(page, ['规则设定','种族','职业','背景','属性','技能','特性','专长','法术','装备','确认'][step])

def hp_choices(page, case):
    original_select_class(page, case)
    first = page.get_by_test_id('hp-row-rogue-1')
    expect(first.locator('select')).to_have_count(0)
    expect(first).to_contain_text('8')
    second = page.get_by_test_id('hp-row-rogue-2')
    third = page.get_by_test_id('hp-row-rogue-3')
    expect(second.locator('option[value="manual"]')).to_have_count(0)
    second.locator('select').select_option('roll')
    expect(m.next_button(page)).to_be_disabled()
    expect(second.locator('input')).to_have_count(0)
    second.get_by_role('button').click()
    results['second'] = int(second.locator('output').inner_text().split('=')[1])
    assert 1 <= results['second'] <= 8
    expect(m.next_button(page)).to_be_enabled()
    third.locator('select').select_option('roll')
    expect(m.next_button(page)).to_be_disabled()
    third.get_by_role('button').click()
    expect(third.locator('output')).to_contain_text('d8 = ')
    results['third'] = int(third.locator('output').inner_text().split('=')[1])
    assert 1 <= results['third'] <= 8
    expect(m.next_button(page)).to_be_enabled()
    # Leaving/re-entering a step does not generate a second roll.
    page.get_by_role('button', name='上一步', exact=True).click()
    m.go_next(page, '职业')
    expect(third.locator('output')).to_contain_text(f"d8 = {results['third']}")
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

def check_created(case, character):
    plain = json.loads(json.dumps(character))
    snapshot = json.loads(plain['input_json'])
    cls = snapshot['classes'][0]
    assert cls['hitDieRolls'] == [0,results['second'],results['third']]
    assert cls['hitPointMethods'] == ['fixed','roll','roll']
    assert json.loads(character['classes'][0]['hit_die_rolls']) == [0,results['second'],results['third']]
    con = json.loads(character['ability_scores_json'])['con']
    mod = (con-10)//2
    results['hp'] = max(1,8+mod)+max(1,results['second']+mod)+max(1,results['third']+mod)
    assert character['max_hp'] == results['hp']
    del cls['hitDieRolls'], cls['hitPointMethods']
    plain['input_json'] = json.dumps(snapshot)
    original_assert_persisted(case, plain)

m.select_class = hp_choices
m.assert_persisted = check_created
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=m.browser_executable(), headless=True)
        page = browser.new_page(viewport={'width':1440,'height':1000})
        page.on('dialog', lambda d: d.accept())
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        case = m.CreationCase('rogue','Rogue','thief','Human','human','Sage','sage')
        m.run_case(page, case, ids)
        id = ids[-1]
        # Record injury first; editing maximum HP must not heal it.
        with urllib.request.urlopen(urllib.request.Request(m.API_BASE_URL+f'/characters/{id}', method='PUT',
            data=json.dumps({'current_hp':3}).encode(), headers={'Content-Type':'application/json'})) as response:
            assert response.status == 200
        page.goto(m.UI_BASE_URL+f'/characters/{id}/edit', wait_until='networkidle')
        nav(page, 2)
        second = page.get_by_test_id('hp-row-rogue-2')
        third = page.get_by_test_id('hp-row-rogue-3')
        expect(second.locator('select')).to_have_value('roll')
        expect(second.locator('output')).to_contain_text(f"d8 = {results['second']}")
        expect(third.locator('select')).to_have_value('roll')
        expect(third.locator('output')).to_contain_text(f"d8 = {results['third']}")
        # The normal wizard blocks navigation while a result is unfinished.
        second.locator('select').select_option('fixed')
        second.locator('select').select_option('roll')
        expect(page.locator('nav button').nth(10)).to_be_disabled()
        # A restored incomplete draft must also fail the final save guard,
        # even if the Class step has not mounted to validate it yet.
        incomplete = json.loads(m.request_json(f'/characters/{id}')['input_json'])
        incomplete['classes'][0]['hitDieRolls'][1] = 0
        with urllib.request.urlopen(urllib.request.Request(m.API_BASE_URL+f'/characters/{id}', method='PUT',
            data=json.dumps({'input_json':json.dumps(incomplete)}).encode(), headers={'Content-Type':'application/json'})) as response:
            assert response.status == 200
        page.reload(wait_until='networkidle')
        nav(page, 10)
        page.get_by_role('button', name='保存角色', exact=True).click()
        expect(page.get_by_text('请掷第 1 个职业 2 级的 d8 生命骰。', exact=True)).to_be_visible()
        assert m.request_json(f'/characters/{id}')['max_hp'] == results['hp']
        nav(page, 2)
        second.get_by_role('button').click()
        # Mobile layout including multiclass level one.
        page.set_viewport_size({'width':390,'height':1000})
        content = m.current_content(page)
        content.locator('[role="button"]').filter(has_text=re.compile('Sorcerer')).first.click()
        extra = page.get_by_test_id('hp-row-sorcerer-1')
        extra.locator('select').select_option('roll')
        expect(m.next_button(page)).to_be_disabled()
        extra.get_by_role('button').click()
        expect(m.next_button(page)).to_be_enabled()
        extra.scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=str(artifacts/'hit-points-mobile.png'))
        content.locator('[role="button"]').filter(has_text=re.compile('Sorcerer')).first.click()
        page.set_viewport_size({'width':1440,'height':1000})
        # Discard the test's multiclass draft before changing only HP for the save.
        page.evaluate("(id) => localStorage.removeItem('dnd-sheets:wizard-draft:' + id)", id)
        page.reload(wait_until='networkidle')
        nav(page, 2)
        second.get_by_role('button').click()
        replacement = int(second.locator('output').inner_text().split('=')[1])
        nav(page, 10)
        expect(page.get_by_text('生命上限 HP', exact=True)).to_be_visible()
        with page.expect_response(lambda r: '/characters/' in r.url and r.request.method=='PUT') as saved:
            page.get_by_role('button', name='保存角色', exact=True).click()
        assert saved.value.status == 200, saved.value.text()
        page.wait_for_url(re.compile(r'/characters/\d+$'))
        after = m.request_json(f'/characters/{id}')
        mod = (json.loads(after['ability_scores_json'])['con'] - 10) // 2
        assert after['max_hp'] == results['hp'] - max(1, results['second'] + mod) + max(1, replacement + mod)
        assert after['current_hp'] == 3
        assert json.loads(after['classes'][0]['hit_die_rolls']) == [0,replacement,results['third']]
        page.goto(m.UI_BASE_URL+f'/characters/{id}/edit', wait_until='networkidle')
        nav(page, 2)
        expect(second.locator('output')).to_contain_text(f"d8 = {replacement}")
        expect(third.locator('output')).to_contain_text(f"d8 = {results['third']}")
        # English controls remain usable on a narrow screen.
        page.evaluate("localStorage.setItem('dnd-language','en')")
        page.reload(wait_until='networkidle')
        m.UI_LANGUAGE = 'en'
        page.set_viewport_size({'width':390,'height':1000})
        nav(page, 2)
        expect(second.get_by_label('Rogue level 2 HP method')).to_have_value('roll')
        expect(second.get_by_label('Rogue level 2 die result')).to_have_text(f'd8 = {replacement}')
        third.scroll_into_view_if_needed()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        browser.close()
    print('PASS level HP UI: full creation, input validation, dice, multiclass, direct-save guard, preserved injury/results, zh/en and mobile')
finally:
    for id in ids: m.delete_character(id)
