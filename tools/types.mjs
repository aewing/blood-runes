// Writes npm/src/ast.d.ts, the types of the tree that `parse` gives, from those in Svelte's source.
// usage: node tools/types.mjs SVELTE_PACKAGE
import fs from 'node:fs';
import path from 'node:path';

const [svelte] = process.argv.slice(2);
if (!svelte) throw new Error('usage: node tools/types.mjs SVELTE_PACKAGE');
const read = (name) => fs.readFileSync(path.join(svelte, 'src/compiler/types', name), 'utf8');

/** Leaves out what only the compiler itself has: `metadata`, notes about work to do, and imports. */
function clean(text) {
	const lines = text.split('\n');
	const out = [];
	for (let i = 0; i < lines.length; i++) {
		if (/^\s*\/\*\* @internal \*\/$/.test(lines[i])) {
			// up to the end of the property after it, which is as far in
			const indent = lines[i].match(/^\s*/)[0];
			i++;
			if (lines[i].endsWith('{')) while (!lines[i].startsWith(`${indent}}`)) i++;
			continue;
		}
		if (/^\s*\/\/ TODO/.test(lines[i])) continue;
		out.push(lines[i].replace(/ \/\/ TODO.*/, ''));
	}
	return out.join('\n').replace(/^import[^;]*;\n/gm, '').trim();
}

const template = clean(read('template.d.ts')).replaceAll('_CSS.', 'Css.').replace('{ _CSS as CSS }', '{ Css as CSS }');
const css = clean(read('css.d.ts')).replace('export namespace _CSS', 'declare namespace Css');
const names = [...read('template.d.ts').match(/import type \{([^}]*)\} from 'estree'/)[1].matchAll(/\w+/g)].map(([name]) => name);
const used = names.filter((name) => new RegExp(`\\b${name}\\b`).test(template));

fs.writeFileSync(
	path.join(import.meta.dirname, '../npm/src/ast.d.ts'),
	`// Made by tools/types.mjs from the types in Svelte's source.
import type { ${used.join(', ')} } from 'estree';

${template}

${css}
`
);
