from combat_navigation import ready, show_cast_record, close_cast_record
"""Domain interactions on isolated characters: direct rows, reload, duplicate clicks and 390px."""
import json, os, re, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001/' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
F = {'guided': 'war--channel-divinity-guided-strike--lvl2', 'blessing': 'war--channel-divinity-war-god-blessing--lvl6', 'tempest': 'tempest--channel-divinity-destructive-wrath--lvl2', 'grave': 'grave--channel-divinity-path-to-the-grave--lvl2'}
from tracked_fixture import action_dice, tracked_creation_body

def api(path, method='GET', body=None):
    body = tracked_creation_body(path, method, body)
    with urllib.request.urlopen(urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})) as result:
        return json.load(result)
def create(domain, features):
    record = api('/characters', 'POST', {'name': '领域浏览器验收', 'race_id': 'human', 'class_id': 'cleric', 'level': 6, 'max_hp': 40, 'current_hp': 40,
        'ability_scores_json': '{"str":14,"dex":12,"con":14,"int":10,"wis":18,"cha":14}',
        '_classes': [{'class_id': 'cleric', 'subclass_id': domain, 'level': 6}],
        '_features': [{'feature_id': feature, 'name': feature} for feature in ['channel-divinity-1-rest', *[F[key] for key in features]]],
        '_inventory': [{'equipment_id': 'rapier', 'quantity': 1, 'is_equipped': 1}],
        '_spells': [{'spell_id': spell, 'spellcasting_source': 'cleric', 'is_prepared': 1} for spell in ['thunderwave', 'shatter', 'shocking-grasp', 'inflict-wounds']]})
    ids.append(record['id']); return record['id']
def combat(id): return json.loads(api(f'/characters/{id}')['combat_state_json'])
def used(id): return json.loads(api(f'/characters/{id}')['feature_resources_json'])['rule:channel-divinity']['used']
def action(id, selection):
    record = api(f'/characters/{id}')
    return api(f'/characters/{id}/actions', 'POST', {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record['revision'], 'selection': selection})
def open_all(page, id, english=False):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle')
    ready(page.get_by_role('button', name='All' if english else '全部', exact=True)).click()
