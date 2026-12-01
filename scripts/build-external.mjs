// Copies the standalone server build into its own folder, so it runs without the
// source tree:  node <target>/server.js
//
//   npm run build:external                  -> <repo>/output (git-ignored)
//   npm run build:external -- ../astra-out  -> any other folder
//
// Only the standalone server, .next/static and public/ are copied. The script
// never deletes anything: if the target already exists it stops and copies nothing.
import { cpSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolve(process.cwd(), process.argv[2] ?? join(root, 'output'));

const standalone = join(root, '.next', 'standalone');
const staticDir = join(root, '.next', 'static');
for (const required of [join(standalone, 'server.js'), staticDir]) {
  if (!existsSync(required)) {
    console.error(`Missing ${required}. Run "npm run build" first (next.config.ts sets output: 'standalone').`);
    process.exit(1);
  }
}
if (existsSync(target)) {
  console.error(`${target} already exists. Nothing was copied. Remove it yourself or pass another folder.`);
  process.exit(1);
}

const copy = (from, to) => cpSync(from, to, { recursive: true, errorOnExist: true, force: false });
copy(standalone, target);
copy(staticDir, join(target, '.next', 'static'));
if (existsSync(join(root, 'public'))) copy(join(root, 'public'), join(target, 'public'));

console.log(`Standalone build copied to ${target}`);
console.log(`Start it with: node ${join(target, 'server.js')}`);
