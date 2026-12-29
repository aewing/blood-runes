// Writes the lists of names that the rules of `runes lint` need. `npm ci --prefix tests/lint --ignore-scripts` first.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, '..');
const require = createRequire(join(root, 'tests/lint/x.js'));
const globals = require('globals');
const { all } = createRequire(require.resolve('eslint-plugin-svelte'))('known-css-properties');

const { SHORTHAND_PROPERTIES } = await import(pathToFileURL(join(dirname(require.resolve('eslint-plugin-svelte')), 'utils/css-utils/resource.js')));

const typed = require('typescript-eslint').plugin.rules;
const TYPED = ['await-thenable', 'no-floating-promises', 'no-misused-promises', 'no-unnecessary-condition'];
const messages = TYPED.flatMap((rule) => Object.entries(typed[rule].meta.messages).filter(([, text]) => !text.includes('{{')).map(([id, text]) => `${rule}/${id} ${text}`));

// The types of the newest version of JavaScript, which `typescript-eslint` knows without a program.
const parser = createRequire(createRequire(require.resolve('typescript-eslint')).resolve('@typescript-eslint/parser'));
const { lib } = parser(join(dirname(parser.resolve('@typescript-eslint/scope-manager')), 'lib/index.js'));
const types = new Set();
(function add({ libs, variables }) { for (const other of libs) add(other); for (const [name, base] of variables) if (base.isTypeVariable && !base.isValueVariable) types.add(name); })(lib.get('esnext'));

const sorted = (names) => [...new Set(names)].sort((a, b) => (a < b ? -1 : 1));
// In lines, so that a change upstream is easy to see.
function list(comment, name, names) {
	const lines = [''];
	for (const word of sorted(names)) {
		if (lines.at(-1).length + word.length > 130) lines.push('');
		lines[lines.length - 1] += `${JSON.stringify(word).replaceAll('$', '$$$$')}, `;
	}
	return `/// ${comment}\npriv const ${name}: [str; ${sorted(names).length}] = [\n${lines.map((line) => `  ${line.trimEnd()}\n`).join('')}]\n`;
}

// What is newer than the package, and what every object has.
const marks = [];
for (let code = 0; code <= 0x10ffff; code++) if (/^\p{M}$/u.test(String.fromCodePoint(code))) { if (marks.at(-1)?.[1] === code - 1) marks.at(-1)[1] = code; else marks.push([code, code]); }
const language = [...Object.keys(globals.builtin), 'AsyncDisposableStack', 'DisposableStack', 'SuppressedError', 'Temporal', 'constructor', 'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable', 'toLocaleString', 'toString', 'valueOf'];
const browser = Object.keys(globals.browser);
const node = Object.keys(globals.node);
writeFileSync(
	join(root, 'pkg/lint/src/known_names.blood'),
	`namespace runes.lint

// Made by \`tools/lint-names.mjs\`. Each list is sorted, for a binary search.

${list('What JavaScript itself has.', 'LANGUAGE', language)}
${list('What browsers have and Node has not.', 'ONLY_BROWSER', browser.filter((name) => !node.includes(name)))}
${list('What browsers and Node have.', 'BROWSER_AND_NODE', browser.filter((name) => node.includes(name)))}
${list('What Node has and browsers have not.', 'ONLY_NODE', node.filter((name) => !browser.includes(name)))}
${list('What only TypeScript has: types of JavaScript itself.', 'LANGUAGE_TYPES', [...types].filter((name) => !language.includes(name)))}
${list('The properties of CSS.', 'CSS_PROPERTIES', all)}
${list('Properties that set others, each with those.', 'SHORTHANDS', [...SHORTHAND_PROPERTIES].map(([name, others]) => [name, ...others].join(' ')))}
${list('What typescript-eslint says for each id of a message.', 'TYPED_MESSAGES', messages)}
/// The first and the last of each range of characters that combine with the one before.
priv const COMBINING: [(u32, u32); ${marks.length}] = [
${marks.map(([a, b]) => `(0x${a.toString(16)}, 0x${b.toString(16)})`).reduce((lines, one) => { if (lines.at(-1).length + one.length > 125) lines.push(''); lines[lines.length - 1] += `${one}, `; return lines; }, ['']).map((line) => `  ${line.trimEnd()}\n`).join('')}]

/// Whether a sorted list has a name.
priv fn is_in(names: [str], name: str) -> bool {
  let _ = std.slice.binary_search_by(names, { other => other.cmp(name) }) catch { std.NotFound { .. } => return false }
  true
}
`,
);
