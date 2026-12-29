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

const language = Object.keys(globals.builtin);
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
${list('The properties of CSS.', 'CSS_PROPERTIES', all)}
${list('Properties that set others, each with those.', 'SHORTHANDS', [...SHORTHAND_PROPERTIES].map(([name, others]) => [name, ...others].join(' ')))}
${list('What typescript-eslint says for each id of a message.', 'TYPED_MESSAGES', messages)}
/// Whether a sorted list has a name.
priv fn is_in(names: [str], name: str) -> bool {
  let _ = std.slice.binary_search_by(names, { other => other.cmp(name) }) catch { std.NotFound { .. } => return false }
  true
}
`,
);
