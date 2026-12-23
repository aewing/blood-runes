// Compares our component parser with Svelte's: the tree, the first error, and parse warnings.
// usage: node tests/template.mjs SVELTE_PACKAGE (DIR|FILE|@LIST)... [--outline] [--show N] [--damage N] [--seed N] [--known N]
// --damage makes N broken copies of the inputs and compares those, half of them in loose mode.
// --outline leaves out what is inside scripts, expressions and styles.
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
const outline = option('--outline');
const show = option('--show', 5);
const damage = option('--damage', 0);
const seed = option('--seed', 1);
// The number of differences that are left for now.
const known = option('--known', 0);
const [svelte, ...inputs] = args;
const load = (file) => import(pathToFileURL(path.join(path.resolve(svelte), 'src/compiler', file)));
const { parse } = await load('phases/1-parse/index.js');
const { parse: parse_public } = await load('index.js');
const state = await load('state.js');

const files = [];
const add = (file) => {
	if (file.startsWith('@')) return fs.readFileSync(file.slice(1), 'utf8').split('\n').filter(Boolean).forEach(add);
	if (!fs.statSync(file).isDirectory()) return files.push(path.resolve(file));
	for (const entry of fs.readdirSync(file, { withFileTypes: true, recursive: true })) {
		if (entry.isFile() && entry.name.endsWith('.svelte')) files.push(path.resolve(entry.parentPath, entry.name));
	}
};
inputs.forEach(add);
files.sort();
const out = path.join(path.dirname(path.dirname(new URL(import.meta.url).pathname)), `out/template-${process.pid}`);
fs.mkdirSync(out, { recursive: true });
if (damage) files.splice(0, files.length, ...damaged(files, damage));

// Broken copies: a piece is left out, written twice, swapped with its neighbour, or replaced.
function damaged(from, count) {
	let state = seed;
	const random = (n) => ((state = (Math.imul(state, 1103515245) + 12345) >>> 0), (state >>> 8) % n);
	const extra = ['{', '}', '<', '>', '/', '"', "'", '`', '=', ' ', '\n', '{#', '{/', '{:', '{@', '</', '/>', '<!--', '-->', '|', ':', '(', ')', ',', '.', 'as', 'then', '&amp', '&#', '...', 'é', '\u00a0', '😀', '{/if}', '{:else}', '{:then x}', '</div>', '<p>', '<svelte:', '{let x = 1}', '{const', '//', '/*', '*/', '<textarea>', '</script>', '<style>'];
	return Array.from({ length: count }, (_, i) => {
		const source = fs.readFileSync(from[random(from.length)], 'utf8').slice(0, 4000);
		const parts = source.match(/[\w$-]+|\s+|[^]/gu) ?? [''];
		for (let n = 1 + random(2); n > 0; n--) {
			const at = random(parts.length);
			const kind = random(5);
			if (kind === 0) parts.splice(at, 1);
			else if (kind === 1) parts.splice(at, 0, parts[at] ?? '');
			else if (kind === 2) parts.splice(at, 2, parts[at + 1] ?? '', parts[at] ?? '');
			else if (kind === 3) parts.splice(at, 0, extra[random(extra.length)]);
			else parts.splice(at, 1, extra[random(extra.length)]);
		}
		const file = path.join(out, i % 2 ? 'damaged' : 'loose-damaged', `${i}.svelte`);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, parts.join('').toWellFormed());
		return file;
	});
}

const template_nodes = new Set('Fragment Text Comment ExpressionTag HtmlTag ConstTag DeclarationTag DebugTag RenderTag IfBlock EachBlock AwaitBlock KeyBlock SnippetBlock RegularElement Component SvelteComponent SvelteElement SvelteSelf SvelteFragment SvelteBoundary SvelteHead SvelteOptions SvelteWindow SvelteDocument SvelteBody SlotElement TitleElement Attribute SpreadAttribute AttachTag BindDirective ClassDirective StyleDirective OnDirective UseDirective TransitionDirective AnimateDirective LetDirective Script StyleSheet Root'.split(' '));

