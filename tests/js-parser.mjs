// Compares our JavaScript and TypeScript parser with the one Svelte uses: the tree with its comments,
// and the message and position of the first error.
// usage: node tests/js-parser.mjs SVELTE_PACKAGE (DIR|FILE|@LIST)... [--erase] [--damage N] [--seed N] [--show N] [--known N]
// Takes .js and .ts files, the scripts of .svelte files, and .txt files with samples between lines of
// `=====`, which are read both as JavaScript and as TypeScript.
// --erase compares the tree without types, which is what the compiler works on.
// --damage makes N broken copies of the inputs and compares those.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runPhase } from './phase.mjs';

const args = process.argv.slice(2);
const option = (name, value) => {
	const at = args.indexOf(name);
	if (at < 0) return value === undefined ? false : value;
	return value === undefined ? (args.splice(at, 1), true) : Number(args.splice(at, 2)[1]);
};
const erase = option('--erase');
const show = option('--show', 5);
const damage = option('--damage', 0);
const seed = option('--seed', 1);
// The number of differences that are left for now.
const known = option('--known', 0);
const [svelte, ...inputs] = args;
const load = (file) => import(pathToFileURL(path.join(path.resolve(svelte), 'src/compiler', file)));
const { parse } = await load('phases/1-parse/acorn.js');
const { remove_typescript_nodes } = await load('phases/1-parse/remove_typescript_nodes.js');
const state = await load('state.js');

const out = path.join(path.dirname(path.dirname(new URL(import.meta.url).pathname)), `out/js-${process.pid}`);
fs.mkdirSync(out, { recursive: true });
// Each input is `[name, file]`, where the file is what our parser reads.
const files = [];
const add = (file) => {
	if (file.startsWith('@')) return fs.readFileSync(file.slice(1), 'utf8').split('\n').filter(Boolean).forEach(add);
	if (fs.statSync(file).isDirectory()) {
		for (const entry of fs.readdirSync(file, { withFileTypes: true, recursive: true })) {
			if (entry.isFile() && /\.([mc]?js|ts|svelte)$/.test(entry.name)) add(path.join(entry.parentPath, entry.name));
		}
		return;
	}
	const write = (name, text, extension) => {
		const copy = path.join(out, 'inputs', `${files.length}.${extension}`);
		fs.mkdirSync(path.dirname(copy), { recursive: true });
		fs.writeFileSync(copy, text);
		files.push([name, copy]);
	};
	if (file.endsWith('.txt')) {
		return fs.readFileSync(file, 'utf8').split('\n=====\n').forEach((sample, i) => {
			for (const extension of ['js', 'ts']) write(`${file} sample ${i + 1} as ${extension}`, sample, extension);
		});
	}
	if (!file.endsWith('.svelte')) return files.push([file, path.resolve(file)]);
	let n = 0;
	const component = fs.readFileSync(file, 'utf8');
	const typescript = /<script[^>]*\slang=["']?ts/.test(component);
	for (const [, script] of component.matchAll(/<script[^>]*>([^]*?)<\/script\s*>/g)) {
		write(`${file} script ${++n}`, script, typescript ? 'ts' : 'js');
	}
};
inputs.forEach(add);
files.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
if (damage) files.splice(0, files.length, ...damaged(files, damage));

// Broken copies: a token is left out, written twice, swapped with its neighbour, or replaced.
function damaged(from, count) {
	let state = seed;
	const random = (n) => ((state = (Math.imul(state, 1103515245) + 12345) >>> 0), (state >>> 8) % n);
	const extra = '{ } ( ) [ ] < > << >> >= => = == === + - ++ -- * ** / /= % & && | || ! ~ ^ ? ?. ?? : ; , . ... @ # ` ${ " \' \\ \n 0 1n 08 0x 1_ .5 "s" /a/g /[/ x é 😀 // /* */ <!-- --> \\u0061 \\u{61} async await yield let const var static get set of in instanceof new delete typeof void function class extends super this null if else for while do switch case default break continue return throw try catch finally with debugger import export from as enum eval arguments'.split(' ');
	const types = 'type interface namespace module declare abstract readonly public private protected override satisfies is asserts infer keyof unique global implements accessor out string any unknown never as! !: ?: -? +readonly <T> <T,>'.split(' ');
	return Array.from({ length: count }, (_, i) => {
		const [name, original] = from[random(from.length)];
		const typescript = original.endsWith('ts');
		const words = typescript ? [...extra, ...types] : extra;
		const parts = part(fs.readFileSync(original, 'utf8'), random).match(/[\w$]+|\s+|=>|\.\.\.|\?\.|[^]/gu) ?? [''];
		for (let n = 1 + random(2); n > 0; n--) {
			const at = random(parts.length);
			const kind = random(5);
			if (kind === 0) parts.splice(at, 1);
			else if (kind === 1) parts.splice(at, 0, parts[at] ?? '');
			else if (kind === 2) parts.splice(at, 3, parts[at + 2] ?? '', parts[at + 1] ?? '', parts[at] ?? '');
			else if (kind === 3) parts.splice(at, 0, words[random(words.length)]);
			else parts.splice(at, 1, words[random(words.length)]);
		}
		const file = path.join(out, 'damaged', `${i}.${typescript ? 'ts' : 'js'}`);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, parts.join('').toWellFormed());
		return [`${name}, damaged as ${i}`, file];
	});
}

