// What ESLint says about the components of a project with the rules of a config, without types.
// node tests/lint/project.mjs LIST PART PARTS OUT CONFIG, where LIST is a JSON file with paths
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { plain } from './fixtures.mjs';

const [list, part, parts, out, config] = process.argv.slice(2);
const require = createRequire(import.meta.url);
const { Linter } = require('eslint');
const plugin = (await import('eslint-plugin-svelte')).default;
const parser = await import('svelte-eslint-parser');
const tseslint = require('typescript-eslint');
const ts = tseslint.parser;
const globals = require('globals');
const wanted = JSON.parse(readFileSync(config, 'utf8').replace(/^\s*\/\/.*$/gm, ''));
const sets = {
  recommended: plugin.configs['flat/recommended'],
  'eslint:recommended': [require('@eslint/js').configs.recommended],
  'typescript-eslint:recommended': tseslint.configs.recommended,
};
const ours = (rules) => Object.fromEntries(Object.entries(rules).filter(([name]) => name.startsWith('svelte/') || sets['eslint:recommended'][0].rules[name] || /^@typescript-eslint|^(no-var|prefer-(const|rest-params|spread))$/.test(name)));
const bases = [wanted.extends ?? []].flat().flatMap((name) => sets[name].map(({ files, rules = {} }) => ({ files: name === 'recommended' ? ['**'] : files ?? ['**'], rules: ours(rules) })));
const files = JSON.parse(readFileSync(list, 'utf8'));
const results = [];
const linter = new Linter();
for (let i = Number(part); i < files.length; i += Number(parts)) {
  const messages = linter.verify(readFileSync(files[i], 'utf8'), [{
    files: ['**'], plugins: { svelte: plugin, '@typescript-eslint': tseslint.plugin }, processor: 'svelte/svelte',
    linterOptions: { reportUnusedDisableDirectives: 'warn' },
    languageOptions: { globals: { ...globals.browser, ...globals.node }, parser, ecmaVersion: 'latest', sourceType: 'module', parserOptions: { parser: ts, extraFileExtensions: ['.svelte'] } },
  }, ...bases, { files: ['**'], rules: wanted.rules ?? {} }], files[i]);
  // Of comments without a use, only those for rules that are on. The others can be for a rule that this config doesn't have.
  const isOn = (name) => [...bases, { rules: wanted.rules ?? {} }].some(({ rules }) => rules[name] && ![rules[name]].flat().some((level) => level === 'off' || level === 0));
  const isKnown = (m) => m.ruleId || !/^Unused eslint-disable/.test(m.message) || /'/.test(m.message) && [...m.message.matchAll(/'([^']+)'/g)].every(([, name]) => isOn(name));
  results.push([files[i], messages.filter((m) => !/^Definition for rule .* not found/.test(m.message) && isKnown(m)).map(plain)]);
}
writeFileSync(out, JSON.stringify(results));
