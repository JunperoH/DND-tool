import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const app = join(root, 'app');
const source = join(root, 'flutter-prototype', 'dice');
const output = resolve(process.argv[2]);
const fromApp = createRequire(join(app, 'package.json'));
const diceEntry = fromApp.resolve('@3d-dice/dice-box-threejs');
const fromDice = createRequire(diceEntry);
const { build } = createRequire(fromApp.resolve('tsx/package.json'))('esbuild');
const licenses = join(output, 'licenses');
await mkdir(licenses, { recursive: true });
await build({
  absWorkingDir: app,
  entryPoints: [join(source, 'tray.mjs')],
  outfile: join(output, 'tray.js'),
  nodePaths: [join(app, 'node_modules')],
  platform: 'browser',
  format: 'iife',
  target: 'chrome100',
  bundle: true,
  minify: true,
  legalComments: 'eof',
});
await Promise.all([
  ...['index.html', 'tray.css'].map(file => copyFile(join(source, file), join(output, file))),
  ...[
    ['Dice Box Three.js', diceEntry],
    ['Three.js', fromDice.resolve('three')],
    ['Cannon ES', fromDice.resolve('cannon-es')],
  ].map(([name, entry]) => copyFile(join(dirname(entry), '..', 'LICENSE'), join(licenses, `${name}.txt`))),
]);
