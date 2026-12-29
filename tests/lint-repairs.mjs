// What `runes lint --fix` writes: Svelte's own compiler has to take it if it took the code before, and a second run may
// change nothing. The code is that of the original tests, also with comments in odd places. `node tests/lint.mjs` and
// `node tests/lint-core.mjs` download it. Build runes.cli.main into out/runes first.
// node tests/lint-repairs.mjs [SEED] [--all]
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const out = join(root, 'out/lint');
const require = createRequire(join(import.meta.dirname, 'lint/x.js'));
const { compile } = require('svelte/compiler');
const { parse } = require('acorn');
const seed = Number(process.argv.slice(2).find((word) => /^\d+$/.test(word)) ?? 1);
let state = seed;
const random = (count) => { state = (state * 1103515245 + 12345) % 2147483648; return Math.floor((state / 2147483648) * count); };

const checkout = join(out, readdirSync(out).find((name) => name.startsWith('eslint-plugin-svelte-') && !name.includes('.')) ?? readdirSync(out).find((name) => name.startsWith('eslint-plugin-svelte')));
const fixtures = join(checkout, 'packages/eslint-plugin-svelte/tests/fixtures/rules');
const texts = new Set(readdirSync(fixtures, { recursive: true }).filter((name) => name.endsWith('-input.svelte')).map((name) => readFileSync(join(fixtures, name), 'utf8')));
for (const cases of Object.values(JSON.parse(readFileSync(join(out, 'core.json'), 'utf8')).cases)) for (const { code, component, messages } of cases) if (component && messages.some((m) => m.fix)) texts.add(code);
const all = [...texts];

/** Comments where white space is, in tags and in code, and values in more brackets. */
function changed(text) {
  let result = text;
  for (let i = 0; i < 2; i++) {
    const places = [...result.matchAll(/(?<=<[a-z][^<>]*)\s+(?=[^<>]*>)|\{(?=[a-z])|(?<=[=,(])\s*(?=\w)|(?<=\w)\}/g)];
    if (!places.length) break;
    const { index } = places[random(places.length)];
    result = result.slice(0, index) + ['/* c */', ' // c\n', ' /* c */ ', '\n'][random(4)] + result.slice(index);
  }
  return result;
}
const files = [...all.map((text) => ['', text]), ...[1, 2, 3].flatMap(() => all.map((text) => ['c', changed(text)]))];
const error = (text) => { try { compile(text, { generate: 'client' }); return ''; } catch (problem) { return problem.code ?? 'crash'; } };

// `sort-attributes` moves one attribute at a time and stops after ten rounds, as in ESLint.
const table = readFileSync(join(root, 'pkg/lint/src/rules.blood'), 'utf8');
const names = [...table.matchAll(/^ {4}\.\w+ => "((?:svelte\/|@typescript-eslint\/)?[a-z-]+)"$/gm)].map(([, name]) => name).filter((name) => !/await-thenable|floating|misused|unnecessary-condition|require-event-prefix|valid-compile|no-unused-svelte-ignore|sort-attributes/.test(name));
const other = {
  'svelte/shorthand-attribute': ['error', { prefer: 'never' }], 'svelte/shorthand-directive': ['error', { prefer: 'never' }], 'svelte/mustache-spacing': ['error', { textExpressions: 'always', attributesAndProps: 'always', directiveExpressions: 'always', tags: { openingBrace: 'always', closingBrace: 'always' } }],
  'svelte/first-attribute-linebreak': ['error', { multiline: 'beside', singleline: 'below' }], 'svelte/html-self-closing': ['error', 'none'], 'svelte/html-quotes': ['error', { prefer: 'single', dynamic: { avoidInvalidUnquotedInHTML: true } }], 'svelte/max-attributes-per-line': ['error', { singleline: 3, multiline: 2 }],
  'svelte/html-closing-bracket-new-line': ['error', { singleline: 'always', multiline: 'never' }], 'svelte/html-closing-bracket-spacing': ['error', { startTag: 'always', endTag: 'always', selfClosingTag: 'never' }], 'svelte/spaced-html-comment': ['error', 'never'], 'svelte/no-trailing-spaces': ['error', { ignoreComments: true }],
};
// These only change how the code looks, so what comes of it has to be the same.
const layout = names.filter((name) => /^svelte\/.*(linebreak|html-(closing|quotes|self)|max-attributes|mustache-spacing|no-spaces|shorthand-(attribute|directive)|spaced)/.test(name));
// As a tree, so that comments and spaces don't count. A class that is a text doesn't need the function for lists.
const output = (text) => JSON.stringify(parse(compile(text, { generate: 'client', css: 'external', cssHash: () => 'x' }).js.code, { ecmaVersion: 'latest', sourceType: 'module' }), (key, value) => {
  if (['start', 'end', 'raw', 'shorthand'].includes(key)) return undefined;
  if (typeof value === 'bigint') return String(value);
  return value?.type === 'CallExpression' && value.callee.property?.name === 'clsx' ? value.arguments[0] : value;
});
// A few of the cases have code that Svelte takes and JavaScript doesn't.
// In legacy mode, Svelte updates `style:color={color}` and not `style:color`.
const isSame = (before, after) => { if (/ style:\w+[\s/>]/.test(before)) return true; let wanted; try { wanted = output(before); } catch { return true; } return output(after) === wanted; };
let failed = false;
for (const [set, on, more] of [['usual', names, {}], ['other', names, other], ['layout', layout, {}], ['other layout', layout, Object.fromEntries(Object.entries(other).filter(([name]) => layout.includes(name)))]]) {
  const folder = join(out, `repairs-${set.replace(' ', '-')}`);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  files.forEach(([, text], i) => writeFileSync(join(folder, `${i}.svelte`), text));
  writeFileSync(join(folder, 'runes-lint.json'), JSON.stringify({ rules: { ...Object.fromEntries(on.map((name) => [name, 'error'])), ...more } }));
  const lint = () => { const { status, signal, stderr } = spawnSync(join(root, 'out/runes'), ['lint', '--fix', '-f', 'json', '.'], { cwd: folder, encoding: 'utf8', maxBuffer: 1e9 }); if (signal || status > 1) throw new Error(`${signal ?? status} ${stderr}`); };
  lint();
  const first = files.map((_, i) => readFileSync(join(folder, `${i}.svelte`), 'utf8'));
  lint();
  const broken = [], unsteady = [];
  let repaired = 0, checked = 0;
  files.forEach(([, text], i) => {
    if (first[i] !== text) repaired++;
    if (readFileSync(join(folder, `${i}.svelte`), 'utf8') !== first[i]) unsteady.push(i);
    if (first[i] === text || error(text)) return;
    checked++;
    const now = error(first[i]) || (on === layout && !isSame(text, first[i]) ? 'another result' : '');
    if (now) broken.push([i, now]);
  });
  console.log(`${set} options: ${files.length} components, ${repaired} repaired, ${checked} of them compiled before, ${broken.length} don't any more${on === layout ? ', or to something else' : ''}. A second run changes ${unsteady.length}`);
  if (broken.length || unsteady.length) failed = true;
  for (const [i, code] of process.argv.includes('--all') ? broken : broken.slice(0, 5)) console.log(`--- ${set} ${i} ${code}\n${files[i][1]}\n--- as\n${first[i]}`);
  if (process.argv.includes('--all')) console.log('unsteady', unsteady.join(' '));
}
process.exit(failed ? 1 : 0);
