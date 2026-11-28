import { withLocalStack, run } from './local-test-stack.mjs';
import { combatUiSuites } from './combat-ui-suites.mjs';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export async function runCombatUi() {
  const workers = Number(process.env.COMBAT_UI_WORKERS ?? 3);
  if (!Number.isInteger(workers) || workers < 1 || workers > 3) {
    throw new Error('COMBAT_UI_WORKERS must be 1, 2 or 3');
  }
  const pythonPath = process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python';
  const python = process.env.PYTHON ?? (existsSync(resolve(pythonPath)) ? resolve(pythonPath) : 'python');
  const baseApiPort = Number(process.env.TEST_API_PORT ?? 3101);
  const baseUiPort = Number(process.env.TEST_UI_PORT ?? 5174);
  const failures = [];
  let completed = 0;
  // Every worker owns its processes, database, lock and scratch directory.
  // allSettled keeps cleanup running even if one stack fails to start.
  const stacks = await Promise.allSettled(Array.from({ length: workers }, (_, worker) =>
    withLocalStack({ ui: true, apiPort: baseApiPort + worker, uiPort: baseUiPort + worker }, async ({ apiBase, uiBase }) => {
      for (const file of combatUiSuites.filter((_, index) => index % workers === worker)) {
        try {
          console.log('RUN combat UI: ' + file);
          await run(python, [file], { API_BASE_URL: apiBase, UI_BASE_URL: uiBase, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' });
          console.log('PASS combat UI ' + (++completed) + '/' + combatUiSuites.length + ': ' + file);
        } catch (error) {
          failures.push(new Error(file + ': ' + error.message, { cause: error }));
          console.error('FAIL combat UI ' + (++completed) + '/' + combatUiSuites.length + ': ' + file);
        }
      }
    })
  ));
  failures.push(...stacks.filter(result => result.status === 'rejected').map(result => result.reason));
  if (failures.length) throw new AggregateError(failures, failures.length + ' combat browser suites or stacks failed');
  if (completed !== combatUiSuites.length) throw new Error('Combat browser suite count mismatch');
  console.log('Combat browser gate: ' + completed + '/' + combatUiSuites.length + ' passed');
}
