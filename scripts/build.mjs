import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

const meta = (await readFile(path.join(root, 'src/userscript.meta.js'), 'utf8'))
  .replaceAll('__VERSION__', pkg.version)
  .trimEnd();

const outfile = path.join(root, 'dist', 'google-photos-gcj-fix.user.js');
await mkdir(path.dirname(outfile), { recursive: true });

await build({
  absWorkingDir: root,
  entryPoints: ['src/main.js'],
  outfile,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  charset: 'utf8',
  legalComments: 'none',
  banner: { js: meta },
  logLevel: 'warning',
});

const output = await readFile(outfile, 'utf8');
if (!output.startsWith('// ==UserScript==')) {
  throw new Error('Build check failed: userscript metadata block must be the first thing in the bundle');
}
if (output.includes('__VERSION__')) {
  throw new Error('Build check failed: unreplaced __VERSION__ placeholder');
}

console.log(
  `Built ${path.relative(root, outfile).replaceAll('\\', '/')} (v${pkg.version}, ${Buffer.byteLength(output)} bytes)`,
);
