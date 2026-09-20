import { resolve } from 'node:path';
import { withLocalStack, run } from './local-test-stack.mjs';

await withLocalStack({ ui: true }, async ({ apiBase, uiBase, nodeShim }) => {
  await run(process.execPath, ['--import', nodeShim, '--import', 'tsx', 'tests/manual-combat.test.ts']);
  await run(process.execPath, ['--import', nodeShim, '--import', 'tsx', 'tests/combat-recommendations.test.ts']);
  await run(process.execPath, ['--import', nodeShim, '--import', 'tsx', 'tests/combat-presets.test.ts']);
  const python = process.env.PYTHON ?? resolve('.venv/Scripts/python.exe');
  await run(python, ['tests/ui_manual_long_rest.py'], {
    API_BASE_URL: apiBase, UI_BASE_URL: uiBase, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8',
  });
  await run(python, ['tests/ui_combat_board.py'], {
    API_BASE_URL: apiBase, UI_BASE_URL: uiBase, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8',
  });
});
