// `runes lint --init` takes over the config of ESLint: after it, both find the same in a small project.
// Build runes.cli.main into out/runes first.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');
const project = join(root, 'out/lint/init');
rmSync(project, { recursive: true, force: true });
const files = {
  'eslint.config.js': `
    import js from '@eslint/js';
    import globals from 'globals';
    import svelte from 'eslint-plugin-svelte';
    import ts from 'typescript-eslint';
    console.log('a config can print too');
    const own = { rules: { banana: { create: () => ({}) } } };
    export default [
      js.configs.recommended, ...ts.configs.recommended, ...svelte.configs['flat/recommended'],
      { languageOptions: { globals: { ...globals.browser, ...globals.node, NodeJS: true, counter: 'writable' } }, plugins: { own } },
      { files: ['**/*.svelte', '**/*.svelte.ts'], languageOptions: { parserOptions: { parser: ts.parser } } },
      { rules: {
        'own/banana': 'error', curly: 'error', 'no-undef': 'error', 'svelte/button-has-type': ['warn', { reset: false }],
        '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }], 'no-empty': ['error', { allowEmptyCatch: true }], 'svelte/no-at-html-tags': 'off',
      } },
      { files: ['src/admin/**'], rules: { 'svelte/no-at-html-tags': 'warn', 'no-empty': ['error', { allowEmptyCatch: false }], '@typescript-eslint/no-explicit-any': 'off' } },
      { files: ['src/routes/\\\\[id\\\\]/**'], rules: { 'svelte/no-at-html-tags': 'error' } },
      { ignores: ['src/generated/**'] },
    ];`,
  'package.json': '{ "type": "module" }',
  'src/App.svelte': '<script lang="ts">\n  let { html, _x }: { html: any; _x: NodeJS.Timeout } = $props();\n  counter = 1;\n  try { html() } catch {}\n  const f = (_a: string, b: number) => missing;\n</script>\n{@html html}<button type="reset">{_x}{typeof f}</button>\n',
  'src/state.svelte.ts': 'export let a = $state(1);\nif (a) {}\nvar b: any = 1;\n',
  'src/state.svelte.spec.ts': 'debugger;\n',
  'src/admin/Panel.svelte': '<script lang="ts">\n  let { html }: { html: any } = $props();\n  try { html() } catch {}\n</script>\n{@html html}\n',
  // A pattern without care would mean the folders `i` and `d`.
  'src/routes/[id]/Page.svelte': '{@html 1}\n',
  'src/routes/i/Page.svelte': '{@html 1}\n',
  'src/generated/Big.svelte': '{@html 1}<button>a</button>\n',
};
for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(project, path)), { recursive: true }); writeFileSync(join(project, path), text); }
symlinkSync(join(root, 'tests/lint/node_modules'), join(project, 'node_modules'));

const runes = (...args) => spawnSync(join(root, 'out/runes'), ['lint', ...args], { cwd: project, encoding: 'utf8' });
const said = runes('--init');
assert.equal(said.status, 0, said.stderr);
const config = JSON.parse(readFileSync(join(project, 'runes-lint.json'), 'utf8'));
assert.deepEqual(config, {
  extends: ['eslint:recommended', 'typescript-eslint:recommended', 'recommended'],
  globals: { NodeJS: 'writable', counter: 'writable' },
  ignores: ['src/generated/**'],
  rules: {
    '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    'no-empty': ['error', { allowEmptyCatch: true }],
    'svelte/button-has-type': ['warn', { reset: false }],
    'svelte/no-at-html-tags': 'off',
  },
  overrides: [{ files: ['src/admin/**'], rules: { '@typescript-eslint/no-explicit-any': 'off', 'no-empty': ['error', { allowEmptyCatch: false }], 'svelte/no-at-html-tags': 'warn' } }, { files: ['src/routes/\\[id\\]/**'], rules: { 'svelte/no-at-html-tags': 'error' } }, { files: ['**/*.ts'], rules: { 'no-undef': 'error' } }],
});
assert.match(said.stderr, /These 2 rules don't exist here[^]*\n {2}ESLint itself: curly\n {2}own: banana\n/);
assert.equal(runes('--init').status, 2, 'it never writes over a config');

const list = (json, known = () => true) => JSON.parse(json).flatMap((f) => f.messages.filter((m) => known(m.ruleId)).map((m) => `${relative(project, f.filePath)}:${m.line}:${m.column} ${m.severity} ${m.ruleId} ${m.message}`)).sort();
let eslint;
try { eslint = execFileSync(process.execPath, [join(root, 'tests/lint/node_modules/eslint/bin/eslint.js'), 'src', '--ext', '.svelte,.ts', '-f', 'json'], { cwd: project, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }); } catch ({ stdout }) { eslint = stdout; }
const expected = list(eslint.slice(eslint.indexOf('\n[')), (rule) => rule !== 'curly');
const actual = list(runes('src', '-f', 'json').stdout);
assert.deepEqual(actual, expected);
console.log(`runes lint --init: the config is right, and ${actual.length} findings are the same`);
