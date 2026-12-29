// The rules of `runes lint` that need types, with both programs that have them. Build runes.cli.main into out/runes
// first, and run `npm ci --prefix tests/lint --ignore-scripts`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const project = join(import.meta.dirname, 'lint/typed');
const packages = join(import.meta.dirname, 'lint/node_modules');
const EXPECTED = [
  'Page.svelte 9:39 no-floating-promises',
  'Page.svelte 9:47 await-thenable',
  'Page.svelte 11:3 no-floating-promises',
  'Page.svelte 15:6 no-misused-promises',
  'Page.svelte 20:29 no-unnecessary-condition',
  'Page.svelte 21:26 no-floating-promises',
  'Page.svelte 22:6 no-misused-promises',
  'Page.svelte 22:6 no-unnecessary-condition',
  'Stores.svelte 17:35 svelte/require-store-reactive-access',
  'Stores.svelte 17:6 no-unnecessary-condition',
  'Stores.svelte 17:6 svelte/require-store-reactive-access',
  'Stores.svelte 18:64 svelte/require-store-reactive-access',
  'Stores.svelte 8:5 svelte/require-event-prefix',
  'state.svelte.ts 3:1 no-floating-promises',
];

function lint(...names) {
  const modules = join(project, 'node_modules');
  rmSync(modules, { recursive: true, force: true });
  mkdirSync(modules);
  for (const name of ['svelte', ...names]) symlinkSync(join(packages, name), join(modules, name), 'junction');
  const { stdout, stderr, status } = spawnSync(join(root, 'out/runes'), ['lint', '--format', 'json', 'src'], { cwd: project, encoding: 'utf8' });
  rmSync(modules, { recursive: true });
  return { stdout, stderr, status };
}

for (const name of ['oxlint-tsgolint', 'tsrs']) {
  const { stdout, stderr, status } = lint(name);
  assert.equal(stderr, '', name);
  const found = JSON.parse(stdout).flatMap((file) => file.messages.map((m) => `${file.filePath.split(/[\\/]/).at(-1)} ${m.line}:${m.column} ${m.ruleId.replace('@typescript-eslint/', '')}`));
  assert.deepEqual(found.sort(), EXPECTED.toSorted(), name);
  assert.equal(status, 1);
  console.log(`${name}: ${found.length} findings, as expected`);
}

// Without either, it says what to install instead of finding nothing. In a folder of its own, as those above it count.
const alone = mkdtempSync(join(tmpdir(), 'runes-lint-'));
cpSync(project, alone, { recursive: true });
const { stderr, status } = spawnSync(join(root, 'out/runes'), ['lint', 'src'], { cwd: alone, encoding: 'utf8' });

// Vite makes a tsconfig that only names others.
renameSync(join(alone, 'tsconfig.json'), join(alone, 'tsconfig.app.json'));
writeFileSync(join(alone, 'tsconfig.node.json'), '{ "include": ["vite.config.ts"] }');
writeFileSync(join(alone, 'tsconfig.json'), '{ "files": [], "references": [{ "path": "./tsconfig.node.json" }, { "path": "./tsconfig.app.json" }] }');
mkdirSync(join(alone, 'node_modules'));
for (const name of ['svelte', 'oxlint-tsgolint']) symlinkSync(join(packages, name), join(alone, 'node_modules', name), 'junction');
const referenced = spawnSync(join(root, 'out/runes'), ['lint', '--format', 'json', 'src'], { cwd: alone, encoding: 'utf8' });
rmSync(alone, { recursive: true });
assert.equal(referenced.stderr, '');
assert.equal(JSON.parse(referenced.stdout).flatMap((file) => file.messages).length, EXPECTED.length);
assert.match(stderr, /npm install --save-dev oxlint-tsgolint/);
assert.equal(status, 2);
