import { withLocalStack, run } from './local-test-stack.mjs';

await withLocalStack({}, async ({ apiBase, nodeShim }) => {
  await run(process.execPath, [
    '--import', nodeShim,
    '--import', 'tsx',
    'tests/e2e_wizard.test.ts',
  ], { API_BASE: apiBase });
  await run(process.execPath, [
    '--import', nodeShim,
    '--import', 'tsx',
    'tests/legacy-rule-catalog-api.test.ts',
  ], { API_BASE: apiBase });
});
