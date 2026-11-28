import { execFileSync } from 'node:child_process';
import { constants } from 'node:fs';
import { access, copyFile, cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const app = join(root, 'app');
const requireFromApp = createRequire(join(app, 'package.json'));
const sharedNode = 'E:/Claudework/.shared-tools/nodejs/22.12.0/node-v22.12.0-win-x64/node.exe';
const node = resolve(process.env.DND_PACKAGING_NODE ?? (await access(sharedNode, constants.R_OK).then(() => true, () => false) ? sharedNode : process.execPath));
const exec = (program, args, cwd = root, env = {}) => execFileSync(program, args, {
  cwd, env: { ...process.env, ...env }, stdio: 'inherit', windowsHide: true,
});
const profile = execFileSync(node, ['-p', 'JSON.stringify({os:process.platform,arch:process.arch,version:process.versions.node})'], { encoding: 'utf8', windowsHide: true });
const { os, arch, version } = JSON.parse(profile);
const [major, minor] = version.split('.').map(Number);
if (os !== 'win32' || arch !== 'x64' || major < 22 || major >= 25 || (major === 22 && minor < 12)) {
  throw new Error('Set DND_PACKAGING_NODE to a supported Windows x64 Node.js executable (22.12 through 24).');
}

const scratch = await mkdtemp(join(tmpdir(), 'dnd-portable-build-'));
const payload = join(scratch, 'payload');
const dest = join(root, 'release');
const licenses = join(payload, 'licenses');
const launcher = join(scratch, 'launcher');
const sql = dirname(requireFromApp.resolve('sql.js'));

try {
  await Promise.all([
    mkdir(join(payload, 'app', 'schema'), { recursive: true }),
    mkdir(join(payload, 'app', 'server'), { recursive: true }),
    mkdir(licenses, { recursive: true }), mkdir(launcher, { recursive: true }), mkdir(dest, { recursive: true }),
  ]);
  exec(node, ['../app/node_modules/typescript/bin/tsc', '-p', './tsconfig.json', '--noEmit'], join(root, 'v4-app'));
  exec(node, ['./node_modules/typescript/bin/tsc', '-p', 'server/tsconfig.json', '--noEmit'], app);
  exec(node, ['../app/node_modules/vite/bin/vite.js', 'build', '--configLoader', 'native', '--config', './vite.config.mjs', '--outDir', join(payload, 'web')], join(root, 'v4-app'), { DND_PORTABLE_BUILD: '1' });

  const requireFromTsx = createRequire(requireFromApp.resolve('tsx/package.json'));
  const esbuild = requireFromTsx('esbuild');
  const { metafile } = await esbuild.build({
    absWorkingDir: app, entryPoints: ['server/index.ts'], outfile: join(payload, 'app', 'server', 'index.cjs'),
    platform: 'node', target: 'node22', format: 'cjs', bundle: true, minify: true, metafile: true,
    legalComments: 'linked', define: { 'import.meta.url': 'portableEntryUrl' },
    banner: { js: "const portableEntryUrl = require('node:url').pathToFileURL(__filename).href;" },
  });
  await Promise.all([
    copyFile(node, join(payload, 'node.exe')),
    copyFile(join(dirname(node), 'LICENSE'), join(licenses, 'Node.js.txt')),
    copyFile(join(root, 'data', 'generated', 'dnd5e.db'), join(payload, 'dnd5e.db')),
    copyFile(join(app, 'schema', 'characters_schema.sql'), join(payload, 'app', 'schema', 'characters_schema.sql')),
    copyFile(join(sql, 'sql-wasm.wasm'), join(payload, 'app', 'server', 'sql-wasm.wasm')),
    copyFile(join(payload, 'web', '.vite', 'license.md'), join(licenses, 'frontend.md')),
    copyFile(join(root, 'data', 'external', '5e-database-2014', 'ATTRIBUTION.md'), join(licenses, 'rules.md')),
    cp(join(root, 'scripts', 'windows-portable'), launcher, { recursive: true }),
  ]);

  const packages = new Set();
  for (const input of Object.keys(metafile.inputs)) {
    const parts = resolve(app, input).replaceAll('\\', '/').split('/node_modules/');
    if (parts.length < 2) continue;
    const segments = parts.at(-1).split('/');
    packages.add(resolve(app, [...parts.slice(0, -1), segments.slice(0, segments[0].startsWith('@') ? 2 : 1).join('/')].join('/node_modules/')));
  }
  for (const directory of [...packages].sort()) {
    const { name, version: number } = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
    for (const file of await readdir(directory)) {
      if (/^(?:licen[sc]e|copying)(?:$|\.)/i.test(file)) await copyFile(join(directory, file), join(licenses, `${name.replaceAll('/', '-')}-${number}-${file}`));
    }
  }

  exec('tar.exe', ['-a', '-cf', join(launcher, 'payload.zip'), '-C', payload, 'node.exe', 'app', 'web', 'dnd5e.db', 'licenses']);
  const temporaryExe = join(launcher, 'DND-RoleSheet-V4-Portable-win-x64.exe');
  exec('go', ['build', '-trimpath', '-ldflags', '-s -w -H=windowsgui', '-o', temporaryExe, 'main.go'], launcher, { GOOS: 'windows', GOARCH: 'amd64', CGO_ENABLED: '0', GOTOOLCHAIN: 'local' });
  const finalExe = join(dest, basename(temporaryExe));
  const pending = join(dest, `.${basename(temporaryExe)}.${process.pid}.tmp`);
  await copyFile(temporaryExe, pending, constants.COPYFILE_EXCL);
  try { await rename(pending, finalExe); } finally { await rm(pending, { force: true }); }
  console.log(finalExe);
} finally {
  await rm(scratch, { recursive: true, force: true, maxRetries: 4 });
}
