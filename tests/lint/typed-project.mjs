// What ESLint says with types about some components of a project, against `runes lint`, for the rules of
// eslint-plugin-svelte that ask about types: node tests/lint/typed-project.mjs PROJECT EVERY, for each EVERYth component
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';
import { plain } from './fixtures.mjs';

const project = resolve(process.argv[2]);
const require = createRequire(import.meta.url);
const { Linter } = require('eslint');
const plugin = (await import('eslint-plugin-svelte')).default;
const parser = await import('svelte-eslint-parser');
const ts = require('typescript-eslint').parser;
const rules = Object.fromEntries(['require-store-reactive-access', 'no-navigation-without-resolve', 'require-event-prefix'].map((name) => [`svelte/${name}`, 'error']));
const files = readdirSync(join(project, 'src'), { recursive: true }).filter((name) => name.endsWith('.svelte')).sort().map((name) => join(project, 'src', name)).filter((_, i) => i % Number(process.argv[3]) === 0);
const linter = new Linter({ cwd: project });
const lines = (path, messages) => messages.filter((m) => m.ruleId in rules).map((m) => `${relative(project, path)} ${JSON.stringify(plain(m))}`);
const theirs = files.flatMap((file) => lines(file, linter.verify(readFileSync(file, 'utf8'), {
  files: ['**'], plugins: { svelte: plugin }, rules, processor: 'svelte/svelte',
  languageOptions: { globals: require('globals').browser, parser, parserOptions: { parser: ts, projectService: true, tsconfigRootDir: project, extraFileExtensions: ['.svelte'] } },
}, file)));
const config = join(project, 'runes-lint-typed.json');
writeFileSync(config, JSON.stringify({ rules: { ...rules, '@typescript-eslint/await-thenable': 'error' } }));
let out;
try { out = execFileSync(join(import.meta.dirname, '../../out/runes'), ['lint', '--format', 'json', '--config', config, ...files], { maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'inherit'] }); } catch (error) { out = error.stdout; }
rmSync(config);
const ours = JSON.parse(out).flatMap((file) => lines(file.filePath, file.messages));
const count = (list) => JSON.stringify(Object.fromEntries(Object.entries(Object.groupBy(list, (l) => l.match(/"rule":"svelte\/([^"]+)/)[1])).map(([k, v]) => [k, v.length])));
const missing = theirs.filter((l) => !ours.includes(l)), extra = ours.filter((l) => !theirs.includes(l));
for (const l of missing) console.log('  -', l);
for (const l of extra) console.log('  +', l);
console.log(`${files.length} components: ${count(theirs.filter((l) => ours.includes(l)))} the same, ${count(missing)} missing, ${count(extra)} extra`);
