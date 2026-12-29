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
const ts = require('typescript-eslint').parser;
const globals = require('globals');
const wanted = JSON.parse(readFileSync(config, 'utf8').replace(/^\s*\/\/.*$/gm, ''));
const rules = Object.assign({}, ...(wanted.extends ? plugin.configs['flat/recommended'].map((c) => c.rules ?? {}) : []), wanted.rules);
const own = Object.fromEntries(Object.entries(rules).filter(([name]) => name.startsWith('svelte/')));
const files = JSON.parse(readFileSync(list, 'utf8'));
const results = [];
const linter = new Linter();
for (let i = Number(part); i < files.length; i += Number(parts)) {
  const messages = linter.verify(readFileSync(files[i], 'utf8'), {
    files: ['**'], plugins: { svelte: plugin }, rules: own, processor: 'svelte/svelte',
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    languageOptions: { globals: { ...globals.browser }, parser, ecmaVersion: 'latest', sourceType: 'module', parserOptions: { parser: ts, extraFileExtensions: ['.svelte'] } },
  }, files[i]);
  results.push([files[i], messages.filter((m) => m.ruleId?.startsWith('svelte/') || m.fatal).map(plain)]);
}
writeFileSync(out, JSON.stringify(results));