// A few lines of a long file, starting where a line has no indentation.
function part(source, random) {
	if (source.length < 3000) return source;
	const starts = [...source.matchAll(/^(?=[\w@/])/gm)].map((match) => match.index);
	const start = starts[random(starts.length)] ?? 0;
	return source.slice(start, start + 2000);
}

const type_keys = new Set(['typeAnnotation', 'typeParameters', 'typeArguments', 'returnType', 'accessibility', 'readonly', 'definite', 'override']);

// As JSON, so that both sides have the same values for what JSON lacks. Key order counts.
function normal(value) {
	return JSON.stringify(
		value,
		(key, value) => {
			if (typeof value === 'bigint') return null;
			// What acorn-typescript adds stays on some nodes, where nothing reads it.
			if (erase && value && typeof value === 'object' && !Array.isArray(value)) {
				const result = {};
				for (const name of Object.keys(value).sort()) {
					if (type_keys.has(name) || value[name] === undefined) continue;
					if (['importKind', 'exportKind', 'declare', 'abstract', 'decorators', 'implements', 'arguments'].includes(name) && value.type !== 'CallExpression' && value.type !== 'NewExpression') continue;
					if (name === 'optional' && !(value.optional && (value.type === 'CallExpression' || value.type === 'MemberExpression'))) continue;
					if (name === 'expression' && value.type.includes('Function')) continue;
					if (name === 'id' && value.id === null) continue;
					result[name] = value[name];
				}
				return result;
			}
			return value;
		},
		1
	);
}

function expected(file) {
	const source = fs.readFileSync(file, 'utf8');
	const comments = [];
	let tree;
	state.set_source(source);
	try {
		tree = parse(source, comments, file.endsWith('ts'), false);
	} catch (error) {
		// Where acorn-typescript fails with a mistake of its own, there is no position.
		return error.code === 'js_parse_error' && error.position?.[0] !== undefined ? { error: `${error.position?.[0]}: ${error.message.replace(/\nhttps:\S+$/, '')}` } : { crash: `${error.message}\n${error.stack}` };
	}
	if (!erase) return { text: normal({ tree, comments }) };
	try {
		tree = remove_typescript_nodes(tree);
		// Svelte leaves the types in a default export, and then prints them. We don't.
		for (const node of tree.body) {
			if (node.type === 'ExportDefaultDeclaration') node.declaration = remove_typescript_nodes(node.declaration);
		}
		const text = normal({ tree, comments });
		// It leaves these alone too. We refuse them.
		if (/"type": "TS(ImportEqualsDeclaration|ExportAssignment|NamespaceExportDeclaration|TypeCastExpression)"/.test(text)) return { unerased: true };
		return { text };
	} catch (error) {
		if (error.code !== 'typescript_invalid_feature') return { crash: `${error.stack}` };
		return { refused: `${error.position.join('-')}: ${error.message.match(/features like (.*) are not natively/)[1]}` };
	}
}

