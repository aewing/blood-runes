// The test cases of eslint-plugin-svelte, and what ESLint says about each.
// It is a program of its own, so that several can run at the same time: node tests/lint/fixtures.mjs CHECKOUT PART PARTS OUT
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);

/** The part of a name that upstream's tests look at: `.svelte.js` is one ending. */
const ending = (name) => name.match(/\.svelte\.[jt]s$/)?.[0] ?? extname(name);
const beside = (file, name) => file.replace(/(input|\+.+)(?:\.[a-z]+)+$/, name);

function* inputs(folder) {
  if (!existsSync(folder)) return;
  // The test of this rule names its files itself.
  if (folder.includes('no-conflicting-module-names')) {
    for (const name of readdirSync(folder, { recursive: true }).sort()) if (/(?<!\.d)\.svelte(\.[jt]s)?$/.test(name)) yield join(folder, name);
    return;
  }
  for (const name of readdirSync(folder).sort()) {
    if (name.startsWith('_')) continue;
    const path = join(folder, name);
    const bare = name.slice(0, name.length - ending(name).length);
    if (bare.endsWith('input') || bare.startsWith('+')) yield path;
    else if (statSync(path).isDirectory()) yield* inputs(path);
  }
}

/** Every case: the rule, the file, its options and settings. */
export function cases(checkout) {
  const root = join(checkout, 'packages/eslint-plugin-svelte/tests/fixtures/rules');
  const load = createRequire(join(root, 'x.js'));
  const found = [];
  const rules = readdirSync(root).flatMap((name) => (name === '@typescript-eslint' ? readdirSync(join(root, name)).map((n) => `${name}/${n}`) : [name]));
  for (const rule of rules) {
    if (!statSync(join(root, rule)).isDirectory()) continue;
    for (const kind of ['valid', 'invalid']) {
      for (const file of inputs(join(root, rule, kind))) {
        const wanted = [beside(file, 'requirements.json'), join(dirname(file), '_requirements.json')].find((path) => path !== file && existsSync(path));
        const places = ['json', 'js', 'cjs'].flatMap((end) => [beside(file, `config.${end}`), join(dirname(file), `_config.${end}`)]);
        const at = places.find((path) => path !== file && existsSync(path));
        const config = !at ? {} : at.endsWith('.json') ? JSON.parse(readFileSync(at, 'utf8')) : load(at);
        found.push({ rule, kind, file, name: relative(root, file), config: config.default ?? config, requirements: wanted ? JSON.parse(readFileSync(wanted, 'utf8')) : {} });
      }
    }
  }
  return found;
}

/** What both sides are reduced to before they are compared. */
export const plain = (m) => ({
  rule: m.ruleId, message: m.message, severity: m.severity, line: m.line, column: m.column, endLine: m.endLine ?? null, endColumn: m.endColumn ?? null,
  fix: m.fix ? { range: m.fix.range, text: m.fix.text } : null,
  suggestions: (m.suggestions ?? []).map((s) => ({ desc: s.desc, fix: { range: s.fix.range, text: s.fix.text } })),
});

async function main([checkout, part, parts, out]) {
  const { Linter } = require('eslint');
  const semver = createRequire(require.resolve('eslint-plugin-svelte'))('semver');
  const plugin = (await import('eslint-plugin-svelte')).default;
  const svelteParser = await import('svelte-eslint-parser');
  const tsParser = require('typescript-eslint').parser;
  const globals = require('globals');
  const project = join(checkout, 'packages/eslint-plugin-svelte/tests/fixtures/rules/tsconfig.json');
  // PostCSS looks for its config there.
  process.chdir(join(checkout, 'packages/eslint-plugin-svelte'));
  const results = [];
  const all = cases(checkout);
  for (let i = Number(part); i < all.length; i += Number(parts)) {
    const { rule, file, name, config, requirements } = all[i];
    const unmet = Object.entries(requirements).some(([pkg, range]) => {
      if (pkg === 'FIXME') return false;
      let version;
      try { version = pkg === 'node' ? process.version : JSON.parse(readFileSync(join(import.meta.dirname, 'node_modules', pkg, 'package.json'), 'utf8')).version; } catch { return true; }
      return !semver.satisfies(version, range);
    });
    if (unmet) { results.push({ name, skipped: 'requirements' }); continue; }
    const { options = [], only, name: _, languageOptions = {}, ...rest } = config;
    const { parser: named, ...language } = languageOptions;
    const parser = named ? require(named) : /\.svelte(\.[jt]s)?$/.test(file) ? svelteParser : file.endsWith('.ts') ? tsParser : undefined;
    const code = readFileSync(file, 'utf8');
    const messages = new Linter({ cwd: join(checkout, 'packages/eslint-plugin-svelte') }).verify(code, {
      files: ['**'], ...rest, plugins: { svelte: plugin }, rules: { ...rest.rules, [`svelte/${rule}`]: ['error', ...options] },
      linterOptions: { reportUnusedDisableDirectives: 'off' },
      languageOptions: {
        globals: globals.browser, ecmaVersion: 'latest', sourceType: 'module', ...language,
        parserOptions: { project, parser: { ts: tsParser, js: 'espree' }, extraFileExtensions: ['.svelte'], ...language.parserOptions },
        ...(parser ? { parser } : {}),
      },
    }, file);
    // Paths in messages start at the folder that a program runs in, and ours runs in that of the cases.
    for (const m of messages) m.message = m.message.replaceAll('tests/fixtures/rules/', '');
    results.push({ name, messages: messages.map(plain), fatal: messages.some((m) => m.fatal) });
  }
  writeFileSync(out, JSON.stringify(results));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
