import { withLocalStack, run } from './local-test-stack.mjs';
import { resolve } from 'node:path';
const shim = new URL('./node-user-shim.mjs', import.meta.url).href;
await withLocalStack({ui: true, seed: path => run(process.execPath, ['--import', shim, '--import', 'tsx', 'tests/seed-infusion-review.ts'], {CHARACTERS_DB_PATH: path})}, async ({apiBase, uiBase, nodeShim}) => {
  await run(process.execPath, ['--import', nodeShim, '--import', 'tsx', 'tests/infusion-review-api.test.ts'], {API_BASE: apiBase});
  await run(resolve('.venv/Scripts/python.exe'), ['tests/ui_infusion_review.py'], {API_BASE_URL: apiBase, UI_BASE_URL: uiBase, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1'});
});
