import { withLocalStack, run } from './local-test-stack.mjs';
const shim = new URL('./node-user-shim.mjs', import.meta.url).href;
await withLocalStack({seed: path => run(process.execPath, ['--import', shim, '--import', 'tsx', 'tests/seed-infusion-review.ts'], {CHARACTERS_DB_PATH: path})}, async ({apiBase, nodeShim}) => {
  await run(process.execPath, ['--import', nodeShim, '--import', 'tsx', 'tests/infusion-review-api.test.ts'], {API_BASE: apiBase});
});
