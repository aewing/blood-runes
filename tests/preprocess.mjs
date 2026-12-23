// Compares `preprocess` with that of Svelte. The preprocessors do random things, but the same every time.
// usage: node tests/preprocess.mjs SVELTE_PACKAGE [DIR|FILE]... [--random N] [--seed N] [--show N]
// --random also makes N components out of pieces of tags, comments and attributes.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const option = (name, value) => {
	const at = args.indexOf(name);
	return at < 0 ? value : +args.splice(at, 2)[1];
};
const random_count = option('--random', 0);
const seed = option('--seed', 1);
const show = option('--show', 3);
const [svelte, ...inputs] = args;
const theirs = await import(pathToFileURL(path.resolve(svelte, 'src/compiler/index.js')).href);
const { default: MagicString } = await import(pathToFileURL(createRequire(path.resolve(svelte, 'package.json')).resolve('magic-string')).href);
const ours = await import('../npm/src/index.js');

/** mulberry32 */
const generator = (state) => () => {
	state = (state + 0x6d2b79f5) | 0;
	let t = Math.imul(state ^ (state >>> 15), 1 | state);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const PIECES = [
	'<script', '<style', '<script', '<style', '</script>', '</style>', '</script  >', '</style\n>', '</scripty>', '>', '>', '/>', '/', '<!--', '-->',
	' ', '\n', '\t', '\u00a0', ' lang="ts"', " lang='scss'", ' lang=ts', ' a', ' a=', '=', '"', "'", ' global', ' --x=1', ' $a-="b"', ' é="1"', ' a=b/',
	'let a = 1;', 'p { color: red }', '🩸', '日本', '\ud800', '\r\n', '{', '$', 'x', ' module', ' x="<b>"', "<p class='a'>", '</p>', '<', '//', '/* a */'
];

const make_source = (random) => {
	let out = '';
	const count = 2 + Math.floor(random() * 30);
	for (let i = 0; i < count; i++) {
		if (random() < 0.15) out += random() < 0.5 ? '<script>\nlet a = 1;\n</script>' : '<style lang="scss">a { b: c }</style>';
		else out += PIECES[Math.floor(random() * PIECES.length)];
	}
	return out;
};

const make_preprocessors = (random, filename) => {
	const pick = (list) => list[Math.floor(random() * list.length)];
	const base = filename?.split('/').pop();
	const change = (content, name) => {
		const edits = new MagicString(content);
		for (let i = 0; i < 1 + random() * 4 && content.length > 1; i++) {
			const at = Math.floor(random() * (content.length - 1));
			const text = pick(['x', '\n', 'a b', '', '🩸\n\n', '  ']);
			try {
				if (random() < 0.5) edits.appendLeft(at, text);
				else edits.overwrite(at, at + 1 + Math.floor(random() * Math.min(9, content.length - at - 1)), text || '-', { storeName: random() < 0.4 });
			} catch {
				// an edit in a piece that is split already
			}
		}
		if (random() < 0.2) edits.prepend(pick(['/* b */', '\n', ';']));
		const settings = { hires: pick([true, false, 'boundary']), source: pick([base, base, base, undefined, 'other.scss', './x/../a.ts']), file: pick([undefined, 'out.css']), includeContent: random() < 0.3 };
		const code = edits.toString();
		const map = edits.generateMap(settings);
		const kind = pick(['object', 'string', 'json', 'decoded', 'attached', 'attached', 'none', 'empty', 'many', 'both']);
		if (name && (kind === 'attached' || kind === 'both')) {
			const comment = pick(name === 'script' ? ['//# sourceMappingURL=', '//@ sourceMappingURL = ', '/*# sourceMappingURL=', '//# sourceMappingURL=./a.map?'] : ['/*# sourceMappingURL=', '/*@ sourceMappingURL =', '/*# sourceMappingURL=a.map?']);
			const url = pick([map.toUrl(), `data:text/json;base64,${btoa(unescape(encodeURIComponent(map.toString())))}`, 'data:application/json;base64,']);
			const end = comment.startsWith('/*') ? pick([' */', '*/', '*/\n']) : pick(['', '\n', '\nlet z;']);
			return { code: `${code}\n${comment}${url}${end}`, map: kind === 'both' ? map : undefined };
		}
		if (kind === 'none') return { code };
		if (kind === 'string') return { code, map: map.toString() };
		if (kind === 'json') return { code, map: JSON.parse(map.toString()) };
		if (kind === 'decoded') return { code, map: { ...edits.generateDecodedMap(settings), version: 3 } };
		if (kind === 'empty') return { code, map: { version: 3, mappings: '', ...(random() < 0.5 && { sources: [], names: [] }) } };
		if (kind === 'many') return { code, map: { ...JSON.parse(map.toString()), sources: [map.sources[0], base ?? 'c.svelte', null], names: map.names } };
		return { code, map };
	};
	const preprocessor = (name) => ({ content, attributes, markup, filename }) => {
		seen.push([name, content, attributes, markup, filename]);
		const kind = random();
		if (kind < 0.15) return;
		if (kind < 0.25) return { code: content };
		return {
			...(name === 'markup' && random() < 0.05 ? { code: undefined } : change(content, name === 'markup' ? undefined : name)),
			...(random() < 0.4 && { dependencies: [pick(['a', 'b', 'c']), pick(['a', 'b', 'c'])] }),
			...(name !== 'markup' && random() < 0.5 && { attributes: pick([{}, { ...attributes }, { lang: 'x' }, { ...attributes, a: true, b: 'é\n"', c: false }]) })
		};
	};
	const seen = [];
	const groups = Array.from({ length: 1 + Math.floor(random() * 3) }, () => ({
		...(random() < 0.6 && { markup: preprocessor('markup') }),
		...(random() < 0.7 && { script: preprocessor('script') }),
		...(random() < 0.7 && { style: preprocessor('style') })
	}));
	return { groups: groups.length === 1 && random() < 0.5 ? groups[0] : groups, seen };
};

const describe = async (preprocess, source, number) => {
	const random = generator(number);
	const filename = [undefined, 'A.svelte', '/some/folder/A.svelte', 'folder/B.svelte'][Math.floor(random() * 4)];
	const { groups, seen } = make_preprocessors(random, filename);
	const said = [];
	const { warn } = console;
	console.warn = (text) => said.push(text);
	try {
		const { code, map, dependencies, toString } = await preprocess(source, groups, { filename });
		return JSON.stringify({ code, map, text: map && `${map}`, dependencies, same: toString() === code, said, seen }, null, 1);
	} catch (error) {
		return JSON.stringify({ error: error.constructor.name, said, seen, message: `${error.message}` }, null, 1);
	} finally {
		console.warn = warn;
	}
};

const sources = [];
for (const input of inputs) {
	const files = fs.statSync(input).isDirectory()
		? fs.readdirSync(input, { recursive: true }).map((file) => path.join(input, file)).filter((file) => file.endsWith('.svelte') && !file.includes('/_output/')).sort()
		: [input];
	for (const file of files) sources.push([file, fs.readFileSync(file, 'utf8')]);
}
for (let i = 0; i < random_count; i++) sources.push([`random ${i}`, make_source(generator(seed * 1e6 + i))]);

const count = {};
let shown = 0;
for (const [i, [name, source]] of sources.entries()) {
	if (process.env.ONLY && !name.endsWith(` ${process.env.ONLY}`)) continue;
	const number = seed * 7919 + i;
	const [expected, actual] = [await describe(theirs.preprocess, source, number), await describe(ours.preprocess, source, number)];
	const failed = [expected, actual].map((text) => 'error' in JSON.parse(text));
	// Svelte reads the sources of an empty map that has none
	const crashes = JSON.parse(expected).error === 'TypeError' && !failed[1];
	const result = crashes ? 'only Svelte crashes' : failed[0] && failed[1] ? 'both fail' : expected === actual ? 'same' : 'different';
	count[result] = (count[result] ?? 0) + 1;
	if (result === 'same' && JSON.parse(expected).map) count['with a map'] = (count['with a map'] ?? 0) + 1;
	if (result !== 'different' || shown++ >= show) continue;
	let at = 0;
	while (expected[at] === actual[at]) at++;
	console.log(`--- ${name}: ${JSON.stringify(source.slice(0, 300))}\nSvelte: ${expected.slice(Math.max(0, at - 160), at + 200)}\nours:   ${JSON.parse(actual).message ?? ''} ${actual.slice(Math.max(0, at - 160), at + 200)}`);
}
console.log(count);
if (count.different) process.exitCode = 1;
