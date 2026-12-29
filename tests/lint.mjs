// `runes lint` against ESLint with eslint-plugin-svelte. Build runes.cli.main into out/runes first, and run
// `npm ci --prefix tests/lint --ignore-scripts`.
// node tests/lint.mjs                 every test case of eslint-plugin-svelte
// node tests/lint.mjs --rule NAME     those of one rule, with what differs
// node tests/lint.mjs --known N       fails unless exactly N cases differ
// ESLint's answers are kept in out/lint, until a version changes.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { cases, plain } from './lint/fixtures.mjs';

const root = join(import.meta.dirname, '..');
const out = join(root, 'out/lint');
const versions = JSON.parse(readFileSync(join(import.meta.dirname, 'lint/package.json'), 'utf8')).dependencies;
const version = versions['eslint-plugin-svelte'];
const wanted = process.argv.includes('--rule') ? process.argv[process.argv.indexOf('--rule') + 1] : undefined;
const run = promisify(execFile);
mkdirSync(out, { recursive: true });

const checkout = join(out, `eslint-plugin-svelte-${version}`);
if (!existsSync(checkout)) {
  execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', `eslint-plugin-svelte@${version}`, 'https://github.com/sveltejs/eslint-plugin-svelte', checkout]);
  symlinkSync(join(import.meta.dirname, 'lint/node_modules'), join(checkout, 'packages/eslint-plugin-svelte/node_modules'), 'junction');
}

