import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(TESTS_DIR, '..');
const NODE_SHIM = pathToFileURL(join(TESTS_DIR, 'node-user-shim.mjs')).href;

function start(command, args, options = {}) {
  return spawn(command, args, {
    cwd: APP_DIR,
    env: { ...process.env, ...options.env },
    stdio: options.stdio ?? 'inherit',
    windowsHide: true,
  });
}

function hasExited(child) {
  return child.exitCode !== null || child.signalCode !== null;
}

async function waitForUrl(url, child, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (hasExited(child)) {
      throw new Error(
        `Service exited before ${url} became ready `
        + `(code ${child.exitCode}, signal ${child.signalCode})`,
      );
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The service is still starting.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function stop(child) {
  if (!child || hasExited(child)) return;
  const gracefulExit = once(child, 'exit');
  child.kill('SIGTERM');
  await Promise.race([
    gracefulExit,
    new Promise((resolvePromise) => setTimeout(resolvePromise, 5_000)),
  ]);
  if (!hasExited(child)) {
    const forcedExit = once(child, 'exit');
    child.kill('SIGKILL');
    await forcedExit;
  }
}

export async function run(command, args, env = {}) {
  const child = start(command, args, { env });
  const [code, signal] = await Promise.race([
    once(child, 'exit'),
    once(child, 'error').then(([error]) => { throw error; }),
  ]);
  if (code !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} exited with code ${code} and signal ${signal}`,
    );
  }
}

export async function withLocalStack({ ui = false, seed } = {}, callback) {
  const apiPort = Number(process.env.TEST_API_PORT ?? 3101);
  const uiPort = Number(process.env.TEST_UI_PORT ?? 5174);
  const scratch = await mkdtemp(join(tmpdir(), 'dnd5e-test-'));
  const apiBase = `http://127.0.0.1:${apiPort}/api`;
  const uiBase = `http://127.0.0.1:${uiPort}`;
  let api;
  let vite;

  try {
    if (seed) await seed(join(scratch, 'characters.db'));
    api = start(process.execPath, [
      '--import', NODE_SHIM,
      '--import', 'tsx',
      'server/index.ts',
    ], {
      env: {
        PORT: String(apiPort),
        CHARACTERS_DB_PATH: join(scratch, 'characters.db'),
      },
    });
    await waitForUrl(`${apiBase}/health`, api);

    if (ui) {
      vite = start(process.execPath, [
        '--import', NODE_SHIM,
        'node_modules/vite/bin/vite.js',
        '--host', '127.0.0.1',
        '--port', String(uiPort),
        '--strictPort',
      ], {
        env: { VITE_API_TARGET: `http://127.0.0.1:${apiPort}` },
      });
      await waitForUrl(uiBase, vite);
    }

    await callback({ apiBase, uiBase, nodeShim: NODE_SHIM });
  } finally {
    await stop(vite);
    await stop(api);
    await rm(scratch, { recursive: true, force: true });
  }
}
