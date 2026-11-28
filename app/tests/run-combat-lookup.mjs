import { resolve } from 'node:path';
import { withLocalStack, run } from './local-test-stack.mjs';

await withLocalStack({ ui: true }, async ({ apiBase, uiBase }) => {
  const python = process.env.PYTHON ?? resolve('.venv/Scripts/python.exe');
  for (const file of ['tests/ui_console_v3.py', 'tests/ui_combat_lookup.py', 'tests/ui_tabletop_journeys.py']) {
    await run(python, [file], {
      API_BASE_URL: apiBase, UI_BASE_URL: uiBase, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8',
    });
  }
});