// Upstream has the cases of this rule in its test instead of in files.
const inline = readFileSync(join(checkout, 'packages/eslint-plugin-svelte/tests/src/rules/comment-directive.ts'), 'utf8');
const directives = join(checkout, 'packages/eslint-plugin-svelte/tests/fixtures/rules/comment-directive/valid');
inline.split("describe('reportUnusedDisableDirectives'").forEach((text, reports) => {
  const folder = join(directives, reports ? 'reports-unused' : 'plain');
  mkdirSync(folder, { recursive: true });
  const rules = { 'svelte/no-at-html-tags': 'error', ...(reports && { 'svelte/no-at-debug-tags': 'error' }) };
  writeFileSync(join(folder, '_config.json'), JSON.stringify({ options: reports ? [{ reportUnusedDisableDirectives: true }] : [], rules, processor: 'svelte/svelte' }));
  [...text.matchAll(/const code = `([^`]*)`/g)].forEach(([, code], i) => writeFileSync(join(folder, `${String(i).padStart(2, '0')}-input.svelte`), code));
});

// What ESLint says
const key = JSON.stringify([versions, readFileSync(join(import.meta.dirname, 'lint/fixtures.mjs'), 'utf8')]);
const answers = join(out, 'fixtures.json');
let saved = existsSync(answers) ? JSON.parse(readFileSync(answers, 'utf8')) : {};
if (saved.key !== key) {
  const parts = cpus().length;
  const files = await Promise.all(Array.from({ length: parts }, async (_, part) => {
    const file = join(out, `fixtures-${part}.json`);
    await run(process.execPath, [join(import.meta.dirname, 'lint/fixtures.mjs'), checkout, String(part), String(parts), file], { maxBuffer: 1e9 });
    const found = JSON.parse(readFileSync(file, 'utf8'));
    rmSync(file);
    return found;
  }));
  saved = { key, results: Object.fromEntries(files.flat().map((r) => [r.name, r])) };
  writeFileSync(answers, JSON.stringify(saved));
}

// What we say
const fixtures = join(checkout, 'packages/eslint-plugin-svelte/tests/fixtures/rules');
const all = cases(checkout).filter((c) => !saved.results[c.name].skipped && (!wanted || c.rule === wanted));
const escape = (path) => path.replace(/[[\]{}*?\\]/g, '\\$&');
// The settings can differ from case to case, so cases with the same ones run together.
const settingsOf = (c) => {
  const options = c.config.languageOptions?.parserOptions;
  const given = options?.svelteConfig;
  const asked = given?.compilerOptions?.runes;
  const runes = options?.svelteFeatures?.runes ?? (typeof asked === 'function' ? asked({ filename: c.file }) : asked);
  return { ...c.config.settings, svelte: { ...(given?.warningFilter && { warningFilter: `${given.warningFilter}` }), ...(given?.kit && { kit: given.kit }), compilerOptions: { ...given?.compilerOptions, runes: runes ?? undefined }, ...c.config.settings?.svelte } };
};
const groups = Map.groupBy(all, (c) => JSON.stringify(settingsOf(c)));
// Upstream takes its own folder for one with SvelteKit 2.
const withKit = (settings) => ({ ...settings, svelte: { ...settings.svelte, kit: { version: 2, ...settings.svelte?.kit } } });
const ours = new Map();
// TypeScript 7 doesn't have ES5 any more.
const tsconfig = join(fixtures, 'tsconfig.json');
writeFileSync(tsconfig, readFileSync(tsconfig, 'utf8').replace('"es5"', '"es2022"'));
// With this rule on, others ask about types too, as they do in ESLint as soon as it has them.
// Here the repair of this rule is a suggestion, because the code does something else after it.
const asked = (m) => (m.ruleId === 'svelte/require-store-reactive-access' && !m.fix && m.suggestions ? { ...m, fix: m.suggestions[0].fix, suggestions: undefined } : m);
const starts = '@typescript-eslint/await-thenable';
let unknown = new Set();
await Promise.all([...groups].map(async ([settings, group], i) => {
  const config = join(fixtures, `runes-lint-${i}.json`);
  writeFileSync(config, JSON.stringify({ reportUnusedDisableDirectives: 'off', settings: withKit(JSON.parse(settings)), overrides: group.map((c) => ({ files: [escape(c.name)], rules: { ...c.config.rules, [`svelte/${c.rule}`]: ['error', ...(c.config.options ?? [])], ...(/^(require-store-reactive|no-navigation-without-resolve)/.test(c.rule) && { [starts]: 'error' }) } })) }));
  const { stdout, stderr } = await run(join(root, 'out/runes'), ['lint', '--config', config, '--format', 'json', ...group.map((c) => c.file)], { maxBuffer: 1e9 }).catch((error) => error);
  rmSync(config);
  if (!stdout) throw new Error(stderr);
  for (const name of stderr.match(/checks them: (.*)/)?.[1].split(', ') ?? []) unknown.add(name);
  for (const file of JSON.parse(stdout)) ours.set(file.filePath, file.messages.filter((m) => m.ruleId !== starts).map(asked).map(plain));
}));

const sorted = (list) => list.map((m) => JSON.stringify(m)).sort();
// What is in one list and not in the other, where the same line can be there twice.
const without = (some, others) => {
  const rest = [...others];
  return some.filter((line) => { const at = rest.indexOf(line); if (at < 0) return true; rest.splice(at, 1); return false; });
};
// Differences on purpose, each with a reason.
const known = new Set(JSON.parse(readFileSync(join(import.meta.dirname, 'lint/differences.json'), 'utf8')).flatMap((d) => d.cases));
let named = 0;
const table = new Map();
for (const c of all) {
  if (unknown.has(`svelte/${c.rule}`)) continue;
  const row = table.get(c.rule) ?? table.set(c.rule, { same: 0, different: 0 }).get(c.rule);
  const expected = sorted(saved.results[c.name].messages);
  const actual = sorted(ours.get(c.file) ?? []);
  if (JSON.stringify(expected) === JSON.stringify(actual)) { row.same++; if (known.has(c.name)) console.log(`${c.name} is the same now, so take it out of differences.json`); continue; }
  if (known.has(c.name)) { named++; continue; }
  row.different++;
  if (!wanted && !process.argv.includes('--all')) continue;
  console.log(`\n${c.name} ${JSON.stringify(c.config.options ?? [])}`);
  for (const line of without(expected, actual).slice(0, 5)) console.log(`  - ${line}`);
  for (const line of without(actual, expected).slice(0, 5)) console.log(`  + ${line}`);
}
let same = 0, different = 0;
for (const [rule, row] of table) {
  same += row.same;
  different += row.different;
  if (row.different) console.log(`DIFFERENT: ${rule}, ${row.different} of ${row.same + row.different}`);
}
console.log(`${table.size} rules, ${same} cases are the same, ${different} differ, and ${named} on purpose. ${unknown.size} rules are missing`);
// More that differ is a mistake, and fewer means that the number is out of date.
const expected = process.argv.includes('--known') ? Number(process.argv[process.argv.indexOf('--known') + 1]) : 0;
if (different !== expected) process.exitCode = 1;
