"""Selected Metamagic travels with a real cast; only isolated characters are used."""
import json, os, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

API, UI = os.environ['API_BASE_URL'], os.environ['UI_BASE_URL']
assert ':3001' not in API and ':5173' not in UI
artifacts = Path(os.environ.get('TEMP', '.')) / 'dnd-combat-acceptance'
artifacts.mkdir(parents=True, exist_ok=True)
ids = []
options = ['quickened', 'subtle', 'distant', 'extended']
features = ['divine-soul--divine-magic--lvl1', 'font-of-magic', 'flexible-casting-creating-spell-slots', 'flexible-casting-converting-spell-slot', 'sorcerous-restoration', 'metamagic-1', 'metamagic-2', 'metamagic-3'] + ['metamagic-'+option+'-spell' for option in options]
picks = []
for i, option in enumerate(options):
    level = 3 if i < 2 else 10 if i == 2 else 17
    picks.append({'choice_id': f'choice--core--metamagic--{level}', 'option_type': 'class_feature', 'option_id': 'metamagic-'+option+'-spell', 'owner_type': 'class_feature', 'owner_id': 'metamagic-'+str(1 if i < 2 else 2 if i == 2 else 3), 'class_id': 'sorcerer', 'level': level})

def api(path, method='GET', body=None):
    request = urllib.request.Request(API+path, data=None if body is None else json.dumps(body).encode(), method=method, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(request) as response: return json.load(response)

def create(level=20, **extra):
    record = api('/characters', 'POST', {'name': '超魔行内施法验收', 'race_id': 'human', 'class_id': 'sorcerer', 'subclass_id': 'divine-soul', 'level': level, 'max_hp': 100, 'current_hp': 100,
        'ability_scores_json': '{"str":14,"dex":14,"con":14,"int":12,"wis":10,"cha":20}', '_classes': [{'class_id': 'sorcerer', 'subclass_id': 'divine-soul', 'level': level}],
        '_features': [{'feature_id': f, 'name': f} for f in features], '_rule_choices': picks,
        '_spells': [{'spell_id': spell, 'spellcasting_source': 'sorcerer'} for spell in ['thunderwave','fire-bolt','mage-hand','haste','mage-armor','counterspell','shield','chromatic-orb','cure-wounds', 'control-flames', 'mold-earth', 'shape-water', 'summon-aberration']], **extra})
    ids.append(record['id']); return record['id']

def record(id): return api(f'/characters/{id}')
def state(id): return json.loads(record(id)['combat_state_json'])
def used(id): return json.loads(record(id)['feature_resources_json'])['rule:sorcerer:font-of-magic']['used']
def last(id): return state(id)['classState']['spellCasts'][0]
def runtime(id, body): return api(f'/characters/{id}/actions', 'POST', body)
def action(id, selection): return runtime(id, {'type': 'resolveClassAction', 'requestId': str(uuid.uuid4()), 'expectedRevision': record(id)['revision'], 'selection': selection})
def turn(id): action(id, {'ability': 'next-turn'}); action(id, {'ability': 'start-own-turn'})
def open_all(page, id):
    page.goto(f'{UI}/characters/{id}', wait_until='networkidle'); page.get_by_role('button', name='全部', exact=True).click()
def row(page, id): return page.get_by_test_id('combat-action-spell:'+id)
def no_overflow(page): assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'horizontal overflow'
def choose(row, option, slot=None):
    row.get_by_test_id('cast-metamagic').select_option(option)
    if slot: row.get_by_test_id('quick-slot').select_option(slot)

try:
    id, novice, legacy, mobile = create(), create(1), create(_rule_choices=[]), create()
    with sync_playwright() as pw:
        exe = next(str(path) for path in [Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'), Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe')] if path.exists())
        browser = pw.chromium.launch(headless=True, executable_path=exe)
        page = browser.new_page(viewport={'width':1440,'height':1000}); errors=[]; page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.setItem('dnd-language','zh')")
        open_all(page,id)
        thunder = row(page,'thunderwave'); choose(thunder,'quickened','regular:3')
        expect(thunder.get_by_test_id('metamagic-preview')).to_contain_text('附赠动作')
        expect(thunder.get_by_test_id('metamagic-cost')).to_contain_text('2 术法点')
        thunder.get_by_test_id('quick-cast').dblclick(); expect(thunder.get_by_test_id('spell-cast-receipt')).to_contain_text('已消耗 2 术法点')
        assert used(id)==2 and last(id)['castLevel']==3 and last(id)['metamagic']=='quickened'
        assert json.loads(record(id)['spell_slots_used_json'])[2]==1
        expect(thunder.get_by_test_id('quick-cast')).to_be_disabled()
        row(page,'mage-hand').get_by_test_id('quick-cast-cantrip').click()
        expect(row(page,'mage-hand')).to_contain_text('已施放戏法')
        assert used(id)==2
        feature = page.get_by_test_id('combat-action-feature:metamagic-quickened-spell')
        expect(feature.get_by_test_id('metamagic-feature-summary')).to_contain_text('本次超魔')
        expect(feature.get_by_role('button',name='配置骰组',exact=True)).to_have_count(0)
        open_all(page,id); expect(row(page,'thunderwave').get_by_test_id('spell-cast-receipt')).to_contain_text('瞬发法术')

        turn(id); open_all(page,id)
        haste=row(page,'haste'); choose(haste,'extended','regular:3')
        expect(haste.get_by_test_id('metamagic-preview')).to_contain_text('2分钟')
        haste.get_by_test_id('quick-cast').click(); expect(haste.get_by_test_id('spell-cast-receipt')).to_contain_text('2分钟')
        assert state(id)['concentration']=='haste'
        turn(id); open_all(page,id)
        orb=row(page,'chromatic-orb'); choose(orb,'subtle','regular:1')
        preview=orb.get_by_test_id('metamagic-preview'); expect(preview).to_contain_text('材料'); expect(preview).not_to_contain_text('言语'); expect(preview).not_to_contain_text('姿势')
        expect(orb).to_contain_text('材料价值与消耗要求不变')
        orb.get_by_test_id('quick-cast').click(); expect(orb.get_by_test_id('spell-cast-receipt')).to_be_visible()
        assert last(id)['effective']['components']=='["M"]'
        turn(id); open_all(page,id)
        touch=row(page,'cure-wounds'); choose(touch,'distant','regular:1')
        expect(touch.get_by_test_id('metamagic-preview')).to_contain_text('30尺')
        touch.get_by_test_id('quick-cast').click(); expect(touch.get_by_test_id('spell-cast-receipt')).to_contain_text('30尺')
        shield=row(page,'shield'); choose(shield,'distant','regular:1'); expect(shield.get_by_test_id('quick-cast')).to_be_disabled()
        expect(shield).to_contain_text('至少 5 尺')
        counter=row(page,'counterspell'); choose(counter,'distant','regular:3')
        expect(counter.get_by_test_id('metamagic-preview')).to_contain_text('120尺')
        counter.get_by_test_id('quick-cast').click(); expect(counter.get_by_test_id('spell-cast-receipt')).to_be_visible()
        choose(shield,'subtle','regular:1'); expect(shield.get_by_test_id('quick-cast')).to_be_disabled()
        expect(shield).to_contain_text('反应已使用')
        counter.scroll_into_view_if_needed(); no_overflow(page); page.screenshot(path=str(artifacts/'metamagic-desktop.png'))

        # The advanced entry uses the same preview/transaction and rejects a double submit.
        turn(id); open_all(page,id)
        armor=row(page,'mage-armor'); armor.get_by_test_id('action-details').click()
        dialog=page.get_by_role('dialog'); dialog.get_by_test_id('cast-metamagic').select_option('extended')
        dialog.get_by_label('选择法术位',exact=True).select_option('regular:1')
        expect(dialog.get_by_test_id('metamagic-preview')).to_contain_text('16小时')
        prior=used(id); dialog.get_by_test_id('cast-action').dblclick()
        expect(dialog.get_by_test_id('cast-action')).to_have_text('本次已扣除法术位'); assert used(id)==prior+1
        assert last(id)['effective']['duration']=='16 hours'
        page.keyboard.press('Escape')
        turn(id); open_all(page,id)
        fire=row(page,'fire-bolt'); choose(fire,'extended'); expect(fire.get_by_test_id('quick-cast-cantrip')).to_be_disabled()
        choose(fire,''); expect(fire.get_by_test_id('quick-cast-cantrip')).to_be_enabled()

        # Created slots and points are charged together, with no ordinary-pool fallback.
        runtime(id,{'type':'longRest'}); action(id,{'ability':'create-spell-slot','level':3,'bonusAvailable':True}); turn(id); open_all(page,id)
        thunder=row(page,'thunderwave'); choose(thunder,'quickened','created:3'); thunder.get_by_test_id('quick-cast').dblclick()
        expect(thunder.get_by_test_id('spell-cast-receipt')).to_contain_text('临时创造')
        assert last(id)['pool']=='created' and used(id)==7
        assert state(id)['classState']['sorcerer']['createdSlots'][2]['used']==1
        assert not any(json.loads(record(id)['spell_slots_used_json']))
        # The one-hour mode must be selected explicitly; changing Metamagic clears it.
        flames=row(page,'control-flames'); choose(flames,'extended')
        expect(flames.get_by_test_id('extended-lasting-effect')).not_to_be_checked()
        expect(flames.get_by_test_id('quick-cast-cantrip')).to_be_disabled()
        expect(flames).to_contain_text('先确认本次选择持续一小时的效果')
        flames.get_by_label('本次选择持续一小时的效果',exact=True).check()
        expect(flames.get_by_test_id('metamagic-preview')).to_contain_text('2小时')
        choose(flames,'subtle'); expect(flames.get_by_test_id('extended-lasting-effect')).to_have_count(0)
        choose(flames,'extended'); expect(flames.get_by_test_id('extended-lasting-effect')).not_to_be_checked()
        expect(flames.get_by_test_id('quick-cast-cantrip')).to_be_disabled()
        flames.get_by_test_id('extended-lasting-effect').check(); flames.get_by_test_id('quick-cast-cantrip').dblclick()
        expect(flames.get_by_test_id('spell-cast-receipt')).to_contain_text('2小时')
        assert used(id)==8 and last(id)['extendedMode']=='lasting'
        assert last(id)['original']['duration']=='Instantaneous or 1 hour (see below)'
        assert not any(json.loads(record(id)['spell_slots_used_json']))
        open_all(page,id); expect(row(page,'control-flames').get_by_test_id('spell-cast-receipt')).to_contain_text('本次选择了持续效果')
        for source in [novice,legacy]:
            open_all(page,source); expect(page.get_by_test_id('cast-metamagic')).to_have_count(0)
            expect(page.get_by_test_id('combat-action-feature:metamagic-quickened-spell')).to_contain_text('确认已选择此超魔')

        open_all(page,mobile); page.get_by_role('button',name='Switch to English',exact=True).click(); page.set_viewport_size({'width':390,'height':900})
        armor=row(page,'mage-armor'); choose(armor,'extended','regular:1')
        expect(armor.get_by_test_id('metamagic-preview')).to_contain_text('16 hours')
        armor.get_by_test_id('quick-cast').dblclick(); expect(armor.get_by_test_id('spell-cast-receipt')).to_contain_text('Extended Spell')
        assert used(mobile)==1
        armor.get_by_test_id('cast-metamagic-controls').scroll_into_view_if_needed(); no_overflow(page)
        page.screenshot(path=str(artifacts/'metamagic-mobile.png'))
        turn(mobile); open_all(page,mobile); page.get_by_role('button',name='Switch to English',exact=True).click()
        water=row(page,'shape-water'); choose(water,'extended')
        expect(water.get_by_test_id('quick-cast-cantrip')).to_be_disabled()
        water.get_by_label('Use a one-hour lasting effect for this cast',exact=True).check()
        expect(water.get_by_test_id('metamagic-preview')).to_contain_text('2 hours')
        water.get_by_test_id('quick-cast-cantrip').dblclick(); expect(water.get_by_test_id('spell-cast-receipt')).to_contain_text('lasting effect was selected')
        assert used(mobile)==2 and last(mobile)['extendedMode']=='lasting'
        water.get_by_test_id('cast-metamagic-controls').scroll_into_view_if_needed(); no_overflow(page)
        page.screenshot(path=str(artifacts/'metamagic-lasting-mobile.png')); assert not errors,errors
        browser.close()
    print('Metamagic UI: four inline options, previews, atomic casting, repeat protection, advanced entry, sources/legacy gates, created slots, persistence and bilingual 390px passed')
finally:
    for id in ids[::-1]: api(f'/characters/{id}','DELETE')
