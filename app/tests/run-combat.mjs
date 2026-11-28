import { run } from './local-test-stack.mjs';
import { runCombatApi } from './run-combat-api.mjs';
import { runCombatUi } from './run-combat-ui.mjs';

await run(process.execPath, ['tests/run-infusion-review.mjs']);
await runCombatApi();
await runCombatUi();
