// `runes lint` against the test cases of ESLint's and typescript-eslint's own rules. Each case is a module here, and
// ESLint is asked what it says about it. Build runes.cli.main into out/runes first.
// node tests/lint-core.mjs [--rule NAME,NAME] [--all]
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { plain } from './lint/fixtures.mjs';

const root = join(import.meta.dirname, '..');
const out = join(root, 'out/lint');
const versions = JSON.parse(readFileSync(join(import.meta.dirname, 'lint/package.json'), 'utf8')).dependencies;
const run = promisify(execFile);
const wanted = process.argv.includes('--rule') ? process.argv[process.argv.indexOf('--rule') + 1].split(',') : undefined;
const checkout = (name, version, tag, url) => {
  const place = join(out, `${name}-${version}`);
  if (!existsSync(place)) execFileSync('git', ['clone', '-q', '--depth', '1', '--branch', tag, url, place]);
  return place;
};
mkdirSync(out, { recursive: true });
const eslint = checkout('eslint', versions.eslint, `v${versions.eslint}`, 'https://github.com/eslint/eslint');
const typed = checkout('typescript-eslint', versions['typescript-eslint'], `v${versions['typescript-eslint']}`, 'https://github.com/typescript-eslint/typescript-eslint');

const require = createRequire(join(import.meta.dirname, 'lint/x.js'));
const isOn = (level) => ![level].flat().includes('off') && [level].flat()[0] !== 0;
const recommended = [require('@eslint/js').configs.recommended, ...require('typescript-eslint').configs.recommended].flatMap((c) => Object.entries(c.rules ?? {}).filter(([, level]) => isOn(level)).map(([name]) => name));
// This one only runs here because it shares its code with a rule of ESLint.
const rules = [...new Set(recommended), 'svelte/prefer-const'];

// What ESLint says
const script = join(import.meta.dirname, 'lint/core-cases.mjs');
const key = createHash('sha256').update(readFileSync(script)).update(readFileSync(join(import.meta.dirname, 'lint/core-templates.mjs'))).update(JSON.stringify([versions, rules])).digest('hex');
const saved = join(out, 'core.json');
let answers = existsSync(saved) ? JSON.parse(readFileSync(saved, 'utf8')) : {};
if (answers.key !== key) {
  const parts = cpus().map((_, i, { length }) => rules.filter((_, at) => at % length === i));
  const found = await Promise.all(parts.map(async (part) => JSON.parse((await run(process.execPath, ['--no-warnings', script, eslint, typed, ...part], { maxBuffer: 1e9 })).stdout)));
  answers = { key, cases: Object.assign({}, ...found) };
  writeFileSync(saved, JSON.stringify(answers));
}

// Some cases are code that Svelte can't read, such as `using`. The error is right there.
const { compile, compileModule } = require('svelte/compiler');
const isRefused = ({ ts, code, component }) => { try { component ? compile(code, {}) : ts ? compile(`<script lang="ts">\n${code}\n</script>`, {}) : compileModule(code, { filename: 'x.svelte.js' }); return false; } catch (error) { return /^(js_parse_error|declaration_duplicate|dollar_\w+)$/.test(error.code); } };

// Differences on purpose in components
const known = [
  { rule: 'no-unused-vars', why: 'to take a name out of the template breaks it, so there is no suggestion', is: (missing, extra) => missing.every((m) => extra.includes(JSON.stringify({ ...JSON.parse(m), suggestions: [] }))) },
  { rule: 'no-unused-vars', why: 'a type parameter without the rest of it', is: (_, __, c) => c.code.includes('[K in keyof Q]') },
  { rule: /prefer-const$/, why: 'ESLint overlooks a write through `satisfies`, and its repair breaks the code', is: (_, extra, c) => !extra.length && c.code.includes('satisfies') },
  { rule: 'no-unassigned-vars', why: 'ESLint overlooks `bind:this={el as HTMLElement}`', is: (_, extra, c) => !extra.length && / as HTMLElement\}/.test(c.code) },
];
let named = 0;

// What we say
const names = rules.filter((rule) => (wanted ? wanted.includes(rule) : true));
const missing = [], rows = [];
async function compare(rule) {
  const cases = answers.cases[rule];
  const folder = join(out, 'core', rule.replace('/', '-'));
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const file = (c, i) => `${i}.svelte${c.component ? '' : c.ts ? '.ts' : '.js'}`;
  cases.forEach((c, i) => writeFileSync(join(folder, file(c, i)), c.code));
  writeFileSync(join(folder, 'runes-lint.json'), JSON.stringify({ env: [], reportUnusedDisableDirectives: 'off', overrides: cases.map((c, i) => ({ files: [file(c, i)], globals: c.globals, rules: { [rule]: ['error', ...c.options] } })) }));
  const { stdout, stderr } = await run(join(root, 'out/runes'), ['lint', '--format', 'json', '.'], { cwd: folder, maxBuffer: 1e9 }).catch((error) => error);
  if (/don't exist here/.test(stderr)) { missing.push(rule); return; }
  if (!stdout) throw new Error(`${rule}: ${stderr}`);
  const ours = new Map(JSON.parse(stdout).map((f) => [f.filePath.split(/[\\/]/).at(-1), f.messages.map(plain)]));
  const row = { rule, same: 0, refused: 0, wrong: [] };
  rows.push(row);
  const sorted = (list) => list.map((m) => JSON.stringify(m)).sort();
  cases.forEach((c, i) => {
    const expected = sorted(c.messages), actual = sorted(ours.get(file(c, i)) ?? []);
    if (JSON.stringify(expected) === JSON.stringify(actual)) row.same++;
    else if (actual.length === 1 && JSON.parse(actual[0]).rule === null && isRefused(c)) row.refused++;
    else {
      const missing = expected.filter((m) => !actual.includes(m)), extra = actual.filter((m) => !expected.includes(m));
      if (c.component && known.some((k) => (k.rule.test?.(rule) ?? k.rule === rule) && k.is(missing, extra, c))) named++;
      else row.wrong.push({ c, file: file(c, i), missing, extra });
    }
  });
}
const queue = [...names];
await Promise.all(cpus().map(async () => { while (queue.length) await compare(queue.shift()); }));

for (const { rule, wrong, same } of rows.sort((a, b) => a.rule.localeCompare(b.rule))) {
  for (const { c, file, missing, extra } of process.argv.includes('--all') || wanted ? wrong : wrong.slice(0, 3)) {
    console.log(`\n${rule} ${file} ${JSON.stringify(c.options)}\n${c.code.trim()}`);
    for (const m of missing) console.log(`  - ${m}`);
    for (const m of extra) console.log(`  + ${m}`);
  }
  if (wrong.length) console.log(`DIFFERENT: ${rule}, ${wrong.length} of ${wrong.length + same}`);
}
const sum = (pick) => rows.reduce((n, row) => n + pick(row), 0);
if (missing.length) console.log(`missing: ${missing.join(' ')}`);
console.log(`${rows.length} rules, ${sum((r) => r.same)} cases are the same, ${sum((r) => r.wrong.length)} differ, and ${named} on purpose. ${sum((r) => r.refused)} can't be read by Svelte. ${missing.length} rules are missing`);
if (sum((r) => r.wrong.length) || missing.length) process.exitCode = 1;
