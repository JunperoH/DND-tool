import { resolve } from 'node:path';
import { withLocalStack, run } from './local-test-stack.mjs';

await withLocalStack({ ui: true }, async ({ apiBase, uiBase }) => {
  await run(process.env.PYTHON ?? resolve('.venv/Scripts/python.exe'), ['tests/ui_repairs.py'], {
    API_BASE_URL: apiBase, UI_BASE_URL: uiBase, OTHER_UI_BASE_URL: uiBase, UI_VERSION: 'main', PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1',
  });
});