// Sorts keys, and in outline mode reduces everything that is not the template's own to positions.
function normal(value) {
	if (Array.isArray(value)) return value.map(normal);
	if (value === null || typeof value !== 'object') return value;
	if (outline && value.type && !template_nodes.has(value.type)) return { end: value.end, start: value.start };
	const result = {};
	for (const key of Object.keys(value).sort()) {
		if (outline && (key === 'comments' || (value.type === 'StyleSheet' && (key === 'children' || key === 'content')))) continue;
		result[key] = normal(value[key]);
	}
	return result;
}

function expected(source, loose) {
	const warnings = [];
	try {
		const tree = JSON.parse(JSON.stringify(parse_public(source, { modern: true, loose })));
		state.reset({ warning: (warning) => (warnings.push(warning), true), filename: undefined });
		parse(source.replace(/^\ufeff/, ''), loose);
		return { tree: normal(tree), warnings: warnings.map((w) => `${w.code} ${w.position?.join(' ')}`) };
	} catch (error) {
		if (!error.code) return { crash: `${error}` };
		return { error: [error.code, ...(error.position ?? [null, null]), error.message] };
	}
}

const results = path.join(out, 'results');
const running = runPhase(outline ? 'template-outline' : 'template', files, results);
const theirs = [];
for (const file of files) {
	theirs.push(expected(fs.readFileSync(file, 'utf8'), file.includes('/loose-')));
	// Lets the workers' output through.
	if (theirs.length % 50 === 0) await new Promise(setImmediate);
}
await running;

const count = { same: 0, 'same error': 0, different: 0, 'different error': 0, 'only we fail': 0, 'only Svelte fails': 0, 'no result': 0, 'we crash': 0, 'Svelte crashes': 0 };
let shown = 0;
files.forEach((file, index) => {
	const bytes = fs.readFileSync(file);
	const source = bytes.toString('utf8');
	const skip = source.startsWith('\ufeff') ? 1 : 0;
	const base = path.join(results, `${index}`);
	const view = source.slice(skip);
	const encoded = Buffer.from(view);
	const unit = (at) => (at === 0xffffffff ? null : encoded.subarray(0, at).toString('utf8').length);
	let ours;
	if (fs.existsSync(`${base}.error`)) {
		const [code, start, end, ...message] = fs.readFileSync(`${base}.error`, 'utf8').split('\n');
		ours = { error: [code, unit(+start), unit(+end), message.join('\n')] };
	} else if (fs.existsSync(base)) {
		const warnings = fs.existsSync(`${base}.warnings`) ? fs.readFileSync(`${base}.warnings`, 'utf8').trim().split('\n') : [];
		ours = {
			tree: normal(JSON.parse(fs.readFileSync(base, 'utf8'))),
			warnings: warnings.map((line) => {
				const [code, start, end] = line.split(' ');
				return `${code} ${unit(+start)} ${unit(+end)}`;
			})
		};
	}
	const a = JSON.stringify(ours, null, 1);
	const reference = theirs[index];
	const b = JSON.stringify(reference, null, 1);
	const crash = fs.existsSync(`${base}.crash`) && fs.readFileSync(`${base}.crash`, 'utf8');
	const kind = crash
		? 'we crash'
		: !ours
		? 'no result'
		: reference.crash
			? 'Svelte crashes'
			: a === b
				? ours.error ? 'same error' : 'same'
				: ours.error && reference.error ? 'different error' : ours.error ? 'only we fail' : reference.error ? 'only Svelte fails' : 'different';
	count[kind]++;
	if (kind.startsWith('same') || kind === 'Svelte crashes' || shown++ >= show) return;
	console.log(`\n${kind}: ${file}`);
	if (damage) fs.cpSync(file, path.join(path.dirname(out), 'damaged', `${path.basename(path.dirname(file))}-${path.basename(file)}`));
	const left = (a ?? '').split('\n');
	const right = b.split('\n');
	const at = left.findIndex((line, i) => line !== right[i]);
	if (crash) console.log(`  ${crash.match(/blood trap.*/)?.[0] ?? crash.slice(0, 400)}`);
	if (ours) console.log(`  ours:   ${left.slice(Math.max(0, at - 3), at + 4).join('\n          ')}\n  theirs: ${right.slice(Math.max(0, at - 3), at + 4).join('\n          ')}`);
});
fs.rmSync(out, { recursive: true, force: true });
console.log(`\n${files.length} files`, count);
process.exitCode = count.different + count['different error'] + count['only we fail'] + count['only Svelte fails'] + count['no result'] + count['we crash'] > known ? 1 : 0;
