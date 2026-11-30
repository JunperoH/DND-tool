"""Explicit setup for browser suites that assert tracked turn rules."""
import json
from contextlib import contextmanager, nullcontext


def tracked_creation_body(path, method, body):
    if path != '/characters' or method != 'POST':
        return body
    state = {'version': 1, 'presets': [], 'favorites': [], 'history': [], 'concentration': ''}
    state.update(json.loads(body.get('combat_state_json') or '{}'))
    state['turnMode'] = 'tracked'
    return {**body, 'combat_state_json': json.dumps(state)}


@contextmanager
def action_fields(page, values):
    """Supply deterministic dice to the next commit from a real browser control."""
    def with_rolls(route):
        body = route.request.post_data_json
        assert body['type'] == 'resolveClassAction'
        for path, value in values.items():
            selection = body['selection']
            for key in path[:-1]:
                selection = selection[key]
            assert path[-1] not in selection
            selection[path[-1]] = value
        route.continue_(post_data=json.dumps(body))

    page.route('**/actions', with_rolls, times=1)
    try:
        yield
    finally:
        page.unroute('**/actions', with_rolls)


def action_dice(page, rolls, *, field='rolls', selection_key=None):
    if rolls is None:
        return nullcontext()
    path = (field,) if selection_key is None else (selection_key, field)
    return action_fields(page, {path: rolls})


def click_client_die(button, sides, roll):
    """Set the electronic result for a button that rolls in the browser."""
    button.evaluate('''(button, fraction) => {
      button.addEventListener('click', () => {
        const random = Math.random;
        const fixed = () => { Math.random = random; return fraction; };
        Math.random = fixed;
        setTimeout(() => { if (Math.random === fixed) Math.random = random; }, 0);
      }, { capture: true, once: true });
    }''', (roll - .5) / sides)
    button.click()
