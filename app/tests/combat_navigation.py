"""Navigate the real sheet before interacting with lazily mounted controls.

Only clicks public UI controls; never changes DOM visibility or character state.
Tests retain their gameplay assertions and can separately assert a closed panel.
"""
import re
import os
from playwright.sync_api import Locator, TimeoutError, expect

# Remember discovered public entry points across reloads in a scenario.
_navigation_targets = {}


def close_reference(page):
    close = page.get_by_test_id('combat-inspector').get_by_role('button', name=re.compile('^(关闭查阅栏|Close reference)$'))
    if close.is_visible():
        close.click()


def open_action_controls(page, button):
    if button.get_attribute('aria-expanded') != 'true':
        button.click()


def show_action(page, action_id=None, *, ability=None):
    page.get_by_test_id('combat-board').wait_for(state='attached')
    if action_id:
        row = page.get_by_test_id('combat-action-' + action_id)
        if row.is_visible():
            return
        button = page.get_by_test_id('open-action-' + action_id).or_(page.get_by_test_id('open-spell-' + action_id))
    else:
        card = page.locator('[data-combat-ability=' + repr(ability) + ']')
        button = card.locator('button[data-testid^="open-action-"]')
        if card.count():
            action_id = button.first.get_attribute('data-testid').removeprefix('open-action-')
            if page.get_by_test_id('combat-action-' + action_id).is_visible():
                return
    close_reference(page)
    if not button.first.is_visible():
        page.get_by_test_id('character-tab-combat').click()
        page.get_by_role('button', name=re.compile('^(全部|All)$'), exact=True).click()
    expect(button.first).to_be_visible()
    open_action_controls(page, button.first)


def show_utility(page, name):
    section = page.get_by_test_id('ability-checks') if name == 'checks' else page.locator('#combat-' + name)
    if name == 'resources':
        close_reference(page)
        manage = page.get_by_test_id('toggle-combat-resources')
        if manage.get_attribute('aria-expanded') != 'true':
            manage.click()
        return
    if section.is_visible():
        return
    close_reference(page)
    if name == 'saves':
        page.get_by_test_id('saving-throw-strip').get_by_role('button', name=re.compile('^(更多豁免选项|More save options)$')).click()
    elif name == 'checks':
        expect(section).to_be_visible()
    else:
        page.get_by_test_id('combat-overview').locator('a[href="#combat-' + name + '"]').first.click()
    expect(section).to_be_visible()


def show_turns(page):
    section = page.get_by_test_id('legacy-combat-turns')
    if not section.count():
        return
    show_utility(page, 'effects')
    if section.get_attribute('open') is None:
        section.locator(':scope > summary').click()


def show_effect_tools(page):
    show_utility(page, 'effects')
    section = page.get_by_test_id('class-effect-tools')
    expect(section).to_be_visible()
    if section.get_attribute('open') is None:
        section.locator(':scope > summary').click()


def show_initiative(page):
    dialog = page.get_by_role('dialog', name=re.compile('^(先攻|Initiative)$'))
    if not dialog.is_visible():
        close_reference(page)
        page.get_by_test_id('open-initiative').click()
    advanced = dialog.locator('details').filter(has=dialog.get_by_test_id('initiative-controls')).first
    if advanced.count() and advanced.get_attribute('open') is None:
        advanced.locator(':scope > summary').click()
    return dialog


def show_history(page):
    close_reference(page)
    toggle = page.get_by_test_id('toggle-combat-history')
    if toggle.is_visible() and toggle.get_attribute('aria-expanded') == 'false':
        toggle.click()


def use_spell_from_rules(page, spell_id):
    close_reference(page)
    page.get_by_test_id(f'inspect-action-spell:{spell_id}').click()
    inspector = page.get_by_test_id('combat-inspector')
    inspector.get_by_test_id('inspector-use').click()
    form = inspector.get_by_test_id(f'combat-action-spell:{spell_id}').filter(visible=True)
    expect(form).to_be_visible()
    return form


def close_cast_record(page):
    cast = page.get_by_test_id('spell-cast-dialog')
    cast.get_by_role('button', name=re.compile(r"^(关闭施法结算|Close cast resolution)$")).click()
    expect(cast).not_to_be_visible()


def show_spell_management(page):
    close_reference(page)
    management = page.locator('#spell-management')
    if management.get_attribute('open') is None:
        management.locator(':scope > summary').click()


def show_cast_record(page, spell=None):
    show_history(page)
    buttons = page.locator('button[aria-controls="spell-cast-workspace"]')
    if spell is not None:
        title = re.compile(r"^(施法记录|Cast record) · " + re.escape(spell) + r"$")
        buttons = buttons.and_(page.get_by_role('button', name=title))
    buttons.first.click()
    record = page.get_by_test_id('spell-cast-dialog')
    expect(record).to_be_visible()
    return record


