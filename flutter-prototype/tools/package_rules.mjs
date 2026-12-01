import { copyFile, mkdir, readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const app = join(root, 'app');
const output = resolve(process.argv[2]);
const android = process.argv[3] === '--android';
const node = resolve(process.env.DND_PACKAGING_NODE ??
  'E:/Claudework/.shared-tools/nodejs/22.12.0/node-v22.12.0-win-x64/node.exe');
const fromApp = createRequire(join(app, 'package.json'));
const { build } = createRequire(fromApp.resolve('tsx/package.json'))('esbuild');
const licenses = join(output, 'licenses');
const server = join(output, 'app', 'server');
const schema = join(output, 'app', 'schema');
await Promise.all([server, schema, licenses].map(path => mkdir(path, { recursive: true })));
const { metafile } = await build({
  absWorkingDir: app, tsconfig: 'server/tsconfig.json',
  entryPoints: ['server/desktop.ts'], outfile: join(server, 'desktop.cjs'),
  platform: 'node', target: 'node22', format: 'cjs', bundle: true, minify: true, metafile: true,
  legalComments: 'linked', define: { 'import.meta.url': 'desktopEntryUrl' },
  banner: { js: "const desktopEntryUrl = require('node:url').pathToFileURL(__filename).href;" },
});
await Promise.all([
  ...(android ? [] : [
    copyFile(node, join(output, 'node.exe')),
    copyFile(join(dirname(node), 'LICENSE'), join(licenses, 'Node.js.txt')),
  ]),
  copyFile(join(root, 'data', 'generated', 'dnd5e.db'), join(output, 'dnd5e.db')),
  copyFile(join(app, 'schema', 'characters_schema.sql'), join(schema, 'characters_schema.sql')),
  copyFile(join(dirname(fromApp.resolve('sql.js')), 'sql-wasm.wasm'), join(server, 'sql-wasm.wasm')),
  copyFile(join(root, 'data', 'external', '5e-database-2014', 'ATTRIBUTION.md'), join(licenses, 'rules.md')),
]);
const packages = new Set();
for (const input of Object.keys(metafile.inputs)) {
  const parts = resolve(app, input).replaceAll('\\', '/').split('/node_modules/');
  if (parts.length < 2) continue;
  const path = parts.pop().split('/');
  const name = path.slice(0, path[0].startsWith('@') ? 2 : 1).join('/');
  packages.add(join(parts.join('/node_modules/'), 'node_modules', name));
}
for (const directory of packages) {
  const { name, version } = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
  for (const file of await readdir(directory)) {
    if (/^(?:licen[sc]e|copying)(?:$|\.)/i.test(file)) {
      await copyFile(join(directory, file), join(licenses, `${name.replaceAll('/', '-')}-${version}-${file}`));
    }
  }
}