def no_overflow(page):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
try:
    war = create('war', ['guided', 'blessing']); tempest = create('tempest', ['tempest']); grave = create('grave', ['grave']); own = create('grave', ['grave']); spell_grave = create('grave', ['grave'])
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width': 1440, 'height': 1000}); errors = []; page.on('pageerror', lambda error: errors.append(str(error)))
        open_all(page, war)
        weapon = page.get_by_test_id('combat-action-weapon:rapier')
        ready(weapon.get_by_role('button', name=re.compile(r'^命中')).first).click()
        expect(ready(weapon.get_by_test_id('quick-result'), interact=False)).to_be_visible()
        attack = combat(war)['history'][0]
        ready(weapon.get_by_role('button', name='DM 判定前：导引打击 +10', exact=True)).dblclick()
        expect(ready(weapon.get_by_test_id('guided-inline'), interact=False)).to_contain_text(f"+ 10 = {attack['total'] + 10}")
        assert used(war) == 1
        page.reload(wait_until='networkidle'); ready(page.get_by_role('button', name='全部', exact=True)).click()
        expect(ready(weapon.get_by_test_id('guided-inline'), interact=False)).to_contain_text(f"+ 10 = {attack['total'] + 10}")
        bless = page.get_by_test_id('domain-war-god-blessing')
        ready(bless.get_by_label('祝福攻击者', exact=True)).fill('队友战士'); ready(bless.get_by_label('原命中合计', exact=True)).fill('7')
        ready(bless.get_by_label(re.compile('已看到命中骰'))).check()
        with action_dice(page,1,field='natural'):
            ready(bless.get_by_test_id('resolve-war')).dblclick()
        expect(ready(bless, interact=False)).to_contain_text('7 + 10 = 17'); expect(ready(bless, interact=False)).to_contain_text('自然 1 仍未命中')
        assert used(war) == 2 and combat(war)['classState']['reactionUsed']
        open_all(page, tempest)
        storm = page.get_by_test_id('domain-destructive-wrath')
        thunder = page.get_by_test_id('combat-action-spell:thunderwave')
        ready(thunder.get_by_test_id('quick-slot')).select_option('regular:3'); ready(thunder.get_by_test_id('quick-cast')).click()
        workspace=page.get_by_test_id('spell-cast-dialog')
        damage=workspace.get_by_test_id('spell-roll-instance-0')
        ready(damage.get_by_label(re.compile('毁灭狂怒：雷鸣'))).check(); ready(damage.get_by_test_id('spell-roll-damage')).dblclick()
        expect(ready(damage.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('32')
        assert used(tempest) == 1 and combat(tempest)['history'][0]['total'] == 32
        page.reload(wait_until='networkidle');show_cast_record(page)
        expect(ready(damage.get_by_test_id('spell-wrath-receipt'), interact=False)).to_be_visible()
        expect(ready(damage.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('32')
        ready(damage).scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'cleric-domain-desktop.png'))
        action(tempest, {'ability':'next-turn'}); action(tempest, {'ability':'start-own-turn'})
        page.reload(wait_until='networkidle'); ready(page.get_by_role('button', name='全部', exact=True)).click()
        ready(thunder.get_by_test_id('quick-slot')).select_option('regular:1'); ready(thunder.get_by_test_id('quick-cast')).click()
        expect(workspace.get_by_test_id('spell-roll-session')).to_be_visible()
        assert len([s for s in combat(tempest)['classState']['spellRolls'] if s['cast']['spellId']=='thunderwave'])==2
        slots_before = json.loads(api(f'/characters/{tempest}')['spell_slots_used_json'])
        ready(damage.get_by_label(re.compile('毁灭狂怒：雷鸣'))).check(); ready(damage.get_by_test_id('spell-roll-damage')).dblclick()
        expect(ready(damage.get_by_test_id('spell-damage-total'), interact=False)).to_have_text('16')
        assert used(tempest) == 2 and json.loads(api(f'/characters/{tempest}')['spell_slots_used_json']) == slots_before

        open_all(page, spell_grave)
        spell_curse = page.get_by_test_id('domain-path-to-grave')
        ready(spell_curse.get_by_label('诅咒目标', exact=True)).fill('法术目标'); ready(spell_curse.get_by_label('目标在 30 尺内且我能看见它', exact=True)).check()
        ready(spell_curse.get_by_test_id('resolve-grave')).click(); expect(ready(spell_curse.get_by_test_id('grave-result'), interact=False)).to_be_visible()
        action(spell_grave, {'ability': 'next-turn'}); action(spell_grave, {'ability': 'start-own-turn'})
        page.reload(wait_until='networkidle'); ready(page.get_by_role('button', name='全部', exact=True)).click()
        spell = page.get_by_test_id('combat-action-spell:inflict-wounds')
        ready(spell.get_by_test_id('quick-slot')).select_option('regular:1'); ready(spell.get_by_test_id('quick-cast')).click()
        expect(workspace).to_be_visible()
        hit=workspace.get_by_test_id('spell-roll-instance-0')
        ready(hit.get_by_label('攻击目标', exact=True)).fill('法术目标')
        with action_dice(page,[12]):
            hit.get_by_test_id('spell-roll-attack').click()
        hit.get_by_test_id('spell-outcome-hit').click()
        ready(hit.get_by_test_id('spell-grave-claim-target')).select_option(combat(spell_grave)['classState']['cleric']['domains']['graves'][0]['id'])
        ready(hit.get_by_test_id('spell-grave-first-hit')).check(); ready(hit.get_by_test_id('spell-grave-claim')).click()
        with action_dice(page,[[3,4,5]]):
            hit.get_by_test_id('spell-roll-damage').click()
        ready(hit.get_by_test_id('spell-grave-resolve')).dblclick(); expect(ready(hit.get_by_test_id('spell-grave-final'), interact=False)).to_contain_text('24')
        assert combat(spell_grave)['history'][0]['total'] == combat(spell_grave)['history'][0]['targetDamage']['base'] * 2
        assert used(spell_grave) == 1 and json.loads(api(f'/characters/{spell_grave}')['spell_slots_used_json'])[0] == 1

        open_all(page, own)
        curse = page.get_by_test_id('domain-path-to-grave'); ready(curse.get_by_label('诅咒目标', exact=True)).fill('武器目标')
        ready(curse.get_by_label('目标在 30 尺内且我能看见它', exact=True)).check(); ready(curse.get_by_test_id('resolve-grave')).click()
        expect(ready(curse.get_by_test_id('grave-result'), interact=False)).to_be_visible()
        weapon = page.get_by_test_id('combat-action-weapon:rapier')
        # Claim a physical hit in the existing weapon workflow, then apply the curse in the same row.
        ready(weapon.get_by_label('往墓之途目标', exact=True)).select_option(combat(own)['classState']['cleric']['domains']['graves'][0]['id'])
        ready(weapon.get_by_label('本击是诅咒后你或盟友对该目标的首次命中', exact=True)).check()
        ready(weapon.get_by_test_id('quick-damage')).click()
        ready(weapon.get_by_test_id('quick-result').locator('summary')).click()
        expect(ready(weapon.get_by_test_id('grave-final-damage'), interact=False)).to_be_visible()
        final = combat(own)['history'][0]; assert final['total'] == final['targetDamage']['base'] * 2 and used(own) == 1
        assert page.get_by_role('dialog').count() == 0

        ready(page.get_by_role('button', name='Switch to English', exact=True)).click()
        page.set_viewport_size({'width': 390, 'height': 844})
        open_all(page, grave, True)
        curse = page.get_by_test_id('domain-path-to-grave'); ready(curse.get_by_label('Curse target', exact=True)).fill('Ogre captain')
        ready(curse.get_by_label('I can see this creature within 30 ft', exact=True)).check(); ready(curse.get_by_test_id('resolve-grave')).dblclick()
        target = curse.get_by_test_id('grave-result'); expect(ready(target, interact=False)).to_be_visible(); assert used(grave) == 1
        ready(target.get_by_label('Ally who hit', exact=True)).fill('Paladin')
        ready(target.get_by_label('This is the next attack hit on the cursed target by you or an ally', exact=True)).check()
        ready(target.get_by_test_id('grave-claim-hit')).click(); expect(ready(target, interact=False)).to_contain_text('Hit recorded; damage pending')
        action(grave, {'ability': 'cleric-time', 'minutes': 1})
        page.reload(wait_until='networkidle'); ready(page.get_by_role('button', name='All', exact=True)).click()
        ready(target.get_by_label('Damage total 1', exact=True)).fill('11'); ready(target.get_by_label('Damage modifier 1', exact=True)).select_option('resistant')
        ready(target.get_by_role('button', name='Add damage type', exact=True)).click()
        ready(target.get_by_label('Damage type 2', exact=True)).select_option('radiant'); ready(target.get_by_label('Damage total 2', exact=True)).fill('7')
        ready(target.get_by_test_id('grave-resolve-damage')).dblclick(); expect(ready(target.get_by_test_id('grave-final-damage'), interact=False)).to_contain_text('24')
        assert combat(grave)['history'][0]['total'] == 24 and used(grave) == 1
        ready(target.get_by_test_id('grave-final-damage')).scroll_into_view_if_needed(); no_overflow(page)
        assert target.get_by_test_id('roll-total').evaluate("el => el.getBoundingClientRect().height < 60 && getComputedStyle(el).whiteSpace === 'nowrap'")
        page.screenshot(path=str(artifacts/'cleric-grave-mobile.png'))
        page.reload(wait_until='networkidle'); ready(page.get_by_role('button', name='All', exact=True)).click()
        expect(ready(target.get_by_test_id('grave-final-damage'), interact=False)).to_contain_text('24')
        assert not errors, errors
        browser.close()
    print('Cleric domain UI: inline +10/reaction, maximized upcast damage, weapon curse, ally receipts, reload, duplicate clicks, Chinese desktop and English 390px passed')
finally:
    for id in ids:
        api(f'/characters/{id}', 'DELETE')