def ready(locator, *, interact=True):
    """Reach a control through the sheet's public navigation before using it.

    The old scenario suite predates the single inspector. This page-object
    helper opens its enclosing utility/action, or discovers an unmounted
    action by clicking the visible Use/Cast cards. It never clicks gameplay
    controls, forces input, changes visibility, or suppresses assertions.
    Negative/presence assertions deliberately do not use this helper.
    """
    if not isinstance(locator, Locator):
        return locator
    page = locator.page
    if os.environ.get('COMBAT_NAV_DEBUG') and not getattr(page, '_combat_nav_debug', False):
        page._combat_nav_debug = True
        page.on('console', lambda message: print('Browser:', message.text, flush=True) if '[vite]' in message.text else None)
        page.on('framenavigated', lambda frame: print('Navigation:', frame.url, flush=True) if frame == page.main_frame else None)
    locator_key = str(locator).split(' selector=', 1)[-1]
    # networkidle may precede the React character render after a reload.
    board = page.get_by_test_id('combat-board')
    if re.search(r'/characters/\d+/?$', page.url) and board.count() == 0:
        board.wait_for(state='attached')
    if page.locator('dialog[open]').count():
        return locator
    if locator.count() > 1 and locator.filter(visible=True).count() == 1:
        locator = locator.filter(visible=True)
    if not interact and locator.count() == 1 and locator.is_visible():
        return locator
    if not page.get_by_test_id('combat-board').is_visible():
        return locator
    cached_action = _navigation_targets.get(locator_key)
    if locator.count() == 0 and cached_action:
        entry = page.get_by_test_id('open-action-' + cached_action).or_(page.get_by_test_id('open-spell-' + cached_action))
        if entry.count():
            show_action(page, cached_action)
    if locator.count() == 0:
        action_match = re.search(r'data-testid="combat-action-(?!card-)([^"]+)"', str(locator))
        if action_match:
            show_action(page, action_match.group(1))
    if locator.count() == 0:
        try:
            locator.wait_for(state='attached', timeout=1000)
        except TimeoutError:
            pass  # It may be an action that has not been opened yet.

    def reveal_existing():
        if locator.count() != 1:
            return False
        location = locator.evaluate('''el => ({
            action: el.closest('article[data-testid^="combat-action-"]:not([data-testid^="combat-action-card-"])')?.getAttribute('data-testid'),
            utility: el.closest('[id^="combat-"][hidden]')?.id,
            resourceControls: !!el.closest('.v3-resource-actions[hidden], .v3-resource-details[hidden], .v3-resource-footer[hidden], #combat-resources li[hidden]'),
            inside: !!el.closest('[data-testid="combat-inspector"]')
        })''')
        if location['action']:
            _navigation_targets[locator_key] = location['action'].removeprefix('combat-action-')
            show_action(page, location['action'].removeprefix('combat-action-'))
        elif location['utility']:
            show_utility(page, location['utility'].removeprefix('combat-'))
        elif location['resourceControls']:
            show_utility(page, 'resources')
        elif not location['inside']:
            close_reference(page)
        for detail in locator.locator('xpath=ancestor::details').all():
            if detail.get_attribute('open') is not None:
                continue
            if detail.evaluate("(node, target) => node.querySelector(':scope > summary')?.contains(target)", locator.element_handle()):
                continue  # The caller is about to toggle this summary itself.
            detail.locator(':scope > summary').click()
        return True

    if reveal_existing():
        return locator
    # Only lazy action controls are discovered. A missing control remains a
    # failing Playwright assertion/action after all public cards are visited.
    show_turns(page)
    if reveal_existing():
        return locator
    show_history(page)
    if reveal_existing():
        return locator
    for utility in ['resources', 'checks', 'saves', 'effects', 'concentration']:
        if utility == 'effects':
            show_effect_tools(page)
        else:
            show_utility(page, utility)
        if reveal_existing():
            return locator
    close_reference(page)
    all_actions = page.get_by_role('button', name=re.compile('^(全部|All)$'), exact=True)
    if all_actions.is_visible():
        all_actions.click()
    cards = page.locator('button[data-testid^="open-action-"], button[data-testid^="open-spell-"]')
    for test_id in cards.evaluate_all('(nodes) => nodes.map(node => node.dataset.testid)'):
        if test_id == 'open-action-feature:combat:initiative':
            continue  # This entry opens a modal, not the inspected action controls.
        close_reference(page)
        open_action_controls(page, page.get_by_test_id(test_id))
        if reveal_existing():
            return locator
    print('Unreachable control:', locator, '\nVisible sheet:', page.locator('body').inner_text()[-6000:], flush=True)
    return locator
