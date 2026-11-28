import { withLocalStack, run } from './local-test-stack.mjs';
import { combatApiSuites } from './combat-api-suites.mjs';

export async function runCombatApi() {
  const workers = Number(process.env.COMBAT_API_WORKERS ?? 3);
  if (!Number.isInteger(workers) || workers < 1 || workers > 3) throw new Error('COMBAT_API_WORKERS must be 1, 2 or 3');
  const basePort = Number(process.env.TEST_API_PORT ?? 3101);
  const failures = [];
  let completed = 0;
  const stacks = await Promise.allSettled(Array.from({ length: workers }, (_, worker) =>
    withLocalStack({ apiPort: basePort + worker }, async ({ apiBase, nodeShim }) => {
      for (const file of combatApiSuites.filter((_, index) => index % workers === worker)) {
        try {
          console.log('RUN combat API: ' + file);
          await run(process.execPath, ['--import', nodeShim, '--import', 'tsx', file], { API_BASE: apiBase });
          console.log('PASS combat API ' + (++completed) + '/' + combatApiSuites.length + ': ' + file);
        } catch (error) {
          failures.push(new Error(file + ': ' + error.message, { cause: error }));
          console.error('FAIL combat API ' + (++completed) + '/' + combatApiSuites.length + ': ' + file);
        }
      }
    })
  ));
  failures.push(...stacks.filter(result => result.status === 'rejected').map(result => result.reason));
  if (failures.length) throw new AggregateError(failures, failures.length + ' combat API suites or stacks failed');
  if (completed !== combatApiSuites.length) throw new Error('Combat API suite count mismatch');
  console.log('Combat API gate: ' + completed + '/' + combatApiSuites.length + ' passed');
}
