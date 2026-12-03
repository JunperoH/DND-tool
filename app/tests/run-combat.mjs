import { run } from './local-test-stack.mjs';
import { runCombatApi } from './run-combat-api.mjs';

const shim = new URL('./node-user-shim.mjs', import.meta.url).href;
for (const test of ['combat-recommendations', 'desktop-combat-sequences', 'desktop-dimension-door']) {
  await run(process.execPath, ['--import', shim, '--import', 'tsx', `tests/${test}.test.ts`]);
}
await run(process.execPath, ['tests/run-infusion-review.mjs']);
await runCombatApi();
