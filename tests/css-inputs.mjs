// Stylesheets for the CSS comparisons: every `<style>` and CSS file in Svelte's tests and in the
// given folders, and broken variants of them.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runPhase } from './phase.mjs';

export async function load(svelte) {
	const compiler = path.join(fs.realpathSync(svelte), 'src/compiler');
	const get = (file) => import(pathToFileURL(path.join(compiler, file)));
	const { Parser, parse: parse_component } = await get('phases/1-parse/index.js');
	const { analyze_component } = await get('phases/2-analyze/index.js');
	const { remove_typescript_nodes } = await get('phases/1-parse/remove_typescript_nodes.js');
	const { validate_component_options } = await get('validate-options.js');
	const state = await get('state.js');
	return {
		get,
		...(await get('index.js')),
		Parser,
		read_style: (await get('phases/1-parse/read/style.js')).default,
		state,
		validate_component_options,
		// Svelte's analysis of a whole component, with everything it finds out about the styles
		analyze(source) {
			state.reset({ warning: () => false, filename: 'Component.svelte' });
			state.set_source(source);
			const options = validate_component_options({ filename: 'Component.svelte', runes: undefined }, '');
			const parsed = parse_component(source);
			for (const key of ['fragment', 'instance', 'module']) parsed[key] &&= remove_typescript_nodes(parsed[key]);
			const { customElement, customRenderer, runes, css, ...rest } = parsed.options ?? {};
			return analyze_component(parsed, source, { ...options, ...rest, customElementOptions: customElement });
		}
	};
}

export function visit(node, fn) {
	if (!node || typeof node !== 'object') return;
	if (typeof node.type === 'string') fn(node);
	for (const key in node) if (key !== 'metadata') visit(node[key], fn);
}

// The byte offset of each position.
export function byte_offsets(source) {
	const offsets = new Uint32Array(source.length + 1);
	let at = 0;
	for (let i = 0; i < source.length; i += 1) {
		offsets[i] = at;
		const unit = source.charCodeAt(i);
		at += unit < 0x80 ? 1 : unit < 0x800 || (unit & 0xf800) === 0xd800 ? 2 : 3;
	}
	offsets[source.length] = at;
	return (i) => offsets[i];
}

function* walk(dir) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const file = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			if (!['node_modules', '.git', '_output', '_actual'].includes(entry.name)) yield* walk(file);
		} else if (/\.(svelte|css)$/.test(entry.name)) yield file;
	}
}

// `start` and `content` are where `<style` and its content are. A bare stylesheet has neither.
export function style(name, source, tag = source.search(/<style[\s>]/)) {
	const content = source.indexOf('>', tag) + 1;
	return { name, source, start: tag, content };
}

export function collect(svelte, dirs) {
	const inputs = [];
	const seen = new Set();
	for (const dir of [path.join(svelte, 'tests'), ...dirs]) {
		for (const file of walk(path.resolve(dir))) {
			const source = fs.readFileSync(file, 'utf8').replace(/^\ufeff/, '');
			if (seen.has(source)) continue;
			seen.add(source);
			if (file.endsWith('.css')) {
				inputs.push({ name: file, source, start: 0, content: 0 });
				inputs.push(style(`${file} in a component`, `<style>${source}</style>`, 0));
			} else if (/<style[\s>]/.test(source)) {
				inputs.push(style(file, source));
			}
		}
	}
	const test = path.join(svelte, 'tests/css-parse.test.ts');
	const calls = fs.readFileSync(test, 'utf8').matchAll(/parseCss\(\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)/g);
	for (const [, literal] of calls) {
		const source = new Function(`return ${literal}`)();
		inputs.push({ name: `${test}: ${literal}`, source, start: 0, content: 0 });
	}
	return inputs;
}

const TOKENS = [
	...'{}()[];:,.#&*>+~|=!%@/\\"\'- \n0aé😀\u00a0\u0085',
	...['/*', '*/', '/* , */', '/**/', '||', '--x', '--x:', '::', '::before', ':global', ':global(', ':global(.a)', ':is(', ':where(', ':has('],
	...[':not(', ':root', ':host', ':nth-child(', '2n + 1', 'even', 'odd of .a', '+3', '-n', ' of ', '50%', 'url(', '<!--', '-->', '</style', '@media'],
	...['@keyframes ', '-global-', 'animation: a b', 'a|b', '*|*', '[a=b i]', '[a', "~='b'", '\\41 ', '\\d83d', '\\de00', '\\110000', '\\5c', '\\:', '\\'],
	...['a {', 'color: red;', '& ', '&.a', '> a', 'a, b', '\r\n', '\t']
];

// A generator with a seed, so that a failure can be repeated.
export function random(seed) {
	return (n) => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) % n;
	};
}

export function mutate(css, pick) {
	for (let n = 1 + pick(3); n > 0; n -= 1) {
		const at = pick(css.length + 1);
		const to = Math.min(css.length, at + 1 + pick(4));
		const kind = pick(8);
		if (kind < 5) css = css.slice(0, at) + TOKENS[pick(TOKENS.length)] + css.slice(at);
		else if (kind < 6) css = css.slice(0, at) + css.slice(to);
		else if (kind < 7) css = css.slice(0, at) + css.slice(at, to) + css.slice(at);
		else if (n === 1) css = css.slice(0, at);
	}
	// what a file on disk can hold
	return Buffer.from(css).toString();
}

export const bytes = (source, at) => Buffer.byteLength(source.slice(0, at));

const BUNDLE = 200;

// Runs a phase of our command line on the inputs and returns the parsed JSON for each. `head(input)`
// gives the words that describe an input. Bundles, because writing a file for each input is slow.
export async function run(phase, inputs, head) {
	const out = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), `out/${phase}-${process.pid}`);
	fs.mkdirSync(`${out}-jobs`, { recursive: true });
	const files = [];
	for (let i = 0; i < inputs.length; i += BUNDLE) {
		const parts = inputs.slice(i, i + BUNDLE).map((input) => `${Buffer.byteLength(input.source)} ${head(input)}\n${input.source}`);
		files.push(path.join(`${out}-jobs`, `${files.length}`));
		fs.writeFileSync(files.at(-1), parts.join(''));
	}
	await runPhase(phase, files, out);
	const lines = files.flatMap((_, i) => fs.readFileSync(path.join(out, `${i}`), 'utf8').trimEnd().split('\n'));
	if (lines.length !== inputs.length) throw new Error(`${lines.length} results for ${inputs.length} inputs`);
	for (const dir of [out, `${out}-jobs`]) fs.rmSync(dir, { recursive: true, force: true });
	return lines.map((line, i) => {
		const result = JSON.parse(line);
		// errors come with byte positions
		if (result.error) result.error.position = result.error.position.map((at) => Buffer.from(inputs[i].source).subarray(0, at).toString().length);
		return result;
	});
}

// Svelte's own errors have a code. Anything else is a crash in Svelte.
export function attempt(fn) {
	try {
		return { value: fn() };
	} catch (error) {
		if (typeof error.code !== 'string' || !error.position) return { crash: error };
		return { error: { code: error.code, message: error.message, position: error.position } };
	}
}
