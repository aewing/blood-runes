// The command `runes lint` itself: repairs that the compiler doesn't take, what it does to files, and configs with mistakes.
// Build runes.cli.main into out/runes first. node tests/lint-command.mjs
import { spawnSync } from 'node:child_process';
import { chmodSync, linkSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const folder = join(root, 'out/lint/command');
let failed = false;
function check(name, actual, expected) {
  const is_right = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${is_right ? 'right' : 'WRONG'}: ${name}`);
  if (is_right) return;
  failed = true;
  console.log(`  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`);
}
function start(files) {
  rmSync(folder, { recursive: true, force: true });
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), typeof text === 'string' ? text : JSON.stringify(text));
  }
}
const run = (...more) => spawnSync(join(root, 'out/runes'), ['lint', ...more], { cwd: folder, encoding: 'utf8' });
const read = (name) => readFileSync(join(folder, name), 'utf8');
const rules = (...names) => ({ rules: Object.fromEntries(names.map((name) => [name, 'error'])) });
const found = (...more) => JSON.parse(run('-f', 'json', ...more).stdout || '[]').flatMap((file) => file.messages.map((m) => m.ruleId));

// A repair that would break the code isn't made, and the others are.
const props = '<script>\n\tlet { a, b, c } = $props();\n</script>\n';
for (const [rule, text, expected = text] of [
  ['svelte/prefer-class-directive', `${props}<p class="{b ? 'on' : ''}" class:on={a}></p>\n`],
  ['svelte/shorthand-attribute', `${props}<p b={/* c */ b} c={c}></p>\n`, `${props}<p b={/* c */ b} {c}></p>\n`],
  ['svelte/no-at-const-tags', `${props}{#if a}{@const x = b /* k */}{x}{/if}\n`],
  ['svelte/no-at-const-tags', `${props}{#if a}{@const x = (b, 1)}{x}{/if}\n`],
  ['svelte/first-attribute-linebreak', '<div // c\n id="x"></div>\n'],
  ['svelte/no-useless-mustaches', '<p>{"&amp;"}{"a"}</p>\n', '<p>{"&amp;"}a</p>\n'],
  ['svelte/no-useless-mustaches', '<svelte:element this={"p"}></svelte:element>\n'],
  ['svelte/prefer-const', '<script>\n\tlet className = "a";\n\texport { className as class };\n</script>\n<p class={className}></p>\n'],
  ['svelte/require-store-reactive-access', '<script>\n\timport { writable } from "svelte/store";\n\tconst a = writable(1);\n</script>\n<p>{a}</p>\n'],
]) {
  start({ 'A.svelte': text, 'runes-lint.json': rules(rule) });
  run('--fix', '.');
  check(`${rule} --fix on ${JSON.stringify(text.replace(props, '')).slice(0, 60)}`, read('A.svelte'), expected);
}

// Files
const late = '<script>\n\tvar x = () => { var y = 1; return y; };\n</script>\n{x()}\n';
const repaired = late.replace('var y', 'let y');
start({ 'A.svelte': late, 'B.svelte': late, 'C.svelte': late, 'real/D.svelte': late, 'runes-lint.json': rules('no-var') });
if (process.platform !== 'win32') {
  chmodSync(join(folder, 'A.svelte'), 0o640);
  linkSync(join(folder, 'B.svelte'), join(folder, 'B.txt'));
  chmodSync(join(folder, 'C.svelte'), 0o444);
  symlinkSync('real/D.svelte', join(folder, 'D.svelte'));
  const { status, stderr } = run('--fix', 'A.svelte', 'B.svelte', 'C.svelte', 'D.svelte');
  check('a file keeps its mode', [read('A.svelte'), statSync(join(folder, 'A.svelte')).mode & 0o777], [repaired, 0o640]);
  check('two names of a file stay one file', [read('B.svelte'), read('B.txt')], [repaired, repaired]);
  check('a file that is read-only stays', [read('C.svelte'), status, /C\.svelte can't be read or written/.test(stderr)], [late, 2, true]);
  check('a link stays one', read('real/D.svelte'), repaired);
}
start({ 'A.svelte': '<script>\n\tvar x = () => { var y = !!(x ? 1 : 2) ? 1 : 2; return y; };\n</script>\n', 'runes-lint.json': { rules: { 'no-var': 'warn', 'no-extra-boolean-cast': 'error' } } });
run('--fix', '--quiet', '.');
check('--quiet only repairs errors', [read('A.svelte').includes('var y'), read('A.svelte').includes('!!')], [true, false]);

// Each file has the config that is nearest to it.
start({ 'A.svelte': '{@debug}\n{@html 1}\n', 'sub/B.svelte': '{@debug}\n{@html 1}\n', 'runes-lint.json': rules('svelte/no-at-debug-tags'), 'sub/runes-lint.json': rules('svelte/no-at-html-tags') });
check('configs in folders', found('.'), ['svelte/no-at-debug-tags', 'svelte/no-at-html-tags']);
check('a config that is named is for all', found('-c', 'sub/runes-lint.json', '.'), ['svelte/no-at-html-tags', 'svelte/no-at-html-tags']);

// Nothing in a config is overlooked.
const debug = { 'svelte/no-at-debug-tags': 'error' };
for (const [name, config, expected] of [
  ['a key that nobody knows', { rule: {} }, 'the config has no `rule`'],
  ['excludedFiles', { overrides: [{ files: ['*'], excludedFiles: ['a'] }] }, '`overrides` has no `excludedFiles`. It is called `ignores` here'],
  ['extends in overrides', { overrides: [{ files: ['*'], extends: 'recommended' }] }, '`overrides` has no `extends`. Only the config itself can have it'],
  ['an option that nobody knows', { rules: { 'svelte/no-reactive-reassign': ['error', { prop: false }] } }, 'the options of svelte/no-reactive-reassign: it has no option `prop`, only props'],
  ['a value of the wrong kind', { rules: { 'svelte/no-reactive-reassign': ['error', { props: 1 }] } }, '`props` must be true or false, not 1'],
  ['a value that is no choice', { rules: { 'svelte/html-self-closing': ['error', { svg: 'x' }] } }, '`svg` must be "never" or "always" or "ignore", not "x"'],
  ['options for a rule without', { rules: { 'no-debugger': ['error', 1] } }, 'the options of no-debugger: it takes no options'],
  ['a wrong level', { rules: { 'no-debugger': 'yes' } }, 'a level is "off", "warn" or "error", not "yes"'],
]) {
  start({ 'A.svelte': '{@debug}\n', 'runes-lint.json': config });
  const { status, stderr } = run('.');
  check(name, [status, stderr.includes(expected) || stderr], [2, true]);
}
start({ 'A.svelte': '{@debug}\n', 'b/B.svelte': '{@debug}\n', 'b/[id]/C.svelte': '{@debug}\n', 'runes-lint.json': { overrides: [{ files: ['./**/*.svelte'], ignores: ['b/\\[id\\]/**'], rules: debug }], ignores: ['./A.svelte'] } });
check('patterns with ./, and ignores in overrides', JSON.parse(run('-f', 'json', '.').stdout).map((file) => file.messages.length), [1, 0]);
start({ 'x.svelte.js': "/* eslint nope: 'error', no-debugger: 'yes', no-empty: ['error', { allow: true }] */\n/* eslint no-var: ['error'], no-empty: ['error', { allowEmptyCatch: true }] */\nvar a;\n", 'runes-lint.json': {} });
const comments = run('-f', 'json', '.');
check('rules in comments', [JSON.parse(comments.stdout)[0].messages.map((m) => m.message), /The rule nope doesn't exist here/.test(comments.stderr)], [['This comment doesn\'t set no-debugger: a level is "off", "warn" or "error", not "yes"', "This comment doesn't set no-empty: it has no option `allow`, only allowEmptyCatch", 'Unexpected var, use let or const instead.'], true]);

// More elements inside of each other than anybody writes
const deep = 12000;
start({ 'A.svelte': `${'<div>'.repeat(deep)}${'</div>'.repeat(deep)}`, 'x.svelte.js': `export const a = ${'['.repeat(deep)}${']'.repeat(deep)};`, 'runes-lint.json': rules('svelte/no-at-debug-tags') });
check('a component that is nested too deeply', [run('.').signal, JSON.parse(run('-f', 'json', '.').stdout || '[]')[0]?.messages[0]?.message], [null, 'Parsing error: This is nested too deeply']);

process.exit(failed ? 1 : 0);
