import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('..', import.meta.url));
const flutterProject = resolve(app, '../flutter-prototype');
const sdk = resolve(process.env.DND_FLUTTER_SDK ?? 'E:/Claudework/.shared-tools/flutter/3.41.9-source');
const flutterCache = join(sdk, 'bin', 'cache');
const dart = join(flutterCache, 'dart-sdk', 'bin', 'dart.exe');
const flutterTool = join(flutterCache, 'flutter_tools.snapshot');
const fixtureTests = [
  ['desktop-proficiency', 'PROFICIENCY'],
  ['desktop-ability-checks', 'ABILITY', 'SAVE'],
  ['desktop-cleric-domains', 'GUIDED'],
  ['desktop-combat-tools', 'TOOLS'],
  ['desktop-infusions', 'INFUSIONS'],
  ['desktop-inventory-spellbook', 'INVENTORY'],
  ['desktop-ranger', 'RANGER'],
  ['desktop-rest', 'REST'],
  ['desktop-rituals', 'RITUAL'],
  ['desktop-wild-shape', 'SHAPE_ACTION'],
  ['spell-damage-coverage', 'SPELL'],
];

async function run(command, args, cwd, env) {
  const child = spawn(command, args, { cwd, env, stdio: 'inherit', windowsHide: true });
  const [code, signal] = await once(child, 'exit');
  if (code !== 0) throw new Error(`${command} ${args.join(' ')} exited with ${code ?? signal}`);
}

const directory = await mkdtemp(join(tmpdir(), 'dnd-flutter-verify-'));
const rules = join(directory, 'rules');
const env = { ...process.env, FLUTTER_ROOT: sdk, DND_FLUTTER_RULES_DIR: rules };
const pubCache = resolve(sdk, '../pub-cache');
if (!env.PUB_CACHE && (await stat(pubCache).catch(() => null))?.isDirectory()) env.PUB_CACHE = pubCache;

try {
  const testArgs = ['--import', './tests/node-user-shim.mjs', '--import', 'tsx'];
  for (const [testFile, ...fixtures] of fixtureTests) {
    for (const fixture of fixtures) env[`DND_FLUTTER_${fixture}_FIXTURE`] = join(directory, `${fixture}.json`);
    await run(process.execPath, [...testArgs, `tests/${testFile}.test.ts`], app, env);
    for (const fixture of fixtures) {
      const file = env[`DND_FLUTTER_${fixture}_FIXTURE`];
      if (!(await stat(file)).size) throw new Error(`Missing populated fixture: ${file}`);
    }
  }
  for (const file of ['desktop-sorcerer-learning', 'desktop-sorcery-spells']) {
    await run(process.execPath, [...testArgs, `tests/${file}.test.ts`], app, env);
  }
  await run(process.execPath, ['tools/package_rules.mjs', rules], flutterProject, env);
  await run(process.env.PYTHON ?? 'python', ['tools/prepare_assets.py'], flutterProject, env);
  await run(dart, [flutterTool, '--suppress-analytics', 'pub', 'get', '--offline'], flutterProject, env);
  await run(dart, [flutterTool, '--suppress-analytics', 'test', '--no-pub', '--reporter', 'expanded'], flutterProject, env);
} finally {
  await rm(directory, { recursive: true, force: true });
}
