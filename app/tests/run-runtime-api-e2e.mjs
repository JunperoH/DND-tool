import { withLocalStack, run } from './local-test-stack.mjs';

await withLocalStack({}, async ({ apiBase, nodeShim }) => {
  await run(process.execPath, [
    '--import', nodeShim,
    '--import', 'tsx',
    'tests/runtime-api.test.ts',
  ], { API_BASE: apiBase });
});
