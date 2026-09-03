import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withLocalStack, run } from './local-test-stack.mjs';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const venvPython = process.platform === 'win32'
  ? join(appDir, '.venv', 'Scripts', 'python.exe')
  : join(appDir, '.venv', 'bin', 'python');
const python = process.env.PYTHON
  ?? (existsSync(venvPython) ? venvPython : (process.platform === 'win32' ? 'python' : 'python3'));

await withLocalStack({ ui: true }, async ({ apiBase, uiBase }) => {
  await run(python, ['tests/ui_issue_regression.py'], {
    API_BASE_URL: apiBase,
    PYTHONUNBUFFERED: '1',
    UI_BASE_URL: uiBase,
  });
});
