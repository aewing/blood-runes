// The test cases of ESLint's and typescript-eslint's own rules, and what ESLint says about each as a module.
// It is a program of its own, so that several can run at the same time:
// node tests/lint/core-cases.mjs ESLINT TYPESCRIPT_ESLINT RULE... writes {rule: [case]} as JSON
import { existsSync, readdirSync, statSync } from 'node:fs';
import Module, { createRequire, registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { plain } from './fixtures.mjs';
import { templates } from './core-templates.mjs';

const [eslint, typed, ...rules] = process.argv.slice(2);
const require = createRequire(import.meta.url);
const { Linter } = require('eslint');
const tseslint = require('typescript-eslint');
const svelteParser = await import('svelte-eslint-parser');
const svelte = (await import('eslint-plugin-svelte')).default;
const packages = join(import.meta.dirname, 'node_modules');

// Stands in for the class that runs the cases, and keeps them.
let found = [];
class RuleTester {
  constructor(config = {}) { this.config = config; }
  run(_, __, { valid = [], invalid = [] }) {
    for (const [kind, list] of [['valid', valid], ['invalid', invalid]]) for (const one of list) found.push({ kind, base: this.config, ...(typeof one === 'string' ? { code: one } : one) });
  }
  defineRule() {}
  static setDefaultConfig() {}
  static only(one) { return one; }
}
const stub = { RuleTester, noFormat: (raw, ...keys) => String.raw({ raw }, ...keys) };
const load = Module._load;
Module._load = function (name, ...rest) {
  if (/rule-tester(\/rule-tester)?$/.test(name)) return name.startsWith('@') ? stub : RuleTester;
  // The tests need a few packages, which are the same as ours.
  try { return load.call(this, name, ...rest); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND' || /^[./]/.test(name)) throw error; return load.call(this, require.resolve(name), ...rest); }
};
globalThis.collected = stub;
globalThis.__dirname = typed;
for (const name of ['describe', 'it', 'test', 'afterAll', 'beforeAll', 'before', 'after']) globalThis[name] ??= name === 'describe' ? (_, f) => f() : () => {};
registerHooks({
  resolve(name, context, next) {
    if (/^@typescript-eslint\/rule-tester$|^vitest$/.test(name)) return { url: 'data:text/javascript,' + encodeURIComponent('export const { RuleTester, noFormat } = globalThis.collected; export const describe = (_, f) => f(), it = () => {}, test = it, expect = it, vi = {}, beforeAll = it, afterAll = it;'), shortCircuit: true };
    if (context.parentURL?.startsWith(pathToFileURL(typed).href)) {
      // The rules themselves aren't needed.
      if (/\/src\//.test(name)) return { url: 'data:text/javascript,export default {}; export const MessageIds = {}, phrases = {}, defaultOrder = [], collectVariables = () => {};', shortCircuit: true };
      if (name.startsWith('.')) for (const end of ['.ts', '/index.ts']) { const file = new URL(name + end, context.parentURL); if (existsSync(file) && statSync(file).isFile()) return { url: file.href, shortCircuit: true, format: 'module-typescript' }; }
      else if (!/^(node|file):/.test(name)) return next(name, { ...context, parentURL: pathToFileURL(join(packages, 'x.js')).href });
    }
    const answer = next(name, context);
    return answer.url.startsWith(pathToFileURL(typed).href) && answer.url.endsWith('.ts') ? { ...answer, format: 'module-typescript' } : answer;
  },
});

function component(cases, linter, rule, code, options, globals, settings) {
  // svelte-eslint-parser knows the names of the language itself, so turning one off changes nothing there. Here it does.
  if (Object.values(globals).includes('off') || /\bglobals?\b.*: ?off/.test(code)) return;
  let messages;
  try {
    messages = linter.verify(code, {
      files: ['**'], plugins: { '@typescript-eslint': tseslint.plugin, svelte }, rules: { [rule]: ['error', ...options] }, settings, processor: 'svelte/svelte',
      linterOptions: { reportUnusedDisableDirectives: 'off' },
      languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals, parser: svelteParser, parserOptions: { parser: tseslint.parser } },
    }, 'x.svelte');
  } catch { return; }
  if (messages.some((m) => m.fatal)) return;
  cases.push({ kind: 'component', code, options, component: true, globals, messages: messages.filter((m) => m.ruleId === rule).map(plain) });
}

const result = {};
for (const rule of rules) {
  found = [];
  const own = rule.match(/^@typescript-eslint\/(.*)/)?.[1];
  const folder = own ? join(typed, 'packages/eslint-plugin/tests/rules') : join(eslint, 'tests/lib/rules');
  const base = join(folder, own ?? rule);
  const files = rule.startsWith('svelte/') ? [] : own ? [`${base}.test.ts`, ...(existsSync(base) ? readdirSync(base).filter((n) => n.endsWith('.test.ts')).map((n) => join(base, n)) : [])].filter(existsSync) : [`${base}.js`];
  for (const file of files) { if (own) await import(pathToFileURL(file).href); else createRequire(join(folder, 'x.js'))(file); }
  const linter = new Linter();
  const cases = [], seen = new Set();
  for (const { kind, base: given, code, options = [], languageOptions = {}, settings = {}, filename } of found) {
    const language = { ...given.languageOptions, ...languageOptions };
    const parser = language.parser?.meta?.name ?? language.parser?.name ?? '';
    const ts = Boolean(own) || /typescript/.test(parser);
    const { globals = {} } = language;
    const id = JSON.stringify([code, options, ts, globals]);
    // JSX isn't part of a component, and other parsers aren't either.
    if (seen.has(id) || language.parser && !ts || /\.[jt]sx$|\.d\.ts$/.test(filename ?? '')) continue;
    seen.add(id);
    let messages;
    try {
      messages = linter.verify(code, {
        files: ['**'], plugins: { '@typescript-eslint': tseslint.plugin }, rules: { [rule]: ['error', ...options] }, settings,
        linterOptions: { reportUnusedDisableDirectives: 'off' },
        languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals, ...(ts && { parser: tseslint.parser }) },
      }, ts ? 'x.svelte.ts' : 'x.svelte.js');
    } catch { continue; }
    if (messages.some((m) => m.fatal)) continue;
    // Some turn on another rule in a comment.
    messages = messages.filter((m) => m.ruleId === rule);
    cases.push({ kind, code, options, ts, globals, messages: messages.map(plain) });
    // The same in a component. Rules see other scopes there.
    component(cases, linter, rule, `<script${ts ? ' lang="ts"' : ''}>\n${code}\n</script>`, options, globals, settings);
  }
  for (const code of templates[rule] ?? []) component(cases, linter, rule, code, [], {}, {});
  result[rule] = cases;
}
process.stdout.write(JSON.stringify(result));
