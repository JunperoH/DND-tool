import { withLocalStack, run } from './local-test-stack.mjs';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const modeFlag = process.argv.indexOf('--mode');
const mode = modeFlag >= 0 ? process.argv[modeFlag + 1] : undefined;
if (modeFlag >= 0 && !['all-subclasses', 'all-subraces', 'legacy-catalogs'].includes(mode)) {
  throw new Error('--mode must be all-subclasses, all-subraces or legacy-catalogs');
}

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const venvPython = process.platform === 'win32'
  ? join(appDir, '.venv', 'Scripts', 'python.exe')
  : join(appDir, '.venv', 'bin', 'python');
const python = process.env.PYTHON
  ?? (existsSync(venvPython) ? venvPython : (process.platform === 'win32' ? 'python' : 'python3'));

await withLocalStack({ ui: true }, async ({ apiBase, uiBase }) => {
  await run(python, ['tests/ui_creation_matrix.py'], {
    API_BASE_URL: apiBase,
    PYTHONUNBUFFERED: '1',
    UI_BASE_URL: uiBase,
    ...(mode ? { UI_MATRIX_MODE: mode } : {}),
  });
});