const results = path.join(out, 'results');
const running = runPhase(erase ? 'js-erase' : 'js-keep', files.map(([, file]) => file), results);
const count = { same: 0, 'same error': 0, 'same refusal': 0, 'only we refuse': 0, 'different tree': 0, 'different message': 0, 'different position': 0, 'different refusal': 0, 'only we fail': 0, 'only acorn fails': 0, 'we crash': 0, 'acorn crashes': 0 };
const theirs = [];
for (const [, file] of files) {
	theirs.push(expected(file));
	// Lets the workers' output through.
	if (theirs.length % 50 === 0) await new Promise(setImmediate);
}
await running;

let shown = 0;
files.forEach(([name, file], index) => {
	const base = path.join(results, `${index}`);
	const b = theirs[index];
	const read = (end) => (fs.existsSync(base + end) ? fs.readFileSync(base + end, 'utf8') : undefined);
	const a = {};
	const text = read('');
	const crash = read('.crash');
	if (text !== undefined) {
		const { tree, comments, unsupported, at, to } = JSON.parse(text);
		if (unsupported) a.refused = `${at}-${to}: ${unsupported}`;
		else a.text = normal({ tree, comments });
	} else if (crash === undefined) {
		const [, position, message] = read('.error').match(/^(\d+): ([^]*)$/);
		a.error = `${fs.readFileSync(file).subarray(0, +position).toString('utf8').length}: ${message}`;
	}
	const kind =
		crash !== undefined ? 'we crash'
		: b.crash ? (a.error || a.refused ? 'acorn crashes' : 'only acorn fails')
		: a.error && b.error ? (a.error === b.error ? 'same error' : parseInt(a.error) === parseInt(b.error) ? 'different message' : 'different position')
		: a.error ? 'only we fail'
		: b.error ? 'only acorn fails'
		: b.unerased ? (a.refused ? 'only we refuse' : 'different refusal')
		: a.refused || b.refused ? (a.refused === b.refused ? 'same refusal' : 'different refusal')
		: a.text === b.text ? 'same' : 'different tree';
	count[kind]++;
	if (kind.startsWith('same') || kind === 'only we refuse' || shown >= show) return;
	shown++;
	console.log(`\n${kind}: ${name}`);
	if (damage || crash) {
		const copy = path.join(path.dirname(out), 'damaged', path.basename(file));
		fs.mkdirSync(path.dirname(copy), { recursive: true });
		fs.cpSync(file, copy);
	}
	if (crash) return console.log(`  ${crash.match(/blood trap.*/)?.[0] ?? crash.slice(0, 400)}`);
	if (b.crash) return console.log(`  ${b.crash.split('\n').slice(0, 4).join('\n  ')}\n  ours: ${a.error ?? a.refused ?? 'a tree'}`);
	if (kind !== 'different tree') {
		const place = parseInt(b.error ?? b.refused ?? a.error ?? a.refused);
		console.log(`  ours:   ${a.error ?? a.refused ?? 'a tree'}\n  theirs: ${b.error ?? b.refused ?? 'a tree'}`);
		return console.log(`  at ${JSON.stringify(fs.readFileSync(file, 'utf8').slice(Math.max(0, place - 60), place))} | ${JSON.stringify(fs.readFileSync(file, 'utf8').slice(place, place + 30))}`);
	}
	const left = a.text.split('\n');
	const right = b.text.split('\n');
	const at = left.findIndex((line, i) => line !== right[i]);
	console.log(`  ours:   ${left.slice(Math.max(0, at - 6), at + 5).join('\n          ')}\n  theirs: ${right.slice(Math.max(0, at - 6), at + 5).join('\n          ')}`);
});
fs.rmSync(out, { recursive: true, force: true });
console.log(`\n${files.length} inputs`, count);
const differences = files.length - count.same - count['same error'] - count['same refusal'] - count['only we refuse'] - count['acorn crashes'];
process.exitCode = files.length === 0 || differences > known ? 1 : 0;
