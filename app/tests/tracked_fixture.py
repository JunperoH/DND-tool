"""Explicit setup for browser suites that assert tracked turn rules."""
import json


def tracked_creation_body(path, method, body):
    if path != '/characters' or method != 'POST':
        return body
    state = {'version': 1, 'presets': [], 'favorites': [], 'history': [], 'concentration': ''}
    state.update(json.loads(body.get('combat_state_json') or '{}'))
    state['turnMode'] = 'tracked'
    return {**body, 'combat_state_json': json.dumps(state)}
