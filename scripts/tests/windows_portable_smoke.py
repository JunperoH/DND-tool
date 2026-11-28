import contextlib
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def api(url, data=None):
    req = urllib.request.Request(url, data=json.dumps(data).encode() if data is not None else None,
                                 headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=3) as response:
        return json.load(response)


@contextlib.contextmanager
def server(exe, env):
    data = exe.parent / 'Data'
    proc = subprocess.Popen([str(exe), '--headless'], cwd=exe.parent, stdin=subprocess.PIPE,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env)
    try:
        deadline = time.monotonic() + 25
        while time.monotonic() < deadline and proc.poll() is None:
            try:
                saved = json.loads((data / 'session.json').read_text())
                base = f"http://127.0.0.1:{saved['port']}"
                if api(base + '/api/health')['status'] == 'ok':
                    break
            except (OSError, ValueError):
                time.sleep(.1)
        else:
            log = (data / 'launcher.log').read_text(encoding='utf-8', errors='replace') if (data / 'launcher.log').exists() else ''
            if proc.poll() is not None:
                log += proc.stderr.read().decode('utf-8', errors='replace')
            raise AssertionError(f'Launcher did not start\n{log}')
        yield saved, base
    finally:
        proc.stdin.close()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)
            raise
        assert proc.returncode == 0, proc.stderr.read().decode('utf-8', errors='replace')
        assert not (data / 'characters.db.lock').exists(), 'backend did not release the character database'
        assert not (data / 'session.json').exists(), 'launcher did not close the session'


entry = Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory(prefix='角色管理器 portable check ') as scratch:
    folder = Path(scratch)
    copy = folder / entry.name
    shutil.copy2(entry, copy)
    env = {**os.environ, 'PATH': os.path.join(os.environ['SystemRoot'], 'System32'), 'NODE_OPTIONS': '--invalid-option-for-test'}
    with socket.socket() as occupied:
        occupied.bind(('127.0.0.1', 52774))
        occupied.listen()
        with server(copy, env) as (session, base):
            assert session['port'] != 52774
            assert api(base + '/api/characters') == []
            actor = api(base + '/api/characters', {'name': '便携版回归角色', 'race_id': 'human', 'class_id': 'warlock',
                        'level': 5, 'max_hp': 35, 'current_hp': 35,
                        '_classes': [{'class_id': 'warlock', 'level': 5}],
                        '_spells': [{'spell_id': 'armor-of-agathys', 'spellcasting_source': 'warlock', 'is_prepared': 1}]})
            duplicate = subprocess.run([str(copy), '--headless'], capture_output=True, timeout=8, input=b'', env=env)
            assert duplicate.returncode == 1 and '已在运行' in duplicate.stderr.decode('utf-8')
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(channel='msedge', headless=True)
                page = browser.new_page(viewport={'width': 1440, 'height': 900})
                requests = []
                page.on('pageerror', lambda error: requests.append(str(error)))
                page.add_init_script("localStorage.setItem('dnd-language', 'zh')")
                def offline(route):
                    if route.request.url.startswith(base + '/'):
                        route.continue_()
                    else:
                        requests.append(route.request.url)
                        route.abort()
                page.route('**/*', offline)
                page.goto(f"{base}/characters/{actor['id']}#tab=combat", wait_until='networkidle')
                page.get_by_role('textbox', name='搜索行动与法术').fill('armor of agathys')
                page.get_by_test_id('open-spell-spell:armor-of-agathys').click()
                row = page.get_by_test_id('combat-action-spell:armor-of-agathys')
                row.get_by_test_id('quick-slot').select_option('pact')
                row.get_by_test_id('quick-cast').click()
                expect(page.get_by_test_id('spell-cast-dialog').get_by_test_id('spell-temp-hp-result')).to_contain_text('已获得 15 点')
                assert not requests, requests
                browser.close()
            assert api(f"{base}/api/characters/{actor['id']}")['pact_slots_used'] == 1
            try:
                urllib.request.urlopen(base + '/api/missing', timeout=3)
                raise AssertionError('Unknown API route returned a page')
            except urllib.error.HTTPError as error:
                assert error.code == 404

    (folder / 'Data' / 'characters.db.lock').write_text(json.dumps({'pid': session['pid'], 'token': 'isolated-test-ended-process'}))
    with server(copy, env) as (reopened, base):
        assert reopened['port'] == session['port']
        saved = api(f"{base}/api/characters/{actor['id']}")
        assert saved['temp_hp'] == 15 and saved['pact_slots_used'] == 1

print('PASS portable EXE: clean directory, path with spaces and Chinese, no Node on PATH, offline V4, spell cast, single instance, occupied port, graceful shutdown, stale lock recovery and saved character')
